import { toast } from "sonner";
import { useCFStore } from "src/zustand/useCFStore";
import { decodeBase64Utf8, encodeBase64Utf8 } from "src/utils/base64";
import {
  editorNotLoadedMessage,
  isProduction,
  noTestCaseToRunMessage,
  runProblemChangedMessage,
  UNKNOWN_PAGE_READER_VALUE,
} from "src/data/constants";
import RunSubmitAnalyticsService, {
  USAGE_EVENT_KINDS,
  USAGE_EVENT_STATUSES,
  type UsageOutboxRecordInput,
} from "src/utils/services/run-submit-analytics-service";
import BackendRunService, { type BackendRunFailure } from "src/utils/services/backend-run-service";
import { getProblemName } from "src/utils/dom/getProblemName";
import { getUserId } from "src/utils/dom/getUserId";
import { getTimeLimit } from "src/utils/dom/getTimeLimit";
import { getProblemUrl } from "src/utils/dom/getProblemUrl";
import { getActiveTab } from "src/utils/browser/getActiveTab";
import { getSlug } from "src/utils/helper";
import ProblemStorageService from "src/utils/services/problem-storage-service";
import type { TestCaseArray } from "src/types/types";
import FeedbackPromptService from "src/utils/services/feedback-prompt-service";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";

/**
 * Output shown when the code runner still has the code queued or running.
 */
const STILL_QUEUED_OUTPUT = "The code runner is busy and did not finish in time. Please run again.";

/**
 * Output shown when the text of a result is not valid base64.
 */
