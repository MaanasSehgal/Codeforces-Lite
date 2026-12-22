import { toast } from "sonner";
import { useCFStore } from "src/zustand/useCFStore";
import { adjustCodeForJudge0 } from "src/utils/codeAdjustments";
import { decodeBase64Utf8, encodeBase64Utf8 } from "src/utils/base64";
import {
  editorNotLoadedMessage,
  EXECUTE_CODE_LIMIT,
  isProduction,
  runProblemChangedMessage,
} from "src/data/constants";
import RunSubmitAnalyticsService, {
  USAGE_EVENT_KINDS,
} from "src/utils/services/run-submit-analytics-service";
import { getProblemName } from "src/utils/dom/getProblemName";
import { getUserId } from "src/utils/dom/getUserId";
import { getTimeLimit } from "src/utils/dom/getTimeLimit";
import { getProblemUrl } from "src/utils/dom/getProblemUrl";
import { getActiveTab } from "src/utils/browser/getActiveTab";
import { getSlug } from "src/utils/helper";
import ProblemStorageService from "src/utils/services/problem-storage-service";
import type { TestCaseArray } from "src/types/types";
import FeedbackPromptService from "src/utils/services/feedback-prompt-service";
import {
  describeRejectedRunnerRequest,
  isRunnerDownAnswer,
  RUNNER_DOWN_MESSAGE,
} from "src/utils/runnerOutage";
import RunnerOutageService from "src/utils/services/runner-outage-service";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";

/**
 * Base URL of the Judge0 host that serves the extra languages (C++, Java, Python and PyPy).
 */
const JUDGE0_EXTRA_CE_URL = "https://extra-ce.judge0.com/";

/**
 * Base URL of the Judge0 host that serves the languages the extra-ce host does not list.
 */
const JUDGE0_CE_URL = "https://ce.judge0.com/";

/**
 * Languages whose Judge0 ids exist only on the CE host.
 */
const CE_HOST_LANGUAGES = new Set(["javascript", "kotlin", "go", "rust", "ruby"]);

const languageMap: { [key: string]: number } = {
  java: 4,
  javascript: 63,
  cpp: 2,
  python: 25,
  pypy: 28,
  kotlin: 78,
  go: 106,
  rust: 73,
  ruby: 72,
};

/**
 * Extra polls after the first result read, while Judge0 still reports a queued or running status.
 */
const MAX_RESULT_POLL_RETRIES = 2;

/**
 * Wait in milliseconds before each extra poll.
 */
const RESULT_POLL_RETRY_DELAY_MS = 3000;

/**
 * Output shown when Judge0 still has the code queued or running after the last poll.
 */
const STILL_QUEUED_OUTPUT = "The code runner is busy and did not finish in time. Please run again.";

/**
 * Compiler options per language. C++ builds with GNU C++17 and the ONLINE_JUDGE macro.
 */
const compilerOptionsMap: { [key: string]: string } = {
  cpp: "-std=gnu++17 -D ONLINE_JUDGE",
};

export const executionState = {
  abortController: null as AbortController | null,
  isExecuting: false,
  reset() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.isExecuting = false;
  },
  startNew() {
    this.reset();
    this.abortController = new AbortController();
    this.isExecuting = true;
    return this.abortController;
  },
};

/**
 * Returns the first non-empty error message of a run. A later case never replaces the
 * message of an earlier failing case, so the verdict names the first failure.
 */
export const mergeErrorMessage = (
  currentMessage: string | null | undefined,
  nextMessage: string | null
) => currentMessage || nextMessage;

/**
 * A Judge0 answer that is not a result: the code runner is down, or it rejects the request.
 * `outputLine` is the text each test case shows for a rejection.
 */
class RunnerAnswerError extends Error {
  isRunnerDown: boolean;
  outputLine: string;

  constructor(isRunnerDown: boolean, outputLine: string) {
    super(outputLine);
    this.isRunnerDown = isRunnerDown;
    this.outputLine = outputLine;
  }
}

