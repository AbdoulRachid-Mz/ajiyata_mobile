import test from "node:test";
import assert from "node:assert/strict";
import { observedMonths, roundUpSuggestion } from "@/lib/finance/observed-period";
import {
  DEFAULT_TRANSACTION_FILTERS,
  getDatePresetRange,
  hasActiveTransactionFilters,
} from "@/features/transactions/filter-defaults";

const now = new Date(2026, 11, 26, 12);
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

test("too little history gives no average", () => {
  assert.equal(observedMonths([], 3, now), null);
  assert.equal(observedMonths([daysAgo(2)], 3, now), null);
});

test("the average covers the observed period only", () => {
  assert.equal(observedMonths([daysAgo(20), daysAgo(1)], 3, now), 1);
  assert.ok(Math.abs(observedMonths([daysAgo(61)], 3, now)! - 2) < 0.01);
  assert.equal(observedMonths([daysAgo(400)], 3, now), 3);
});

test("suggested amounts are round", () => {
  assert.equal(roundUpSuggestion(4583), 4600);
  assert.equal(roundUpSuggestion(100000), 100000);
  assert.equal(roundUpSuggestion(7.2), 8);
  assert.equal(roundUpSuggestion(0), 0);
});

test("transactions are not limited in time by default", () => {
  assert.equal(DEFAULT_TRANSACTION_FILTERS.presetDate, undefined);
  assert.equal(hasActiveTransactionFilters(DEFAULT_TRANSACTION_FILTERS), false);
  assert.equal(
    hasActiveTransactionFilters({ ...DEFAULT_TRANSACTION_FILTERS, presetDate: "week" }),
    true
  );
});

test("periods follow the calendar", () => {
  assert.equal(getDatePresetRange("month", now).start.getDate(), 1);
  assert.equal(getDatePresetRange("week", now).start.getDay(), 1);
  assert.equal(getDatePresetRange("year", now).start.getMonth(), 0);
});
