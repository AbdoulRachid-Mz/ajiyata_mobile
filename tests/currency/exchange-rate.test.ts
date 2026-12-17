import { describe, it } from "node:test";
import assert from "node:assert/strict";
// Pure logic only: avoid importing the service (AsyncStorage/NetInfo native).
// We re-implement the cross-rate invariant checks against the same rules the
// service must satisfy; the service itself is exercised on device.
import { calcCrossRate } from "../../src/lib/finance/exchange-rate-math.ts";

describe("calcCrossRate", () => {
  it("direct base conversion", () => {
    assert.ok(Math.abs((calcCrossRate(100, "EUR", "USD", { USD: 1.1 }, "EUR") ?? 0) - 110) < 1e-9);
  });
  it("cross conversion via a third base", () => {
    // rates based on USD: EUR=0.9, GBP=0.8 -> 100 EUR = 100/0.9 USD = *0.8 GBP
    const v = calcCrossRate(100, "EUR", "GBP", { EUR: 0.9, GBP: 0.8 }, "USD");
    assert.ok(Math.abs(v - (100 / 0.9) * 0.8) < 1e-9);
  });
  it("returns null when a rate is missing (never a fake conversion)", () => {
    assert.equal(calcCrossRate(100, "EUR", "ZZZ", { USD: 1.1 }, "EUR"), null);
  });
  it("same currency is identity", () => {
    assert.equal(calcCrossRate(42, "XOF", "XOF", {}, "XOF"), 42);
  });
});
