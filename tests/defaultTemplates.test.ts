import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TEMPLATES,
  readSavedTemplates,
  resolveTemplate,
} from "../src/data/defaultTemplates.ts";

const EDITOR_LANGUAGES = [
  "cpp",
  "java",
  "python",
  "pypy",
  "javascript",
  "kotlin",
  "go",
  "rust",
  "ruby",
];

describe("DEFAULT_TEMPLATES", () => {
  test("every editor language has a default with one caret marker", () => {
    for (const language of EDITOR_LANGUAGES) {
      const template = DEFAULT_TEMPLATES[language];
      assert.ok(template, language);
      assert.equal(template.split("$0").length - 1, 1, language);
    }
  });

  test("the Java default declares class Main, which Run needs", () => {
    assert.match(DEFAULT_TEMPLATES.java, /public class Main\b/);
  });
});

describe("resolveTemplate", () => {
  test("a saved template wins over the default", () => {
    assert.equal(resolveTemplate({ cpp: "mine" }, "cpp"), "mine");
  });

  test("a language without a saved template gets its default", () => {
    assert.equal(resolveTemplate({ cpp: "mine" }, "python"), DEFAULT_TEMPLATES.python);
  });

  test("an empty saved template stays empty, because the user chose it", () => {
    assert.equal(resolveTemplate({ cpp: "" }, "cpp"), "");
  });

  test("an unknown language gets an empty template", () => {
    assert.equal(resolveTemplate({}, "brainfuck"), "");
  });
});

describe("readSavedTemplates", () => {
  test("reads the stored map", () => {
    assert.deepEqual(readSavedTemplates('{"cpp":"a","java":"b"}', null, "cpp"), {
      cpp: "a",
      java: "b",
    });
  });

  test("moves the old single template into the language the user had", () => {
    assert.deepEqual(readSavedTemplates(null, "old", "java"), { java: "old" });
  });

  test("a saved template of that language wins over the old single one", () => {
    assert.deepEqual(readSavedTemplates('{"java":"new"}', "old", "java"), { java: "new" });
  });

  test("a broken stored value reads as no templates and keeps the old one", () => {
    for (const storedValue of ["not json", "[]", "7", "null"]) {
      assert.deepEqual(readSavedTemplates(storedValue, "old", "cpp"), { cpp: "old" }, storedValue);
    }
  });

  test("drops entries that are not strings", () => {
    assert.deepEqual(readSavedTemplates('{"cpp":"a","java":5}', null, "cpp"), { cpp: "a" });
  });
});
