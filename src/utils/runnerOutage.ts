/**
 * Rules for a Judge0 outage: which answers mean the code runner is down, what the user reads,
 * and when Run is paused. This module has no imports, so `node --test` loads it.
 */

/**
 * Maximum characters of a JSON error message that a rejected request shows.
 */
const MAX_REJECTION_DETAIL_LENGTH = 200;

/**
 * Local storage key of the outage record.
 */
export const RUNNER_OUTAGE_STORAGE_KEY = "judge0Outage";

/**
 * Down answers inside one cooldown that pause Run.
 */
export const RUNNER_OUTAGE_FAILURE_THRESHOLD = 2;

/**
 * Time in milliseconds after the last down answer before Run is available again.
 */
export const RUNNER_OUTAGE_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * Output shown on each test case when Judge0 is down, and the hover text of a paused Run button.
 */
export const RUNNER_DOWN_MESSAGE =
  "Judge0, the code runner, is temporarily down. Please try again later.";

/**
 * The stored outage record. `lastFailureAt` is a time in milliseconds since the epoch.
 */
export type RunnerOutageRecord = {
  failureCount: number;
  lastFailureAt: number;
};

/**
 * Reads the stored outage record. A missing or broken value reads as no failures.
 *
 * @param {string | null} storedValue - The raw local storage value.
 */
export const readRunnerOutageRecord = (storedValue: string | null): RunnerOutageRecord => {
  const emptyRecord = { failureCount: 0, lastFailureAt: 0 };
  try {
    const { failureCount = 0, lastFailureAt = 0 } = JSON.parse(storedValue ?? "null") ?? {};
    const isValid = Number.isFinite(failureCount) && Number.isFinite(lastFailureAt);
    return isValid ? { failureCount, lastFailureAt } : emptyRecord;
  } catch {
    return emptyRecord;
  }
};

/**
 * Returns the record after one more down answer at `nowMs`. A failure after the cooldown of the
 * previous one starts a new count.
 */
export const recordRunnerFailure = (
  { failureCount, lastFailureAt }: RunnerOutageRecord,
  nowMs: number
): RunnerOutageRecord => {
  const isInsideCooldown = nowMs - lastFailureAt < RUNNER_OUTAGE_COOLDOWN_MS;
  return { failureCount: isInsideCooldown ? failureCount + 1 : 1, lastFailureAt: nowMs };
};

/**
 * Returns the time in milliseconds when a paused Run is available again, or null when Run is
 * not paused at `nowMs`.
 */
export const resolveRunnerDownUntilMs = (
  { failureCount, lastFailureAt }: RunnerOutageRecord,
  nowMs: number
): number | null => {
  const downUntilMs = lastFailureAt + RUNNER_OUTAGE_COOLDOWN_MS;
  const isPaused = failureCount >= RUNNER_OUTAGE_FAILURE_THRESHOLD && nowMs < downUntilMs;
  return isPaused ? downUntilMs : null;
};

/**
 * Returns true when an HTTP answer of Judge0 means the code runner is down: a server error, or
 * an HTML page from the gateway in front of it.
 */
export const isRunnerDownAnswer = (httpStatus: number, responseText: string) =>
  httpStatus >= 500 || /^\s*</.test(responseText);

/**
 * Builds the output line for a request that Judge0 rejects and that does not mean an outage,
 * for example an unknown language id. Shows the JSON error message of Judge0 and never HTML.
 */
export const describeRejectedRunnerRequest = (httpStatus: number, responseText: string) => {
  let errorDetail = "";
  try {
    const { error = "", message = "" } = JSON.parse(responseText) ?? {};
    errorDetail = String(error || message).slice(0, MAX_REJECTION_DETAIL_LENGTH);
  } catch {
    errorDetail = "";
  }
  const statusLine = `The code runner rejected the request (HTTP ${httpStatus}).`;
  return errorDetail ? `${statusLine} ${errorDetail}` : statusLine;
};
