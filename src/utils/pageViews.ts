/**
 * Rules for the daily Codeforces page view counts: the IST day of a view, the local counts, and
 * what a flush sends. This module has no imports, so `node --test` loads it.
 */

/**
 * Offset of Indian Standard Time from UTC in milliseconds. IST has no daylight saving time.
 */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/**
 * Days of counts that the extension keeps and sends. Older days are dropped unsent.
 */
export const MAX_PAGE_VIEW_DAYS = 14;

/**
 * Views of one day that one flush sends at most.
 */
export const MAX_VIEWS_PER_DAY = 5000;

/**
 * Least time in milliseconds between two flushes of the page view counts.
 */
export const PAGE_VIEW_FLUSH_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Page views per IST day, keyed by day as `YYYY-MM-DD`.
 */
export type DayToViewsMap = Record<string, number>;

/**
 * The body of one post to the visits API.
 */
export type VisitsPayload = {
  installId: string;
  handle: string | null;
  version: string;
  theme: "dark" | "light";
  days: { day: string; views: number }[];
};

/**
 * Returns the IST calendar day of a time, as `YYYY-MM-DD`.
 *
 * @param {number} timeMs - Milliseconds since the epoch.
 */
export const resolveIstDay = (timeMs: number) =>
  new Date(timeMs + IST_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Returns the counts after one more view on `day`. Keeps only the newest days, so a browser
 * that never reaches the API holds a small, fixed amount of data.
 */
export const addPageView = (dayToViewsMap: DayToViewsMap, day: string): DayToViewsMap => {
  const updatedMap = { ...dayToViewsMap, [day]: (dayToViewsMap[day] ?? 0) + 1 };
  const keptDays = Object.keys(updatedMap).sort().slice(-MAX_PAGE_VIEW_DAYS);
  return Object.fromEntries(keptDays.map((keptDay) => [keptDay, updatedMap[keptDay]]));
};

/**
 * Reads stored counts. A missing or broken value, and any entry that is not a positive whole
 * number of views on a `YYYY-MM-DD` day, reads as no views.
 *
 * @param {unknown} storedValue - The value from extension storage.
 */
export const readDayToViewsMap = (storedValue: unknown): DayToViewsMap => {
  if (!storedValue || typeof storedValue !== "object" || Array.isArray(storedValue)) {
    return {};
  }
  const validEntries = Object.entries(storedValue).filter(
    ([day, views]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isInteger(views) && views > 0
  );
  return Object.fromEntries(validEntries);
};

/**
 * Builds the body of a flush. Returns null when there is nothing to send. A handle that is
 * empty or "Unknown" is sent as null, so a logged-out visitor counts by the install id.
 */
export const buildVisitsPayload = ({
  installId,
  handle,
  version,
  theme,
  dayToViewsMap,
}: {
  installId: string;
  handle: string;
  version: string;
  theme: string;
  dayToViewsMap: DayToViewsMap;
}): VisitsPayload | null => {
  const days = Object.keys(dayToViewsMap)
    .sort()
    .map((day) => ({ day, views: Math.min(dayToViewsMap[day], MAX_VIEWS_PER_DAY) }));
  if (days.length === 0) {
    return null;
  }
  const isLoggedIn = handle !== "" && handle !== "Unknown";
  return {
    installId,
    handle: isLoggedIn ? handle : null,
    version,
    theme: theme === "dark" ? "dark" : "light",
    days,
  };
};

/**
 * Returns the counts after a flush that the API stored. Views that arrived during the post stay
 * for the next flush.
 */
export const removeSentViews = (
  currentMap: DayToViewsMap,
  { days }: Pick<VisitsPayload, "days">
): DayToViewsMap => {
  const updatedMap = { ...currentMap };
  for (const { day, views } of days) {
    const remainingViews = (updatedMap[day] ?? 0) - views;
    if (remainingViews > 0) {
      updatedMap[day] = remainingViews;
    } else {
      delete updatedMap[day];
    }
  }
  return updatedMap;
};
