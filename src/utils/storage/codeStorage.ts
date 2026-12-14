import type { CodeEntry, TestCaseArray } from "src/types/types";

import {
  MAX_PROBLEM_IO_SIZE,
  SINGLE_CODE_LIMIT_BYTES,
  STORAGE_HARD_CAP_BYTES,
  STORAGE_LIMIT_BYTES,
  TEMPLATE_CURSOR_MARKER,
} from "src/data/constants";

// Keep the prefix at 5 characters or fewer: an entry key must not cost more quota than the
// same entry's pair in the legacy blob, or a store at the quota cannot migrate.
const CODE_ENTRY_KEY_PREFIX = "code.";

const CODE_INDEX_KEY = "codeIndex";

const LEGACY_CODE_MAP_KEY = "codeMap";

const LEGACY_SLUG_QUEUE_KEY = "slugQueue";

const TEST_CASE_MAP_KEY = "testCaseMap";

const CORRUPT_BACKUP_SUFFIX = ".corrupt";

/**
 * Least-recently-used order is derived from `updatedAt` on each entry rather than
 * from a parallel queue. A queue and a map have to be mutated in lockstep, and any
 * divergence between them silently evicts live code.
 */
type StoredCodeEntry = CodeEntry & { updatedAt: number };

/**
 * One saved problem. It carries its own `updatedAt`, so the code index can always be
 * rebuilt from the entries alone.
 */
type PersistedCodeEntry = { code: string; cursorOffset?: number; updatedAt: number };

/**
 * A `PersistedCodeEntry` as stored under `code.<slug>`, also used for entries that wait
 * in a partly migrated legacy blob. The tuple is always smaller than the entry's copy in the
 * legacy blob, so a store at the quota can migrate without loss. `cursorOffset` is null when
 * unknown.
 */
type StoredCodeTuple = [updatedAt: number, cursorOffset: number | null, code: string];

/**
 * One problem's line in the code index. `size` is the quota cost of the entry key and
 * value in UTF-8 bytes, the unit Chrome counts against the localStorage quota.
 */
type CodeIndexRecord = { updatedAt: number; size: number };

/**
 * A `CodeIndexRecord` as stored in `codeIndex`, kept small so the index fits beside a
 * store that is close to the quota.
 */
type StoredCodeIndexTuple = [updatedAt: number, size: number];

/**
 * Slug to index record for every saved problem. It lets a save decide what to evict
 * without a read of every entry.
 */
type CodeIndex = Map<string, CodeIndexRecord>;

/**
 * Entries that a save removed, as key and raw value, so a save that fails can put them back.
 */
type EvictedEntry = [key: string, rawValue: string];

type StoredTestCaseEntry = { testCases: TestCaseArray; updatedAt: number };

/**
 * Absent and unparseable are different situations: an absent key is a new user, an
 * unparseable one is a user whose saved work is still on disk behind a bad blob.
 * Collapsing them lets a single corrupt read overwrite everything on the next save.
 */
type ReadResult<T> = { status: "ok"; value: T } | { status: "absent" } | { status: "corrupt" };

/**
 * Several saves can land inside the same millisecond, which would make `Date.now()`
 * alone produce ties and an unstable eviction order. Keeping the stamp strictly
 * increasing means least-recently-used is always well defined.
 */
let lastIssuedStamp = 0;

const utf8Encoder = new TextEncoder();

export type SaveOutcome =
  { status: "saved" } | { status: "too-large"; size: number } | { status: "storage-full" };

/**
 * Returns the quota that saved code uses, in UTF-8 bytes of entry keys and values.
 */
export const getTotalCodeSize = (): number => {
  migrateLegacyCodeMap();
  return getIndexedSize(readCodeIndex());
};

