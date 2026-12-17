import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateFinancialSummary,
  filterTransactionsByDate,
  getCurrentMonthTransactions,
} from "../../src/lib/finance/calculations.ts";

const tx = (overrides: Record<string, any>) => ({
  id: "t1",
  accountId: "a1",
  amount: 0,
  type: "expense",
  date: new Date("2026-01-15"),
  currency: "XOF",
  isSynced: false,
  createdAt: new Date("2026-01-15"),
  updatedAt: new Date("2026-01-15"),
  ...overrides,
});

test("calculateFinancialSummary computes income/expense/balance", () => {
  const summary = calculateFinancialSummary(
    [
      tx({ type: "income", amount: 1000 }),
      tx({ type: "expense", amount: 300 }),
      tx({ type: "expense", amount: 200 }),
    ] as any,
    500
  );

  assert.equal(summary.totalIncome, 1000);
  assert.equal(summary.totalExpense, 500);
  assert.equal(summary.totalBalance, 1000); // 500 + 1000 - 500
  assert.equal(summary.profit, 500);
});

test("calculateFinancialSummary ignores transfer for totals (current behavior)", () => {
  const summary = calculateFinancialSummary(
    [tx({ type: "income", amount: 1000 }), tx({ type: "transfer", amount: 250 })] as any,
    0
  );

  assert.equal(summary.totalIncome, 1000);
  assert.equal(summary.totalExpense, 0);
  assert.equal(summary.totalBalance, 1000);
});

test("filterTransactionsByDate includes boundaries", () => {
  const items = [
    tx({ id: "a", date: new Date("2026-01-01") }),
    tx({ id: "b", date: new Date("2026-01-15") }),
    tx({ id: "c", date: new Date("2026-01-31") }),
  ] as any;
  const result = filterTransactionsByDate(items, new Date("2026-01-01"), new Date("2026-01-31"));
  assert.deepEqual(
    result.map((x: any) => x.id),
    ["a", "b", "c"]
  );
});

test("getCurrentMonthTransactions uses current month (smoke shape)", () => {
  // Smoke test: function returns an array and does not throw.
  const result = getCurrentMonthTransactions([]);
  assert.ok(Array.isArray(result));
});
