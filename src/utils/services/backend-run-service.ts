/**
 * @fileoverview Runs the sample tests of a problem on the Codeforces Lite backend, which also
 * counts the run. A standby host answers when the first host cannot. It is the only code runner.
 * Example: `const backendRun = await BackendRunService.runSampleTests(runRequest);`
 */

/**
 * Addresses of the runs route, in the order a run tries them: the main host, then the standby.
 */
const RUNS_API_URLS = Object.freeze([
  "https://cflite.maanassehgal.com/api/runs",
  "https://codeforces-lite-backend.vercel.app/api/runs",
] as const);

/**
 * Longest wait in milliseconds for the backend in one run. All hosts share it.
 */
const MAX_BACKEND_RUN_WAIT_MS = 55 * 1000;

/**
 * HTTP statuses of an answer of the runs route after which the run goes to the next host. A failed
 * answer that is not from the route (a gateway page) goes there whatever its status.
 */
const NEXT_HOST_ROUTE_STATUSES: readonly number[] = Object.freeze([404, 502, 503]);

/**
 * Status id of a sample test that the code runner failed to run.
 */
const INTERNAL_ERROR_STATUS_ID = 13;

/**
 * Why no host ran a run, for an answer that brings no message of the runs route. Each gives the
 * verdict of the run and the line that the user reads.
 * - RATE_LIMITED: a gateway got too many requests.
 * - TIMED_OUT: the run used the whole wait.
 * - HOST_DOWN: a gateway answered in place of the runs route.
 * - UNREACHABLE: the connection to every host failed.
 * - TOO_LARGE: a gateway refused the size of the run.
 * - FAILED: a host answered success without the results.
 */
export const BACKEND_RUN_FAILURES = Object.freeze({
  RATE_LIMITED: {
    isRun: false,
    verdict: "Rate Limit Exceeded",
    message: "The code runner is busy. Please try again in a moment.",
  },
  TIMED_OUT: {
    isRun: false,
    verdict: "Execution Timed Out",
    message: "The run took too long. Please try again.",
  },
  HOST_DOWN: {
    isRun: false,
    verdict: "Internal Error",
    message: "The code runner is not available right now. Please try again later.",
  },
  UNREACHABLE: {
    isRun: false,
    verdict: "Network Error",
    message: "Cannot reach the code runner. Check your internet connection and try again.",
  },
  TOO_LARGE: {
    isRun: false,
    verdict: "Internal Error",
    message: "The code or the test cases are too large to run.",
  },
  FAILED: {
    isRun: false,
    verdict: "Internal Error",
    message: "The code runner could not run this code. Please try again later.",
  },
} as const);

/**
 * The failure that each HTTP status of a gateway means. Any other status means HOST_DOWN.
 */
const GATEWAY_STATUS_TO_RUN_FAILURE_MAP: Readonly<Record<number, BackendRunFailure>> =
  Object.freeze({
    413: BACKEND_RUN_FAILURES.TOO_LARGE,
    429: BACKEND_RUN_FAILURES.RATE_LIMITED,
    504: BACKEND_RUN_FAILURES.TIMED_OUT,
  });

/**
 * One run as the runs route takes it.
 * - eventId: the id of the press, the same in every report of the run.
 * - userData, codeInfo: the fields that the usage API takes for the same run.
 * - source: the program to run, as base64 text.
 * - timeLimit: seconds per sample test, or 0 when the problem page shows none.
 * - cases: the input and the expected output of each sample test, as base64 text.
 */
export type BackendRunRequest = {
  eventId: string;
  userData: { handle: string; browser: string; version: string; theme?: string; ui?: string };
  codeInfo: {
    codeLanguage: string;
    problemUrl: string;
    problemName: string;
    codeBytes: number;
  };
  source: string;
  timeLimit: number;
  cases: { stdin: string; expected: string }[];
};

/**
 * The result of one sample test. Text fields are base64, `time` is in seconds and `memory` is
 * in KB. `verdict` is that of this test alone.
 */
export type BackendRunCaseResult = {
  status_id: number;
  stdout: string | null;
  stderr: string | null;
  compile_output: string | null;
  time: string | null;
  memory: number | null;
  verdict?: string;
};

/**
 * A run that no host ran.
 * - verdict: the verdict of the run, as the usage API stores it.
 * - message: the line that each sample test shows: the message of the runs route, or ours when
 *   the route sent none.
 */
