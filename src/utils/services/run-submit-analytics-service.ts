/**
 * @fileoverview Usage tracking for runs and submits. Each event is saved in an outbox in
 * extension storage before the action, sent once its status is known, and removed once the
 * usage API stores it. Records that stay unsent go in one batch on a later panel open.
 * A run that the backend counts leaves the outbox unsent.
 */
import { USAGE_API_URL } from "src/data/constants";
import type { TestCaseArray } from "src/types/types";
import { browserAPI } from "src/utils/browser/browserDetect";
import { isOutputMatching } from "src/utils/outputMatch";
import { safeRun } from "src/utils/safeRun";
import { isString } from "src/utils/typeChecks";

/**
 * Prefix of the outbox keys in extension storage. One key per record, so two panels that
 * write at the same time never overwrite each other's records.
 */
const USAGE_OUTBOX_KEY_PREFIX = "usageOutbox.";

/**
 * Age in milliseconds after which a record that waits for its status counts as unfinished.
 * It is much longer than the longest wait for the code runner, so a run in another open panel
 * keeps its record. A run that takes longer reaches the API as Unfinished.
 */
const MAX_USAGE_ACTION_DURATION_MS = 5 * 60 * 1000;

/**
 * Age in milliseconds after which the outbox drops a record unsent. The usage API rejects
 * older events.
 */
const MAX_USAGE_OUTBOX_RECORD_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Most records the outbox keeps. Past it, the oldest records go unsent, so a blocked usage
 * API never makes the outbox grow without end.
 */
const MAX_USAGE_OUTBOX_RECORDS = 200;

/**
 * Most records in one batch post. It matches the usage API batch limit and keeps the body far
 * under the 64 KB keepalive limit.
 */
const MAX_USAGE_RECORDS_PER_BATCH = 50;

/**
 * Response header that the usage API sends from version 2 on. Only that API answers 400 for
 * bad input alone, so only its 400 drops a record.
 */
const USAGE_API_VERSION_HEADER = "X-Usage-Api-Version";

/**
 * HTTP statuses of the usage API after which a resend cannot succeed.
 * - BAD_REQUEST: the record fails validation.
 * - PAYLOAD_TOO_LARGE: the body is over the size limit.
 */
const USAGE_API_REJECTION_HTTP_STATUSES = Object.freeze({
  BAD_REQUEST: 400,
  PAYLOAD_TOO_LARGE: 413,
} as const);

/**
 * Lifecycle states of a record in the usage outbox.
 * - AWAITING_STATUS: the run or submit started and has no status yet.
 * - AWAITING_DELIVERY: the record has its status and waits for the usage API to store it.
 */
export const USAGE_OUTBOX_RECORD_STATES = Object.freeze({
  AWAITING_STATUS: "AWAITING_STATUS",
  AWAITING_DELIVERY: "AWAITING_DELIVERY",
} as const);

/**
 * How a usage event reaches the usage API.
 * - SENT_LIVE: right after the run or submit finished.
 * - SENT_LATE: on a later panel open, after the panel closed or the API was offline or blocked.
 */
export const USAGE_EVENT_DELIVERIES = Object.freeze({
  SENT_LIVE: "live",
  SENT_LATE: "late",
} as const);

/**
 * What the user did.
 * - CODE_RUN: a run of the sample test cases.
 * - CODEFORCES_SUBMISSION: a submit to Codeforces from the panel.
 */
export const USAGE_EVENT_KINDS = Object.freeze({
  CODE_RUN: "run",
  CODEFORCES_SUBMISSION: "submit",
} as const);

/**
 * Statuses that the usage tracking sets itself. A run that fails sends its error message
 * instead.
 * - ACCEPTED: every test case has its expected output.
 * - WRONG_ANSWER: a test case has another output, or there are no test cases.
 * - SUBMITTED: the panel clicked the Codeforces submit button.
 * - UNFINISHED: the panel closed before the run or submit had a status.
 */
export const USAGE_EVENT_STATUSES = Object.freeze({
  ACCEPTED: "Accepted",
  WRONG_ANSWER: "Wrong Answer",
  SUBMITTED: "Submitted",
  UNFINISHED: "Unfinished",
} as const);

type UsageOutboxRecordState =
  (typeof USAGE_OUTBOX_RECORD_STATES)[keyof typeof USAGE_OUTBOX_RECORD_STATES];

type UsageEventDelivery = (typeof USAGE_EVENT_DELIVERIES)[keyof typeof USAGE_EVENT_DELIVERIES];

type UsageEventKind = (typeof USAGE_EVENT_KINDS)[keyof typeof USAGE_EVENT_KINDS];

