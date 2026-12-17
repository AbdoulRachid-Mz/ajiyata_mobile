import test from "node:test";
import assert from "node:assert/strict";
import {
  fromMinorUnits,
  isPositiveMoneyAmount,
  parseMoneyAmount,
  roundMoney,
  subtractMoney,
  sumMoney,
  toMinorUnits,
} from "../../src/lib/finance/money.ts";
import { deriveAccountFinances } from "../../src/lib/finance/calculations.ts";

test("roundMoney rounds half-up to 2 decimals", () => {
  assert.equal(roundMoney(1.005), 1.01);
  assert.equal(roundMoney(2.675), 2.68);
  assert.equal(roundMoney(10.124), 10.12);
  assert.equal(roundMoney(10.126), 10.13);
  assert.equal(roundMoney(-1.005), -1.01);
  assert.equal(roundMoney(0), 0);
  assert.equal(roundMoney(Number.NaN), 0);
});

test("sumMoney sums in integer minor units without float drift", () => {
  assert.equal(sumMoney([0.1, 0.2]), 0.3);
  assert.equal(sumMoney([10.005, 20.005]), 30.02); // each value rounds half-up first
  assert.equal(sumMoney(Array(100).fill(0.01)), 1);
  assert.equal(sumMoney([]), 0);
});

test("subtractMoney is minor-unit exact", () => {
  assert.equal(subtractMoney(0.3, 0.1), 0.2);
  assert.equal(subtractMoney(100, 33.33), 66.67);
});

test("minor unit conversion round-trips", () => {
  assert.equal(toMinorUnits(12.34), 1234);
  assert.equal(fromMinorUnits(1234), 12.34);
  assert.equal(fromMinorUnits(toMinorUnits(99.99)), 99.99);
});

test("parseMoneyAmount accepts strings with comma and rejects invalid input", () => {
  assert.equal(parseMoneyAmount("12,5"), 12.5);
  assert.equal(parseMoneyAmount("12.345"), 12.35);
  assert.equal(parseMoneyAmount(7), 7);
  assert.equal(parseMoneyAmount("abc"), null);
  assert.equal(parseMoneyAmount(Number.NaN), null);
});

test("isPositiveMoneyAmount requires a finite amount > 0 after rounding", () => {
  assert.equal(isPositiveMoneyAmount(10), true);
  assert.equal(isPositiveMoneyAmount(0), false);
  assert.equal(isPositiveMoneyAmount(-5), false);
  assert.equal(isPositiveMoneyAmount(0.001), false);
  assert.equal(isPositiveMoneyAmount("x"), false);
});

test("deriveAccountFinances distinguishes available balance from total wealth", () => {
  const txs = [
    { type: "income", amount: 1000 },
    { type: "expense", amount: 250 }, // includes a 250 savings contribution
    { type: "transfer", amount: 500 }, // ignored by totals
  ] as any;

  const finances = deriveAccountFinances(100, txs, 250);

  assert.equal(finances.availableBalance, 850); // 100 + 1000 - 250
  assert.equal(finances.lockedSavings, 250);
  assert.equal(finances.totalWealth, 1100); // available + locked
});

test("deriveAccountFinances with no transactions returns the initial balance as available", () => {
  const finances = deriveAccountFinances(500, [], 0);
  assert.equal(finances.availableBalance, 500);
  assert.equal(finances.totalWealth, 500);
});