const UNREADABLE_OUTPUT = "The result of this test could not be read. Please run again.";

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
  const setRunningSlug = useCFStore((state: any) => state.setRunningSlug);
  const setTestCases = useCFStore((state: any) => state.setTestCases);
  const setIsFeedbackCardVisible = useCFStore((state: any) => state.setIsFeedbackCardVisible);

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
   * Writes why no code runner ran the code into every test case of the run.
   */
  const writeRunFailure = (
    { verdict, message }: BackendRunFailure,
    runTestCases: TestCaseArray
  ) => {
    runTestCases.ErrorMessage = verdict;
    runTestCases.testCases.forEach((testCase: any) => {
      testCase.Output = message;
      testCase.TimeAndMemory = { Time: "0", Memory: "0" };
    });
  };

  /**
   * Runs the code on the Codeforces Lite backend and writes every verdict into the test cases of
   * the run. When no host runs the code, each test case shows why.
   *
   * @param {UsageOutboxRecordInput} runInput - The run of this press, with its `eventId`.
   * @param {number} timeLimit - Seconds, or 0 when the page shows none.
   * @param {TestCaseArray} runTestCases
   */
  const executeCode = async (
    runInput: UsageOutboxRecordInput & { eventId: string },
    timeLimit: number,
    runTestCases: TestCaseArray
  ) => {
    // Run the program on every sample test.
    const { code } = runInput;
    const { testCases: sampleCases } = runTestCases;
    const backendRun = await BackendRunService.runSampleTests({
      ...RunSubmitAnalyticsService.buildRunDetails(runInput),
      source: encodeBase64Utf8(code),
      timeLimit,
      cases: sampleCases.map(({ Input, ExpectedOutput }) => ({
        stdin: encodeBase64Utf8(Input),
        expected: encodeBase64Utf8(ExpectedOutput),
      })),
    });

    // Show why the code did not run.
    if (!backendRun.isRun) {
      writeRunFailure(backendRun, runTestCases);
      return backendRun;
    }

    // Show one result per test case, in the same order.
    const { results, note } = backendRun;
    runTestCases.VerdictNote = note;
    sampleCases.forEach((testCase: any, index: number) => {
      const runResult = results[index];
      const { verdict: caseVerdict } = runResult;
      testCase.TimeAndMemory = getTimeAndMemory(runResult);

      // A result that cannot be decoded fails its own case only.
      try {
        testCase.Output = handleExecutionStatus(runResult, runTestCases);
        if (caseVerdict) {
          testCase.IsPassed = caseVerdict === USAGE_EVENT_STATUSES.ACCEPTED;
        }
      } catch {
        testCase.Output = UNREADABLE_OUTPUT;
        runTestCases.ErrorMessage ||= "Internal Error";
      }
    });
    return backendRun;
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

    // Stop a run with no test case before it takes the run lock.
    const { testCases: { testCases: casesToRun = [] } = {} } = useCFStore.getState();
    if (casesToRun.length === 0) {
      // The same id keeps repeated presses from stacking toasts.
      toast.error(noTestCaseToRunMessage, { id: "run-without-test-cases" });
      return;
    }

    // Take the run lock before the first await, so a second press cannot start a second run.
    const { currentSlug: runSlug, runningSlug, testCases: shownTestCases } = useCFStore.getState();
    if (runningSlug !== null) {
      return;
    }
    setRunningSlug(runSlug);

    try {
      // One id per press, so the backend counts this run once however many reports reach it.
      const eventId = RunSubmitAnalyticsService.createEventId();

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
      if (userId === UNKNOWN_PAGE_READER_VALUE) {
        toast.error("Please login to Codeforces to run code");
        return;
      }

      // Clear the previous verdicts, so a return to the problem mid-run shows none of them.
      const { testCases: problemTestCases } = runTestCases;
      runTestCases.ErrorMessage = "";
      runTestCases.VerdictNote = "";
      problemTestCases.forEach((testCase: any) => {
        testCase.Output = "";
        testCase.IsPassed = undefined;
        testCase.TimeAndMemory = { Time: "0", Memory: "0" };
      });
      publishRunResult(runSlug, runTestCases);

      // An empty editor ends the run with a message and no runner call.
      if (!code) {
        runTestCases.ErrorMessage = "No code provided";
        problemTestCases.forEach((testCase: any) => {
          testCase.Output = "No code provided, please write some code to run";
          testCase.TimeAndMemory = { Time: "0", Memory: "0" };
        });
        publishRunResult(runSlug, runTestCases);
        return;
      }

      // Record the run before the code leaves the panel, so a closed panel still counts it.
      const runInput = { eventId, handle: userId, language, problemUrl, problemName, code };
      const runRecord = isProduction
        ? await RunSubmitAnalyticsService.startUsageRecord(USAGE_EVENT_KINDS.CODE_RUN, runInput)
        : null;

      // Run the code, then hand the result to the problem the run started on.
      const backendRun = await executeCode(runInput, timeLimit, runTestCases);
      publishRunResult(runSlug, runTestCases);

      // Report a run that the backend did not count, without a wait: it never delays the run.
      const { isRun: hasRunnerVerdict, verdict } = backendRun;
      const runStatus = verdict || RunSubmitAnalyticsService.resolveRunStatus(runTestCases);
      if (runRecord && hasRunnerVerdict && backendRun.isRecorded) {
        void RunSubmitAnalyticsService.discardUsageRecord(runRecord);
      } else if (runRecord) {
        void RunSubmitAnalyticsService.finishUsageRecord(runRecord, runStatus);
      }

      // Count the run, and show the feedback card when the run is Accepted and the card is due.
      if (isProduction) {
        void FeedbackPromptService.trackFeedbackRun({
          handle: userId,
          status: runStatus,
          hasRunnerVerdict,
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
 * Builds the output line for a runtime error that ends in a signal or an unknown
 * cause. Includes the program's stderr when it wrote any.
 */
const describeRuntimeError = (runResult: any, cause: string) => {
  const stderr = decodeBase64Utf8(runResult.stderr).trim();
  return stderr ? `Runtime Error (${cause}): ${stderr}` : `Runtime Error (${cause})`;
};

/**
 * Maps the result of one sample test to its output text and records its error message on the
 * test case set. Status ids: 1 and 2 queued or running, 3 accepted, 4 wrong answer, 5 time limit,
 * 6 compile error, 7 to 12 and 14 runtime error, 13 internal error.
 */
const handleExecutionStatus = (runResult: any, testCaseSet: any) => {
  const statusHandlers: any = {
    1: { message: "Execution Timed Out", getOutput: () => STILL_QUEUED_OUTPUT },
    2: { message: "Execution Timed Out", getOutput: () => STILL_QUEUED_OUTPUT },
    3: {
      message: null,
      getOutput: () =>
        decodeBase64Utf8(runResult.stdout) ||
        "No output, please check your code and print something",
    },
    4: {
      message: "Wrong Answer",
      getOutput: () =>
        decodeBase64Utf8(runResult.stdout) ||
        "No output, please check your code and print something",
    },
    5: { message: "Time Limit Exceeded", getOutput: () => "Time Limit Exceeded" },
    6: {
      message: "Compilation Error",
      getOutput: () =>
        `Compilation Error: ${decodeBase64Utf8(runResult.compile_output).trim() || "Compilation Error"}`,
    },
    7: { message: "Runtime Error", getOutput: () => describeRuntimeError(runResult, "SIGSEGV") },
    8: { message: "Runtime Error", getOutput: () => describeRuntimeError(runResult, "SIGXFSZ") },
    9: { message: "Runtime Error", getOutput: () => describeRuntimeError(runResult, "SIGFPE") },
    10: {
      message: "Runtime Error",
      getOutput: () =>
        `Runtime Error: ${decodeBase64Utf8(runResult.stderr).trim() || "Runtime Error"}`,
    },
    11: {
      message: "Runtime Error",
      getOutput: () => decodeBase64Utf8(runResult.stderr).trim() || "Runtime Error",
    },
    12: { message: "Runtime Error", getOutput: () => describeRuntimeError(runResult, "Other") },
    13: {
      message: "Internal Error",
      getOutput: () => "The code runner reported an internal error. Please try again later.",
    },
    14: {
      message: "Runtime Error",
      getOutput: () => "Exec Format Error: the code runner could not start the compiled program.",
    },
  };

  const handler = statusHandlers[runResult?.status_id ?? runResult?.status?.id] || {
    message: "Runtime Error",
    getOutput: () => decodeBase64Utf8(runResult.stderr).trim() || "Something went wrong",
  };
  testCaseSet.ErrorMessage = mergeErrorMessage(testCaseSet.ErrorMessage, handler.message);
  return handler.getOutput();
};

/**
 * Returns the run time in seconds and the memory in MB of an accepted result.
 * Both are "0" for any other status.
 */
const getTimeAndMemory = (runResult: any) => {
  const { status_id: statusId, time, memory } = runResult;
  if (statusId === 3) {
    return {
      Time: time || "0",
      Memory: (memory / 1024).toFixed(2) || "0",
    };
  }
  return { Time: "0", Memory: "0" };
};
