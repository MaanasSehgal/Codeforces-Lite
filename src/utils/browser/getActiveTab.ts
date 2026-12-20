import { browserAPI } from "src/utils/browser/browserDetect";

/**
 * Returns the active tab of the current window, or undefined when the window has none.
 */
export const getActiveTab = async () => {
  const [activeTab] = await browserAPI.tabs.query({ active: true, currentWindow: true });
  return activeTab;
};
