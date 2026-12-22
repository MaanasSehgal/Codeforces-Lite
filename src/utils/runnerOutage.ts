/**
 * Rules for a Judge0 outage: which answers mean the code runner is down, and what the user reads.
 * This module has no imports, so `node --test` loads it.
 */

/**
 * Maximum characters of a JSON error message that a rejected request shows.
 */
const MAX_REJECTION_DETAIL_LENGTH = 200;

/**
 * Output shown on each test case when Judge0 is down.
 */
export const RUNNER_DOWN_MESSAGE =
  "The code runner is down. We're aware and working on a fix so it will be back soon.";

/**
 * Heading shown above the output of a run that ends in an internal error. The stored verdict
 * stays "Internal Error", so analytics and alerts keep their value.
 */
export const RUNNER_ERROR_HEADING = "Run Failed";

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
