import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseAmountToken,
  parseReceiptText,
} from "../../src/services/ocr/providers/receipt-parser.ts";

describe("parseAmountToken", () => {
  it("parses FR thousands + comma decimal", () => {
    assert.equal(parseAmountToken("1 500,00"), 1500);
    assert.equal(parseAmountToken("2.500,50"), 2500.5);
  });
  it("parses EN thousands + dot decimal", () => {
    assert.equal(parseAmountToken("1,500.00"), 1500);
    assert.equal(parseAmountToken("1,500"), 1500);
  });
  it("rejects junk", () => {
    assert.equal(parseAmountToken("0"), null);
    assert.equal(parseAmountToken("abc"), null);
  });
});

describe("parseReceiptText (FR)", () => {
  const receipt = [
    "SUPERMARCHE AUCHAN",
    "Boutique Alimentation",
    "02/06/2026",
    "Pain au lait 1 500 FCFA",
    "Sous-total 1 000",
    "TVA 18% 200",
    "Total TTC 1 200,00 FCFA",
    "Payé 2 000",
    "Monnaie rendue 800",
  ].join("\n");

  it("picks TOTAL TTC, not TVA/change/subtotal/largest", () => {
    const r = parseReceiptText(receipt);
    assert.equal(r.amount, 1200);
    assert.equal(r.taxAmount, 200);
    assert.equal(r.subtotal, 1000);
    assert.equal(r.changeAmount, 800);
    assert.equal(r.paidAmount, 2000);
    assert.equal(r.date, "2026-06-02");
    assert.equal(r.currency, "XOF");
    assert.ok(r.fieldConfidences.amount > 0.8);
  });

  it("suggests category food", () => {
    const r = parseReceiptText(receipt);
    assert.equal(r.categoryKey, "food");
  });
});

describe("parseReceiptText (EN)", () => {
  it("picks Amount Due over subtotal/tax", () => {
    const r = parseReceiptText(
      [
        "City Pharmacy",
        "12/25/2026",
        "Medicine 45.00",
        "Subtotal 45.00",
        "Tax 3.60",
        "Total Due $48.60 USD",
        "Amount Paid $50.00",
        "Change $1.40",
      ].join("\n")
    );
    assert.equal(r.amount, 48.6);
    assert.equal(r.currency, "USD");
    assert.equal(r.categoryKey, "health");
  });

  it("falls back to largest unexplained amount with low confidence", () => {
    const r = parseReceiptText("Some shop\nItem 300\nItem 750\n");
    assert.equal(r.amount, 750);
    assert.ok(r.fieldConfidences.amount <= 0.4);
  });
});