export const useCodeExecution = (editor: monaco.editor.IStandaloneCodeEditor | null) => {
  const language = useCFStore((state: any) => state.language);
  const setRunningSlug = useCFStore((state: any) => state.setRunningSlug);
  const setTestCases = useCFStore((state: any) => state.setTestCases);
  const setIsFeedbackCardVisible = useCFStore((state: any) => state.setIsFeedbackCardVisible);
  const setRunnerDownUntilMs = useCFStore((state: any) => state.setRunnerDownUntilMs);

  const resetStates = () => {
    setRunningSlug(null);
  };

  /**
   * Hands the test cases of a finished run to the problem the run started on. The result goes
   * to storage, so a reload or a return shows it. The panel shows it at once when that problem
   * is open. The run owns the inputs: editing is off while the run shows.
   */
  const publishRunResult = (runSlug: string | null, runTestCases: TestCaseArray) => {
    // Keep the result for a reload and for a return to the problem.
    ProblemStorageService.saveTestCaseForSlug(runSlug, runTestCases);

    // Show a copy when the problem is open, so later writes of the run stay out of the panel.
    if (useCFStore.getState().currentSlug === runSlug) {
      setTestCases(structuredClone(runTestCases));
    }
  };

  /**
   * Writes a Judge0 answer error into the test cases of the run. A down answer also counts
   * toward the outage that pauses Run.
   */
  const setRunnerAnswerError = (
    { isRunnerDown, outputLine }: RunnerAnswerError,
    runTestCases: TestCaseArray
  ) => {
    // Show one clean line on every test case.
    runTestCases.ErrorMessage = "Internal Error";
    runTestCases.testCases.forEach((testCase: any) => {
      testCase.Output = outputLine;
      testCase.TimeAndMemory = { Time: "0", Memory: "0" };
    });

    // Count the down answer, and pause Run when the outage repeats.
    if (isRunnerDown) {
      setRunnerDownUntilMs(RunnerOutageService.saveRunnerFailure());
    }
  };

  /**
   * Writes the failure of a run into the test cases of that run: a rate limit, a network
   * error or an internal error.
   */
  const setCatchError = (error: any, runTestCases: TestCaseArray) => {
    if (error?.name === "AbortError") {
      resetStates();
      return;
    }

    if (error?.message?.includes("Insufficie")) {
      reportApiLimitReached();
      runTestCases.ErrorMessage = "Rate Limit Exceeded";
      runTestCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Rate Limit Exceeded";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      runTestCases.ErrorMessage = "Network Error";
      runTestCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Network error: Please check your internet connection.";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    if (error instanceof TypeError && /failed to fetch/i.test(String(error.message))) {
      runTestCases.ErrorMessage = "Network Error";
      runTestCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Network error: Please check your internet connection.";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    if (error?.isAxiosError && !error?.response) {
      runTestCases.ErrorMessage = "Network Error";
      runTestCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Network error: Please check your internet connection.";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    const networkErrCodes = [
      "ENOTFOUND",
      "ECONNREFUSED",
      "ECONNABORTED",
      "ETIMEDOUT",
      "EHOSTUNREACH",
      "EAI_AGAIN",
    ];
    if (error?.code && networkErrCodes.includes(String(error.code))) {
      runTestCases.ErrorMessage = "Network Error";
      runTestCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Network error: Please check your internet connection.";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    if (error instanceof RunnerAnswerError) {
      setRunnerAnswerError(error, runTestCases);
      return;
    }

    // An answer that is not JSON comes from the gateway in front of a down Judge0.
    if (error instanceof SyntaxError) {
      setRunnerAnswerError(new RunnerAnswerError(true, RUNNER_DOWN_MESSAGE), runTestCases);
      return;
    }

    runTestCases.ErrorMessage = "Internal Error";
    runTestCases.testCases.forEach((testCase: any) => {
      testCase.Output = "Something went wrong. Please try again later or contact support.";
      testCase.TimeAndMemory = { Time: "0", Memory: "0" };
    });
  };

  const createSubmissionPayload = (code: string, input: string, timeLimit: number) => ({
    language_id: languageMap[language],
    source_code: encodeBase64Utf8(adjustCodeForJudge0({ code, language })),
    stdin: encodeBase64Utf8(input),
    cpu_time_limit: timeLimit,
    compiler_options: compilerOptionsMap[language] || null,
  });

  /**
   * Waits `waitMs`, then fetches the Judge0 results of `tokens`. A batch returns every
   * submission in one response.
   */
  const processResults = async (tokens: string[], isBatch: boolean, waitMs: number) => {
    const endpoint = isBatch
      ? `submissions/batch?base64_encoded=true&tokens=${tokens.join(",")}`
      : `submissions/${tokens[0]}?base64_encoded=true&fields=stdout,stderr,status,compile_output,status_id,time,memory`;

    const controller = executionState.startNew();
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(resolve, waitMs);
      controller.signal.addEventListener("abort", () => {
        clearTimeout(timeout);
        reject(new DOMException("Aborted", "AbortError"));
      });
    });

    const resultsResponse = await makeJudge0Request(endpoint, { method: "GET" });
    if (!resultsResponse.ok) {
      throw await readRunnerAnswerError(resultsResponse);
    }
    return resultsResponse.json();
  };

  const makeJudge0Request = async (endpoint: string, options: any) => {
    const controller = executionState.startNew();
    const judge0Url = CE_HOST_LANGUAGES.has(language) ? JUDGE0_CE_URL : JUDGE0_EXTRA_CE_URL;
    return fetch(`${judge0Url}${endpoint}`, {
      ...options,
      headers: {
        ...options.headers,
      },
      signal: controller.signal,
    });
  };

  /**
   * Runs the code on Judge0 and writes the outputs to the test cases of the run. Returns true when
   * Judge0 gave a status for every test case, including a compile or runtime error. Returns false
   * for a rate limit, a rejected request, a network error or an abort.
   */
  const executeCodeJudge0 = async (
    code: string,
    timeLimit: number,
    runTestCases: TestCaseArray
  ): Promise<boolean> => {
    const { testCases: problemTestCases } = runTestCases;
    const submissions = problemTestCases.map((testCase: any) =>
      createSubmissionPayload(code, testCase.Input, timeLimit)
    );
    const isBatch = submissions.length > 1;
    try {
      const submitResponse = await makeJudge0Request(
        `submissions${isBatch ? "/batch" : ""}?base64_encoded=true`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(isBatch ? { submissions } : submissions[0]),
        }
      );

      if (submitResponse.status === 429) {
        reportApiLimitReached();
        runTestCases.ErrorMessage = "Rate Limit Exceeded";
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = "Rate Limit Exceeded";
          testCase.TimeAndMemory = { Time: "0", Memory: "0" };
        });
        return false;
      }

      if (!submitResponse.ok) {
        setRunnerAnswerError(await readRunnerAnswerError(submitResponse), runTestCases);
        return false;
      }

      const response = await submitResponse.json();

      if (!response || (!isBatch && !response) || (isBatch && !Array.isArray(response))) {
        const errorDetail = response?.error || "Unknown error";
        runTestCases.ErrorMessage = `Compilation Error`;
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = errorDetail;
        });
        return false;
      }

      const tokens = isBatch
        ? response.map((submission: any) => submission.token)
        : [response.token];
      const firstPollWaitMs =
        (language === "kotlin" ? 6000 : EXECUTE_CODE_LIMIT) * problemTestCases.length;
      const firstPollResults = await processResults(tokens, isBatch, firstPollWaitMs);

      if (isBatch && !firstPollResults?.submissions) {
        runTestCases.ErrorMessage = `Compilation Error`;
        const errorDetail = decodeBase64Utf8(firstPollResults?.error) || "Compilation Error";
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = errorDetail;
        });
        return false;
      }

      const outputResults: string[] = [];
      const timeMemoryResults: { Time: string; Memory: string }[] = [];

      let finalResults = firstPollResults;
      for (
        let retry = 0;
        retry < MAX_RESULT_POLL_RETRIES && hasUnfinishedResult(finalResults, isBatch);
        retry++
      ) {
        finalResults = await processResults(tokens, isBatch, RESULT_POLL_RETRY_DELAY_MS);
      }

      const resultList = isBatch ? finalResults.submissions : [finalResults];
      for (const judgeResult of resultList) {
        timeMemoryResults.push(getTimeAndMemory(judgeResult));
        outputResults.push(handleExecutionStatus(judgeResult, runTestCases));
      }

      problemTestCases.forEach((testCase: any, index: number) => {
        testCase.Output = outputResults[index];
        testCase.TimeAndMemory = timeMemoryResults[index];
      });
      return true;
    } catch (error: any) {
      setCatchError(error, runTestCases);
      return false;
    }
  };

  /**
   * Runs the code on Judge0 and writes every verdict into the test cases of the run.
   * A failure becomes the error message of the run.
   */
  const executeCode = async (code: string, timeLimit: number, runTestCases: TestCaseArray) => {
    try {
      // A verdict from Judge0 ends any outage.
      const hasVerdict = await executeCodeJudge0(code, timeLimit, runTestCases);
      if (hasVerdict) {
        RunnerOutageService.clearRunnerFailures();
        setRunnerDownUntilMs(null);
      }
      return hasVerdict;
    } catch (error: any) {
      setCatchError(error, runTestCases);
      return false;
    }
  };

  /**
   * Runs the editor code on the samples of the open problem.
   * The code, the samples and the problem page are fixed when Run is pressed, so a tab switch
   * during the run cannot mix two problems. One run is in flight at a time.
   */
  const runCode = async () => {
    if (!editor) {
      toast(editorNotLoadedMessage);
      return;
    }

    // Take the run lock before the first await, so a second press cannot start a second run.
    const {
      currentSlug: runSlug,
      runningSlug,
      testCases: shownTestCases,
      runnerDownUntilMs,
    } = useCFStore.getState();
    if (runningSlug !== null) {
      return;
    }

    // A paused Run, also from the keyboard shortcut, tells the user Judge0 is down.
    if (runnerDownUntilMs !== null && runnerDownUntilMs > Date.now()) {
      toast.error(RUNNER_DOWN_MESSAGE);
      return;
    }
    setRunningSlug(runSlug);

    try {
      // Copy the code and the cases now, because a tab switch during an await replaces both.
      const code = editor.getValue();
      const runTestCases: TestCaseArray = structuredClone(shownTestCases);

      // Pin the run to the tab of its problem, or stop when the user already left it.
      const runTab = await getActiveTab();
      if (!runTab?.id || getSlug(runTab.url ?? "") !== runSlug) {
        toast.error(runProblemChangedMessage);
        return;
      }
      const { id: runTabId } = runTab;

      // Read the problem page of the run, and stop when the tab left the problem or closed.
      const pageDetails = await Promise.all([
        getProblemName(runTabId),
        getUserId(runTabId),
        getTimeLimit(runTabId),
        getProblemUrl(runTabId),
      ]).catch(() => null);
      if (!pageDetails || getSlug(pageDetails[3]) !== runSlug) {
        toast.error(runProblemChangedMessage);
        return;
      }
      const [problemName, userId, timeLimit, problemUrl] = pageDetails;

      // Only a logged-in user can run code.
      if (userId.includes("Unknown")) {
        toast.error("Please login to Codeforces to run code");
        return;
      }

      // Clear the previous verdicts, so a return to the problem mid-run shows none of them.
      const { testCases: problemTestCases } = runTestCases;
      runTestCases.ErrorMessage = "";
      problemTestCases.forEach((testCase: any) => {
        testCase.Output = "";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      publishRunResult(runSlug, runTestCases);

      // An empty editor ends the run with a message and no Judge0 call.
      if (!code) {
        runTestCases.ErrorMessage = "No code provided";
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = "No code provided, please write some code to run";
          testCase.TimeAndMemory = { Time: "0", Memory: "0" };
        });
        publishRunResult(runSlug, runTestCases);
        return;
      }

      // Record the run before Judge0 gets the code, so a closed panel still counts it.
      const runRecord = isProduction
        ? await RunSubmitAnalyticsService.startUsageRecord(USAGE_EVENT_KINDS.JUDGE0_CODE_RUN, {
            handle: userId,
            language,
            problemUrl,
            problemName,
            code,
          })
        : null;

      // Run on Judge0, then hand the result to the problem the run started on.
      const hasJudge0Verdict = await executeCode(code, timeLimit, runTestCases);
      publishRunResult(runSlug, runTestCases);

      // Send the verdict without a wait: the usage API never delays the run.
      const runStatus = RunSubmitAnalyticsService.resolveRunStatus(runTestCases);
      if (runRecord) {
        void RunSubmitAnalyticsService.finishUsageRecord(runRecord, runStatus);
      }

      // Count the run, and show the feedback card when the run is Accepted and the card is due.
      if (isProduction) {
        void FeedbackPromptService.trackFeedbackRun({
          handle: userId,
          status: runStatus,
          hasJudge0Verdict,
        }).then((isCardDue) => {
          if (isCardDue) {
            setIsFeedbackCardVisible(true);
          }
        });
      }
    } finally {
      setRunningSlug(null);
    }
  };

  return {
    runCode,
  };
};

