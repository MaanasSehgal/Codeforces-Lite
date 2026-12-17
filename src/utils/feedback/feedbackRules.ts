/**
 * @fileoverview Pure rules of the feedback prompt: when the card shows, how the next prompt
 * time is chosen, and whether a problem page belongs to a running contest. It has no storage,
 * network or clock access: callers pass the time and the random number.
 */
import { FEEDBACK_PROMPT_RULES } from "src/data/constants";
import { isBoolean, isNumber, isObject, isString } from "src/utils/typeChecks";

const MS_PER_HOUR = 60 * 60 * 1000;

const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Matches an address with one at sign and a dot in the host. The backend does the strict check.
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Phase of a contest that accepts submissions.
 */
const CONTEST_CODING_PHASE = "CODING";

/**
 * Phase of a contest that has ended. The contest cache drops these contests.
 */
const CONTEST_FINISHED_PHASE = "FINISHED";

/**
 * Matches the contest id in a Codeforces /contest/ or /problemset/problem/ URL. The id is in
 * group 1 or group 2.
 */
const CONTEST_PAGE_PATTERN =
  /^https?:\/\/(?:[\w-]+\.)?codeforces\.com\/(?:contest\/(\d+)(?:\/|$)|problemset\/problem\/(\d+)\/)/;

/**
 * Matches a Codeforces gym or group URL. A gym or group contest is not in the public contest list.
 */
const EXCLUDED_PAGE_PATTERN = /^https?:\/\/(?:[\w-]+\.)?codeforces\.com\/(?:gym|group)\//;

/**
 * Matches the Codeforces page that a report may name as its problem page.
 */
const REPORT_PROBLEM_URL_PATTERN = /^https:\/\/(?:[\w-]+\.)?codeforces\.(?:com|ml|net)\//;

/**
 * Actions that the funnel records.
 * - SHOWN: the card appeared.
 * - SNOOZED: the user chose "Not now".
 * - NEVER: the user chose "Don't ask again".
 * - RATE_CLICKED: the user opened the Chrome Web Store reviews page.
 * - FORM_OPENED: the user opened the feedback form.
 * - FORM_SENT: the backend stored a report.
 */
export const FEEDBACK_EVENT_ACTIONS = Object.freeze({
  SHOWN: "shown",
  SNOOZED: "snoozed",
  NEVER: "never",
  RATE_CLICKED: "rate_clicked",
  FORM_OPENED: "form_opened",
  FORM_SENT: "form_sent",
} as const);

/**
 * Where an action started.
 * - PROMPT: the card in the panel.
 * - SETTINGS: an entry in Settings.
 */
export const FEEDBACK_ORIGINS = Object.freeze({
  PROMPT: "prompt",
  SETTINGS: "settings",
} as const);

/**
 * Why the card shows or stays hidden. Only SHOW shows the card.
 * - ANSWERED: the user answered.
 * - SESSION_SHOWN: the card already showed in this panel session.
 * - NOT_SCHEDULED: the use count is below the threshold.
 * - NOT_YET_ELIGIBLE: the jittered delay is not over.
 * - SNOOZED: the user chose "Not now" and the snooze is not over.
 * - MAX_SHOWS: the card showed the most times that the rules allow.
 * - CONTEST_PAGE_EXCLUDED: the active tab is a gym or group page.
 * - CONTEST_RUNNING: the active tab is a problem of a running contest.
 * - CONTEST_UNKNOWN: the active tab is a contest page and the contest list is unavailable.
 * - SHOW: every rule allows the card.
 */
export const FEEDBACK_CARD_DECISIONS = Object.freeze({
  ANSWERED: "ANSWERED",
  SESSION_SHOWN: "SESSION_SHOWN",
  NOT_SCHEDULED: "NOT_SCHEDULED",
  NOT_YET_ELIGIBLE: "NOT_YET_ELIGIBLE",
  SNOOZED: "SNOOZED",
  MAX_SHOWS: "MAX_SHOWS",
  CONTEST_PAGE_EXCLUDED: "CONTEST_PAGE_EXCLUDED",
  CONTEST_RUNNING: "CONTEST_RUNNING",
  CONTEST_UNKNOWN: "CONTEST_UNKNOWN",
  SHOW: "SHOW",
} as const);