export type BackendRunFailure = {
  isRun: false;
  verdict: string;
  message: string;
};

/**
 * What became of a run. A run that a host ran has these fields.
 * - isRecorded: true when the backend counted the run.
 * - verdict: the verdict of the whole run, as the usage API stores it.
 * - note: what the user must know about that verdict. Empty when it needs no note.
 * - results: one result per sample test, in the order of the request.
 */
export type BackendRun =
  | {
      isRun: true;
      isRecorded: boolean;
      verdict: string;
      note: string;
      results: BackendRunCaseResult[];
    }
  | BackendRunFailure;

/**
 * Runs the sample tests of a problem on the Codeforces Lite backend.
 */
class BackendRunService {
  /**
   * Runs every sample test of one run. Waits at most `MAX_BACKEND_RUN_WAIT_MS` over all hosts.
   * A host can count a run whose answer gets lost, so a later report must keep the `eventId`.
   * Never throws.
   *
   * @param {BackendRunRequest} runRequest
   * @returns {Promise<BackendRun>} The results, or why no host ran the code.
   */
  async runSampleTests(runRequest: BackendRunRequest): Promise<BackendRun> {
    // Build the post once, so every host gets the same event id.
    const { cases } = runRequest;
    const requestBody = JSON.stringify(runRequest);

    // One deadline for all hosts: a run that uses the whole wait never reaches the next host.
    const deadlineSignal = AbortSignal.timeout(MAX_BACKEND_RUN_WAIT_MS);

    // Go to the next host when this one is clearly not able to take the run.
    let runFailure: BackendRunFailure = BACKEND_RUN_FAILURES.UNREACHABLE;
    for (const runsApiUrl of RUNS_API_URLS) {
      try {
        const response = await fetch(runsApiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
          signal: deadlineSignal,
        });
        const { backendRun, isNextHostDue } = await this.#readHostAnswer(response, cases.length);
        if (backendRun.isRun) {
          return backendRun;
        }
        // HOST_DOWN says the least of all answers, so it only replaces "cannot reach".
        if (
          backendRun !== BACKEND_RUN_FAILURES.HOST_DOWN ||
          runFailure === BACKEND_RUN_FAILURES.UNREACHABLE
        ) {
          runFailure = backendRun;
        }
        if (!isNextHostDue) {
          break;
        }
      } catch {
        // An unreachable host keeps the failure that an earlier host answered with.
      }
    }
    return deadlineSignal.aborted ? BACKEND_RUN_FAILURES.TIMED_OUT : runFailure;
  }

  /**
   * Returns what a host answer says about the run, and whether the next host must try it. A failed
   * answer is from the runs route when its JSON body has a `message`. A successful answer that
   * lacks the result of a sample test is a failure. Never throws.
   */
  async #readHostAnswer(response: Response, caseCount: number) {
    const { ok, status } = response;
    const hostAnswer = await response.json().catch(() => null);
    const { message, recorded = false, verdict = "", note, results = [] } = hostAnswer ?? {};

    // A gateway answered in place of the route.
    if (!ok && (typeof message !== "string" || !message)) {
      const backendRun: BackendRun =
        GATEWAY_STATUS_TO_RUN_FAILURE_MAP[status] ?? BACKEND_RUN_FAILURES.HOST_DOWN;
      return { backendRun, isNextHostDue: true };
    }

    // The route refused the run, and its message says why.
    if (!ok) {
      const { verdict: routeVerdict } =
        status === 429 ? BACKEND_RUN_FAILURES.RATE_LIMITED : BACKEND_RUN_FAILURES.FAILED;
      const backendRun: BackendRun = { isRun: false, verdict: routeVerdict, message };
      return { backendRun, isNextHostDue: NEXT_HOST_ROUTE_STATUSES.includes(status) };
    }

    const hasEveryResult =
      Array.isArray(results) &&
      results.length === caseCount &&
      results.every(
        (caseResult: BackendRunCaseResult | null) =>
          (caseResult?.status_id ?? INTERNAL_ERROR_STATUS_ID) !== INTERNAL_ERROR_STATUS_ID
      );
    const backendRun: BackendRun = hasEveryResult
      ? { isRun: true, isRecorded: recorded === true, verdict, note: note ?? "", results }
      : BACKEND_RUN_FAILURES.FAILED;
    return { backendRun, isNextHostDue: false };
  }
}

export default new BackendRunService();
