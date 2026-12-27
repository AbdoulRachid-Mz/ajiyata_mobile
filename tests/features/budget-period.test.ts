import test from "node:test";
import assert from "node:assert/strict";
import {
  budgetPeriodRange,
  hasOverlappingBudget,
  nextFreePeriod,
} from "@/features/budgets/budget-period";

const jan31 = new Date(2026, 0, 31, 15, 30);

test("consecutive monthly budgets cover every month without overlapping", () => {
  const ranges = [0, 1, 2].map((i) => budgetPeriodRange("monthly", jan31, i));
  assert.deepEqual(
    ranges.map((r) => [r.startDate.getMonth(), r.startDate.getDate(), r.endDate.getDate()]),
    [
      [0, 1, 31],
      [1, 1, 28],
      [2, 1, 31],
    ]
  );
  for (let i = 1; i < ranges.length; i++) {
    assert.equal(ranges[i].startDate.getTime() - ranges[i - 1].endDate.getTime(), 1);
  }
});

test("weeks start on Monday", () => {
  const { startDate, endDate } = budgetPeriodRange("weekly", jan31);
  assert.equal(startDate.getDay(), 1);
  assert.equal(endDate.getDay(), 0);
});

test("an overlap is found, except with the budget being edited", () => {
  const range = budgetPeriodRange("monthly", jan31);
  const existing = [{ id: "a", categoryId: "food", period: "monthly", status: "active", ...range }];
  const candidate = { categoryId: "food", period: "monthly" as const, ranges: [range] };
  assert.equal(hasOverlappingBudget(existing, candidate), true);
  assert.equal(hasOverlappingBudget(existing, { ...candidate, id: "a" }), false);
  assert.equal(
    hasOverlappingBudget(existing, {
      ...candidate,
      ranges: [budgetPeriodRange("monthly", jan31, 1)],
    }),
    false
  );
});

test("copying a budget moves to the first free period", () => {
  const january = budgetPeriodRange("monthly", jan31);
  const february = budgetPeriodRange("monthly", jan31, 1);
  const source = { categoryId: "food", period: "monthly" as const };
  const budget = { id: "a", ...source, status: "exceeded", ...january };
  assert.deepEqual(nextFreePeriod([budget], source, jan31), february);
  assert.deepEqual(
    nextFreePeriod([budget], source, new Date(2026, 4, 10)),
    budgetPeriodRange("monthly", new Date(2026, 4, 10))
  );
});
