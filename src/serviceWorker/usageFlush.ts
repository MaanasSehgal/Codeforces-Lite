/**
 * @fileoverview Sends the usage outbox from the background service worker, so a run or submit
 * whose panel closed reaches the usage API without a new panel open. Loaded by
 * `public/assets/scripts/serviceWorker.js`.
 */
import { isProduction } from "src/data/constants";
import { browserAPI } from "src/utils/browser/browserDetect";
import RunSubmitAnalyticsService from "src/utils/services/run-submit-analytics-service";

/**
 * Least time in milliseconds between two flushes of one worker. A tab load starts a flush
 * at most this often.
 */
const MIN_FLUSH_INTERVAL_MS = 60 * 1000;

/**
 * Host of the pages whose loads start a flush.
 */
const CODEFORCES_HOST = "codeforces.com";

let lastFlushAt = 0;

/**
 * Starts a flush unless one started less than the minimum interval ago. Never throws.
 */
const flushThrottled = () => {
  const now = Date.now();
  if (!isProduction || now - lastFlushAt < MIN_FLUSH_INTERVAL_MS) {
    return;
  }
  lastFlushAt = now;
  void RunSubmitAnalyticsService.flushUsageOutbox();
};

// Flush when the browser starts, and when a Codeforces page finishes a load.
browserAPI.runtime.onStartup.addListener(flushThrottled);
browserAPI.tabs.onUpdated.addListener((_tabId, { status }, { url = "" }) => {
  const { hostname } = new URL(url || "about:blank");
  const isCodeforcesPage = hostname === CODEFORCES_HOST || hostname.endsWith(`.${CODEFORCES_HOST}`);
  if (status === "complete" && isCodeforcesPage) {
    flushThrottled();
  }
});
