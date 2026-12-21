import test from "node:test";
import assert from "node:assert/strict";
import {
  SCREEN_GUIDES,
  SCREEN_GUIDE_IDS,
  isScreenGuideId,
} from "@/features/screen-guides/screen-guides";

test("screen guide registry has stable unique ids and i18n keys", () => {
  assert.ok(SCREEN_GUIDE_IDS.length >= 20);
  const seen = new Set<string>();
  for (const id of SCREEN_GUIDE_IDS) {
    assert.equal(isScreenGuideId(id), true);
    assert.equal(seen.has(id), false);
    seen.add(id);
    const def = SCREEN_GUIDES[id];
    assert.equal(def.id, id);
    assert.equal(def.i18nKey, `screen_guides.${id}`);
  }
});

test("isScreenGuideId rejects unknown values", () => {
  assert.equal(isScreenGuideId("dashboard"), true);
  assert.equal(isScreenGuideId("unknown_screen"), false);
  assert.equal(isScreenGuideId(""), false);
  assert.equal(isScreenGuideId(null), false);
});

test("screen guide registry covers required product areas", () => {
  const required = [
    "dashboard",
    "transactions",
    "transaction_create",
    "transaction_edit",
    "budgets",
    "budget_create",
    "budget_edit",
    "goals",
    "saving_goal_create",
    "saving_goal_edit",
    "accounts",
    "categories",
    "stats",
    "settings",
    "restore_points",
    "currency_converter",
    "transfer_create",
  ];
  for (const id of required) {
    assert.equal(isScreenGuideId(id), true, `missing guide: ${id}`);
  }
});
