// Pure receipt-text parser (Phase 8). No native/ML Kit dependency, so it is
// fully unit-testable with synthetic FR/EN receipts.

import {
  CATEGORY_RULES,
  CHANGE_PHRASES,
  CURRENCY_TOKENS,
  DISCOUNT_PHRASES,
  MERCHANT_TYPE_KEYWORDS,
  PAID_PHRASES,
  SUBTOTAL_PHRASES,
  TAX_PHRASES,
  TOTAL_PHRASES,
} from "@/services/ocr/providers/ocr-dictionaries";

export interface ReceiptFieldConfidences {
  amount: number;
  merchant: number;
  date: number;
  category: number;
  currency: number;
}

export interface ParsedReceipt {
  title: string;
  amount: number;
  suggestedAmounts: number[];
  date: string;
  merchant: string;
  category: string;
  categoryKey: string;
  currency: string;
  taxAmount?: number;
  subtotal?: number;
  paidAmount?: number;
  changeAmount?: number;
  confidence: number;
  fieldConfidences: ReceiptFieldConfidences;
}

/** Lower-case + strip accents so keyword matching is accent-insensitive. */
export function normalizeForMatch(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const AMOUNT_RE = /\d{1,3}(?:[ \u00A0]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g;
const DATE_RE =
  /\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(?:janv|fevr|mars|avr|mai|juin|juil|aout|sept|oct|nov|dec|january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{2,4}/i;
const MONTHS: Record<string, string> = {
  janv: "01",
  fevr: "02",
  mars: "03",
  avr: "04",
  mai: "05",
  juin: "06",
  juil: "07",
  aout: "08",
  sept: "09",
  oct: "10",
  nov: "11",
  dec: "12",
  january: "01",
  february: "02",
  march: "03",
  april: "04",
  may: "05",
  june: "06",
  july: "07",
  august: "08",
  september: "09",
  october: "10",
  november: "11",
  december: "12",
};

/**
 * Parse a printed amount token handling FR (1 500,00 / 1.500,00) and EN
 * (1,500.00) conventions. Returns null for non-positive/invalid values.
 */
export function parseAmountToken(token: string): number | null {
  const t = token.replace(/[ \u00A0]/g, "");
  if (!/^[\d.,]+$/.test(t)) return null;
  let normalized = t;
  const hasDot = t.includes(".");
  const hasComma = t.includes(",");
  if (hasDot && hasComma) {
    // Last separator is the decimal one.
    if (t.lastIndexOf(",") > t.lastIndexOf(".")) {
      normalized = t.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = t.replace(/,/g, "");
    }
  } else if (hasComma) {
    normalized = /,\d{1,2}$/.test(t) ? t.replace(",", ".") : t.replace(/,/g, "");
  } else if (hasDot) {
    normalized = /\.\d{1,2}$/.test(t) && !/^\d{1,3}(\.\d{3})+$/.test(t) ? t : t.replace(/\./g, "");
  }
  const value = parseFloat(normalized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function amountsInLine(line: string): number[] {
  const withoutDate = line.replace(DATE_RE, " ");
  const matches = withoutDate.match(AMOUNT_RE) ?? [];
  const values: number[] = [];
  for (const m of matches) {
    const v = parseAmountToken(m);
    if (v != null) values.push(v);
  }
  return values;
}

function containsAny(haystack: string, phrases: string[]): boolean {
  return phrases.some((p) => haystack.includes(p));
}

function totalWeightFor(lineNorm: string): number {
  let best = 0;
  for (const { phrase, weight } of TOTAL_PHRASES) {
    // "total" alone must not match e.g. "totalenergies" merchant names.
    const hit =
      phrase === "total" ? /(^|[^a-z])total([^a-z]|$)/.test(lineNorm) : lineNorm.includes(phrase);
    if (hit && weight > best) best = weight;
  }
  return best;
}

function extractDate(text: string): { date: string; confidence: number } {
  const m = text.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return {
      date: `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`,
      confidence: 0.85,
    };
  }
  const named = text.match(
    /(\d{1,2})\s+(janv|fevr|mars|avr|mai|juin|juil|aout|sept|oct|nov|dec|january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{2,4})/i
  );
  if (named) {
    const key = normalizeForMatch(named[2]);
    const year = named[3].length === 2 ? `20${named[3]}` : named[3];
    return { date: `${year}-${MONTHS[key] ?? "01"}-${named[1].padStart(2, "0")}`, confidence: 0.8 };
  }
  return { date: "", confidence: 0 };
}

function extractCurrency(textNorm: string): { code: string; confidence: number } {
  for (const { token, code } of CURRENCY_TOKENS) {
    if (textNorm.includes(token)) return { code, confidence: 0.85 };
  }
  return { code: "", confidence: 0 };
}

function extractMerchant(
  lines: string[],
  textNorm: string
): { merchant: string; confidence: number } {
  const patterns = [
    /(?:commerce|magasin|boutique|restaurant|pharmacie|supermarche|epicerie|station-service|garage|hotel|market|store|supermarket|pharmacy)\s*[:.-]?\s*(.+)/i,
  ];
  for (const pattern of patterns) {
    const m = textNorm.match(pattern);
    if (m) {
      const original = lines.find((l) => normalizeForMatch(l) === m[0].trim());
      return { merchant: (original ?? m[1]).trim(), confidence: 0.8 };
    }
  }
  const hasMerchantType = MERCHANT_TYPE_KEYWORDS.some((k) => textNorm.includes(k));
  const candidate = lines
    .slice(0, 4)
    .find((l) => l.length > 3 && l.length < 60 && !/^\d/.test(l) && !/[/-]?\d{1,2}[/-]\d/.test(l));
  if (candidate) {
    const cleaned = candidate.replace(/(?:facture|recu|ticket|invoice|receipt)/gi, "").trim();
    return { merchant: cleaned, confidence: hasMerchantType ? 0.65 : 0.45 };
  }
  return { merchant: "", confidence: 0 };
}

export function parseReceiptText(rawText: string): ParsedReceipt {
  const lines = rawText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l.length < 200 && !/^\s*[-=*_]+\s*$/.test(l));
  const textNorm = normalizeForMatch(rawText);

  let bestTotal = 0;
  let bestTotalWeight = 0;
  let paidAmount: number | undefined;
  let changeAmount: number | undefined;
  let subtotal: number | undefined;
  let taxAmount: number | undefined;
  const allAmounts: number[] = [];

  for (const line of lines) {
    const lineNorm = normalizeForMatch(line);
    const amounts = amountsInLine(line);
    if (amounts.length === 0) continue;
    // On a line like "2 x 500 1 000" the total is the last amount.
    const last = amounts[amounts.length - 1];
    for (const a of amounts) allAmounts.push(a);

    if (containsAny(lineNorm, CHANGE_PHRASES)) {
      changeAmount = last;
      continue;
    }
    if (containsAny(lineNorm, SUBTOTAL_PHRASES)) {
      subtotal = last;
      continue;
    }
    if (containsAny(lineNorm, TAX_PHRASES) || containsAny(lineNorm, DISCOUNT_PHRASES)) {
      if (containsAny(lineNorm, TAX_PHRASES)) taxAmount = last;
      continue;
    }
    const weight = totalWeightFor(lineNorm);
    if (weight > 0) {
      if (weight > bestTotalWeight || (weight === bestTotalWeight && last > bestTotal)) {
        bestTotal = last;
        bestTotalWeight = weight;
      }
      continue;
    }
    if (containsAny(lineNorm, PAID_PHRASES)) {
      paidAmount = last;
    }
  }

  const suggestedAmounts = Array.from(new Set(allAmounts)).sort((a, b) => b - a);

  // Amount decision: explicit TOTAL phrase > paid amount > largest unexplained.
  // The largest number on the receipt is NEVER chosen when an explicit
  // excluded category (tax/subtotal/change) holds it.
  let amount = 0;
  let amountConfidence = 0;
  if (bestTotal > 0) {
    amount = bestTotal;
    amountConfidence = 0.55 + bestTotalWeight * 0.4; // 0.64..0.95
  } else if (paidAmount) {
    amount = paidAmount;
    amountConfidence = 0.55;
  } else if (suggestedAmounts.length > 0) {
    amount = suggestedAmounts[0];
    amountConfidence = 0.35;
  }

  const { date, confidence: dateConf } = extractDate(rawText);
  const { merchant, confidence: merchantConf } = extractMerchant(lines, textNorm);
  const { code: currency, confidence: currencyConf } = extractCurrency(textNorm);

  let category = "";
  let categoryKey = "";
  let categoryConf = 0;
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((k) => textNorm.includes(k))) {
      category = rule.labelFr;
      categoryKey = rule.key;
      categoryConf = 0.7;
      break;
    }
  }

  const fieldConfidences: ReceiptFieldConfidences = {
    amount: amountConfidence,
    merchant: merchantConf,
    date: dateConf,
    category: categoryConf,
    currency: currencyConf,
  };
  const present = Object.values(fieldConfidences).filter((v) => v > 0);
  const confidence = present.length ? present.reduce((a, b) => a + b, 0) / present.length : 0;

  return {
    title: merchant || lines[0] || "",
    amount,
    suggestedAmounts: suggestedAmounts.slice(0, 5),
    date,
    merchant,
    category,
    categoryKey,
    currency,
    taxAmount,
    subtotal,
    paidAmount,
    changeAmount,
    confidence,
    fieldConfidences,
  };
}