/**
 * Persists code verbatim under the problem's own key. Returns `too-large` instead of
 * throwing or alerting so the caller decides how to surface it; a save path that can
 * interrupt the user is a save path that gets skipped.
 * - `too-large`: the code is longer than `SINGLE_CODE_LIMIT_BYTES` characters.
 * - `storage-full`: the entry does not fit with every other entry evicted. Every evicted
 *   entry is restored, and the previous copy of this problem stays.
 * Eviction keeps the store within `STORAGE_LIMIT_BYTES`, or within its size before the save
 * when it was already larger, and never above `STORAGE_HARD_CAP_BYTES`. A re-save of the
 * same size evicts nothing.
 */
export const saveCode = (slug: string, code: string, cursorOffset?: number): SaveOutcome => {
  if (!slug) {
    return { status: "saved" };
  }

  const size = code.length;
  if (size > SINGLE_CODE_LIMIT_BYTES) {
    return { status: "too-large", size };
  }

  // Stamp the entry and make room for it inside the budget.
  migrateLegacyCodeMap();
  const codeIndex = readCodeIndex();
  const sizeBeforeSave = getIndexedSize(codeIndex);
  const key = buildCodeEntryKey(slug);
  raiseStampAboveIndex(codeIndex);
  const updatedAt = nextUpdateStamp();
  const serializedEntry = serializeCodeEntry({ code, cursorOffset, updatedAt });
  codeIndex.set(slug, { updatedAt, size: measureStoredBytes(key, serializedEntry) });
  const allowedBytes = Math.min(STORAGE_HARD_CAP_BYTES, Math.max(STORAGE_LIMIT_BYTES, sizeBeforeSave));
  const evictedEntries: EvictedEntry[] = [];
  evictUntilWithinAllowance(codeIndex, slug, allowedBytes, evictedEntries);

  // Write the entry, and undo the evictions when it cannot land.
  if (!writeEntryWithEviction(key, serializedEntry, codeIndex, slug, evictedEntries)) {
    restoreEvictedEntries(evictedEntries);
    return { status: "storage-full" };
  }

  // The entry is safe, so the index is only a cache from here.
  writeCodeIndexBestEffort(codeIndex);
  removeSlugFromLegacyCodeMap(slug);
  return { status: "saved" };
};

/**
 * Returns the saved code for `slug`, or null when none is saved or the entry is corrupt.
 * Code that still waits in a partly migrated legacy blob is returned when the slug has no key.
 */
export const getSavedCode = (slug: string): StoredCodeEntry | null => {
  migrateLegacyCodeMap();
  const key = buildCodeEntryKey(slug);
  const rawValue = localStorage.getItem(key);
  const entry =
    rawValue === null
      ? (readPendingLegacyPairs().find(([pendingSlug]) => pendingSlug === slug)?.[1] ?? null)
      : parseCodeEntry(key, rawValue);
  if (!entry) {
    return null;
  }
  return { ...entry, size: entry.code.length };
};

/**
 * Returns how many problems have saved code, counted against the entries on disk and the
 * entries that still wait in a partly migrated legacy blob. It does not write the repaired
 * index back.
 */
export const getSavedCodeCount = (): number => {
  migrateLegacyCodeMap();
  const codeIndex = readCodeIndex();
  reconcileCodeIndex(codeIndex);
  const pendingOnlySlugs = readPendingLegacyPairs().filter(([slug]) => !codeIndex.has(slug));
  return codeIndex.size + pendingOnlySlugs.length;
};

/**
 * Removes every saved code, the index, the legacy keys and their corrupt backups.
 * Test cases and the template stay.
 */
export const clearSavedCode = () => {
  const entryKeys = listStorageKeys().filter((key) => key.startsWith(CODE_ENTRY_KEY_PREFIX));

  // Otherwise "delete all codes" leaves a set-aside copy behind, still occupying the
  // quota the user was trying to reclaim.
  const fixedKeys = [CODE_INDEX_KEY, LEGACY_CODE_MAP_KEY, LEGACY_SLUG_QUEUE_KEY];
  for (const key of [...entryKeys, ...fixedKeys]) {
    localStorage.removeItem(key);
  }
  for (const key of fixedKeys) {
    localStorage.removeItem(`${key}${CORRUPT_BACKUP_SUFFIX}`);
  }
};

/**
 * Returns the saved test cases of every problem, keyed by slug. Empty when none are saved or the value is unreadable.
 */
