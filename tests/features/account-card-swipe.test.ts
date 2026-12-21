import test from "node:test";
import assert from "node:assert/strict";
import {
  SWIPE_ACTION_WIDTH,
  __resetOpenAccountCardForTests,
  clampAccountSwipeTranslation,
  getOpenAccountCardId,
  resolveAccountSwipeOpen,
  setOpenAccountCardId,
  subscribeOpenAccountCard,
} from "../../src/features/accounts/account-card-swipe.ts";

test("swipe opening is right-to-left in LTR and mirrored in RTL", () => {
  // LTR: drag left (negative translation) reveals the right-side actions.
  assert.equal(resolveAccountSwipeOpen({ translationX: -70, velocityX: 0, isRTL: false }), true);
  assert.equal(resolveAccountSwipeOpen({ translationX: 70, velocityX: 0, isRTL: false }), false);
  assert.equal(resolveAccountSwipeOpen({ translationX: 10, velocityX: -600, isRTL: false }), true);
  // RTL mirrors: drag right (positive translation) reveals the left-side actions.
  assert.equal(resolveAccountSwipeOpen({ translationX: 70, velocityX: 0, isRTL: true }), true);
  assert.equal(resolveAccountSwipeOpen({ translationX: -70, velocityX: 0, isRTL: true }), false);
});

test("translation clamps to action width in both directions", () => {
  assert.equal(clampAccountSwipeTranslation(-500, false), -SWIPE_ACTION_WIDTH);
  assert.equal(clampAccountSwipeTranslation(500, false), 0);
  assert.equal(clampAccountSwipeTranslation(500, true), SWIPE_ACTION_WIDTH);
  assert.equal(clampAccountSwipeTranslation(-500, true), 0);
  assert.equal(clampAccountSwipeTranslation(-42, false), -42);
  assert.equal(clampAccountSwipeTranslation(42, true), 42);
});

test("only one account card can be open at a time", () => {
  __resetOpenAccountCardForTests();
  const seen: Array<string | null> = [];
  const unsubscribe = subscribeOpenAccountCard((id) => seen.push(id));
  setOpenAccountCardId("a");
  setOpenAccountCardId("b");
  setOpenAccountCardId("b");
  setOpenAccountCardId(null);
  assert.deepEqual(seen, ["a", "b", null]);
  assert.equal(getOpenAccountCardId(), null);
  unsubscribe();
  setOpenAccountCardId("c");
  assert.deepEqual(seen, ["a", "b", null]);
  __resetOpenAccountCardForTests();
});