/**
 * Result of the running contest check for one page.
 * - NOT_CONTEST_PAGE: the page is not a contest or problemset problem, and not gym or group.
 * - EXCLUDED_PAGE: the page is under /gym/ or /group/. The card never shows there.
 * - NOT_RUNNING: the contest is not in its coding phase.
 * - RUNNING: the contest is in its coding phase.
 * - UNKNOWN: the page needs the contest list and the list is unavailable.
 */
export const CONTEST_CHECK_RESULTS = Object.freeze({
  NOT_CONTEST_PAGE: "NOT_CONTEST_PAGE",
  EXCLUDED_PAGE: "EXCLUDED_PAGE",
  NOT_RUNNING: "NOT_RUNNING",
  RUNNING: "RUNNING",
  UNKNOWN: "UNKNOWN",
} as const);

/**
 * What a report is about. The values are the `kind` field of the report API.
 * - BUG_RUN: a bug in a run.
 * - BUG_SUBMIT: a bug in a submit.
 * - BUG_OTHER: a bug elsewhere.
 * - IDEA: a feature idea.
 * - OTHER: anything else.
 */
export const FEEDBACK_REPORT_KINDS = Object.freeze({
  BUG_RUN: "bug_run",
  BUG_SUBMIT: "bug_submit",
  BUG_OTHER: "bug_other",
  IDEA: "idea",
  OTHER: "other",
} as const);

/**
 * Shortest and longest report text in characters, and the most code bytes a report carries.
 */
export const FEEDBACK_TEXT_MIN_LENGTH = 10;
export const FEEDBACK_TEXT_MAX_LENGTH = 4000;
export const FEEDBACK_CODE_MAX_BYTES = 64 * 1024;
export const FEEDBACK_EMAIL_MAX_LENGTH = 200;
export const FEEDBACK_PROBLEM_URL_MAX_LENGTH = 500;

/**
 * Most bytes that the JSON form of the attached code takes. It keeps the whole report under the
 * 96 KB body limit of the API, because JSON escapes make code longer.
 */
export const FEEDBACK_CODE_MAX_ENCODED_BYTES = 90 * 1024;

export type FeedbackReportKind = (typeof FEEDBACK_REPORT_KINDS)[keyof typeof FEEDBACK_REPORT_KINDS];

export type FeedbackEventAction =
  (typeof FEEDBACK_EVENT_ACTIONS)[keyof typeof FEEDBACK_EVENT_ACTIONS];

export type FeedbackOrigin = (typeof FEEDBACK_ORIGINS)[keyof typeof FEEDBACK_ORIGINS];

export type FeedbackCardDecision =
  (typeof FEEDBACK_CARD_DECISIONS)[keyof typeof FEEDBACK_CARD_DECISIONS];

export type ContestCheckResult = (typeof CONTEST_CHECK_RESULTS)[keyof typeof CONTEST_CHECK_RESULTS];

/**
 * The numbers that set when the card shows: the shape of `FEEDBACK_PROMPT_RULES`. Hours and days
 * are the units of the constant.
 */
export type FeedbackPromptRules = typeof FEEDBACK_PROMPT_RULES;

/**
 * The prompt state of this browser. Times are epoch milliseconds.
 * `eligibleAt` is null until the use count reaches the threshold.
 */
export type FeedbackState = {
  useCount: number;
  eligibleAt: number | null;
  snoozedUntil: number;
  showCount: number;
  isAnswered: boolean;
};

/**
 * A contest that has not finished, as kept from the Codeforces contest list. Seconds are Unix time.
 */