export const getTestCaseMap = (): Map<string, StoredTestCaseEntry> => {
  const storedEntries = unwrapReadResult(
    readJson<[string, StoredTestCaseEntry][]>(TEST_CASE_MAP_KEY)
  );
  if (!Array.isArray(storedEntries)) {
    return new Map();
  }

  const testCaseMap = new Map<string, StoredTestCaseEntry>();
  for (const [slug, entry] of storedEntries) {
    if (slug && entry && entry.testCases) {
      testCaseMap.set(slug, entry);
    }
  }
  return testCaseMap;
};

/**
 * Returns the saved test cases of one problem, or null when none are saved.
 */
export const getSavedTestCases = (slug: string): TestCaseArray | null => {
  return getTestCaseMap().get(slug)?.testCases ?? null;
};

/**
 * Saves the test cases of one problem and keeps only the newest `MAX_PROBLEM_IO_SIZE` problems.
 * A full disk is ignored.
 */
export const saveTestCases = (slug: string, testCases: TestCaseArray) => {
  if (!slug) {
    return;
  }

  const testCaseMap = getTestCaseMap();
  testCaseMap.set(slug, { testCases, updatedAt: nextUpdateStamp() });

  const evictionOrder = Array.from(testCaseMap.entries())
    .filter(([storedSlug]) => storedSlug !== slug)
    .sort(([, left], [, right]) => left.updatedAt - right.updatedAt);

  let index = 0;
  while (testCaseMap.size > MAX_PROBLEM_IO_SIZE && index < evictionOrder.length) {
    testCaseMap.delete(evictionOrder[index][0]);
    index++;
  }

  // Test cases are recoverable by re-opening the problem, so a full disk here is
  // swallowed rather than allowed to escape into a tab switch and abort it.
  try {
    localStorage.setItem(TEST_CASE_MAP_KEY, JSON.stringify(Array.from(testCaseMap.entries())));
  } catch {
    // Nothing useful to do: the code map is the copy worth keeping.
  }
};

const nextUpdateStamp = (): number => {
  lastIssuedStamp = Math.max(Date.now(), lastIssuedStamp + 1);
  return lastIssuedStamp;
};

/**
 * Keeps the next stamp above every saved entry after a panel reload. A clock that was ahead
 * earlier would otherwise rank the problem saved now as the oldest one.
 */
const raiseStampAboveIndex = (codeIndex: CodeIndex) => {
  codeIndex.forEach(({ updatedAt }) => {
    lastIssuedStamp = Math.max(lastIssuedStamp, updatedAt);
  });
};

/**
 * Returns true when a storage write failed because the origin is out of quota. Any other
 * error is no reason to evict saved code.
 */
const isQuotaExceededError = (error: unknown): boolean =>
  error instanceof DOMException && (error.name === "QuotaExceededError" || error.code === 22);

/**
 * Returns the quota cost of one localStorage item in UTF-8 bytes of its key and value.
 */
const measureStoredBytes = (key: string, rawValue: string): number =>
  utf8Encoder.encode(key).length + utf8Encoder.encode(rawValue).length;

/**
 * Returns the localStorage key that holds the saved code of `slug`.
 */
const buildCodeEntryKey = (slug: string): string => `${CODE_ENTRY_KEY_PREFIX}${slug}`;

/**
 * Moves an unreadable blob aside instead of leaving it to be overwritten, so a user
 * whose storage got truncated (a crash mid-write, a quota failure) still has their
 * code recoverable by hand. Only the first corruption is kept; a later one would
 * otherwise overwrite the good backup with the same bad data.
 */
const backUpCorruptValue = (key: string, raw: string) => {
  const backupKey = `${key}${CORRUPT_BACKUP_SUFFIX}`;
  try {
    if (localStorage.getItem(backupKey) === null) {
      localStorage.setItem(backupKey, raw);
    }
  } catch {
    // Backing up is best effort; storage may be full, which is often why we are here.
  }
};

/**
 * Parses a raw localStorage value. A corrupt value is backed up once and reported as corrupt.
 */
