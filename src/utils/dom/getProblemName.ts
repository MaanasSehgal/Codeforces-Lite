import { browserAPI } from "src/utils/browser/browserDetect";
import { getActiveTab } from "src/utils/browser/getActiveTab";

/**
 * Reads the problem title from a Codeforces tab. Returns "Unknown" when the page has none.
 *
 * @param tabId - The tab to read. The active tab when omitted.
 */
export const getProblemName = async (tabId?: number) => {
  // Read the given tab, so a later tab switch cannot change which page answers.
  const targetTabId = tabId ?? (await getActiveTab())?.id;
  const [result] = await browserAPI.scripting.executeScript({
    target: { tabId: targetTabId! },
    func: () => {
      const titleElement = document.querySelector(".problem-statement .title");
      if (!titleElement) {
        return "";
      }
      return titleElement.textContent?.trim();
    },
  });

  return result.result || "Unknown";
};
