import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  matchReceiptCategory,
  parseAmountToken,
  parseReceiptText,
} from "../../src/services/ocr/providers/receipt-parser.ts";
import { buildReceiptLines } from "../../src/services/ocr/providers/receipt-layout.ts";
import { normalizeOcrText } from "../../src/services/ocr/providers/ocr-text-normalizer.ts";
import { parseQrPayload } from "../../src/services/ocr/providers/qr-payload.ts";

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
    assert.equal(r.date, "2026-12-25");
    assert.equal(r.merchant, "City Pharmacy");
  });

  it("falls back to largest unexplained amount with low confidence", () => {
    const r = parseReceiptText("Some shop\nItem 300\nItem 750\n");
    assert.equal(r.amount, 750);
    assert.ok(r.fieldConfidences.amount <= 0.4);
  });
});

describe("amount formats", () => {
  const total = (line: string) => parseReceiptText(line).amount;
  it("reads dot, comma and space thousands", () => {
    assert.equal(total("TOTAL 1.500 FCFA"), 1500);
    assert.equal(total("TOTAL 1,500.00"), 1500);
    assert.equal(total("TOTAL 12 345,50"), 12345.5);
    assert.equal(total("TOTAL 1 250 000"), 1250000);
    assert.equal(total("TOTAL 850"), 850);
  });
  it("ignores references, phone numbers, weights, hours and percentages", () => {
    const r = parseReceiptText(
      [
        "Alimentation Yahaya",
        "Tel: 90 12 34 56",
        "Ticket N° 000482",
        "14:35 Tomates 2,5 kg 750",
        "Riz 500",
        "Nombre d'articles 12",
        "Total 1250",
      ].join("\n")
    );
    assert.equal(r.amount, 1250);
    assert.deepEqual(r.suggestedAmounts, [1250, 750, 500]);
    assert.equal(r.merchant, "Alimentation Yahaya");
  });
  it("does not take a restaurant line for a subtotal", () => {
    const r = parseReceiptText("Restaurant 5 000");
    assert.equal(r.subtotal, undefined);
    assert.equal(r.amount, 5000);
  });
  it("keeps a total that mentions the included tax", () => {
    assert.equal(total("TVA 200\nTOTAL TTC dont TVA 1 200"), 1200);
  });
  it("reads a total printed next to a reference word, not a count", () => {
    assert.equal(total("Total facture 5 000\nTotal articles 12"), 5000);
    assert.equal(total("Mobile money 2 000"), 2000);
  });
  it("deduces the price from cash given and change", () => {
    assert.equal(total("Especes 5 000\nMonnaie 1 500"), 3500);
  });
  it("joins a total label with the amount on the next line", () => {
    assert.equal(total("Riz 900\nPain 800\nNET A PAYER\n1 700 F"), 1700);
  });
});

describe("dates", () => {
  const date = (line: string) => parseReceiptText(line).date;
  it("reads the usual formats", () => {
    assert.equal(date("2026-03-09 10:22"), "2026-03-09");
    assert.equal(date("Le 09.03.2026"), "2026-03-09");
    assert.equal(date("09-03-26"), "2026-03-09");
    assert.equal(date("15 décembre 2025"), "2025-12-15");
    assert.equal(date("1er août 2025"), "2025-08-01");
    assert.equal(date("Dec 15, 2025"), "2025-12-15");
  });
  it("rejects impossible and expiry dates", () => {
    assert.equal(date("31/02/2026"), "");
    assert.equal(date("99/99/2026"), "");
    assert.equal(date("Exp 01/01/2028\n05/06/2026"), "2026-06-05");
  });
});

describe("layout and OCR repair", () => {
  const piece = (text: string, left: number, top: number) => ({
    text,
    frame: { left, top, right: left + 100, bottom: top + 20 },
  });
  it("joins the label and amount columns", () => {
    const lines = buildReceiptLines([
      piece("Riz", 0, 0),
      piece("TOTAL", 0, 40),
      piece("900", 300, 3),
      piece("1 700", 300, 37),
    ]);
    assert.deepEqual(lines, ["Riz 900", "TOTAL 1 700"]);
  });
  it("repairs digits read as letters, never words", () => {
    assert.equal(normalizeOcrText("Sel  Bio 1 5OO\r\n\nTotal 2.S0O"), "Sel Bio 1 500\nTotal 2.500");
    assert.equal(normalizeOcrText("Pain 2\n500"), "Pain 2\n500");
  });
});

describe("suggested category", () => {
  it("matches whole words only", () => {
    assert.equal(parseReceiptText("Bureau Barre\nTotal 500").categoryKey, "");
    assert.equal(parseReceiptText("Pharmacie du Marche\nPain 1\nTotal 500").categoryKey, "food");
  });
  it("resolves to an active category of the account", () => {
    const list = [
      { id: "1", stableKey: "categories.expense.food", isActive: false },
      { id: "2", stableKey: "categories.family.expense.groceries" },
    ];
    assert.equal(matchReceiptCategory(list, "food")?.id, "2");
    assert.equal(matchReceiptCategory(list, "health"), null);
  });
});

describe("QR payloads", () => {
  it("reads EMVCo merchant codes", () => {
    const field = (tag: string, value: string) =>
      tag + String(value.length).padStart(2, "0") + value;
    const raw =
      field("00", "01") + field("53", "952") + field("54", "2500") + field("59", "BOUTIQUE SANI");
    assert.deepEqual(parseQrPayload(raw), {
      title: "BOUTIQUE SANI",
      amount: 2500,
      currency: "XOF",
      note: undefined,
    });
  });
  it("reads JSON and never guesses an amount from a link", () => {
    assert.equal(parseQrPayload('{"title":"Loyer","amount":"1 500"}').amount, 1500);
    const link = parseQrPayload("https://www.example.com/r/98765");
    assert.equal(link.amount, undefined);
    assert.equal(link.title, "example.com");
  });
});