const parseJson = <T>(key: string, raw: string | null): ReadResult<T> => {
  if (!raw) {
    return { status: "absent" };
  }
  try {
    return { status: "ok", value: JSON.parse(raw) as T };
  } catch {
    backUpCorruptValue(key, raw);
    return { status: "corrupt" };
  }
};

/**
 * Returns the value of a successful read, or null when the key is absent or corrupt.
 */
const unwrapReadResult = <T>(readResult: ReadResult<T>): T | null =>
  readResult.status === "ok" ? readResult.value : null;

/**
 * Reads and parses one localStorage key.
 */
const readJson = <T>(key: string): ReadResult<T> => parseJson<T>(key, localStorage.getItem(key));

/**
 * Returns the stored tuple of an entry. An unknown cursor offset becomes null.
 */
const buildCodeTuple = ({ code, cursorOffset, updatedAt }: PersistedCodeEntry): StoredCodeTuple => [
  updatedAt,
  cursorOffset ?? null,
  code,
];

/**
 * Returns the value that `code.<slug>` stores for an entry.
 */
const serializeCodeEntry = (entry: PersistedCodeEntry): string => JSON.stringify(buildCodeTuple(entry));

/**
 * Returns the entry that a stored tuple holds, or null when the value is not a code tuple.
 * A missing stamp sorts oldest.
 */
const readCodeTuple = (candidate: unknown): PersistedCodeEntry | null => {
  if (!Array.isArray(candidate)) {
    return null;
  }
  const [updatedAt, cursorOffset, code] = candidate;
  if (typeof code !== "string") {
    return null;
  }
  return {
    code,
    cursorOffset: typeof cursorOffset === "number" ? cursorOffset : undefined,
    updatedAt: typeof updatedAt === "number" ? updatedAt : 0,
  };
};

/**
 * Returns the entry stored under `key`, or null when it is absent, corrupt or not an entry.
 * A corrupt value is backed up once and left in place.
 */
const parseCodeEntry = (key: string, raw: string | null): PersistedCodeEntry | null => {
  const stored = parseJson<unknown>(key, raw);
  return stored.status === "ok" ? readCodeTuple(stored.value) : null;
};

/**
 * Returns a snapshot of every localStorage key, safe to use while keys are removed.
 */
const listStorageKeys = (): string[] => {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key !== null) {
      keys.push(key);
    }
  }
  return keys;
};

/**
 * Returns the slug of every per-problem entry in localStorage. Corrupt backups are not entries.
 */
const listStoredEntrySlugs = (): string[] =>
  listStorageKeys()
    .filter((key) => key.startsWith(CODE_ENTRY_KEY_PREFIX) && !key.endsWith(CORRUPT_BACKUP_SUFFIX))
    .map((key) => key.slice(CODE_ENTRY_KEY_PREFIX.length));

/**
 * Makes `codeIndex` list exactly the entries in localStorage. A crash between an entry
 * write and the index write, or two side panels that save at the same time, leave the
 * two out of step. An entry with no readable stamp sorts oldest.
 * @returns {boolean} True when the index changed.
 */
const reconcileCodeIndex = (codeIndex: CodeIndex): boolean => {
  const storedSlugs = new Set(listStoredEntrySlugs());
  let hasDroppedRecord = false;
  let hasAddedRecord = false;

  // Drop records whose entry is gone.
  for (const slug of codeIndex.keys()) {
    if (!storedSlugs.has(slug)) {
      codeIndex.delete(slug);
      hasDroppedRecord = true;
    }
  }

  // Add entries that the index does not list.
  for (const slug of storedSlugs) {
    if (codeIndex.has(slug)) {
      continue;
    }
    const key = buildCodeEntryKey(slug);
    const raw = localStorage.getItem(key) ?? "";
    const updatedAt = parseCodeEntry(key, raw)?.updatedAt ?? 0;
    codeIndex.set(slug, { updatedAt, size: measureStoredBytes(key, raw) });
    hasAddedRecord = true;
  }
  return hasDroppedRecord || hasAddedRecord;
};

