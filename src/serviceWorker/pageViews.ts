/**
 * @fileoverview Counts Codeforces page views for the daily visitors metric, from the message
 * that the content script sends on each page load. Loaded by
 * `public/assets/scripts/serviceWorker.js`.
 */
import { browserAPI } from "src/utils/browser/browserDetect";
import PageViewService from "src/utils/services/page-view-service";

/**
 * Type of the message that the content script sends on each Codeforces page load.
 */
const PAGE_VIEW_MESSAGE_TYPE = "CODEFORCES_PAGE_VIEW";

// Count each page view message; other messages belong to other listeners.
browserAPI.runtime.onMessage.addListener((message) => {
  const { type, handle = "" } = message ?? {};
  if (type === PAGE_VIEW_MESSAGE_TYPE) {
    void PageViewService.recordPageView(typeof handle === "string" ? handle : "");
  }
});
