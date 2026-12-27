import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  expenseBreakdown,
  expenseDeltaPercent,
  filterTransactions,
  previousRange,
  rangeForPreset,
  summarizeByCurrency,
  timeBuckets,
  type StatsTx,
} from "../../src/features/stats/stats.ts";

const tx = (p: Partial<StatsTx>): StatsTx => ({
  id: Math.random().toString(36).slice(2),
  type: "expense",
  amount: 0,
  currency: "XOF",
  date: new Date("2026-06-10"),
  ...p,
});

describe("stats aggregations", () => {
  it("never mixes currencies and excludes transfers from income/expense", () => {
    const list = summarizeByCurrency([
      tx({ type: "income", amount: 1000, currency: "XOF" }),
      tx({ type: "expense", amount: 250, currency: "XOF", categoryId: "c1", categoryName: "Food" }),
      tx({ type: "expense", amount: 50, currency: "EUR" }),
      tx({ type: "transfer", amount: 999, currency: "XOF" }),
    ]);
    const xof = list.find((s) => s.currency === "XOF")!;
    assert.equal(xof.totalIncome, 1000);
    assert.equal(xof.totalExpense, 250);
    assert.equal(xof.net, 750);
    assert.equal(xof.count, 2);
    assert.equal(xof.transferCount, 1);
    assert.equal(xof.transferTotal, 999);
    assert.equal(list.find((s) => s.currency === "EUR")!.totalExpense, 50);
  });

  it("breakdown percents sum to ~100", () => {
    const b = expenseBreakdown([
      tx({ amount: 300, categoryId: "a", categoryName: "A" }),
      tx({ amount: 100, categoryId: "b", categoryName: "B" }),
      tx({ type: "income", amount: 5000 }),
    ]);
    assert.equal(b[0].name, "A");
    assert.equal(b[0].percent, 75);
    assert.equal(b[1].percent, 25);
  });

  it("filters by type/category/period", () => {
    const f = filterTransactions(
      [tx({ type: "income", amount: 1 }), tx({ type: "expense", amount: 2, categoryId: "x" })],
      { type: "expense", categoryId: "x" }
    );
    assert.equal(f.length, 1);
  });

  it("previous range is adjacent and equal length", () => {
    const { start, end } = rangeForPreset("30d", undefined, new Date("2026-06-30T12:00:00"));
    const prev = previousRange(start, end);
    assert.equal(prev.end.getTime(), start.getTime() - 1);
    assert.equal(prev.end.getTime() - prev.start.getTime(), end.getTime() - start.getTime());
  });

  it("time buckets aggregate income/expense/net", () => {
    const buckets = timeBuckets(
      [
        tx({ type: "income", amount: 100, date: new Date("2026-06-01") }),
        tx({ type: "expense", amount: 30, date: new Date("2026-06-01") }),
        tx({ type: "expense", amount: 20, date: new Date("2026-06-03") }),
      ],
      new Date("2026-06-01"),
      new Date("2026-06-07")
    );
    // Days without transactions are kept: the time axis must be regular.
    assert.equal(buckets.length, 7);
    assert.equal(buckets[0].net, 70);
    assert.equal(buckets[1].count, 0);
    assert.equal(buckets[2].expense, 20);
  });

  it("expense delta handles zero baseline", () => {
    assert.equal(
      expenseDeltaPercent({ totalExpense: 100 } as any, { totalExpense: 0 } as any),
      null
    );
    assert.equal(
      expenseDeltaPercent({ totalExpense: 150 } as any, { totalExpense: 100 } as any),
      50
    );
  });

  it("an open range starts at the first transaction", () => {
    const buckets = timeBuckets(
      [
        tx({ amount: 5, date: new Date(2026, 3, 10) }),
        tx({ amount: 5, date: new Date(2026, 5, 2) }),
      ],
      new Date(0),
      new Date(2026, 5, 10)
    );
    assert.equal(buckets[0].unit, "week");
    assert.ok(buckets[0].start <= new Date(2026, 3, 10));
    assert.equal(
      buckets.reduce((n, b) => n + b.count, 0),
      2
    );
  });

  it("small categories are grouped and the total is kept", () => {
    const list = Array.from({ length: 10 }, (_, i) => tx({ amount: 10 - i, categoryId: `c${i}` }));
    const breakdown = expenseBreakdown(list, 4);
    assert.equal(breakdown.length, 4);
    assert.equal(breakdown[3].categoryId, "__other__");
    assert.equal(
      breakdown.reduce((n, b) => n + b.total, 0),
      55
    );
  });

  it("a custom period without dates does not crash", () => {
    assert.ok(rangeForPreset("custom").start instanceof Date);
  });
});