/**
 * Returns true when a stored index record is a `[updatedAt, size]` pair of numbers.
 */
const isStoredCodeIndexTuple = (candidate: unknown): candidate is StoredCodeIndexTuple =>
  Array.isArray(candidate) && typeof candidate[0] === "number" && typeof candidate[1] === "number";

/**
 * Returns the value that `codeIndex` stores for the index.
 */
const serializeCodeIndex = (codeIndex: CodeIndex): string => {
  const slugToIndexTupleMap: Record<string, StoredCodeIndexTuple> = {};
  codeIndex.forEach(({ updatedAt, size }, slug) => {
    slugToIndexTupleMap[slug] = [updatedAt, size];
  });
  return JSON.stringify(slugToIndexTupleMap);
};

/**
 * Writes the index, and never evicts code to make room for it. When the write fails, the
 * old index is removed, because a stale one would rank a fresh save as old. The next read
 * rebuilds it from the entries.
 */
const writeCodeIndexBestEffort = (codeIndex: CodeIndex) => {
  try {
    localStorage.setItem(CODE_INDEX_KEY, serializeCodeIndex(codeIndex));
  } catch {
    localStorage.removeItem(CODE_INDEX_KEY);
  }
};

/**
 * Returns the code index. An absent or corrupt index is rebuilt from the entries and
 * written back; a corrupt one is backed up first.
 */
const readCodeIndex = (): CodeIndex => {
  const stored = readJson<Record<string, unknown>>(CODE_INDEX_KEY);
  const codeIndex: CodeIndex = new Map();

  const storedRecords = stored.status === "ok" ? stored.value : null;
  if (storedRecords && typeof storedRecords === "object" && !Array.isArray(storedRecords)) {
    for (const [slug, indexTuple] of Object.entries(storedRecords)) {
      if (isStoredCodeIndexTuple(indexTuple)) {
        const [updatedAt, size] = indexTuple;
        codeIndex.set(slug, { updatedAt, size });
      }
    }
    return codeIndex;
  }

  reconcileCodeIndex(codeIndex);
  if (codeIndex.size > 0) {
    writeCodeIndexBestEffort(codeIndex);
  }
  return codeIndex;
};

/**
 * The old save path spliced a literal "$0" into the buffer at the caret and the old loader
 * stripped it again on every load, so a legacy entry's marker is bookkeeping rather than
 * the user's text. Migration has to complete that round trip: leaving the marker in place
 * would splice two visible characters into the code the first time it loads after upgrading,
 * and drop the caret the marker was recording. Stripping mirrors the old loader exactly,
 * including taking the caret from the first marker only.
 */
const migrateLegacyEntry = (
  slug: string,
  entry: CodeEntry,
  legacyOrder: string[]
): PersistedCodeEntry => {
  const { code: legacyCode } = entry;
  const markerOffset = legacyCode.indexOf(TEMPLATE_CURSOR_MARKER);
  const code = legacyCode.split(TEMPLATE_CURSOR_MARKER).join("");
  const positionInLegacyOrder = legacyOrder.indexOf(slug);
  return {
    code,
    cursorOffset: markerOffset === -1 ? undefined : markerOffset,
    // Preserve the old queue's ordering so the first eviction after upgrading
    // still drops the genuinely oldest problem.
    updatedAt: positionInLegacyOrder === -1 ? 0 : positionInLegacyOrder + 1,
  };
};

/**
 * `isReadable` is false only when the key exists but could not be parsed. The legacy
 * key is retained in that case: its ordering is unrecoverable, and deleting it would
 * throw away the one copy a user could still repair by hand.
 */
const readLegacySlugOrder = (): { order: string[]; isReadable: boolean } => {
  const stored = readJson<string[] | { items?: string[] }>(LEGACY_SLUG_QUEUE_KEY);
  const { status } = stored;
  if (status === "corrupt") {
    return { order: [], isReadable: false };
  }
  if (status === "absent") {
    return { order: [], isReadable: true };
  }

  const value = unwrapReadResult(stored);
  if (Array.isArray(value)) {
    return { order: value, isReadable: true };
  }
  const { items } = value ?? {};
  if (Array.isArray(items)) {
    return { order: items, isReadable: true };
  }
  return { order: [], isReadable: false };
};

