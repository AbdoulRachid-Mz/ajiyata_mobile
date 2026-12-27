import test from "node:test";
import assert from "node:assert/strict";
import { axisTicks, labelledIndexes } from "@/components/charts/scale";

test("axis steps are round and cover the maximum", () => {
  assert.deepEqual(axisTicks(12500), [0, 5000, 10000, 15000]);
  assert.deepEqual(axisTicks(0), [0, 1]);
});

test("the last label always shows and labels stay few", () => {
  const indexes = labelledIndexes(14, 5);
  assert.ok(indexes.has(13));
  assert.ok(indexes.size <= 5);
});
