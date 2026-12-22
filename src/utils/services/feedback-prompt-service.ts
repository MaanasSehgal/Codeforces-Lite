/**
 * @fileoverview Feedback prompt: counts runs and submits, keeps the prompt state in extension
 * storage, decides when the card shows, posts funnel events and reports.
 * The decisions live in `src/utils/feedback/feedbackRules.ts`.
 */
import {
  CHROME_WEB_STORE_REVIEWS_URL,
  CODEFORCES_CONTEST_LIST_URL,
  FEEDBACK_EVENT_URL,
  FEEDBACK_PROMPT_RULES,
  FEEDBACK_REPORT_URL,
  FEEDBACK_STORAGE_KEYS,
  UNKNOWN_PAGE_READER_VALUE,
} from "src/data/constants";
import { browserAPI } from "src/utils/browser/browserDetect";
import {
  applyFeedbackAction,
  checkRunningContest,
  CONTEST_CHECK_RESULTS,
  countFeedbackUse,
  decideFeedbackCard,
  extractOpenContests,
  isContestListPage,
  FEEDBACK_CARD_DECISIONS,
  FEEDBACK_EVENT_ACTIONS,
  FEEDBACK_ORIGINS,
  type FeedbackEventAction,
  type FeedbackOrigin,
  type FeedbackReportKind,
  type FeedbackState,
  normalizeFeedbackState,
  type OpenContest,
  scheduleFeedbackEligibility,
} from "src/utils/feedback/feedbackRules";
import { getUserId } from "src/utils/dom/getUserId";
import { safeRun } from "src/utils/safeRun";
import { USAGE_EVENT_STATUSES } from "src/utils/services/run-submit-analytics-service";

/**
 * Time in milliseconds that the unfinished contest list stays fresh.
 */
const CONTEST_CACHE_TTL_MS = 30 * 60 * 1000;

/**
 * Time in milliseconds after which a feedback request gives up.
 */
const FEEDBACK_REQUEST_TIMEOUT_MS = 8 * 1000;

/**
 * Fields of a feedback report. Optional fields that are undefined stay out of the post.
 */
export type FeedbackReport = {
  kind: FeedbackReportKind;
  text: string;
  email?: string;
  handle?: string;
  problemUrl?: string;
  language?: string;
  lastStatus?: string;
  code?: string;
  origin: FeedbackOrigin;
};

/**
 * Decides when the feedback card shows, keeps the prompt state in extension storage, and posts
 * the feedback funnel events and reports.
 */
class FeedbackPromptService {
  /**
   * True after the card is due once in this panel session. The panel allows one show per session.
   */
  #isCardShownThisSession = false;

  /**
   * Status of the last run in this panel session. The feedback form attaches it to a report.
   */
  #lastRunStatus: string | undefined;

  /**
   * Chain that runs the prompt state updates of this panel one after the other. A run and a submit
   * that finish together then never overwrite each other. Two panels in two windows can still race.
   */
  #stateUpdateChain: Promise<unknown> = Promise.resolve();

  /**
   * Returns the status of the last run in this panel session, or undefined before a run.
   */
  getLastRunStatus() {
    return this.#lastRunStatus;
  }

  /**
   * Returns the handle of the logged-in Codeforces user on the active tab, or undefined when the
   * tab has none or cannot be read.
   */
  async resolveFeedbackHandle() {
    const handle = await safeRun({
      callerFunction: getUserId,
      callerName: "FeedbackPromptService.resolveFeedbackHandle",
    });
    return !handle || handle === UNKNOWN_PAGE_READER_VALUE ? undefined : handle;
  }

