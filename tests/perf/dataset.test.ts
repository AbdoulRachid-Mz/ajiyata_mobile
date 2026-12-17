import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateFinancialSummary,
  filterTransactionsByDate,
} from "../../src/lib/finance/calculations.ts";
import { computeBudgetSpent } from "../../src/lib/finance/budget-calc.ts";
import { computeGoalAmount } from "../../src/features/saving-goals/ledger.ts";

const N = 10_000;

function generateTransactions(count: number) {
  const txs: any[] = [];
  for (let i = 0; i < count; i++) {
    txs.push({
      id: `tx-${i}`,
      accountId: i % 3 === 0 ? "a2" : "a1",
      categoryId: `c${i % 12}`,
      type: i % 5 === 0 ? "income" : "expense",
      amount: (i % 97) + 0.5,
      currency: "XOF",
      date: new Date(2026, i % 12, (i % 28) + 1),
      createdAt: new Date(2026, 0, 1),
      updatedAt: new Date(2026, 0, 1),
    });
  }
  return txs;
}

test("realistic dataset: financial summary over 10k transactions stays correct and fast", () => {
  const txs = generateTransactions(N);
  const started = performance.now();
  const summary = calculateFinancialSummary(txs.filter((t) => t.accountId === "a1") as any, 1000);
  const elapsed = performance.now() - started;

  // Independent minor-unit recomputation
  let expectedMinor = 0;
  for (const tx of txs) {
    if (tx.accountId !== "a1") continue;
    const minor = Math.round(tx.amount * 100);
    if (tx.type === "income") expectedMinor += minor;
    else if (tx.type === "expense") expectedMinor -= minor;
  }
  assert.equal(summary.totalBalance, 1000 + expectedMinor / 100);
  assert.ok(elapsed < 5000, `summary over ${N} rows took ${elapsed.toFixed(1)}ms`);
  console.log(`  summary(${N}) in ${elapsed.toFixed(1)}ms`);
});

test("realistic dataset: date filtering over 10k transactions", () => {
  const txs = generateTransactions(N);
  const started = performance.now();
  const filtered = filterTransactionsByDate(
    txs as any,
    new Date(2026, 5, 1),
    new Date(2026, 5, 30, 23, 59, 59)
  );
  const elapsed = performance.now() - started;
  assert.ok(filtered.length > 0);
  assert.ok(filtered.every((t: any) => t.date.getMonth() === 5));
  assert.ok(elapsed < 5000, `filter over ${N} rows took ${elapsed.toFixed(1)}ms`);
  console.log(`  filter(${N}) -> ${filtered.length} rows in ${elapsed.toFixed(1)}ms`);
});

test("realistic dataset: budget spent over 10k transactions", () => {
  const txs = generateTransactions(N);
  const started = performance.now();
  const spent = computeBudgetSpent(
    txs as any,
    {
      accountId: "a1",
      categoryId: "c1",
      limit: 100000,
      startDate: new Date(2026, 0, 1),
      endDate: new Date(2026, 11, 31),
    },
    "XOF"
  );
  const elapsed = performance.now() - started;
  assert.ok(spent > 0);
  assert.ok(elapsed < 5000, `budget spent over ${N} rows took ${elapsed.toFixed(1)}ms`);
  console.log(`  budgetSpent(${N}) in ${elapsed.toFixed(1)}ms`);
});

test("realistic dataset: goal ledger recomputation over 5k entries", () => {
  const entries: any[] = [];
  for (let i = 0; i < 5000; i++) {
    entries.push({ id: `e-${i}`, kind: i % 7 === 0 ? "withdrawal" : "contribution", amount: 1.25 });
  }
  const started = performance.now();
  const amount = computeGoalAmount(entries);
  const elapsed = performance.now() - started;
  assert.ok(amount > 0);
  assert.ok(elapsed < 5000, `ledger recompute took ${elapsed.toFixed(1)}ms`);
  console.log(`  ledger(5000) in ${elapsed.toFixed(1)}ms`);
});
