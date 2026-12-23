import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import vm from "node:vm";
import assert from "node:assert/strict";
import babel from "@babel/core";

const SOURCE_URL = new URL("../src/utils/dom/getTimeLimit.ts", import.meta.url);

// The presets of `webpack.config.js`, so the page gets the function that the real build ships.
const { code: builtCode } = babel.transformSync(readFileSync(SOURCE_URL, "utf8"), {
  filename: "getTimeLimit.ts",
  presets: ["@babel/preset-env", "@babel/preset-typescript"],
  babelrc: false,
  configFile: false,
});

/**
 * Reads the time limit from a page with this text beside the limit, or from a page without one
 * when the text is null. As in Chrome, only the source of the injected function reaches the page.
 */
const readTimeLimit = async (timeLimitText: string | null): Promise<number> => {
  const document = {
    querySelector: () => (timeLimitText === null ? null : { textContent: timeLimitText }),
  };
  const executeScript = async ({ func }: { func: () => number }) => [
    { result: vm.runInNewContext(`(${func.toString()})()`, { document }) },
  ];

  const builtModule: { getTimeLimit?: (tabId: number) => Promise<number> } = {};
  new Function("exports", "require", builtCode!)(builtModule, () => ({
    browserAPI: { scripting: { executeScript } },
  }));
  return builtModule.getTimeLimit!(1);
};

describe("getTimeLimit", () => {
  const pageTextToSeconds: [string | null, number][] = [
    ["time limit per test2 seconds", 2],
    ["time limit per test1.5 seconds", 1.5],
    ["time limit per test1 second", 1],
    ["time limit per test250 ms", 0.25],
    ["time limit per test500 milliseconds", 0.5],
    ["ограничение по времени на тест2 секунды", 2],
    ["ограничение по времени на тест250 миллисекунд", 0.25],
    ["time limit per test", 0],
    [null, 0],
  ];
  pageTextToSeconds.forEach(([pageText, expectedSeconds]) => {
    test(`should read ${expectedSeconds} s from "${pageText}"`, async () => {
      assert.equal(await readTimeLimit(pageText), expectedSeconds);
    });
  });
});
