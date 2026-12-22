import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  addPageView,
  buildVisitsPayload,
  MAX_PAGE_VIEW_DAYS,
  MAX_VIEWS_PER_DAY,
  readDayToViewsMap,
  removeSentViews,
  resolveIstDay,
} from "../src/utils/pageViews.ts";

const identity = { installId: "8c6b3f0e-1d2a-4f5b-9c7d-0e1f2a3b4c5d", version: "1.6.2" };

describe("resolveIstDay", () => {
  test("a UTC evening is the next IST day after 18:30 UTC", () => {
    assert.equal(resolveIstDay(Date.parse("2026-12-22T18:29:59Z")), "2026-12-22");
    assert.equal(resolveIstDay(Date.parse("2026-12-22T18:30:00Z")), "2026-12-23");
  });

  test("an IST midnight that crosses a year", () => {
    assert.equal(resolveIstDay(Date.parse("2026-12-31T18:30:00Z")), "2027-01-01");
  });
});

describe("addPageView", () => {
  test("3 page loads on one day count 3 views", () => {
    let dayToViewsMap = {};
    for (let viewCount = 0; viewCount < 3; viewCount++) {
      dayToViewsMap = addPageView(dayToViewsMap, "2026-12-22");
    }
    assert.deepEqual(dayToViewsMap, { "2026-12-22": 3 });
  });

  test("keeps only the newest days", () => {
    let dayToViewsMap = {};
    for (let dayNumber = 1; dayNumber <= MAX_PAGE_VIEW_DAYS + 3; dayNumber++) {
      dayToViewsMap = addPageView(dayToViewsMap, `2026-12-${String(dayNumber).padStart(2, "0")}`);
    }
    const keptDays = Object.keys(dayToViewsMap);
    assert.equal(keptDays.length, MAX_PAGE_VIEW_DAYS);
    assert.equal(keptDays.sort()[0], "2026-12-04");
  });
});

describe("readDayToViewsMap", () => {
  test("keeps valid entries and drops the rest", () => {
    assert.deepEqual(
      readDayToViewsMap({
        "2026-12-22": 3,
        "2026-12-21": 0,
        bad: 4,
        "2026-12-20": 1.5,
        "2026-12-19": "2",
      }),
      { "2026-12-22": 3 }
    );
  });

  test("a missing or broken value reads as no views", () => {
    for (const storedValue of [undefined, null, "text", 7, ["2026-12-22"]]) {
      assert.deepEqual(readDayToViewsMap(storedValue), {}, String(storedValue));
    }
  });
});

describe("buildVisitsPayload", () => {
  test("sends the days in order with the handle, version and theme", () => {
    assert.deepEqual(
      buildVisitsPayload({
        ...identity,
        handle: "tourist",
        theme: "dark",
        dayToViewsMap: { "2026-12-22": 3, "2026-12-21": 1 },
      }),
      {
        ...identity,
        handle: "tourist",
        theme: "dark",
        days: [
          { day: "2026-12-21", views: 1 },
          { day: "2026-12-22", views: 3 },
        ],
      }
    );
  });

  test("a logged-out visitor sends no handle", () => {
    for (const handle of ["", "Unknown"]) {
      const visitsPayload = buildVisitsPayload({
        ...identity,
        handle,
        theme: "dark",
        dayToViewsMap: { "2026-12-22": 1 },
      });
      assert.equal(visitsPayload?.handle, null, handle);
    }
  });

  test("any theme other than dark is sent as light", () => {
    const visitsPayload = buildVisitsPayload({
      ...identity,
      handle: "a",
      theme: "custom",
      dayToViewsMap: { "2026-12-22": 1 },
    });
    assert.equal(visitsPayload?.theme, "light");
  });

  test("caps the views of a day", () => {
    const visitsPayload = buildVisitsPayload({
      ...identity,
      handle: "a",
      theme: "dark",
      dayToViewsMap: { "2026-12-22": 9000 },
    });
    assert.equal(visitsPayload?.days[0].views, MAX_VIEWS_PER_DAY);
  });

  test("no views means nothing to send", () => {
    assert.equal(
      buildVisitsPayload({ ...identity, handle: "a", theme: "dark", dayToViewsMap: {} }),
      null
    );
  });
});

describe("removeSentViews", () => {
  test("removes the sent days", () => {
    assert.deepEqual(
      removeSentViews({ "2026-12-22": 3 }, { days: [{ day: "2026-12-22", views: 3 }] }),
      {}
    );
  });

  test("keeps views that arrived during the post", () => {
    assert.deepEqual(
      removeSentViews({ "2026-12-22": 5 }, { days: [{ day: "2026-12-22", views: 3 }] }),
      {
        "2026-12-22": 2,
      }
    );
  });

  test("keeps the views over the cap for the next flush", () => {
    assert.deepEqual(
      removeSentViews(
        { "2026-12-22": 9000 },
        { days: [{ day: "2026-12-22", views: MAX_VIEWS_PER_DAY }] }
      ),
      { "2026-12-22": 9000 - MAX_VIEWS_PER_DAY }
    );
  });
});
