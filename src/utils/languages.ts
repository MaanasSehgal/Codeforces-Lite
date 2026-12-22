import { browserAPI } from "src/utils/browser/browserDetect";

const DEFAULT_LANGUAGE = "cpp";
const DEFAULT_FONT_SIZE = 16;

/**
 * Languages the editor offers, in menu order.
 */
export const LANGUAGE_OPTIONS = Object.freeze([
  { value: "cpp", label: "C++" },
  { value: "java", label: "Java" },
  { value: "python", label: "Python" },
  { value: "pypy", label: "PyPy" },
  { value: "javascript", label: "JavaScript" },
  { value: "kotlin", label: "Kotlin" },
  { value: "go", label: "Go" },
  { value: "rust", label: "Rust" },
  { value: "ruby", label: "Ruby" },
]);

/**
 * Font sizes the editor offers, in pixels.
 */
export const FONT_SIZE_OPTIONS = Object.freeze([12, 14, 16, 18, 20]);

/**
 * How to find each language in the Codeforces language dropdown (`programTypeId`).
 * `preferredValue` is the option picked when the page offers it. Otherwise the option whose
 * name matches `namePattern` with the highest version wins, since Codeforces renumbers options.
 */
export const CODEFORCES_LANGUAGE_MATCHERS: Readonly<
  Record<string, { preferredValue: string; namePattern: string }>
> = Object.freeze({
  cpp: { preferredValue: "91", namePattern: "G\\+\\+\\s?\\d+" },
  java: { preferredValue: "87", namePattern: "^Java \\d+" },
  python: { preferredValue: "31", namePattern: "^Python 3" },
  pypy: { preferredValue: "70", namePattern: "^PyPy 3" },
  javascript: { preferredValue: "34", namePattern: "^(JavaScript|Node\\.js)" },
  kotlin: { preferredValue: "88", namePattern: "^Kotlin" },
  go: { preferredValue: "32", namePattern: "^Go " },
  rust: { preferredValue: "75", namePattern: "^Rust" },
  ruby: { preferredValue: "67", namePattern: "^Ruby" },
});

/**
 * Returns the stored language when the editor still offers it, else C++.
 *
 * @param {string | null} storedLanguage - The `preferredLanguage` value from local storage.
 */
export const resolveStoredLanguage = (storedLanguage: string | null): string =>
  LANGUAGE_OPTIONS.some(({ value }) => value === storedLanguage)
    ? (storedLanguage as string)
    : DEFAULT_LANGUAGE;

/**
 * Returns the stored font size when the editor still offers it, else 16.
 *
 * @param {string | null} storedFontSize - The `preferredFontSize` value from local storage.
 */
export const resolveStoredFontSize = (storedFontSize: string | null): number => {
  const fontSize = Number(storedFontSize);
  return FONT_SIZE_OPTIONS.includes(fontSize) ? fontSize : DEFAULT_FONT_SIZE;
};

/**
 * Returns the Monaco language id for an editor language. PyPy highlights as Python.
 */
export const resolveMonacoLanguage = (language: string): string =>
  language === "pypy" ? "python" : language;

/**
 * Returns the menu label of a language, for messages.
 */
export const getLanguageLabel = (language: string): string =>
  LANGUAGE_OPTIONS.find(({ value }) => value === language)?.label ?? language;

/**
 * Finds a language in the Codeforces language dropdown and reports the option it found.
 * Runs inside the Codeforces page through `scripting.executeScript`, so it must not use any
 * outside variable or import.
 *
 * @param {string} preferredValue - Option value to pick when the dropdown has it.
 * @param {string} namePattern - Regular expression source that matches the language's option names.
 * @param {boolean} shouldSelect - True to also select the option in the dropdown.
 * @returns {{ value: string, name: string } | null} The option's `programTypeId` and name. Null when the page has no dropdown or no match.
 */
