import { toast } from "sonner";
import { useCFStore } from "src/zustand/useCFStore";
import { adjustCodeForJudge0 } from "src/utils/codeAdjustments";
import { decodeBase64Utf8, encodeBase64Utf8 } from "src/utils/base64";
import { editorNotLoadedMessage, EXECUTE_CODE_LIMIT, isProduction } from "src/data/constants";
import {
  finishUsageRecord,
  resolveRunStatus,
  startUsageRecord,
  USAGE_EVENT_KINDS,
} from "src/utils/services/usageService";
import { getProblemName } from "src/utils/dom/getProblemName";
import { getUserId } from "src/utils/dom/getUserId";
import { getTimeLimit } from "src/utils/dom/getTimeLimit";
import { getProblemUrl } from "src/utils/dom/getProblemUrl";
import { trackFeedbackRun } from "src/utils/services/feedbackService";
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
 * Maximum characters of a rejected request body that the output shows.
 */
const MAX_REJECTION_DETAIL_LENGTH = 300;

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

export const useCodeExecution = (editor: monaco.editor.IStandaloneCodeEditor | null) => {
  const language = useCFStore((state: any) => state.language);
  const testCases = useCFStore((state: any) => state.testCases);
  const setIsRunning = useCFStore((state: any) => state.setIsRunning);
  const setIsFeedbackCardVisible = useCFStore((state: any) => state.setIsFeedbackCardVisible);

  const resetStates = () => {
    setIsRunning(false);
  };

  const setCatchError = (error: any) => {
    if (error?.name === "AbortError") {
      resetStates();
      return;
    }

    if (error?.message?.includes("Insufficie")) {
      reportApiLimitReached();
      testCases.ErrorMessage = "Rate Limit Exceeded";
      testCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Rate Limit Exceeded";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      testCases.ErrorMessage = "Network Error";
      testCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Network error: Please check your internet connection.";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    if (error instanceof TypeError && /failed to fetch/i.test(String(error.message))) {
      testCases.ErrorMessage = "Network Error";
      testCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Network error: Please check your internet connection.";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    if (error?.isAxiosError && !error?.response) {
      testCases.ErrorMessage = "Network Error";
      testCases.testCases.forEach((testCase: any) => {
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
      testCases.ErrorMessage = "Network Error";
      testCases.testCases.forEach((testCase: any) => {
        testCase.Output = "Network error: Please check your internet connection.";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      return;
    }

    testCases.ErrorMessage = "Internal Error";
    testCases.testCases.forEach((testCase: any) => {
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
  const processResults = async (
    tokens: string[],
    isBatch: boolean = false,
    waitMs: number = (language === "kotlin" ? 6000 : EXECUTE_CODE_LIMIT) *
      testCases.testCases.length
  ) => {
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
   * Runs the code on Judge0 and writes the outputs to the test cases. Returns true when Judge0
   * gave a status for every test case, including a compile or runtime error. Returns false for a
   * rate limit, a rejected request, a network error or an abort.
   */
  const executeCodeJudge0 = async (code: string, timeLimit: number): Promise<boolean> => {
    const { testCases: problemTestCases } = testCases;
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
        testCases.ErrorMessage = "Rate Limit Exceeded";
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = "Rate Limit Exceeded";
          testCase.TimeAndMemory = { Time: "0", Memory: "0" };
        });
        return false;
      }

      if (!submitResponse.ok) {
        const rejectionDetail = await describeRejectedRequest(submitResponse);
        testCases.ErrorMessage = "Internal Error";
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = rejectionDetail;
          testCase.TimeAndMemory = { Time: "0", Memory: "0" };
        });
        return false;
      }

      const response = await submitResponse.json();

      if (!response || (!isBatch && !response) || (isBatch && !Array.isArray(response))) {
        const errorDetail = response?.error || "Unknown error";
        testCases.ErrorMessage = `Compilation Error`;
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = errorDetail;
        });
        return false;
      }

      const tokens = isBatch
        ? response.map((submission: any) => submission.token)
        : [response.token];
      const firstPollResults = await processResults(tokens, isBatch);

      if (isBatch && !firstPollResults?.submissions) {
        testCases.ErrorMessage = `Compilation Error`;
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
        outputResults.push(handleExecutionStatus(judgeResult, testCases));
      }

      problemTestCases.forEach((testCase: any, index: number) => {
        testCase.Output = outputResults[index];
        testCase.TimeAndMemory = timeMemoryResults[index];
      });
      return true;
    } catch (error: any) {
      setCatchError(error);
      return false;
    }
  };

  const executeCode = async (code: string, timeLimit: number) => {
    try {
      return await executeCodeJudge0(code, timeLimit);
    } catch (error: any) {
      setCatchError(error);
      return false;
    }
  };

  const runCode = async () => {
    if (!editor) {
      toast(editorNotLoadedMessage);
      return;
    }
    const problemName = await getProblemName();
    const userId = await getUserId();
    const timeLimit = await getTimeLimit();
    const problemUrl = await getProblemUrl();

    if (userId.includes("Unknown")) {
      toast.error("Please login to Codeforces to run code");
      return;
    }
    setIsRunning(true);

    const { testCases: problemTestCases } = testCases;
    testCases.ErrorMessage = "";
    problemTestCases.forEach((testCase: any) => {
      testCase.Output = "";
      testCase.TimeAndMemory = { Time: "0", Memory: "0" };
    });

    const code = editor.getValue();

    if (!code) {
      testCases.ErrorMessage = "No code provided";
      problemTestCases.forEach((testCase: any) => {
        testCase.Output = "No code provided, please write some code to run";
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      setIsRunning(false);
      return;
    }

    // Record the run before Judge0 gets the code, so a closed panel still counts it.
    const runRecord = isProduction
      ? await startUsageRecord(USAGE_EVENT_KINDS.JUDGE0_CODE_RUN, {
          handle: userId,
          language,
          problemUrl,
          problemName,
          code,
        })
      : null;

    const hasJudge0Verdict = await executeCode(code, timeLimit);
    setIsRunning(false);

    // Send the verdict without a wait: the usage API never delays the run.
    const runStatus = resolveRunStatus(testCases);
    if (runRecord) {
      void finishUsageRecord(runRecord, runStatus);
    }

    // Count the run, and show the feedback card when the run is Accepted and the card is due.
    if (isProduction) {
      void trackFeedbackRun({ handle: userId, status: runStatus, hasJudge0Verdict }).then((isCardDue) => {
        if (isCardDue) {
          setIsFeedbackCardVisible(true);
        }
      });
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
 * Builds the output line for a rejected Judge0 request, for example an unknown language
 * id or a gateway page. Reads the body as text because a gateway error is not JSON.
 */
const describeRejectedRequest = async (response: Response) => {
  const responseText = await response.text().catch(() => "");
  const detail = responseText.trim().slice(0, MAX_REJECTION_DETAIL_LENGTH);
  return `The code runner rejected the request (HTTP ${response.status}). ${detail}`.trim();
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
