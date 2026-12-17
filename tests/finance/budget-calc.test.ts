import test from "node:test";
import assert from "node:assert/strict";
import {
  computeBudgetSpent,
  deriveBudgetStatus,
  validateBudgetInput,
  type BudgetLike,
  type BudgetTxLike,
} from "../../src/lib/finance/budget-calc.ts";

const budget: BudgetLike = {
  accountId: "a1",
  categoryId: "c-food",
  limit: 500,
  startDate: new Date("2026-01-01T00:00:00.000Z"),
  endDate: new Date("2026-01-31T23:59:59.000Z"),
  status: "active",
};

const tx = (overrides: Partial<BudgetTxLike>): BudgetTxLike => ({
  accountId: "a1",
  categoryId: "c-food",
  type: "expense",
  amount: 0,
  currency: "XOF",
  date: new Date("2026-01-15T00:00:00.000Z"),
  ...overrides,
});

test("computeBudgetSpent sums only matching expense transactions in period", () => {
  const txs = [
    tx({ amount: 100 }),
    tx({ amount: 50.25 }),
    tx({ amount: 999, type: "income" }),
    tx({ amount: 999, categoryId: "c-other" }),
    tx({ amount: 999, accountId: "a2" }),
    tx({ amount: 999, date: new Date("2026-02-01T00:00:00.000Z") }),
    tx({ amount: 999, currency: "EUR" }),
  ];

  assert.equal(computeBudgetSpent(txs, budget, "XOF"), 150.25);
});

test("computeBudgetSpent includes period boundaries", () => {
  const txs = [
    tx({ amount: 10, date: new Date("2026-01-01T00:00:00.000Z") }),
    tx({ amount: 20, date: new Date("2026-01-31T23:59:59.000Z") }),
    tx({ amount: 40, date: new Date("2025-12-31T23:59:59.000Z") }),
  ];

  assert.equal(computeBudgetSpent(txs, budget, "XOF"), 30);
});

test("computeBudgetSpent without currency filter counts every currency", () => {
  const txs = [tx({ amount: 10, currency: "EUR" }), tx({ amount: 20, currency: "XOF" })];
  assert.equal(computeBudgetSpent(txs, budget), 30);
  assert.equal(computeBudgetSpent(txs, budget, "EUR"), 10);
});

test("computeBudgetSpent is drift-free", () => {
  const txs = [tx({ amount: 0.1 }), tx({ amount: 0.2 }), tx({ amount: 0.3 })];
  assert.equal(computeBudgetSpent(txs, budget, "XOF"), 0.6);
});

test("deriveBudgetStatus: exceeded over limit, completed after end, else active", () => {
  const during = new Date("2026-01-15T00:00:00.000Z");
  const after = new Date("2026-02-05T00:00:00.000Z");

  assert.equal(deriveBudgetStatus(100, budget, during), "active");
  assert.equal(deriveBudgetStatus(500, budget, during), "active");
  assert.equal(deriveBudgetStatus(501, budget, during), "exceeded");
  assert.equal(deriveBudgetStatus(100, budget, after), "completed");
  assert.equal(deriveBudgetStatus(9999, budget, after), "completed");
});

test("validateBudgetInput enforces positive limit and valid period", () => {
  assert.deepEqual(
    validateBudgetInput({ limit: 100, startDate: budget.startDate, endDate: budget.endDate }),
    { ok: true }
  );
  assert.equal(
    validateBudgetInput({ limit: 0, startDate: budget.startDate, endDate: budget.endDate }).reason,
    "INVALID_LIMIT"
  );
  assert.equal(
    validateBudgetInput({ limit: -1, startDate: budget.startDate, endDate: budget.endDate }).reason,
    "INVALID_LIMIT"
  );
  assert.equal(
    validateBudgetInput({ limit: 100, startDate: budget.endDate, endDate: budget.startDate })
      .reason,
    "INVALID_PERIOD"
  );
  assert.equal(
    validateBudgetInput({ limit: 100, startDate: budget.startDate, endDate: budget.startDate })
      .reason,
    "INVALID_PERIOD"
  );
});