/**
 * One run or submit, as kept in the outbox until the usage API stores it.
 * `eventId` is ObjectId hex, so a record that is sent twice is stored once.
 * `occurredAt` is an ISO time from the client clock.
 */
type UsageOutboxRecord = {
  eventId: string;
  state: UsageOutboxRecordState;
  kind: UsageEventKind;
  status: string | null;
  handle: string;
  language: string;
  problemUrl: string;
  problemName: string;
  codeBytes: number;
  occurredAt: string;
};

/**
 * The fields a caller gives when a run or submit starts. Only the size of `code` is kept.
 * `eventId` is for a caller that sends the same id elsewhere; without it the record gets a new one.
 */
export type UsageOutboxRecordInput = Pick<
  UsageOutboxRecord,
  "handle" | "language" | "problemUrl" | "problemName"
> & { code: string; eventId?: string };

/**
 * Keeps the usage outbox in extension storage and posts its records to the usage API.
 */
class RunSubmitAnalyticsService {
  /**
   * Returns the status of a finished run from its test cases. The first error message wins;
   * without one, the run is Accepted only when every case has its expected output.
   */
  resolveRunStatus({ ErrorMessage, testCases }: TestCaseArray) {
    if (ErrorMessage) {
      return ErrorMessage;
    }
    const isEveryCasePassed =
      testCases.length > 0 &&
      testCases.every(({ ExpectedOutput, Output }) => isOutputMatching(Output, ExpectedOutput));
    return isEveryCasePassed ? USAGE_EVENT_STATUSES.ACCEPTED : USAGE_EVENT_STATUSES.WRONG_ANSWER;
  }