export type OpenContest = {
  id: number;
  phase: string;
  startTimeSeconds?: number;
  durationSeconds?: number;
};

/**
 * State of a browser that never used the prompt.
 */
export const EMPTY_FEEDBACK_STATE: FeedbackState = Object.freeze({
  useCount: 0,
  eligibleAt: null,
  snoozedUntil: 0,
  showCount: 0,
  isAnswered: false,
});

/**
 * Returns a state from a stored value. A missing or invalid field takes its empty value. A time
 * more than its own longest delay after `now` (a clock that ran ahead) is cut back to that delay,
 * so a wrong clock never blocks the card for good.
 */
export const normalizeFeedbackState = (
  storedValue: unknown,
  rules: FeedbackPromptRules,
  now: number
): FeedbackState => {
  if (!isObject(storedValue)) {
    return { ...EMPTY_FEEDBACK_STATE };
  }
  const { useCount, eligibleAt, snoozedUntil, showCount, isAnswered } = storedValue;
  const { jitterMaxHours, snoozeDays } = rules;
  return {
    useCount: pickNumber(useCount, 0, EMPTY_FEEDBACK_STATE.useCount),
    eligibleAt: isNumber(eligibleAt)
      ? Math.min(eligibleAt, now + jitterMaxHours * MS_PER_HOUR)
      : null,
    snoozedUntil: Math.min(
      pickNumber(snoozedUntil, 0, EMPTY_FEEDBACK_STATE.snoozedUntil),
      now + snoozeDays * MS_PER_DAY
    ),
    showCount: pickNumber(showCount, 0, EMPTY_FEEDBACK_STATE.showCount),
    isAnswered: isBoolean(isAnswered) ? isAnswered : EMPTY_FEEDBACK_STATE.isAnswered,
  };
};

/**
 * Returns the state after one more run or submit.
 */
export const countFeedbackUse = (state: FeedbackState): FeedbackState => ({
  ...state,
  useCount: state.useCount + 1,
});

/**
 * Returns the state with `eligibleAt` set when the use count has reached `minUses` and no time is
 * set yet. The delay is `jitterMinHours` plus `randomFraction` of the span to `jitterMaxHours`.
 *
 * @param randomFraction - A number from 0 up to, not including, 1.
 */
export const scheduleFeedbackEligibility = (
  state: FeedbackState,
  rules: FeedbackPromptRules,
  now: number,
  randomFraction: number
): FeedbackState => {
  const { useCount, eligibleAt } = state;
  const { minUses, jitterMinHours, jitterMaxHours } = rules;
  if (eligibleAt !== null || useCount < minUses) {
    return state;
  }
  const delayHours = jitterMinHours + randomFraction * (jitterMaxHours - jitterMinHours);
  return { ...state, eligibleAt: now + Math.round(delayHours * MS_PER_HOUR) };
};

/**
 * Returns the state after a funnel action. SHOWN counts a show. SNOOZED sets the snooze end.
 * NEVER, RATE_CLICKED and FORM_SENT from the card mark the user as answered. The same actions
 * from Settings do not.
 */
export const applyFeedbackAction = (
  state: FeedbackState,
  action: FeedbackEventAction,
  origin: FeedbackOrigin,
  rules: FeedbackPromptRules,
  now: number
): FeedbackState => {
  const { SHOWN, SNOOZED, NEVER, RATE_CLICKED, FORM_SENT } = FEEDBACK_EVENT_ACTIONS;
  if (action === SHOWN) {
    return { ...state, showCount: state.showCount + 1 };
  }
  if (action === SNOOZED) {
    return { ...state, snoozedUntil: now + rules.snoozeDays * MS_PER_DAY };
  }
  const isAnsweringAction = [NEVER, RATE_CLICKED, FORM_SENT].some(
    (answeringAction) => answeringAction === action
  );
  if (isAnsweringAction && origin === FEEDBACK_ORIGINS.PROMPT) {
    return { ...state, isAnswered: true };
  }
  return state;
};