/**
 * Builds the output line for a Judge0 runtime error that ends in a signal or an unknown
 * cause. Includes the program's stderr when it wrote any.
 */
const describeRuntimeError = (judgeResult: any, cause: string) => {
  const stderr = decodeBase64Utf8(judgeResult.stderr).trim();
  return stderr ? `Runtime Error (${cause}): ${stderr}` : `Runtime Error (${cause})`;
};

/**
 * Maps a Judge0 judgeResult to its output text and records its error message on the test case set.
 * The status ids follow the Judge0 status list (GET /statuses).
 */
const handleExecutionStatus = (judgeResult: any, testCaseSet: any) => {
  const statusHandlers: any = {
    1: { message: "Execution Timed Out", getOutput: () => STILL_QUEUED_OUTPUT },
    2: { message: "Execution Timed Out", getOutput: () => STILL_QUEUED_OUTPUT },
    3: {
      message: null,
      getOutput: () =>
        decodeBase64Utf8(judgeResult.stdout) ||
        "No output, please check your code and print something",
    },
    4: {
      message: "Wrong Answer",
      getOutput: () =>
        decodeBase64Utf8(judgeResult.stdout) ||
        "No output, please check your code and print something",
    },
    5: { message: "Time Limit Exceeded", getOutput: () => "Time Limit Exceeded" },
    6: {
      message: "Compilation Error",
      getOutput: () =>
        `Compilation Error: ${decodeBase64Utf8(judgeResult.compile_output).trim() || "Compilation Error"}`,
    },
    7: { message: "Runtime Error", getOutput: () => describeRuntimeError(judgeResult, "SIGSEGV") },
    8: { message: "Runtime Error", getOutput: () => describeRuntimeError(judgeResult, "SIGXFSZ") },
    9: { message: "Runtime Error", getOutput: () => describeRuntimeError(judgeResult, "SIGFPE") },
    10: {
      message: "Runtime Error",
      getOutput: () =>
        `Runtime Error: ${decodeBase64Utf8(judgeResult.stderr).trim() || "Runtime Error"}`,
    },
    11: {
      message: "Runtime Error",
      getOutput: () => decodeBase64Utf8(judgeResult.stderr).trim() || "Runtime Error",
    },
    12: { message: "Runtime Error", getOutput: () => describeRuntimeError(judgeResult, "Other") },
    13: {
      message: "Internal Error",
      getOutput: () => "The code runner reported an internal error. Please try again later.",
    },
    14: {
      message: "Runtime Error",
      getOutput: () => "Exec Format Error: the code runner could not start the compiled program.",
    },
  };

  const handler = statusHandlers[judgeResult?.status_id ?? judgeResult?.status?.id] || {
    message: "Runtime Error",
    getOutput: () => decodeBase64Utf8(judgeResult.stderr).trim() || "Something went wrong",
  };
  testCaseSet.ErrorMessage = mergeErrorMessage(testCaseSet.ErrorMessage, handler.message);
  return handler.getOutput();
};

