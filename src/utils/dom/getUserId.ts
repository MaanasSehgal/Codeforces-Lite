import { browserAPI } from "src/utils/browser/browserDetect";
import { getActiveTab } from "src/utils/browser/getActiveTab";

/**
 * Reads the handle of the logged-in user from a Codeforces tab. Returns "Unknown" when nobody is logged in.
 *
 * @param tabId - The tab to read. The active tab when omitted.
 */
export const getUserId = async (tabId?: number) => {
  // Read the given tab, so a later tab switch cannot change which page answers.
  const targetTabId = tabId ?? (await getActiveTab())?.id;
  const [result] = await browserAPI.scripting.executeScript({
    target: { tabId: targetTabId! },
    func: () => {
      const profileLink = document.querySelector('a[href^="/profile/"]');
      if (!profileLink) {
        return "";
      }

      const userId = profileLink.getAttribute("href")?.split("/profile/")[1];
      return userId;
    },
  });

  return result.result || "Unknown";
};