  /**
   * Returns a new event id in ObjectId hex: 8 digits of Unix seconds, then 16 random digits.
   * Needs no extension storage.
   */
  createEventId() {
    const secondsHex = Math.floor(Date.now() / 1000)
      .toString(16)
      .padStart(8, "0");
    const randomBytes = crypto.getRandomValues(new Uint8Array(8));
    const randomHex = Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      ""
    );
    return `${secondsHex}${randomHex}`;
  }

  /**
   * Saves a run or submit in the outbox before the action starts, so it counts even when the
   * panel closes before its status. Returns the record for `finishUsageRecord` and
   * `discardUsageRecord`, also when extension storage fails. Never throws.
   */
  async startUsageRecord(kind: UsageEventKind, recordInput: UsageOutboxRecordInput) {
    const { code, eventId = this.createEventId(), ...recordFields } = recordInput;
    const usageRecord: UsageOutboxRecord = {
      ...recordFields,
      kind,
      eventId,
      state: USAGE_OUTBOX_RECORD_STATES.AWAITING_STATUS,
      status: null,
      codeBytes: this.#measureCodeBytes(code),
      occurredAt: new Date().toISOString(),
    };
    await safeRun({
      callerFunction: () => this.#saveRecords([usageRecord]),
      callerName: "RunSubmitAnalyticsService.startUsageRecord",
      shouldLogErrors: true,
    });
    return usageRecord;
  }

  /**
   * Returns how a run is described to the runs route: its event id, the client and the code.
   * `userData` and `codeInfo` have the field names that the usage API takes.
   */
  buildRunDetails({
    eventId,
    handle,
    language,
    problemUrl,
    problemName,
    code,
  }: UsageOutboxRecordInput & { eventId: string }) {
    const codeBytes = this.#measureCodeBytes(code);
    return {
      eventId,
      userData: { ...this.#buildClientData(), handle },
      codeInfo: { codeLanguage: language, problemUrl, problemName, codeBytes },
    };
  }

  /**
   * Gives a record its status and sends it. Callers do not await it: no run or submit waits for
   * the usage API. A record that extension storage cannot keep is still sent. Never throws.
   */
  async finishUsageRecord(usageRecord: UsageOutboxRecord, status: string) {
    const deliverableRecord: UsageOutboxRecord = {
      ...usageRecord,
      status,
      state: USAGE_OUTBOX_RECORD_STATES.AWAITING_DELIVERY,
    };

    // Keep the status for a later flush.
    await safeRun({
      callerFunction: () => this.#saveRecords([deliverableRecord]),
      callerName: "RunSubmitAnalyticsService.finishUsageRecord",
      shouldLogErrors: true,
    });

    // Send the record now.
    await safeRun({
      callerFunction: () =>
        this.#deliverRecords([deliverableRecord], USAGE_EVENT_DELIVERIES.SENT_LIVE),
      callerName: "RunSubmitAnalyticsService.finishUsageRecord",
      shouldLogErrors: true,
    });
  }

  /**
   * Removes a record that needs no report: its action did not happen (for example a submit that
   * found no submit button), or the backend already counted it. Never throws.
   */
  async discardUsageRecord(usageRecord: UsageOutboxRecord) {
    await safeRun({
      callerFunction: () => this.#removeRecords([usageRecord]),
      callerName: "RunSubmitAnalyticsService.discardUsageRecord",
      shouldLogErrors: true,
    });
  }

  /**
   * Sends the records that an earlier panel left in the outbox in one batch post, oldest first,
   * marked SENT_LATE.
   * - A record that waits for its status longer than the longest action gets the Unfinished status.
   * - A record that waits for its status for less than that stays: another panel can still finish it.
   * - A record older than the age limit, past the size limit, or of an unknown shape is dropped unsent.
   * - A batch holds at most the batch limit. The rest waits for the next panel open.
   * - A batch that stays unsent (API blocked, offline, rate limited) waits for the next panel open.
   * Never throws.
   */
  flushUsageOutbox() {
    return safeRun({
      callerFunction: () => this.#sendOutboxBatch(),
      callerName: "RunSubmitAnalyticsService.flushUsageOutbox",
      shouldLogErrors: true,
    });
  }

  /**
   * Drops, closes and sends the outbox records by the rules of `flushUsageOutbox`. Throws on a
   * storage failure, which leaves the outbox for the next flush.
   */
  async #sendOutboxBatch() {
    // Read the outbox records from extension storage, oldest first.
    const storedEntries = await browserAPI.storage.local.get(null);
    const outboxRecords = Object.entries(storedEntries)
      .filter(([storageKey]) => storageKey.startsWith(USAGE_OUTBOX_KEY_PREFIX))
      .map(([storageKey, storedValue]) => ({
        storageKey,
        usageRecord: storedValue as UsageOutboxRecord,
      }));
    const malformedStorageKeys = outboxRecords
      .filter(({ usageRecord }) => !this.#isWellFormedRecord(usageRecord))
      .map(({ storageKey }) => storageKey);
    const usageRecords = outboxRecords
      .map(({ usageRecord }) => usageRecord)
      .filter((usageRecord) => this.#isWellFormedRecord(usageRecord))
      .sort((firstRecord, secondRecord) =>
        firstRecord.occurredAt.localeCompare(secondRecord.occurredAt)
      );

    // Drop the malformed records, the oldest records past the size limit, and the expired ones.
    const now = Date.now();
    const overflowRecordCount = Math.max(0, usageRecords.length - MAX_USAGE_OUTBOX_RECORDS);
    const droppedRecords = usageRecords.filter(
      (usageRecord, recordIndex) =>
        recordIndex < overflowRecordCount || this.#isExpiredRecord(usageRecord, now)
    );
    const droppedEventIds = new Set(droppedRecords.map(({ eventId }) => eventId));
    await browserAPI.storage.local.remove([
      ...malformedStorageKeys,
      ...droppedRecords.map(({ eventId }) => this.#buildOutboxKey(eventId)),
    ]);

    // Keep the records whose action can still finish, and close the ones whose panel is gone.
    const batchRecords = usageRecords
      .filter(({ eventId, state, occurredAt }) => {
        const isActionPending =
          state === USAGE_OUTBOX_RECORD_STATES.AWAITING_STATUS &&
          now - Date.parse(occurredAt) < MAX_USAGE_ACTION_DURATION_MS;
        return !droppedEventIds.has(eventId) && !isActionPending;
      })
      .slice(0, MAX_USAGE_RECORDS_PER_BATCH)
      .map((usageRecord) =>
        usageRecord.state === USAGE_OUTBOX_RECORD_STATES.AWAITING_STATUS
          ? {
              ...usageRecord,
              state: USAGE_OUTBOX_RECORD_STATES.AWAITING_DELIVERY,
              status: USAGE_EVENT_STATUSES.UNFINISHED,
            }
          : usageRecord
      );

    // Save the closed records, then send the batch.
    if (batchRecords.length === 0) {
      return;
    }
    await this.#saveRecords(batchRecords);
    await this.#deliverRecords(batchRecords, USAGE_EVENT_DELIVERIES.SENT_LATE);
  }

  /**
   * Returns the size of the code in UTF-8 bytes.
   */
  #measureCodeBytes(code: string) {
    return new TextEncoder().encode(code).length;
  }

  /**
   * Returns the extension storage key of one outbox record.
   */
  #buildOutboxKey(eventId: string) {
    return `${USAGE_OUTBOX_KEY_PREFIX}${eventId}`;
  }

  /**
   * Returns true when a stored value has the record fields that the flush reads. A value of
   * another shape (a manual edit, a future format) is dropped instead of blocking the outbox.
   */
  #isWellFormedRecord(usageRecord: UsageOutboxRecord) {
    const { eventId, occurredAt, state } = usageRecord ?? {};
    return (
      isString(eventId) &&
      isString(occurredAt) &&
      Object.values<string>(USAGE_OUTBOX_RECORD_STATES).includes(state)
    );
  }

  /**
   * Returns true when a record is past the age limit. An unreadable `occurredAt` counts as expired.
   */
  #isExpiredRecord({ occurredAt }: UsageOutboxRecord, now: number) {
    const recordAgeMs = now - Date.parse(occurredAt);
    return Number.isNaN(recordAgeMs) || recordAgeMs > MAX_USAGE_OUTBOX_RECORD_AGE_MS;
  }

  /**
   * Writes records to the outbox, over any earlier copy with the same event id.
   */
  async #saveRecords(usageRecords: UsageOutboxRecord[]) {
    await browserAPI.storage.local.set(
      Object.fromEntries(
        usageRecords.map((usageRecord) => [this.#buildOutboxKey(usageRecord.eventId), usageRecord])
      )
    );
  }

  /**
   * Deletes records from the outbox.
   */
  async #removeRecords(usageRecords: UsageOutboxRecord[]) {
    await browserAPI.storage.local.remove(
      usageRecords.map(({ eventId }) => this.#buildOutboxKey(eventId))
    );
  }

  /**
   * Returns the API form of one record. `handle` is the Codeforces handle that ran or submitted.
   */
  #buildEventEntry(usageRecord: UsageOutboxRecord, delivery: UsageEventDelivery) {
    const {
      eventId,
      kind,
      status,
      handle,
      language,
      problemUrl,
      problemName,
      codeBytes,
      occurredAt,
    } = usageRecord;
    return {
      eventId,
      kind,
      status,
      handle,
      problemName,
      problemUrl,
      codeBytes,
      codeLanguage: language,
      occurredAt,
      delivery,
    };
  }

  /**
   * Returns the client fields the backend keeps per user. The service worker has no
   * `localStorage`, so it sends no theme and UI choice, and the backend keeps the stored ones.
   */
  #buildClientData() {
    const { localStorage: panelStorage } = globalThis as { localStorage?: Storage };
    return {
      browser: navigator.userAgent,
      theme: panelStorage?.getItem("theme") ?? undefined,
      ui: panelStorage?.getItem("changeUI") ?? undefined,
      version: browserAPI.runtime.getManifest().version,
    };
  }

  /**
   * Returns true when the usage API stored the post, or rejected it for good. A 400 counts only
   * from an API that sends the version header.
   */
  #isFinalResponse({ ok, status, headers }: Response) {
    if (ok) {
      return true;
    }
    const isRejectionStatus = Object.values<number>(USAGE_API_REJECTION_HTTP_STATUSES).includes(
      status
    );
    return isRejectionStatus && headers.has(USAGE_API_VERSION_HEADER);
  }

  /**
   * Posts records to the usage API: one record as a single event, more as one batch. Removes
   * them from the outbox once the API stores them or rejects them for good. A blocked or
   * unreachable API, a rate limit or a server error keeps them for the next panel open.
   * Never throws.
   */
  async #deliverRecords(usageRecords: UsageOutboxRecord[], delivery: UsageEventDelivery) {
    // Build one event, or a batch when there are more.
    const eventEntries = usageRecords.map((usageRecord) =>
      this.#buildEventEntry(usageRecord, delivery)
    );
    // `sentAt` lets the API move each `occurredAt` onto its own clock.
    const clientData = { ...this.#buildClientData(), sentAt: new Date().toISOString() };
    const [singleEntry] = eventEntries;
    const requestBody =
      eventEntries.length === 1
        ? { userData: { ...clientData, handle: singleEntry.handle }, codeInfo: singleEntry }
        : { userData: clientData, events: eventEntries };

    // Send the records; keepalive lets the post finish when the panel closes.
    await safeRun({
      callerFunction: async () => {
        // Post the body.
        const response = await fetch(USAGE_API_URL, {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        });

        // Drop the records when a resend cannot change the answer.
        if (this.#isFinalResponse(response)) {
          await this.#removeRecords(usageRecords);
        }
      },
      callerName: "RunSubmitAnalyticsService.deliverRecords",
      // A blocked or unreachable usage API is expected: the records wait for the next flush, unlogged.
      shouldLogErrors: false,
    });
  }
}

export default new RunSubmitAnalyticsService();