/**
 * Returns the entries of the legacy `codeMap` array in the per-problem shape, newest first.
 * The array holds legacy objects, or code tuples when an earlier migration stopped part way.
 * Entries without a slug or without string code are dropped.
 */
const readLegacyCodeMapEntries = (
  storedPairs: [string, unknown][],
  legacyOrder: string[]
): [string, PersistedCodeEntry][] => {
  const migratedPairs: [string, PersistedCodeEntry][] = [];
  for (const [slug, storedEntry] of storedPairs) {
    const tupleEntry = readCodeTuple(storedEntry);
    if (slug && tupleEntry) {
      migratedPairs.push([slug, tupleEntry]);
      continue;
    }

    const entry = storedEntry as (CodeEntry & { updatedAt?: number }) | null;
    if (!slug || !entry || typeof entry.code !== "string") {
      continue;
    }
    if (typeof entry.updatedAt === "number") {
      const { code, cursorOffset, updatedAt } = entry;
      migratedPairs.push([slug, { code, cursorOffset, updatedAt }]);
    } else {
      migratedPairs.push([slug, migrateLegacyEntry(slug, entry, legacyOrder)]);
    }
  }
  return migratedPairs.sort(([, left], [, right]) => right.updatedAt - left.updatedAt);
};

/**
 * Returns the legacy blob value for the entries that still wait to move, as stamped tuples.
 */
const serializeLegacyCodeMap = (pendingPairs: [string, PersistedCodeEntry][]): string =>
  JSON.stringify(pendingPairs.map(([slug, entry]) => [slug, buildCodeTuple(entry)]));

/**
 * Writes `pendingPairs[position]` under its own key. On a quota error the legacy blob is
 * first rewritten with only the entries after it. That frees more than the entry costs,
 * because a code tuple is smaller than the legacy copy it replaces, and a smaller value
 * always fits. When the entry still does not land, the blob gets the entry back.
 * @returns {boolean} False when the entry still lives only in the blob.
 */
const writeMigratedEntry = (pendingPairs: [string, PersistedCodeEntry][], position: number): boolean => {
  const [slug, entry] = pendingPairs[position];
  const key = buildCodeEntryKey(slug);
  const serializedEntry = serializeCodeEntry(entry);
  try {
    localStorage.setItem(key, serializedEntry);
    return true;
  } catch {
    // Retry once the blob holds only the entries still to write.
  }

  try {
    localStorage.setItem(LEGACY_CODE_MAP_KEY, serializeLegacyCodeMap(pendingPairs.slice(position + 1)));
  } catch {
    return false;
  }

  try {
    localStorage.setItem(key, serializedEntry);
    return true;
  } catch {
    try {
      localStorage.setItem(LEGACY_CODE_MAP_KEY, serializeLegacyCodeMap(pendingPairs.slice(position)));
    } catch {
      // The blob held more than this a moment ago, so the write back cannot run out of room.
    }
    return false;
  }
};

/**
 * Moves the legacy single-blob store (`codeMap`, ordered by `slugQueue`) into one key per
 * problem. It runs before every public read and save, and costs two missing-key lookups
 * after it completes. No entry is dropped:
 * - A readable `slugQueue` is removed first to free its quota; its order is in memory.
 *   An unreadable one stays.
 * - Entries move newest first. On a quota error the blob shrinks to the entries not yet
 *   written, so the blob is removed only after the last key lands.
 * - When an entry still does not fit, the rest stay in the blob, and the next call resumes.
 * - A per-problem entry that is as new as the blob's copy wins, judged by the stamp in the
 *   entry itself, since the index can miss it.
 * - A corrupt or unrecognised blob stays in place with its backup, and nothing moves.
 * - The index is written last.
 */
