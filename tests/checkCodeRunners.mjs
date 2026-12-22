// Sends one real run to each Judge0 host the extension uses and fails when a host does not run it.
// Run it before each release, and when users report a run error: `npm run check:runners`.
// Codeforces Custom Invocation needs a browser login, so this check cannot cover it.

/**
 * Judge0 hosts the extension calls, with one language id each host serves.
 */
const JUDGE0_HOSTS = Object.freeze([
  { hostUrl: "https://extra-ce.judge0.com", languageId: 25, languageName: "Python" },
  { hostUrl: "https://ce.judge0.com", languageId: 63, languageName: "JavaScript" },
]);

/**
 * Source code per language id. Each program prints its input doubled.
 */
const SOURCE_CODE_BY_LANGUAGE_ID = Object.freeze({
  25: "print(int(input()) * 2)",
  63: "console.log(2 * Number(require('fs').readFileSync(0, 'utf8')))",
});

const RUN_INPUT = "21";
const EXPECTED_OUTPUT = "42";
const MAX_RESULT_POLLS = 10;
const RESULT_POLL_DELAY_MS = 2000;

/**
 * Runs the program on one host and returns a failure message, or null when it printed 42.
 */
const checkJudge0Host = async ({ hostUrl, languageId }) => {
  // Start the run.
  const submitResponse = await fetch(`${hostUrl}/submissions?base64_encoded=false`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language_id: languageId,
      source_code: SOURCE_CODE_BY_LANGUAGE_ID[languageId],
      stdin: RUN_INPUT,
    }),
  }).catch((error) => ({ ok: false, status: `network error: ${error.message}` }));
  if (!submitResponse.ok) {
    return `submit failed with HTTP ${submitResponse.status}`;
  }
  const { token } = await submitResponse.json();

  // Read the result until the run finishes.
  for (let pollCount = 0; pollCount < MAX_RESULT_POLLS; pollCount++) {
    await new Promise((resolve) => setTimeout(resolve, RESULT_POLL_DELAY_MS));
    const resultResponse = await fetch(
      `${hostUrl}/submissions/${token}?base64_encoded=false&fields=stdout,status`
    );
    if (!resultResponse.ok) {
      return `result read failed with HTTP ${resultResponse.status}`;
    }
    const { stdout = "", status = {} } = await resultResponse.json();
    if (status.id > 2) {
      return stdout?.trim() === EXPECTED_OUTPUT ? null : `finished with "${status.description}"`;
    }
  }
  return "no result in time";
};

// Check every host, print one line each, and exit 1 when any host fails.
let failedHostCount = 0;
for (const judge0Host of JUDGE0_HOSTS) {
  const failureMessage = await checkJudge0Host(judge0Host);
  const { hostUrl, languageName } = judge0Host;
  if (failureMessage) {
    failedHostCount++;
    console.log(`FAIL ${hostUrl} (${languageName}): ${failureMessage}`);
  } else {
    console.log(`OK   ${hostUrl} (${languageName})`);
  }
}
process.exit(failedHostCount > 0 ? 1 : 0);