/**
 * Input of `decideFeedbackCard`.
 */
type FeedbackCardDecisionInput = {
  state: FeedbackState;
  rules: FeedbackPromptRules;
  now: number;
  isShownThisSession: boolean;
  contestCheck: ContestCheckResult;
};

/**
 * Returns FEEDBACK_CARD_DECISIONS.SHOW when every rule allows the card, else the first rule that
 * blocks it. The caller calls it right after an Accepted run only.
 */
export const decideFeedbackCard = ({
  state,
  rules,
  now,
  isShownThisSession,
  contestCheck,
}: FeedbackCardDecisionInput): FeedbackCardDecision => {
  const {
    ANSWERED,
    SESSION_SHOWN,
    NOT_SCHEDULED,
    NOT_YET_ELIGIBLE,
    SNOOZED,
    MAX_SHOWS,
    CONTEST_PAGE_EXCLUDED,
    CONTEST_RUNNING,
    CONTEST_UNKNOWN,
    SHOW,
  } = FEEDBACK_CARD_DECISIONS;
  const { isAnswered, eligibleAt, snoozedUntil, showCount } = state;
  const { maxShows } = rules;
  if (isAnswered) {
    return ANSWERED;
  }
  if (isShownThisSession) {
    return SESSION_SHOWN;
  }
  if (eligibleAt === null) {
    return NOT_SCHEDULED;
  }
  if (now < eligibleAt) {
    return NOT_YET_ELIGIBLE;
  }
  if (now < snoozedUntil) {
    return SNOOZED;
  }
  if (showCount >= maxShows) {
    return MAX_SHOWS;
  }
  if (contestCheck === CONTEST_CHECK_RESULTS.EXCLUDED_PAGE) {
    return CONTEST_PAGE_EXCLUDED;
  }
  if (contestCheck === CONTEST_CHECK_RESULTS.RUNNING) {
    return CONTEST_RUNNING;
  }
  if (contestCheck === CONTEST_CHECK_RESULTS.UNKNOWN) {
    return CONTEST_UNKNOWN;
  }
  return SHOW;
};

/**
 * Returns the contests that have not finished from a Codeforces `contest.list` reply. Returns
 * null when the reply is not a successful list, so the caller treats the list as unavailable.
 */
export const extractOpenContests = (reply: unknown): OpenContest[] | null => {
  if (!isObject(reply)) {
    return null;
  }
  const { status, result: contestEntries } = reply;
  if (status !== "OK" || !Array.isArray(contestEntries)) {
    return null;
  }
  return contestEntries
    .filter((contest): contest is Record<string, unknown> => {
      if (!isObject(contest)) {
        return false;
      }
      const { id, phase } = contest;
      return isNumber(id) && isString(phase) && phase !== CONTEST_FINISHED_PHASE;
    })
    .map(({ id, phase, startTimeSeconds, durationSeconds }) => ({
      id: id as number,
      phase: phase as string,
      startTimeSeconds: isNumber(startTimeSeconds) ? startTimeSeconds : undefined,
      durationSeconds: isNumber(durationSeconds) ? durationSeconds : undefined,
    }));
};

/**
 * Returns true when the page is a /contest/ or /problemset/problem/ page, so the contest check
 * needs the contest list.
 */
export const isContestListPage = (pageUrl: string) => CONTEST_PAGE_PATTERN.test(pageUrl);

/**
 * Returns the contest check of a page URL. A gym or group page is excluded without a list. A page
 * that needs no list is NOT_CONTEST_PAGE. A contest id that the open contests do not list is not running.
 *
 * @param openContests - The unfinished contests, or null when the list is unavailable.
 */