/**
 * Returns the run time in seconds and the memory in MB of an accepted Judge0 result.
 * Both are "0" for any other status.
 */
const getTimeAndMemory = (judgeResult: any) => {
  const { status_id: statusId, time, memory } = judgeResult;
  if (statusId === 3) {
    return {
      Time: time || "0",
      Memory: (memory / 1024).toFixed(2) || "0",
    };
  }
  return { Time: "0", Memory: "0" };
};

/**
 * Returns true while any Judge0 result is still queued or processing (status ids 1 and 2).
 * A result without a status counts as finished.
 */
const hasUnfinishedResult = (judgeResults: any, isBatch: boolean) => {
  const resultList = isBatch ? (judgeResults?.submissions ?? []) : [judgeResults];
  return resultList.some(
    (judgeResult: any) => (judgeResult?.status_id ?? judgeResult?.status?.id ?? 3) <= 2
  );
};

/**
 * Tells the user that the daily run limit is reached. A toast, not a popup: the user does
 * not need to dismiss it before they continue.
 */
const reportApiLimitReached = () => {
  toast.error(
    "Daily code execution limit reached. This resets tomorrow; custom API keys or paid plans aren't supported yet.",
    { duration: 8000 }
  );
};

/**
 * Reads a Judge0 answer that is not OK into a `RunnerAnswerError`.
 */
const readRunnerAnswerError = async (response: Response) => {
  const { status } = response;
  const responseText = await response.text().catch(() => "");
  const isRunnerDown = isRunnerDownAnswer(status, responseText);
  return new RunnerAnswerError(
    isRunnerDown,
    isRunnerDown ? RUNNER_DOWN_MESSAGE : describeRejectedRunnerRequest(status, responseText)
  );
};