const migrateLegacyCodeMap = () => {
  const hasLegacySlugQueue = localStorage.getItem(LEGACY_SLUG_QUEUE_KEY) !== null;
  if (!hasLegacySlugQueue && localStorage.getItem(LEGACY_CODE_MAP_KEY) === null) {
    return;
  }

  const stored = readJson<[string, unknown][]>(LEGACY_CODE_MAP_KEY);
  const { status } = stored;
  const storedPairs = unwrapReadResult(stored);
  if (status === "corrupt" || (status === "ok" && !Array.isArray(storedPairs))) {
    return;
  }

  // Free the legacy order's quota; the order is in memory from here on.
  const { order: legacyOrder, isReadable: isLegacySlugQueueReadable } = readLegacySlugOrder();
  const pendingPairs = Array.isArray(storedPairs)
    ? readLegacyCodeMapEntries(storedPairs, legacyOrder)
    : [];
  if (hasLegacySlugQueue && isLegacySlugQueueReadable) {
    localStorage.removeItem(LEGACY_SLUG_QUEUE_KEY);
  }
  if (status !== "ok") {
    return;
  }

  // Move each entry that has no newer per-problem copy, and list each kept copy in the index.
  const codeIndex = readCodeIndex();
  const pairsToMove = pendingPairs.filter(([slug, { updatedAt }]) => {
    const key = buildCodeEntryKey(slug);
    const rawValue = localStorage.getItem(key);
    const keyUpdatedAt = parseCodeEntry(key, rawValue)?.updatedAt ?? -1;
    if (rawValue === null || keyUpdatedAt < updatedAt) {
      return true;
    }
    codeIndex.set(slug, { updatedAt: keyUpdatedAt, size: measureStoredBytes(key, rawValue) });
    return false;
  });
  const pairsToMoveCount = pairsToMove.length;
  let movedCount = 0;
  while (movedCount < pairsToMoveCount && writeMigratedEntry(pairsToMove, movedCount)) {
    const [slug, entry] = pairsToMove[movedCount];
    const key = buildCodeEntryKey(slug);
    codeIndex.set(slug, {
      updatedAt: entry.updatedAt,
      size: measureStoredBytes(key, serializeCodeEntry(entry)),
    });
    movedCount++;
  }

  // Remove the blob only when every entry has its own key, then write the index.
  if (movedCount === pairsToMoveCount) {
    localStorage.removeItem(LEGACY_CODE_MAP_KEY);
  } else {
    writeLegacyCodeMapBestEffort(pairsToMove.slice(movedCount));
  }
  writeCodeIndexBestEffort(codeIndex);
};

/**
 * Rewrites the legacy blob with only `pendingPairs`, so a slug that has its own key never
 * comes back from the blob. The new value is smaller than the old one.
 */
const writeLegacyCodeMapBestEffort = (pendingPairs: [string, PersistedCodeEntry][]) => {
  try {
    localStorage.setItem(LEGACY_CODE_MAP_KEY, serializeLegacyCodeMap(pendingPairs));
  } catch {
    // The blob keeps its older copy; a key for the same slug still wins on every read.
  }
};

/**
 * Removes `slug` from a partly migrated legacy blob once the slug has its own key.
 */
const removeSlugFromLegacyCodeMap = (slug: string) => {
  const pendingPairs = readPendingLegacyPairs();
  const remainingPairs = pendingPairs.filter(([pendingSlug]) => pendingSlug !== slug);
  if (remainingPairs.length !== pendingPairs.length) {
    writeLegacyCodeMapBestEffort(remainingPairs);
  }
};

/**
 * Returns the entries that wait in a partly migrated legacy blob. Empty when there is no blob.
 */
const readPendingLegacyPairs = (): [string, PersistedCodeEntry][] => {
  if (localStorage.getItem(LEGACY_CODE_MAP_KEY) === null) {
    return [];
  }
  const storedPairs = unwrapReadResult(readJson<[string, unknown][]>(LEGACY_CODE_MAP_KEY));
  if (!Array.isArray(storedPairs)) {
    return [];
  }
  return readLegacyCodeMapEntries(storedPairs, readLegacySlugOrder().order);
};