  /**
   * Counts one run or submit. Sets the prompt time when the count reaches the threshold. Saves
   * the handle for the uninstall link. Never throws.
   */
  recordFeedbackUse(handle: string) {
    return safeRun({
      callerFunction: async () => {
        await this.#updateState((state) =>
          scheduleFeedbackEligibility(
            countFeedbackUse(state),
            FEEDBACK_PROMPT_RULES,
            Date.now(),
            Math.random()
          )
        );
        await browserAPI.storage.local.set({ [FEEDBACK_STORAGE_KEYS.HANDLE]: handle });
      },
      callerName: "FeedbackPromptService.recordFeedbackUse",
      shouldLogErrors: true,
    });
  }

  /**
   * Counts a finished run. After an Accepted run, returns true when the card is due: the prompt
   * rules hold, and the active tab, read after the verdict, is not a gym, group or running contest
   * page. A due card counts as shown. Makes no request except the contest list. Never throws.
   *
   * @param hasJudge0Verdict - False for a run that got no status from Judge0 (network error, rate
   *   limit, abort). Such a run is not a use and never shows the card.
   */
  async trackFeedbackRun({
    handle,
    status,
    hasJudge0Verdict,
  }: {
    handle: string;
    status: string;
    hasJudge0Verdict: boolean;
  }) {
    if (!hasJudge0Verdict) {
      return false;
    }
    this.#lastRunStatus = status;
    await this.recordFeedbackUse(handle);
    if (status !== USAGE_EVENT_STATUSES.ACCEPTED) {
      return false;
    }
    const isCardDue = await safeRun({
      callerFunction: async () => {
        // Read the tab that the user looks at now, and skip the card when it cannot be read.
        const activeTabUrl = await this.#readActiveTabUrl();
        if (!activeTabUrl) {
          return false;
        }

        // Decide without the contest list first, so a blocked card costs no request.
        const needsContestList = isContestListPage(activeTabUrl);
        const decisionInput = {
          state: await this.#readState(),
          rules: FEEDBACK_PROMPT_RULES,
          now: Date.now(),
          isShownThisSession: this.#isCardShownThisSession,
          contestCheck: needsContestList
            ? CONTEST_CHECK_RESULTS.NOT_RUNNING
            : checkRunningContest(activeTabUrl, null, Date.now()),
        };
        if (decideFeedbackCard(decisionInput) !== FEEDBACK_CARD_DECISIONS.SHOW) {
          return false;
        }
        if (needsContestList) {
          const contestCheck = checkRunningContest(
            activeTabUrl,
            await this.#getOpenContests(),
            Date.now()
          );
          if (
            decideFeedbackCard({ ...decisionInput, contestCheck }) !== FEEDBACK_CARD_DECISIONS.SHOW
          ) {
            return false;
          }
        }

        // Count the show, and tell the funnel.
        this.#isCardShownThisSession = true;
        await this.reportFeedbackAction({
          action: FEEDBACK_EVENT_ACTIONS.SHOWN,
          origin: FEEDBACK_ORIGINS.PROMPT,
          handle,
        });
        return true;
      },
      callerName: "FeedbackPromptService.trackFeedbackRun",
      shouldLogErrors: true,
      errorCallback: () => false,
    });
    return Boolean(isCardDue);
  }

  /**
   * Updates the prompt state for a funnel action and posts the event. The post never delays
   * the caller and never throws.
   */
  async reportFeedbackAction({
    action,
    origin,
    handle,
  }: {
    action: FeedbackEventAction;
    origin: FeedbackOrigin;
    handle?: string;
  }) {
    await safeRun({
      callerFunction: async () => {
        await this.#updateState((state) =>
          applyFeedbackAction(state, action, origin, FEEDBACK_PROMPT_RULES, Date.now())
        );
      },
      callerName: "FeedbackPromptService.reportFeedbackAction",
      shouldLogErrors: true,
    });
    void this.#postJson(
      FEEDBACK_EVENT_URL,
      {
        handle,
        version: browserAPI.runtime.getManifest().version,
        action,
        origin,
        occurredAt: new Date().toISOString(),
      },
      { isKeepalive: true }
    );
  }

  /**
   * Opens the Chrome Web Store reviews page in a new tab and records the click.
   */
  async openStoreReviewPage(origin: FeedbackOrigin) {
    // Read the handle before the new tab takes focus: the store page refuses script injection.
    const handle = await this.resolveFeedbackHandle();
    await browserAPI.tabs.create({ url: CHROME_WEB_STORE_REVIEWS_URL });
    await this.reportFeedbackAction({
      action: FEEDBACK_EVENT_ACTIONS.RATE_CLICKED,
      origin,
      handle,
    });
  }

  /**
   * Sends a feedback report without `keepalive`, because the panel stays open and a keepalive
   * body over 64 KB fails. Returns `isStored` and the HTTP `status`, which is 0 when the request
   * did not reach the API. On a failure the caller keeps the typed text.
   */
  submitFeedbackReport(report: FeedbackReport) {
    return this.#postJson(FEEDBACK_REPORT_URL, {
      ...report,
      version: browserAPI.runtime.getManifest().version,
      browser: navigator.userAgent,
    });
  }

  /**
   * Returns the stored prompt state. A missing or damaged value gives the empty state.
   */
  async #readState(): Promise<FeedbackState> {
    const storedEntries = await browserAPI.storage.local.get(FEEDBACK_STORAGE_KEYS.STATE);
    return normalizeFeedbackState(
      storedEntries[FEEDBACK_STORAGE_KEYS.STATE],
      FEEDBACK_PROMPT_RULES,
      Date.now()
    );
  }

  /**
   * Applies a change to the stored prompt state. Changes of this panel run in order, each on the
   * state that the one before saved.
   */
  #updateState(change: (state: FeedbackState) => FeedbackState) {
    const queuedChange = this.#stateUpdateChain.then(async () => {
      await browserAPI.storage.local.set({
        [FEEDBACK_STORAGE_KEYS.STATE]: change(await this.#readState()),
      });
    });
    this.#stateUpdateChain = queuedChange.catch(() => undefined);
    return queuedChange;
  }

  /**
   * Returns the URL of the active tab, or undefined when the tab or its URL cannot be read.
   */
  async #readActiveTabUrl() {
    const [activeTab] = await browserAPI.tabs.query({ active: true, currentWindow: true });
    return activeTab?.url;
  }

  /**
   * Fetches a JSON reply with a time limit. Throws on a network failure or a non-2xx status.
   */
  async #fetchJson(url: string): Promise<unknown> {
    const response = await fetch(url, { signal: AbortSignal.timeout(FEEDBACK_REQUEST_TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }
    return response.json();
  }

  /**
   * Returns the unfinished contests from the cache or the Codeforces API. Returns null when the
   * list is unavailable.
   */
  async #getOpenContests(): Promise<OpenContest[] | null> {
    const cacheKey = FEEDBACK_STORAGE_KEYS.CONTEST_CACHE;
    const storedEntries = await browserAPI.storage.local.get(cacheKey);
    const { fetchedAt, contests } = storedEntries[cacheKey] ?? {};
    if (Array.isArray(contests) && Date.now() - fetchedAt < CONTEST_CACHE_TTL_MS) {
      return contests;
    }

    // Fetch the list, and keep only the contests that have not finished.
    const openContests = await safeRun({
      callerFunction: async () =>
        extractOpenContests(await this.#fetchJson(CODEFORCES_CONTEST_LIST_URL)),
      callerName: "FeedbackPromptService.getOpenContests",
      errorCallback: () => null,
    });
    if (!openContests) {
      return null;
    }
    await browserAPI.storage.local.set({
      [cacheKey]: { fetchedAt: Date.now(), contests: openContests },
    });
    return openContests;
  }

  /**
   * Posts a JSON body. Returns `isStored` (the API answered 2xx) and the HTTP `status`, or 0 when
   * the request failed. `isKeepalive` lets the post finish after the panel closes, and limits the
   * body to 64 KB. Never throws.
   */
  async #postJson(
    url: string,
    body: Record<string, unknown>,
    { isKeepalive = false }: { isKeepalive?: boolean } = {}
  ) {
    const status = await safeRun({
      callerFunction: async () => {
        const response = await fetch(url, {
          method: "POST",
          keepalive: isKeepalive,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(FEEDBACK_REQUEST_TIMEOUT_MS),
        });
        return response.status;
      },
      callerName: "FeedbackPromptService.postJson",
      errorCallback: () => 0,
    });
    const httpStatus = status ?? 0;
    return { isStored: httpStatus >= 200 && httpStatus < 300, status: httpStatus };
  }
}

export default new FeedbackPromptService();
