import test from "node:test";
import assert from "node:assert/strict";
import { DOUBLE_BACK_WINDOW_MS, shouldExitOnBackPress } from "../../src/lib/back-press.ts";

test("first back press never exits", () => {
  assert.equal(shouldExitOnBackPress(0, 1000), false);
});

test("second press within the window exits", () => {
  assert.equal(shouldExitOnBackPress(1000, 1000 + DOUBLE_BACK_WINDOW_MS - 1), true);
  assert.equal(shouldExitOnBackPress(1000, 1500), true);
});

test("second press after the window does not exit", () => {
  assert.equal(shouldExitOnBackPress(1000, 1000 + DOUBLE_BACK_WINDOW_MS), false);
  assert.equal(shouldExitOnBackPress(1000, 99999), false);
});

test("custom window is honored", () => {
  assert.equal(shouldExitOnBackPress(0 + 5000, 5000 + 400, 500), true);
  assert.equal(shouldExitOnBackPress(5000, 5000 + 600, 500), false);
});
