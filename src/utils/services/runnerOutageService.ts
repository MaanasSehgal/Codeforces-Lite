import {
  readRunnerOutageRecord,
  recordRunnerFailure,
  resolveRunnerDownUntilMs,
  RUNNER_OUTAGE_STORAGE_KEY,
} from "src/utils/runnerOutage";

/**
 * Returns the time in milliseconds when a paused Run is available again, or null when Run is
 * not paused now. Reads the outage record of local storage.
 */
export const readRunnerDownUntilMs = () =>
  resolveRunnerDownUntilMs(
    readRunnerOutageRecord(localStorage.getItem(RUNNER_OUTAGE_STORAGE_KEY)),
    Date.now()
  );

/**
 * Stores one more Judge0 down answer. Returns the time in milliseconds when a paused Run is
 * available again, or null when this answer does not pause Run.
 */
export const saveRunnerFailure = () => {
  // Count this answer on top of the stored record.
  const nowMs = Date.now();
  const storedRecord = readRunnerOutageRecord(localStorage.getItem(RUNNER_OUTAGE_STORAGE_KEY));
  const updatedRecord = recordRunnerFailure(storedRecord, nowMs);
  localStorage.setItem(RUNNER_OUTAGE_STORAGE_KEY, JSON.stringify(updatedRecord));

  return resolveRunnerDownUntilMs(updatedRecord, nowMs);
};

/**
 * Removes the outage record after Judge0 runs code again.
 */
export const clearRunnerFailures = () => {
  localStorage.removeItem(RUNNER_OUTAGE_STORAGE_KEY);
};
