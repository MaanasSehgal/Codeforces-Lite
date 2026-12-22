/**
 * @fileoverview Judge0 outage record: keeps the count of Judge0 down answers in local storage
 * and says when a paused Run is available again.
 * The rules live in `src/utils/runnerOutage.ts`.
 */
import {
  readRunnerOutageRecord,
  recordRunnerFailure,
  resolveRunnerDownUntilMs,
  RUNNER_OUTAGE_STORAGE_KEY,
} from "src/utils/runnerOutage";

class RunnerOutageService {
  /**
   * Returns the time in milliseconds when a paused Run is available again, or null when Run is
   * not paused now. Reads the outage record of local storage.
   */
  readRunnerDownUntilMs() {
    return resolveRunnerDownUntilMs(this.#readStoredRecord(), Date.now());
  }

  /**
   * Stores one more Judge0 down answer. Returns the time in milliseconds when a paused Run is
   * available again, or null when this answer does not pause Run.
   */
  saveRunnerFailure() {
    // Count this answer on top of the stored record.
    const nowMs = Date.now();
    const updatedRecord = recordRunnerFailure(this.#readStoredRecord(), nowMs);
    localStorage.setItem(RUNNER_OUTAGE_STORAGE_KEY, JSON.stringify(updatedRecord));

    return resolveRunnerDownUntilMs(updatedRecord, nowMs);
  }

  /**
   * Removes the outage record after Judge0 runs code again.
   */
  clearRunnerFailures() {
    localStorage.removeItem(RUNNER_OUTAGE_STORAGE_KEY);
  }

  /**
   * Reads the outage record of local storage.
   */
  #readStoredRecord() {
    return readRunnerOutageRecord(localStorage.getItem(RUNNER_OUTAGE_STORAGE_KEY));
  }
}

export default new RunnerOutageService();
