import { browserAPI } from "src/utils/browser/browserDetect";
import { getActiveTab } from "src/utils/browser/getActiveTab";

/**
 * Reads the time limit of a Codeforces problem in seconds. Returns 0 when the page shows none.
 *
 * @param tabId - The tab to read. The active tab when omitted.
 */
export const getTimeLimit = async (tabId?: number) => {
  // Read the given tab, so a later tab switch cannot change which page answers.
  const targetTabId = tabId ?? (await getActiveTab())?.id;
  const [result] = await browserAPI.scripting.executeScript({
    target: { tabId: targetTabId! },
    // Only this function reaches the page: destructuring here would call a Babel helper outside it.
    func: () => {
      const timeLimitElement = document.querySelector(".time-limit");
      if (!timeLimitElement) {
        return 0;
      }
      const timeText = timeLimitElement.textContent || "";
      const matches = timeText.match(/(\d+\.?\d*)\s*(\S*)/);
      if (!matches) {
        return 0;
      }

      // The page is in English or in Russian.
      const limit = parseFloat(matches[1]);
      return /^(ms|milli|мс|милли)/i.test(matches[2]) ? limit / 1000 : limit;
    },
  });

  return result.result || 0;
};
