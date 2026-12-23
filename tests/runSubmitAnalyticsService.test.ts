import { afterEach, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import "./support/srcAlias.ts";

const MINUTE_MS = 60 * 1000;

// Extension storage in memory. `isStorageBroken` makes every write fail.
const storageEntries = new Map<string, unknown>();
let isStorageBroken = false;
Object.assign(globalThis, {
  chrome: {
    runtime: {
      getURL: () => "chrome-extension://test/",
      getManifest: () => ({ version: "1.6.2" }),
    },
    storage: {
      local: {
        get: async () => Object.fromEntries(storageEntries),
        set: async (keyToValueMap: Record<string, unknown>) => {
          if (isStorageBroken) {
            throw new Error("QUOTA_BYTES quota exceeded");
          }
          Object.entries(keyToValueMap).forEach(([key, value]) => storageEntries.set(key, value));
        },
        remove: async (keys: string[]) => keys.forEach((key) => storageEntries.delete(key)),
      },
    },
  },
});

const { default: runSubmitAnalyticsService, USAGE_EVENT_KINDS } =
  await import("src/utils/services/run-submit-analytics-service");

const realFetch = globalThis.fetch;
let usagePosts: any[] = [];

const buildRunInput = (eventId = runSubmitAnalyticsService.createEventId()) => ({
  eventId,
  handle: "tourist",
  language: "cpp",
  problemUrl: "https://codeforces.com/contest/2030/problem/A",
  problemName: "A. Sum",
  code: "int main(){}",
});

const startRunRecord = (eventId?: string) =>
  runSubmitAnalyticsService.startUsageRecord(USAGE_EVENT_KINDS.CODE_RUN, buildRunInput(eventId));

/**
 * Moves the start of a stored record into the past, then runs one outbox flush.
 */
const flushAfter = async (ageMs: number, eventId: string) => {
  const storageKey = `usageOutbox.${eventId}`;
  storageEntries.set(storageKey, {
    ...(storageEntries.get(storageKey) as object),
    occurredAt: new Date(Date.now() - ageMs).toISOString(),
  });
  await runSubmitAnalyticsService.flushUsageOutbox();
};

beforeEach(() => {
  storageEntries.clear();
  isStorageBroken = false;
  usagePosts = [];
  globalThis.fetch = async (_url, options) => {
    usagePosts.push(JSON.parse(String(options?.body)));
    return new Response(null, { status: 204 });
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  mock.restoreAll();
});

describe("flushUsageOutbox", () => {
  test("a run that still waits after 4 minutes keeps its record", async () => {
    const { eventId } = await startRunRecord();

    await flushAfter(4 * MINUTE_MS, eventId);

    assert.equal(usagePosts.length, 0);
    assert.equal(storageEntries.size, 1);
  });

  test("a run that still waits after 6 minutes goes as Unfinished with its own id", async () => {
    const { eventId } = await startRunRecord();

    await flushAfter(6 * MINUTE_MS, eventId);

    assert.equal(usagePosts.length, 1);
    assert.equal(usagePosts[0].codeInfo.eventId, eventId);
    assert.equal(usagePosts[0].codeInfo.status, "Unfinished");
  });
});

describe("the event id of a run", () => {
  test("is 24 hex digits, and the old report carries it", async () => {
    const eventId = runSubmitAnalyticsService.createEventId();
    assert.match(eventId, /^[0-9a-f]{24}$/);

    await runSubmitAnalyticsService.finishUsageRecord(await startRunRecord(eventId), "Accepted");

    assert.equal(usagePosts[0].codeInfo.eventId, eventId);
    assert.ok(usagePosts[0].userData.sentAt);
  });

  test("survives a broken extension storage, and the run is still reported", async () => {
    mock.method(console, "error", () => undefined);
    isStorageBroken = true;
    const eventId = runSubmitAnalyticsService.createEventId();

    const runRecord = await startRunRecord(eventId);
    await runSubmitAnalyticsService.finishUsageRecord(runRecord, "Accepted");

    assert.equal(runRecord.eventId, eventId);
    assert.equal(usagePosts.length, 1);
    assert.equal(usagePosts[0].codeInfo.eventId, eventId);
  });
});

describe("a run that the backend counts", () => {
  test("is described with the field names of the usage API and no source", async () => {
    const runInput = buildRunInput();

    const { eventId, userData, codeInfo } = runSubmitAnalyticsService.buildRunDetails(runInput);

    assert.equal(eventId, runInput.eventId);
    assert.deepEqual(Object.keys(userData).sort(), ["browser", "handle", "theme", "ui", "version"]);
    assert.deepEqual(codeInfo, {
      codeLanguage: "cpp",
      problemUrl: "https://codeforces.com/contest/2030/problem/A",
      problemName: "A. Sum",
      codeBytes: 12,
    });
  });

  test("leaves nothing to report once its record is dropped", async () => {
    const runRecord = await startRunRecord();

    await runSubmitAnalyticsService.discardUsageRecord(runRecord);
    await runSubmitAnalyticsService.flushUsageOutbox();

    assert.equal(storageEntries.size, 0);
    assert.equal(usagePosts.length, 0);
  });
});
