import test from "node:test";
import assert from "node:assert/strict";
import { getLocalizedCategoryName } from "../../../src/lib/i18n/category-name.ts";

const t = ((key: string) => {
  const map: Record<string, string> = { "categories.food": "Food", "common.other": "Other" };
  return map[key] ?? key;
}) as any;

test("uses stableKey translation when present", () => {
  assert.equal(
    getLocalizedCategoryName(t, { name: "Alimentation", stableKey: "categories.food" } as any),
    "Food"
  );
});

test("falls back to stored name for user categories", () => {
  assert.equal(getLocalizedCategoryName(t, { name: "My Shop", stableKey: null } as any), "My Shop");
});

test("falls back to translated other when missing", () => {
  assert.equal(getLocalizedCategoryName(t, null), "Other");
  assert.equal(getLocalizedCategoryName(t, undefined), "Other");
});
