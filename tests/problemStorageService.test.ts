import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import "./support/srcAlias.ts";

const SLUG = "2030/A";

// Browser storage in memory, shared by the panels of all windows.
const storageEntries = new Map<string, string>();
Object.assign(globalThis, {
  chrome: { runtime: { getURL: () => "" } },
  localStorage: {
    get length() {
      return storageEntries.size;
    },
    key: (index: number) => [...storageEntries.keys()][index] ?? null,
    getItem: (key: string) => storageEntries.get(key) ?? null,
    setItem: (key: string, value: string) => storageEntries.set(key, String(value)),
    removeItem: (key: string) => storageEntries.delete(key),
  },
});

const { default: ProblemStorageService } =
  await import("src/utils/services/problem-storage-service");
const { getSavedCode, saveCode } = await import("src/utils/storage/codeStorage");
const { readTemplateWithCursor } = await import("src/utils/codeHandlers");

let editorCode = "";
const editor = {
  getValue: () => editorCode,
  getPosition: () => null,
  getModel: () => null,
} as unknown as Parameters<typeof ProblemStorageService.saveCodeForSlug>[1];

/**
 * Shows code in the editor of this panel, as after a change of the problem.
 */
const loadIntoPanel = (code: string) => {
  editorCode = code;
  ProblemStorageService.rememberLoadedCode(editor);
};

/**
 * Saves code for the same problem from the panel of another window.
 */
const saveInOtherWindow = (code: string) => saveCode(SLUG, code);

beforeEach(() => {
  storageEntries.clear();
  loadIntoPanel("");
});

describe("saveCodeForSlug with the same problem open in two windows", () => {
  test("should keep the newer code of the other window when this panel has no edit", () => {
    loadIntoPanel("old code");
    saveInOtherWindow("newer code");

    ProblemStorageService.saveCodeForSlug(SLUG, editor);

    assert.equal(getSavedCode(SLUG)?.code, "newer code");
  });

  test("should keep the newer code of the other window after an earlier save of this panel", () => {
    editorCode = "first edit";
    ProblemStorageService.saveCodeForSlug(SLUG, editor);
    saveInOtherWindow("newer code");

    ProblemStorageService.saveCodeForSlug(SLUG, editor);

    assert.equal(getSavedCode(SLUG)?.code, "newer code");
  });

  test("should save an edit of this panel over the code of the other window", () => {
    loadIntoPanel("old code");
    saveInOtherWindow("newer code");
    editorCode = "old code with an edit";

    ProblemStorageService.saveCodeForSlug(SLUG, editor);

    assert.equal(getSavedCode(SLUG)?.code, "old code with an edit");
  });

  test("should save code that was changed and changed back", () => {
    loadIntoPanel("old code");
    editorCode = "an edit";
    ProblemStorageService.saveCodeForSlug(SLUG, editor);
    editorCode = "old code";

    ProblemStorageService.saveCodeForSlug(SLUG, editor);

    assert.equal(getSavedCode(SLUG)?.code, "old code");
  });
});

describe("saveCodeForSlug before the first load of the editor", () => {
  beforeEach(() => {
    editorCode = "";
    ProblemStorageService.rememberLoadedCode(null);
    saveCode(SLUG, "saved code");
  });

  test("should keep the saved code while the editor is empty", () => {
    ProblemStorageService.saveCodeForSlug(SLUG, editor);

    assert.equal(getSavedCode(SLUG)?.code, "saved code");
  });

  test("should save code that the user already typed", () => {
    editorCode = "typed code";

    ProblemStorageService.saveCodeForSlug(SLUG, editor);

    assert.equal(getSavedCode(SLUG)?.code, "typed code");
  });
});

describe("saveCodeForSlug for a problem without saved code", () => {
  test("should save the loaded template", () => {
    loadIntoPanel("template");

    ProblemStorageService.saveCodeForSlug(SLUG, editor);

    assert.equal(getSavedCode(SLUG)?.code, "template");
  });
});

describe("hasNewerSavedCode with the same problem open in two windows", () => {
  test("should be true for code of the other window while this panel has no edit", () => {
    loadIntoPanel("old code");
    saveInOtherWindow("newer code");

    assert.equal(ProblemStorageService.hasNewerSavedCode(SLUG, editor), true);
  });

  test("should be false while this panel holds an edit", () => {
    loadIntoPanel("old code");
    saveInOtherWindow("newer code");
    editorCode = "old code with an edit";

    assert.equal(ProblemStorageService.hasNewerSavedCode(SLUG, editor), false);
  });

  test("should be false when the saved code is the shown code or is missing", () => {
    loadIntoPanel("template");
    assert.equal(ProblemStorageService.hasNewerSavedCode(SLUG, editor), false);

    saveInOtherWindow("template");
    assert.equal(ProblemStorageService.hasNewerSavedCode(SLUG, editor), false);
  });

  test("should be false when the saved code is a template that nobody edited", () => {
    saveInOtherWindow(readTemplateWithCursor("cpp").code);
    loadIntoPanel(readTemplateWithCursor("python").code);

    assert.equal(ProblemStorageService.hasNewerSavedCode(SLUG, editor), false);
  });
});
