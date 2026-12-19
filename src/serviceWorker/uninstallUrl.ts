/**
 * @fileoverview Points the browser uninstall page at the uninstall survey. Loaded by
 * `public/assets/scripts/serviceWorker.js`.
 */
import { FEEDBACK_STORAGE_KEYS, UNINSTALL_SURVEY_URL } from "src/data/constants";
import { browserAPI } from "src/utils/browser/browserDetect";

/**
 * Sets the uninstall URL with the extension version and, when a run or submit saved one, the
 * Codeforces handle. Never throws.
 */
const updateUninstallUrl = async () => {
  try {
    const storedEntries = await browserAPI.storage.local.get(FEEDBACK_STORAGE_KEYS.HANDLE);
    const handle = storedEntries[FEEDBACK_STORAGE_KEYS.HANDLE];
    const surveyUrl = new URL(UNINSTALL_SURVEY_URL);
    const { searchParams } = surveyUrl;
    searchParams.set("v", browserAPI.runtime.getManifest().version);
    if (typeof handle === "string" && handle) {
      searchParams.set("h", handle);
    }
    await browserAPI.runtime.setUninstallURL(surveyUrl.href);
  } catch (error) {
    console.error("[updateUninstallUrl]", error);
  }
};

// Set the link on each worker start, and again when a run or submit saves a handle.
void updateUninstallUrl();
browserAPI.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && FEEDBACK_STORAGE_KEYS.HANDLE in changes) {
    void updateUninstallUrl();
  }
});
