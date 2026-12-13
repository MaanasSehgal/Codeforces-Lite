import { isFunction } from "src/utils/typeChecks";

/**
 * Options of `safeRun`.
 * - callerFunction: the async work to run.
 * - callerName: the name of the caller, used in the log line.
 * - shouldLogErrors: logs a failure to the console.
 * - errorCallback: runs with the caught error; its result is what `safeRun` returns on a failure.
 * - finallyCallback: runs after the work, on success and on failure.
 */
type SafeRunOptions<CallerResult, ErrorResult> = {
  callerFunction: () => Promise<CallerResult> | CallerResult;
  callerName: string;
  shouldLogErrors?: boolean;
  errorCallback?: (error: unknown) => Promise<ErrorResult> | ErrorResult;
  finallyCallback?: () => Promise<void> | void;
};

/**
 * Runs best-effort work so that a failure never breaks the caller, for example usage tracking
 * that must not stop a run or a submit.
 *
 * @returns The result of `callerFunction` on success. On a failure, the result of
 *   `errorCallback`, or undefined when there is none. Never throws, unless a callback throws.
 */
export const safeRun = async <CallerResult, ErrorResult = undefined>({
  callerFunction,
  callerName,
  shouldLogErrors = false,
  errorCallback,
  finallyCallback,
}: SafeRunOptions<CallerResult, ErrorResult>): Promise<CallerResult | ErrorResult | undefined> => {
  try {
    return await callerFunction();
  } catch (error) {
    if (shouldLogErrors) {
      console.error(`[${callerName}]`, error);
    }
    return isFunction(errorCallback) ? await errorCallback(error) : undefined;
  } finally {
    if (isFunction(finallyCallback)) {
      await finallyCallback();
    }
  }
};
