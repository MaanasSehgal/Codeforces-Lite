import { describe, test } from "node:test";
import assert from "node:assert/strict";
import "./support/srcAlias.ts";

const { isTestCasePassed } = await import("src/utils/outputMatch");

describe("isTestCasePassed", () => {
  const matchingCases = [
    ["the same text", "4", "4"],
    ["a final newline", "4\n", "4"],
    ["a space at the end of each line", "1 2 3 \n4 5 6 \n", "1 2 3\n4 5 6"],
    ["a space at the end of an expected line", "1 2\n3", "1 2 \n3"],
    ["Windows line ends", "1\r\n2\r\n", "1\n2"],
    ["empty lines at both ends", "\n1\n2\n\n", "1\n2"],
  ];
  for (const [description, output, expectedOutput] of matchingCases) {
    test(`should match with ${description}`, () => {
      assert.equal(isTestCasePassed({ Output: output, ExpectedOutput: expectedOutput }), true);
    });
  }

  const differentCases = [
    ["another value", "1 2 4", "1 2 3"],
    ["values on other lines", "1 2 3", "1\n2\n3"],
    ["two spaces between values", "1  2", "1 2"],
    ["a space at the start of a later line", "1\n 2", "1\n2"],
    ["an empty line in the middle", "1\n\n2", "1\n2"],
    ["a missing last line", "1\n2", "1\n2\n3"],
  ];
  for (const [description, output, expectedOutput] of differentCases) {
    test(`should not match with ${description}`, () => {
      assert.equal(isTestCasePassed({ Output: output, ExpectedOutput: expectedOutput }), false);
    });
  }

  test("should follow the verdict of the backend over the text", () => {
    assert.equal(isTestCasePassed({ Output: "YES", ExpectedOutput: "Yes", IsPassed: true }), true);
    assert.equal(isTestCasePassed({ Output: "1", ExpectedOutput: "1", IsPassed: false }), false);
  });

  test("should not match a missing output with an expected one", () => {
    assert.equal(isTestCasePassed({ ExpectedOutput: "1" }), false);
  });

  test("should compare 1,000,000 spaces before a letter in under a second", () => {
    const startMs = performance.now();

    assert.equal(
      isTestCasePassed({ Output: `${" ".repeat(1_000_000)}x\n1`, ExpectedOutput: "1" }),
      false
    );
    assert.ok(performance.now() - startMs < 1000);
  });
});
