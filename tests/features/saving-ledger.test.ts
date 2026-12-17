import test from "node:test";
import assert from "node:assert/strict";
import {
  computeGoalAmount,
  findEntryByIdempotencyKey,
  findReversalFor,
  needsOpeningBaseline,
  nextGoalStatus,
  signedEntryAmount,
  validateLedgerAmount,
  type GoalEntryLike,
} from "../../src/features/saving-goals/ledger.ts";

const entry = (overrides: Partial<GoalEntryLike> & { id: string }): GoalEntryLike => ({
  kind: "contribution",
  amount: 0,
  reversesEntryId: null,
  reversesKind: null,
  idempotencyKey: null,
  ...overrides,
});

test("signedEntryAmount signs each kind", () => {
  assert.equal(signedEntryAmount(entry({ id: "1", kind: "contribution", amount: 100 })), 100);
  assert.equal(signedEntryAmount(entry({ id: "2", kind: "opening", amount: 50 })), 50);
  assert.equal(signedEntryAmount(entry({ id: "3", kind: "withdrawal", amount: 30 })), -30);
  assert.equal(
    signedEntryAmount(entry({ id: "4", kind: "reversal", amount: 30, reversesKind: "withdrawal" })),
    30
  );
  assert.equal(
    signedEntryAmount(
      entry({ id: "5", kind: "reversal", amount: 100, reversesKind: "contribution" })
    ),
    -100
  );
});

test("computeGoalAmount derives current amount from the ledger", () => {
  const entries = [
    entry({ id: "1", kind: "contribution", amount: 100 }),
    entry({ id: "2", kind: "contribution", amount: 50.25 }),
    entry({ id: "3", kind: "withdrawal", amount: 30 }),
  ];
  assert.equal(computeGoalAmount(entries), 120.25);
});

test("reversing a contribution removes exactly its effect", () => {
  const entries = [
    entry({ id: "1", kind: "contribution", amount: 100 }),
    entry({
      id: "2",
      kind: "reversal",
      amount: 100,
      reversesEntryId: "1",
      reversesKind: "contribution",
    }),
  ];
  assert.equal(computeGoalAmount(entries), 0);
});

test("reversing a withdrawal restores the amount", () => {
  const entries = [
    entry({ id: "1", kind: "contribution", amount: 100 }),
    entry({ id: "2", kind: "withdrawal", amount: 40 }),
    entry({
      id: "3",
      kind: "reversal",
      amount: 40,
      reversesEntryId: "2",
      reversesKind: "withdrawal",
    }),
  ];
  assert.equal(computeGoalAmount(entries), 100);
});

test("computeGoalAmount is drift-free", () => {
  const entries = [
    entry({ id: "1", amount: 0.1 }),
    entry({ id: "2", amount: 0.2 }),
    entry({ id: "3", kind: "withdrawal", amount: 0.3 }),
  ];
  assert.equal(computeGoalAmount(entries), 0);
});

test("idempotency: findEntryByIdempotencyKey locates replays", () => {
  const entries = [entry({ id: "1", idempotencyKey: "key-1", amount: 10 })];
  assert.equal(findEntryByIdempotencyKey(entries, "key-1")?.id, "1");
  assert.equal(findEntryByIdempotencyKey(entries, "other"), null);
  assert.equal(findEntryByIdempotencyKey(entries, null), null);
  assert.equal(findEntryByIdempotencyKey(entries, undefined), null);
});

test("findReversalFor locates the reversal of an entry", () => {
  const entries = [
    entry({ id: "1", amount: 10 }),
    entry({
      id: "2",
      kind: "reversal",
      amount: 10,
      reversesEntryId: "1",
      reversesKind: "contribution",
    }),
  ];
  assert.equal(findReversalFor(entries, "1")?.id, "2");
  assert.equal(findReversalFor(entries, "missing"), null);
});

test("validateLedgerAmount requires positive finite amounts", () => {
  assert.equal(validateLedgerAmount(100), true);
  assert.equal(validateLedgerAmount(0), false);
  assert.equal(validateLedgerAmount(-10), false);
  assert.equal(validateLedgerAmount(Number.NaN), false);
  assert.equal(validateLedgerAmount(0.001), false);
});

test("nextGoalStatus completes at target and reactivates below it", () => {
  assert.equal(nextGoalStatus(100, 100, "active"), "completed");
  assert.equal(nextGoalStatus(150, 100, "active"), "completed");
  assert.equal(nextGoalStatus(99.99, 100, "completed"), "active");
  assert.equal(nextGoalStatus(10, 100, "paused"), "paused");
  assert.equal(nextGoalStatus(100, 100, "paused"), "completed");
  assert.equal(nextGoalStatus(0, 0, "active"), "active");
});

test("needsOpeningBaseline only for legacy amounts without entries", () => {
  assert.equal(needsOpeningBaseline([], 250), true);
  assert.equal(needsOpeningBaseline([], 0), false);
  assert.equal(needsOpeningBaseline([entry({ id: "1", amount: 5 })], 250), false);
});
