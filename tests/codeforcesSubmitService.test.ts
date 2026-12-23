import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import "./support/srcAlias.ts";

const PROBLEM_A_URL = "https://codeforces.com/contest/2030/problem/A";
const PROBLEM_B_URL = "https://codeforces.com/contest/2030/problem/B";
const TAB_ID = 7;

// The Codeforces tab: its address in the browser, and the pages that its scripts meet in order.
let tabUrl = PROBLEM_A_URL;
let pageUrls: string[] = [];
let submittedCodes: string[] = [];

/**
 * Runs an injected function as the page of the tab would.
 */
const runInPage = async (func: (...values: unknown[]) => unknown, args: unknown[] = []) => {
  const pageUrl = pageUrls.length > 1 ? pageUrls.shift() : pageUrls[0];
  const fileInput = { files: [] as File[], dispatchEvent: () => true };
  const languageOption = { value: "89", textContent: "GNU G++20 13.2 (64 bit, winlibs)" };
  const elementBySelector: Record<string, unknown> = {
    'a[href^="/profile/"]': { getAttribute: () => "/profile/tourist" },
    ".problem-statement .title": { textContent: "A. Sum" },
    'input[type="file"][name="sourceFile"]': fileInput,
    "#sidebarSubmitButton": {
      click: async () => submittedCodes.push(await fileInput.files[0].text()),
    },
  };
  Object.assign(globalThis, {
    window: { location: { href: pageUrl } },
    document: {
      querySelector: (selector: string) =>
        elementBySelector[selector] ?? {
          options: [languageOption],
          value: "",
          dispatchEvent: () => true,
        },
    },
    DataTransfer: class {
      files: File[] = [];
      items = { add: (file: File) => this.files.push(file) };
    },
  });
  return [{ result: await func(...args) }];
};

Object.assign(globalThis, {
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  chrome: {
    runtime: { getURL: () => "chrome-extension://test/", getManifest: () => ({ version: "0" }) },
    storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
    tabs: { query: async () => [{ id: TAB_ID, url: tabUrl }] },
    scripting: {
      executeScript: async (
        { func, args }: { func: (...values: unknown[]) => unknown; args?: unknown[] },
        callback?: (injectionResults: unknown) => void
      ) => {
        const injectionResults = await runInPage(func, args);
        callback?.(injectionResults);
        return injectionResults;
      },
    },
  },
  fetch: async () => new Response(null, { status: 204 }),
});

const { default: CodeforcesSubmitService } =
  await import("src/utils/services/codeforces-submit-service");
const { useCFStore } = await import("src/zustand/useCFStore");

const editor = { getValue: () => "code of A" } as unknown as Parameters<
  typeof CodeforcesSubmitService.handleSubmission
>[0];

/**
 * Presses Submit in the panel. Returns the states of the button in order.
 */
const pressSubmit = async () => {
  const submittingStates: boolean[] = [];
  await CodeforcesSubmitService.handleSubmission(
    editor,
    (isSubmitting) => submittingStates.push(isSubmitting),
    "cpp"
  );
  // The click of the page reads the file without a wait.
  await new Promise((resolve) => setTimeout(resolve, 20));
  return submittingStates;
};

beforeEach(() => {
  tabUrl = PROBLEM_A_URL;
  pageUrls = [PROBLEM_A_URL];
  submittedCodes = [];
  useCFStore.setState({ currentSlug: "2030/A" });
});

describe("handleSubmission", () => {
  test("should submit the code of the open problem once and free the button", async () => {
    const submittingStates = await pressSubmit();

    assert.deepEqual(submittedCodes, ["code of A"]);
    assert.deepEqual(submittingStates, [true, false]);
  });

  test("should submit nothing when the tab already shows another problem", async () => {
    tabUrl = PROBLEM_B_URL;
    pageUrls = [PROBLEM_B_URL];

    await pressSubmit();

    assert.deepEqual(submittedCodes, []);
  });

  test("should submit nothing when the tab leaves the problem while its page is read", async () => {
    pageUrls = [PROBLEM_B_URL];

    await pressSubmit();

    assert.deepEqual(submittedCodes, []);
  });

  test("should submit nothing when the tab leaves the problem while the language is set", async () => {
    // The three page readers and the language step still meet problem A.
    pageUrls = [PROBLEM_A_URL, PROBLEM_A_URL, PROBLEM_A_URL, PROBLEM_A_URL, PROBLEM_B_URL];

    const submittingStates = await pressSubmit();

    assert.deepEqual(submittedCodes, []);
    assert.equal(submittingStates.at(-1), false);
  });
});
