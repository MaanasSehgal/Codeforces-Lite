/**
 * Answers of the Codeforces Custom Invocation endpoint (`/data/customtest`), read into the
 * verdict shape of the test case panel. This module has no imports, so `node --test` loads it.
 */

/**
 * Output shown when an accepted program prints nothing.
 */
const EMPTY_OUTPUT_MESSAGE = "No output, please check your code and print something";

/**
 * Run verdicts that a Codeforces invocation can give a test case.
 * - COMPILATION_ERROR: the code does not compile.
 * - RUNTIME_ERROR: the program exits with a nonzero code or crashes.
 * - TIME_LIMIT_EXCEEDED: the program runs longer than the problem time limit.
 * - MEMORY_LIMIT_EXCEEDED: the program uses more memory than Codeforces allows.
 */
export const CODEFORCES_RUN_VERDICTS = Object.freeze({
  COMPILATION_ERROR: "Compilation Error",
  RUNTIME_ERROR: "Runtime Error",
  TIME_LIMIT_EXCEEDED: "Time Limit Exceeded",
  MEMORY_LIMIT_EXCEEDED: "Memory Limit Exceeded",
} as const);

/**
 * One finished invocation: the `verdict`, `output` and `stat` fields of a `getVerdict` answer.
 * `stat` reads like "Used: 15 ms, 3400 KB" and can carry "exit code is 1".
 */
export type CodeforcesInvocationReport = {
  verdict: string;
  output: string;
  stat: string;
};

/**
 * The verdict of one test case. `TimeAndMemory` holds milliseconds and kilobytes, the units
 * the test case panel shows. `errorMessage` is null when the program ran without an error.
 */
export type CodeforcesTestCaseVerdict = {
  output: string;
  errorMessage: string | null;
  TimeAndMemory: { Time: string; Memory: string };
};

/**
 * Returns the id of a started invocation from a `submitSourceCode` answer.
 * Returns null when Codeforces refuses the code, for example without a login.
 *
 * @param {unknown} startAnswer - The parsed JSON answer, or null when it was not JSON.
 */
export const readInvocationId = (startAnswer: unknown): number | null => {
  const { customTestSubmitId } = (startAnswer ?? {}) as { customTestSubmitId?: unknown };
  const invocationId = Number(customTestSubmitId);
  return Number.isSafeInteger(invocationId) && invocationId > 0 ? invocationId : null;
};

/**
 * Returns the report of an invocation from a `getVerdict` answer.
 * Returns null while Codeforces still compiles or runs the code.
 *
 * @param {unknown} verdictAnswer - The parsed JSON answer, or null when it was not JSON.
 */
export const readInvocationReport = (verdictAnswer: unknown): CodeforcesInvocationReport | null => {
  const { verdict = null, output = null, stat = "" } = (verdictAnswer ?? {}) as {
    verdict?: unknown;
    output?: unknown;
    stat?: unknown;
  };
  if (verdict === null || output === null) {
    return null;
  }
  return {
    verdict: String(verdict),
    output: typeof output === "string" ? output : "",
    stat: typeof stat === "string" ? stat : "",
  };
};

/**
 * Reads the run time, the memory and the exit code from the `stat` text of an invocation.
 * A value that the text does not show is 0, or null for the exit code.
 */
export const parseInvocationStat = (stat: string) => {
  const timeMatch = stat.match(/(\d+)\s*ms/i);
  const kilobyteMatch = stat.match(/(\d+)\s*KB/i);
  const megabyteMatch = stat.match(/(\d+(?:\.\d+)?)\s*MB/i);
  const exitCodeMatch = stat.match(/exit code (?:is |was )?(-?\d+)/i);

  // Memory comes in kilobytes, or in megabytes for a large program.
  let memoryKb = 0;
  if (kilobyteMatch) {
    memoryKb = Number(kilobyteMatch[1]);
  } else if (megabyteMatch) {
    memoryKb = Math.round(Number(megabyteMatch[1]) * 1024);
  }

  return {
    timeMs: timeMatch ? Number(timeMatch[1]) : 0,
    memoryKb,
    exitCode: exitCodeMatch ? Number(exitCodeMatch[1]) : null,
  };
};

/**
 * Returns the test case verdict of a finished invocation.
 * The problem time limit decides Time Limit Exceeded, because Custom Invocation runs with a
 * longer limit than the problem. A compile error wins over every other verdict.
 *
 * @param {CodeforcesInvocationReport} report
 * @param {number} timeLimitSeconds - The problem time limit. 0 when the page shows none.
 */
export const buildCodeforcesTestCaseVerdict = (
  { verdict, output, stat }: CodeforcesInvocationReport,
  timeLimitSeconds: number
): CodeforcesTestCaseVerdict => {
  const { timeMs, memoryKb, exitCode } = parseInvocationStat(stat);
  const TimeAndMemory = { Time: String(timeMs), Memory: String(memoryKb) };
  const verdictText = `${verdict}\n${stat}`.replace(/_/g, " ");
  const isOkVerdict = /^\s*ok\s*$/i.test(verdict);
  const trimmedOutput = output.trim();

  // A compile error shows the compiler message.
  const isCompileError =
    /compil/i.test(verdictText) ||
    (!isOkVerdict && /compilation error|can't compile/i.test(trimmedOutput.slice(0, 200)));
  if (isCompileError) {
    return {
      output: `Compilation Error: ${trimmedOutput || "Compilation Error"}`,
      errorMessage: CODEFORCES_RUN_VERDICTS.COMPILATION_ERROR,
      TimeAndMemory,
    };
  }

  // A program over the problem time limit gets Time Limit Exceeded.
  const isOverTimeLimit = timeLimitSeconds > 0 && timeMs > timeLimitSeconds * 1000;
  if (/time limit|idleness/i.test(verdictText) || isOverTimeLimit) {
    return {
      output: CODEFORCES_RUN_VERDICTS.TIME_LIMIT_EXCEEDED,
      errorMessage: CODEFORCES_RUN_VERDICTS.TIME_LIMIT_EXCEEDED,
      TimeAndMemory,
    };
  }

  // A program over the memory limit gets Memory Limit Exceeded.
  if (/memory limit/i.test(verdictText)) {
    return {
      output: CODEFORCES_RUN_VERDICTS.MEMORY_LIMIT_EXCEEDED,
      errorMessage: CODEFORCES_RUN_VERDICTS.MEMORY_LIMIT_EXCEEDED,
      TimeAndMemory,
    };
  }

  // A crash or a nonzero exit code shows the exit code and what the program printed.
  const hasNonzeroExit = exitCode !== null && exitCode !== 0;
  if (/runtime error|crash/i.test(verdictText) || hasNonzeroExit) {
    const exitCodeText = hasNonzeroExit ? ` (exit code ${exitCode})` : "";
    return {
      output: `Runtime Error${exitCodeText}${trimmedOutput ? `: ${trimmedOutput}` : ""}`,
      errorMessage: CODEFORCES_RUN_VERDICTS.RUNTIME_ERROR,
      TimeAndMemory,
    };
  }

  return { output: output || EMPTY_OUTPUT_MESSAGE, errorMessage: null, TimeAndMemory };
};
