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
    func: () => {
      const timeLimitElement = document.querySelector(".time-limit");
      if (!timeLimitElement) {
        return 0;
      }
      const timeText = timeLimitElement.textContent || "";
      const matches = timeText.match(/(\d+\.?\d*)/);
      return matches ? parseFloat(matches[0]) : 0;
    },
  });

  return result.result || 0;
};