export const checkRunningContest = (
  pageUrl: string,
  openContests: OpenContest[] | null,
  now: number
): ContestCheckResult => {
  if (EXCLUDED_PAGE_PATTERN.test(pageUrl)) {
    return CONTEST_CHECK_RESULTS.EXCLUDED_PAGE;
  }
  const [, contestPageId, problemsetPageId] = CONTEST_PAGE_PATTERN.exec(pageUrl) ?? [];
  const contestId = contestPageId ?? problemsetPageId;
  if (!contestId) {
    return CONTEST_CHECK_RESULTS.NOT_CONTEST_PAGE;
  }
  if (!openContests) {
    return CONTEST_CHECK_RESULTS.UNKNOWN;
  }
  const contest = openContests.find(({ id }) => id === Number(contestId));
  return contest && isContestRunning(contest, now)
    ? CONTEST_CHECK_RESULTS.RUNNING
    : CONTEST_CHECK_RESULTS.NOT_RUNNING;
};

/**
 * Returns the message that tells the user what to fix in a report, or null when the report is
 * valid. The text length counts after trimming. An empty email is valid.
 */
export const validateFeedbackDraft = ({ text, email }: { text: string; email: string }) => {
  const trimmedLength = text.trim().length;
  if (trimmedLength < FEEDBACK_TEXT_MIN_LENGTH) {
    return `Write at least ${FEEDBACK_TEXT_MIN_LENGTH} characters.`;
  }
  if (trimmedLength > FEEDBACK_TEXT_MAX_LENGTH) {
    return `Use at most ${FEEDBACK_TEXT_MAX_LENGTH} characters.`;
  }
  const trimmedEmail = email.trim();
  if (trimmedEmail.length > FEEDBACK_EMAIL_MAX_LENGTH) {
    return `Use at most ${FEEDBACK_EMAIL_MAX_LENGTH} characters in the email.`;
  }
  if (trimmedEmail && !EMAIL_PATTERN.test(trimmedEmail)) {
    return "Enter a valid email address, or leave it empty.";
  }
  return null;
};

/**
 * Returns true when the URL is a page that the report API accepts as `problemUrl`.
 */
export const isFeedbackProblemUrl = (pageUrl: string) =>
  pageUrl.length <= FEEDBACK_PROBLEM_URL_MAX_LENGTH && REPORT_PROBLEM_URL_PATTERN.test(pageUrl);

/**
 * Returns true when the code fits in a report: at most 64 KB, and a JSON form that keeps the
 * report body under the API limit.
 */
export const isFeedbackCodeAttachable = (code: string) => {
  const encoder = new TextEncoder();
  return (
    encoder.encode(code).length <= FEEDBACK_CODE_MAX_BYTES &&
    encoder.encode(JSON.stringify(code)).length <= FEEDBACK_CODE_MAX_ENCODED_BYTES
  );
};

/**
 * Returns the message for a report that the API did not store. `status` is the HTTP status, or 0
 * when the request did not reach the API.
 */
export const describeReportFailure = (status: number) => {
  if (status === 400 || status === 413) {
    return "The server did not accept this report. Shorten the message or detach the code, then try again.";
  }
  if (status === 429) {
    return "Too many reports from your network. Try again later.";
  }
  return "Could not send your feedback. Check your connection and try again.";
};

/**
 * Returns the number when it is a finite number of at least the minimum, else the fallback.
 */
const pickNumber = (candidate: unknown, minimum: number, fallback: number) =>
  isNumber(candidate) && Number.isFinite(candidate) && candidate >= minimum ? candidate : fallback;

/**
 * Returns true when the contest is in its coding phase, or when its own start and length put
 * the time inside it. The time test keeps a long-cached list correct across a contest start.
 */
const isContestRunning = (
  { phase, startTimeSeconds, durationSeconds }: OpenContest,
  now: number
) => {
  if (phase === CONTEST_CODING_PHASE) {
    return true;
  }
  if (!isNumber(startTimeSeconds) || !isNumber(durationSeconds)) {
    return false;
  }
  const nowSeconds = now / 1000;
  return nowSeconds >= startTimeSeconds && nowSeconds < startTimeSeconds + durationSeconds;
};
