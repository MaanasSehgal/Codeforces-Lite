import { browserAPI } from "src/utils/browser/browserDetect";
import { findLanguageIdInTab } from "src/utils/languages";
import {
  buildCodeforcesTestCaseVerdict,
  CODEFORCES_RUN_VERDICTS,
  readInvocationId,
  readInvocationReport,
  type CodeforcesInvocationReport,
  type CodeforcesTestCaseVerdict,
} from "src/utils/codeforcesInvocation";

/**
 * Wait in milliseconds between two verdict reads of one invocation.
 */
const INVOCATION_POLL_DELAY_MS = 1000;

/**
 * Verdict reads of one invocation before the run gives up on Codeforces.
 */
const MAX_INVOCATION_POLLS = 30;

/**
 * The details of one run on Codeforces.
 * - tabId: the Codeforces tab of the problem. The requests carry its login.
 * - language: the editor language, such as `cpp`.
 * - code: the source code.
 * - inputs: the input of each test case, in test case order.
 * - timeLimitSeconds: the problem time limit. 0 when the page shows none.
 */
type CodeforcesRunRequest = {
  tabId: number;
  language: string;
  code: string;
  inputs: string[];
  timeLimitSeconds: number;
};

/**
 * Runs the code on every test case input through Codeforces Custom Invocation, with the login
 * of the problem tab. Test cases run one after another.
 * Resolves to one verdict per input, or to null when Codeforces cannot run the code: no login,
 * no language match, a refused or failed request, or no verdict in time.
 *
 * @param {CodeforcesRunRequest} runRequest
 */
export const runOnCodeforces = async ({
  tabId,
  language,
  code,
  inputs,
  timeLimitSeconds,
}: CodeforcesRunRequest): Promise<CodeforcesTestCaseVerdict[] | null> => {
  // Find the Codeforces id of the editor language.
  const programTypeId = await findLanguageIdInTab(tabId, language);
  if (!programTypeId) {
    return null;
  }

  // Run each input, stop at the first input that Codeforces cannot run, and give a compile
  // error to every test case after the first one.
  const testCaseVerdicts: CodeforcesTestCaseVerdict[] = [];
  for (const input of inputs) {
    const invocationReport = await invokeOnCodeforces(tabId, programTypeId, code, input);
    if (!invocationReport) {
      return null;
    }
    const testCaseVerdict = buildCodeforcesTestCaseVerdict(invocationReport, timeLimitSeconds);
    if (testCaseVerdict.errorMessage === CODEFORCES_RUN_VERDICTS.COMPILATION_ERROR) {
      return inputs.map(() => testCaseVerdict);
    }
    testCaseVerdicts.push(testCaseVerdict);
  }
  return testCaseVerdicts;
};

/**
 * Posts a form to the Codeforces Custom Invocation endpoint with the CSRF token of the page.
 * Runs inside the Codeforces page through `scripting.executeScript`, so it must not use any
 * outside variable or import. Babel helpers are outside variables too: no `async`, spread
 * or `for...of` in this body.
 *
 * @param {[string, string][]} formFields - The form fields, without the CSRF token.
 * @returns {Promise<unknown>} The parsed JSON answer. Null for a page without a token, a failed request or an answer that is not JSON.
 */
const postCustomTestForm = (formFields: [string, string][]): Promise<unknown> => {
  // Read the token of the logged-in session.
  const csrfToken = document.querySelector('meta[name="X-Csrf-Token"]')?.getAttribute("content");
  if (!csrfToken) {
    return Promise.resolve(null);
  }

  // Send the form, and read the answer only when it is JSON.
  const formBody = new URLSearchParams(formFields.concat([["csrf_token", csrfToken]]));
  return fetch("/data/customtest", {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-Csrf-Token": csrfToken },
    body: formBody,
  })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);
};

/**
 * Posts one Custom Invocation form in a tab. Resolves to null when the tab cannot be scripted.
 */
const postCustomTestFormInTab = (tabId: number, formFields: [string, string][]) =>
  new Promise<unknown>((resolve) => {
    browserAPI.scripting.executeScript(
      { target: { tabId }, func: postCustomTestForm, args: [formFields] },
      (injectionResults) => {
        // Reading lastError marks it handled; an unscriptable tab yields no results.
        void browserAPI.runtime.lastError;
        resolve(injectionResults?.[0]?.result ?? null);
      }
    );
  });

/**
 * Runs the code on one input through Custom Invocation and waits for its report.
 * Resolves to null when Codeforces refuses the code or gives no report in time.
 */
const invokeOnCodeforces = async (
  tabId: number,
  programTypeId: string,
  code: string,
  input: string
): Promise<CodeforcesInvocationReport | null> => {
  // Start the invocation.
  const startAnswer = await postCustomTestFormInTab(tabId, [
    ["action", "submitSourceCode"],
    ["programTypeId", programTypeId],
    ["source", code],
    ["sourceCode", code],
    ["tabSize", "4"],
    ["input", input],
    ["communityCode", ""],
  ]);
  const invocationId = readInvocationId(startAnswer);
  if (invocationId === null) {
    return null;
  }

  // Read the verdict until Codeforces finishes the invocation.
  for (let pollCount = 0; pollCount < MAX_INVOCATION_POLLS; pollCount++) {
    await new Promise((resolve) => setTimeout(resolve, INVOCATION_POLL_DELAY_MS));
    const verdictAnswer = await postCustomTestFormInTab(tabId, [
      ["action", "getVerdict"],
      ["customTestSubmitId", String(invocationId)],
      ["communityCode", ""],
    ]);
    const invocationReport = readInvocationReport(verdictAnswer);
    if (invocationReport) {
      return invocationReport;
    }
  }
  return null;
};
