import { isProduction, VISITS_API_URL } from "src/data/constants";
import { browserAPI } from "src/utils/browser/browserDetect";
import {
  addPageView,
  buildVisitsPayload,
  PAGE_VIEW_FLUSH_INTERVAL_MS,
  readDayToViewsMap,
  removeSentViews,
  resolveIstDay,
} from "src/utils/pageViews";
import { safeRun } from "src/utils/safeRun";

/**
 * Extension storage keys of the page view counts.
 * - DAY_TO_VIEWS_MAP: views per IST day that wait for a flush.
 * - LAST_HANDLE: the handle of the last Codeforces page with a logged-in user.
 * - INSTALL_ID: a random id of this install, for visitors who are not logged in.
 * - LAST_FLUSH_AT: the time in milliseconds of the last flush that the API stored.
 */
const PAGE_VIEW_STORAGE_KEYS = Object.freeze({
  DAY_TO_VIEWS_MAP: "pageViewDayToViewsMap",
  LAST_HANDLE: "pageViewLastHandle",
  INSTALL_ID: "installId",
  LAST_FLUSH_AT: "pageViewLastFlushAt",
} as const);

/**
 * Counts Codeforces page views per IST day in extension storage, and sends the counts to the
 * visits API for the daily visitors metric.
 */
class PageViewService {
  /**
   * Runs the storage updates of this worker one after another, so two page views at the same
   * moment both count.
   */
  #pageViewQueue: Promise<unknown> = Promise.resolve();

  /**
   * Adds one page view of the current IST day and remembers the handle of the page, then
   * flushes the counts when the last flush is older than the flush interval. Never throws.
   *
   * @param {string} handle - The logged-in handle of the page. Empty when nobody is logged in.
   */
  recordPageView(handle: string) {
    this.#pageViewQueue = this.#pageViewQueue.then(() =>
      safeRun({
        callerFunction: () => this.#saveViewAndFlush(handle),
        callerName: "PageViewService.recordPageView",
        shouldLogErrors: true,
      })
    );
    return this.#pageViewQueue;
  }

  /**
   * Counts the view, then sends the counts when a flush is due.
   */
  async #saveViewAndFlush(handle: string) {
    // Count the view and keep the last known handle.
    const {
      [PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP]: storedMap,
      [PAGE_VIEW_STORAGE_KEYS.LAST_FLUSH_AT]: lastFlushAt = 0,
    } = await browserAPI.storage.local.get([
      PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP,
      PAGE_VIEW_STORAGE_KEYS.LAST_FLUSH_AT,
    ]);
    const nowMs = Date.now();
    const dayToViewsMap = addPageView(readDayToViewsMap(storedMap), resolveIstDay(nowMs));
    await browserAPI.storage.local.set({
      [PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP]: dayToViewsMap,
      ...(handle ? { [PAGE_VIEW_STORAGE_KEYS.LAST_HANDLE]: handle } : {}),
    });

    // Send the counts at most once per flush interval.
    if (!isProduction || nowMs - Number(lastFlushAt) < PAGE_VIEW_FLUSH_INTERVAL_MS) {
      return;
    }
    await this.#sendPageViews();
  }

  /**
   * Posts the stored counts to the visits API, and removes the sent views after a 2xx answer.
   * Leaves the counts for the next flush when the API is unreachable or answers an error.
   */
  async #sendPageViews() {
    // Build the body from the counts, the identity, the version and the theme.
    const {
      [PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP]: storedMap,
      [PAGE_VIEW_STORAGE_KEYS.LAST_HANDLE]: handle = "",
      theme = "light",
    } = await browserAPI.storage.local.get([
      PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP,
      PAGE_VIEW_STORAGE_KEYS.LAST_HANDLE,
      "theme",
    ]);
    const visitsPayload = buildVisitsPayload({
      installId: await this.#readInstallId(),
      handle: String(handle),
      version: browserAPI.runtime.getManifest().version,
      theme: String(theme),
      dayToViewsMap: readDayToViewsMap(storedMap),
    });
    if (!visitsPayload) {
      return;
    }

    // Post the counts; an unreachable API keeps them for the next flush.
    const response = await fetch(VISITS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(visitsPayload),
    }).catch(() => null);
    if (!response?.ok) {
      return;
    }

    // Remove what the API stored, and keep views that arrived during the post.
    const { [PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP]: latestMap } =
      await browserAPI.storage.local.get(PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP);
    await browserAPI.storage.local.set({
      [PAGE_VIEW_STORAGE_KEYS.DAY_TO_VIEWS_MAP]: removeSentViews(
        readDayToViewsMap(latestMap),
        visitsPayload
      ),
      [PAGE_VIEW_STORAGE_KEYS.LAST_FLUSH_AT]: Date.now(),
    });
  }

  /**
   * Returns the random id of this install, and creates it on the first call.
   */
  async #readInstallId() {
    const { [PAGE_VIEW_STORAGE_KEYS.INSTALL_ID]: storedInstallId } =
      await browserAPI.storage.local.get(PAGE_VIEW_STORAGE_KEYS.INSTALL_ID);
    if (typeof storedInstallId === "string" && storedInstallId) {
      return storedInstallId;
    }
    const installId = crypto.randomUUID();
    await browserAPI.storage.local.set({ [PAGE_VIEW_STORAGE_KEYS.INSTALL_ID]: installId });
    return installId;
  }
}

export default new PageViewService();