/**
 * Returns the quota cost of every indexed entry, in UTF-8 bytes.
 */
const getIndexedSize = (codeIndex: CodeIndex): number => {
  let totalSize = 0;
  codeIndex.forEach(({ size }) => {
    totalSize += size;
  });
  return totalSize;
};

/**
 * Returns the least-recently-used slug other than `protectedSlug`, or null when none is left.
 */
const selectOldestSlug = (codeIndex: CodeIndex, protectedSlug: string): string | null => {
  let oldestSlug: string | null = null;
  let oldestStamp = Infinity;
  codeIndex.forEach(({ updatedAt }, slug) => {
    if (slug !== protectedSlug && updatedAt < oldestStamp) {
      oldestStamp = updatedAt;
      oldestSlug = slug;
    }
  });
  return oldestSlug;
};

/**
 * Removes one entry from localStorage, the index and a partly migrated legacy blob, and
 * records its raw value in `evictedEntries` so a failed save can restore it. The blob copy
 * goes too, so an evicted problem never comes back from it.
 */
const evictEntry = (codeIndex: CodeIndex, slug: string, evictedEntries: EvictedEntry[]) => {
  const key = buildCodeEntryKey(slug);
  const rawValue = localStorage.getItem(key);
  if (rawValue !== null) {
    evictedEntries.push([key, rawValue]);
    localStorage.removeItem(key);
  }
  codeIndex.delete(slug);
  removeSlugFromLegacyCodeMap(slug);
};

/**
 * Evicts least-recently-used entries until the index fits `allowedBytes`. `protectedSlug` is
 * never dropped: evicting the problem being saved right now is what "my code vanished"
 * looks like from the outside.
 */
const evictUntilWithinAllowance = (
  codeIndex: CodeIndex,
  protectedSlug: string,
  allowedBytes: number,
  evictedEntries: EvictedEntry[]
) => {
  let totalSize = getIndexedSize(codeIndex);
  while (totalSize > allowedBytes) {
    const oldestSlug = selectOldestSlug(codeIndex, protectedSlug);
    if (oldestSlug === null) {
      return;
    }
    totalSize -= codeIndex.get(oldestSlug)?.size ?? 0;
    evictEntry(codeIndex, oldestSlug, evictedEntries);
  }
};

/**
 * Puts back the entries a failed save evicted. The failed write freed nothing, so the
 * space they held is still free.
 */
const restoreEvictedEntries = (evictedEntries: EvictedEntry[]) => {
  for (const [key, rawValue] of evictedEntries) {
    try {
      localStorage.setItem(key, rawValue);
    } catch {
      // Restoring is best effort; the entry is lost only when the quota shrank mid-save.
    }
  }
};

/**
 * Writes one entry, evicting the least-recently-used entry after each quota error. The
 * budget is an estimate, so a quota error can still arrive, and each retry writes one
 * entry, not the whole store. Returns false when nothing is left to evict, or on an
 * error that is not a quota error.
 */
const writeEntryWithEviction = (
  key: string,
  serializedEntry: string,
  codeIndex: CodeIndex,
  protectedSlug: string,
  evictedEntries: EvictedEntry[]
): boolean => {
  const protectedRecord = codeIndex.get(protectedSlug);
  let isIndexReconciled = false;
  while (true) {
    try {
      localStorage.setItem(key, serializedEntry);
      return true;
    } catch (error) {
      if (!isQuotaExceededError(error)) {
        return false;
      }

      // Unlisted entries also hold quota, so the index must list them before a pick.
      if (!isIndexReconciled) {
        reconcileCodeIndex(codeIndex);
        isIndexReconciled = true;
      }
    }

    // The protected entry may not be on disk yet, and the reconcile drops unwritten records.
    if (protectedRecord) {
      codeIndex.set(protectedSlug, protectedRecord);
    }

    const oldestSlug = selectOldestSlug(codeIndex, protectedSlug);
    if (oldestSlug === null) {
      return false;
    }
    evictEntry(codeIndex, oldestSlug, evictedEntries);
  }
};
