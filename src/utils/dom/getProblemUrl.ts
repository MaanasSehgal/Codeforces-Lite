import { browserAPI } from "src/utils/browser/browserDetect";
import { getActiveTab } from "src/utils/browser/getActiveTab";

/**
 * Reads the page URL of a Codeforces tab. Returns "Unknown" when the tab gives none.
 *
 * @param tabId - The tab to read. The active tab when omitted.
 */
export const getProblemUrl = async (tabId?: number) => {
  // Read the given tab, so a later tab switch cannot change which page answers.
  const targetTabId = tabId ?? (await getActiveTab())?.id;
  const [result] = await browserAPI.scripting.executeScript({
    target: { tabId: targetTabId! },
    func: () => {
      const url = window.location.href;
      return url;
    },
  });
  return result.result || "Unknown";
};
