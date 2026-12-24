import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import "./support/srcAlias.ts";

const { isCodeSharingOn, saveCodeSharing } = await import("src/utils/storage/codeSharingStorage");

const storedValues = new Map<string, string>();
globalThis.localStorage = {
  getItem: (key: string) => storedValues.get(key) ?? null,
  setItem: (key: string, value: string) => void storedValues.set(key, value),
  removeItem: (key: string) => void storedValues.delete(key),
} as Storage;

describe("code sharing choice", () => {
  beforeEach(() => storedValues.clear());

  test("is off for a user who never chose", () => {
    assert.equal(isCodeSharingOn(), false);
  });

  test("stays on after the user agrees, until the user turns it off", () => {
    saveCodeSharing(true);
    assert.equal(isCodeSharingOn(), true);
    saveCodeSharing(false);
    assert.equal(isCodeSharingOn(), false);
    assert.equal(storedValues.size, 0);
  });

  test("an unknown stored value shares nothing", () => {
    storedValues.set("codeSharing", "true");
    assert.equal(isCodeSharingOn(), false);
  });
});
