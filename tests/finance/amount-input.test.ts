import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseAmountInput, sanitizeAmountInput } from "../../src/lib/finance/amount-input.ts";

describe("sanitizeAmountInput", () => {
  it("normalizes comma decimal separator", () => {
    assert.equal(sanitizeAmountInput("12,50"), "12.50");
  });
  it("keeps only first decimal separator", () => {
    assert.equal(sanitizeAmountInput("1.2.3"), "1.23");
  });
  it("drops junk and spaces (no thousands reformatting while typing)", () => {
    assert.equal(sanitizeAmountInput("1 500,00 FCFA"), "1500.00");
    assert.equal(sanitizeAmountInput("abc"), "");
  });
  it("allows empty and trailing dot while typing", () => {
    assert.equal(sanitizeAmountInput(""), "");
    assert.equal(sanitizeAmountInput("12."), "12.");
  });
});

describe("parseAmountInput", () => {
  it("parses valid amounts", () => {
    assert.equal(parseAmountInput("1500.00"), 1500);
    assert.equal(parseAmountInput("0.5"), 0.5);
  });
  it("returns null for empty/invalid", () => {
    assert.equal(parseAmountInput(""), null);
    assert.equal(parseAmountInput("."), null);
  });
});