export const pickCodeforcesLanguage = (
  preferredValue: string,
  namePattern: string,
  shouldSelect: boolean
): { value: string; name: string } | null => {
  const languageSelect = document.querySelector(
    'select[name="programTypeId"]'
  ) as HTMLSelectElement | null;
  if (!languageSelect) {
    return null;
  }

  /**
   * Reads the first version number of an option name as its numeric parts.
   */
  const parseVersionParts = (optionName: string) =>
    (optionName.match(/\d+(\.\d+)*/)?.[0] ?? "0").split(".").map(Number);

  /**
   * Compares version parts one by one, so "3.10" is newer than "3.6.9".
   */
  const isNewer = (candidate: number[], current: number[]) => {
    for (let position = 0; position < Math.max(candidate.length, current.length); position++) {
      const difference = (candidate[position] ?? 0) - (current[position] ?? 0);
      if (difference !== 0) {
        return difference > 0;
      }
    }
    return false;
  };

  // Pick the preferred option, else the newest option whose name matches.
  const options = Array.from(languageSelect.options);
  const nameRegex = new RegExp(namePattern, "i");
  let chosenOption = options.find((option) => option.value === preferredValue) ?? null;
  if (!chosenOption) {
    for (const option of options) {
      const optionName = option.textContent?.trim() ?? "";
      if (!nameRegex.test(optionName)) {
        continue;
      }
      const isBetter =
        !chosenOption ||
        isNewer(parseVersionParts(optionName), parseVersionParts(chosenOption.textContent ?? ""));
      if (isBetter) {
        chosenOption = option;
      }
    }
  }
  if (!chosenOption) {
    return null;
  }

  const { value: chosenValue } = chosenOption;
  if (shouldSelect && languageSelect.value !== chosenValue) {
    languageSelect.value = chosenValue;
    languageSelect.dispatchEvent(new Event("change", { bubbles: true }));
  }
  return { value: chosenValue, name: chosenOption.textContent?.trim() || chosenValue };
};

/**
 * Selects the editor language in the Codeforces dropdown of a tab.
 * Resolves to the chosen option's name, or null when the tab has no dropdown, offers no
 * matching option, or cannot be scripted.
 *
 * @param {number} tabId - The Codeforces problem tab.
 * @param {string} language - An editor language value, such as `cpp`.
 */
export const selectLanguageInTab = (tabId: number, language: string): Promise<string | null> => {
  const matcher = CODEFORCES_LANGUAGE_MATCHERS[language];
  if (!matcher) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    browserAPI.scripting.executeScript(
      {
        target: { tabId },
        func: pickCodeforcesLanguage,
        args: [matcher.preferredValue, matcher.namePattern, true],
      },
      (injectionResults) => {
        // Reading lastError marks it handled; an unscriptable tab yields no results.
        void browserAPI.runtime.lastError;
        const pickedOption = injectionResults?.[0]?.result as { name: string } | null | undefined;
        resolve(pickedOption?.name ?? null);
      }
    );
  });
};

/**
 * Finds the Codeforces `programTypeId` of the editor language in a tab, and leaves the
 * dropdown as it is. Resolves to the preferred id when the tab has no dropdown or no match,
 * and to null when the editor language has no Codeforces match.
 *
 * @param {number} tabId - The Codeforces problem tab.
 * @param {string} language - An editor language value, such as `cpp`.
 */
export const findLanguageIdInTab = (tabId: number, language: string): Promise<string | null> => {
  const matcher = CODEFORCES_LANGUAGE_MATCHERS[language];
  if (!matcher) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    browserAPI.scripting.executeScript(
      {
        target: { tabId },
        func: pickCodeforcesLanguage,
        args: [matcher.preferredValue, matcher.namePattern, false],
      },
      (injectionResults) => {
        // Reading lastError marks it handled; an unscriptable tab yields no results.
        void browserAPI.runtime.lastError;
        const pickedOption = injectionResults?.[0]?.result as { value: string } | null | undefined;
        resolve(pickedOption?.value ?? matcher.preferredValue);
      }
    );
  });
};
