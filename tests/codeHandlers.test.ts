import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import "./support/srcAlias.ts";

const storedValues = new Map<string, string>();
Object.assign(globalThis, {
  chrome: { runtime: { getURL: () => "" } },
  localStorage: {
    getItem: (key: string) => storedValues.get(key) ?? null,
    setItem: (key: string, value: string) => void storedValues.set(key, value),
    removeItem: (key: string) => void storedValues.delete(key),
    key: (position: number) => [...storedValues.keys()][position] ?? null,
    get length() {
      return storedValues.size;
    },
  },
});

const { isUntouchedTemplate, readCodeOfProblem, readTemplateWithCursor } =
  await import("src/utils/codeHandlers");
const { saveCode } = await import("src/utils/storage/codeStorage");
const { resetTemplate, saveTemplate } = await import("src/utils/storage/templateStorage");

beforeEach(() => storedValues.clear());

describe("isUntouchedTemplate", () => {
  test("holds for blank code and for the template of any language", () => {
    for (const code of [
      "",
      " \n",
      ...["cpp", "go"].map((name) => readTemplateWithCursor(name).code),
    ]) {
      assert.equal(isUntouchedTemplate(code), true, code);
    }
  });

  test("holds for a template that the user saved", () => {
    saveTemplate("python", "import math\n$0");
    assert.equal(isUntouchedTemplate("import math\n"), true);
  });

  test("fails for a template with one more character", () => {
    assert.equal(isUntouchedTemplate(`${readTemplateWithCursor("cpp").code}x`), false);
  });
});

describe("resetTemplate", () => {
  test("gives one language its default again and keeps the others", () => {
    saveTemplate("cpp", "mine");
    saveTemplate("java", "also mine");
    resetTemplate("cpp");
    assert.match(readTemplateWithCursor("cpp").code, /bits\/stdc/);
    assert.equal(readTemplateWithCursor("java").code, "also mine");
  });

  test("does not bring back the single template of an old version", () => {
    storedValues.set("template", "old one");
    resetTemplate("cpp");
    assert.match(readTemplateWithCursor("cpp").code, /bits\/stdc/);
  });
});

describe("readCodeOfProblem", () => {
  test("a problem without saved code opens with the template of the language", () => {
    assert.deepEqual(readCodeOfProblem("1/A", "java"), readTemplateWithCursor("java"));
  });

  test("a saved untouched template of another language gives way", () => {
    saveCode("1/A", readTemplateWithCursor("cpp").code, 3);
    assert.deepEqual(readCodeOfProblem("1/A", "python"), readTemplateWithCursor("python"));
  });

  test("code that the user wrote stays in every language", () => {
    saveCode("1/A", "int main() {}", 4);
    assert.equal(readCodeOfProblem("1/A", "python").code, "int main() {}");
  });
});
