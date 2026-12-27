// Pure receipt-text parser. No native/ML Kit dependency, so it is fully
// unit-testable with synthetic receipts.

import {
  CATEGORY_RULES,
  CHANGE_PHRASES,
  CURRENCY_TOKENS,
  DISCOUNT_PHRASES,
  GENERIC_HEADER_PHRASES,
  MERCHANT_TYPE_KEYWORDS,
  NOT_MONEY_PHRASES,
  PAID_PHRASES,
  QUANTITY_PHRASES,
  SUBTOTAL_PHRASES,
  TAX_PHRASES,
  TOTAL_PHRASES,
} from "./ocr-dictionaries";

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
  /** Local calendar day "YYYY-MM-DD", empty when none was found. */
  date: string;
  merchant: string;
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
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const phraseCache = new Map<string, RegExp>();

/** Whole-word match (plural tolerated): "eau" must not match "bureau". */
function hasPhrase(textNorm: string, phrase: string): boolean {
  let regex = phraseCache.get(phrase);
  if (!regex) {
    const escaped = normalizeForMatch(phrase).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    regex = new RegExp(`(?<![a-z])${escaped}s?(?![a-z])`);
    phraseCache.set(phrase, regex);
  }
  return regex.test(textNorm);
}

const hasAny = (textNorm: string, phrases: string[]) => phrases.some((p) => hasPhrase(textNorm, p));

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

/**
 * Parse a printed amount token handling FR (1 500,00 / 1.500,00) and EN
 * (1,500.00) conventions. Returns null for non-positive/invalid values.
 */
export function parseAmountToken(token: string): number | null {
  const t = token.replace(/[\s\u00A0\u202F]/g, "");
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const decimal = /[.,](\d{1,2})$/.exec(t);
  const digits = t.replace(/[.,]/g, "");
  const value = decimal
    ? Number(`${digits.slice(0, -decimal[1].length)}.${decimal[1]}`)
    : Number(digits);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Grouped thousands (space, dot or comma) with optional decimals, else a plain number. */
const AMOUNT_RE =
  /(?<![\d.,])(?:[1-9]\d{0,2}(?:[ .,]\d{3})+(?:[.,]\d{1,2})?|\d{1,9}(?:[.,]\d{1,2})?)(?![\d]|[.,]\d)/g;
const NOT_AMOUNT_RE =
  /\d+(?:[.,]\d+)?\s*(?:%|kg|g|gr|ml|cl|l|km|m)(?![a-z])|\d{1,2}\s?[:h]\s?\d{2}(?:[:]\d{2})?/gi;

function amountsInLine(line: string): number[] {
  let text = line;
  for (const pattern of DATE_PATTERNS) text = normalizeSpaces(text).replace(pattern.regex, " ");
  text = text.replace(NOT_AMOUNT_RE, " ");
  return (text.match(AMOUNT_RE) ?? [])
    .map(parseAmountToken)
    .filter((value): value is number => value != null);
}

function normalizeSpaces(text: string): string {
  return text.replace(/[\t\u00A0\u202F]/g, " ");
}

function totalWeight(lineNorm: string): number {
  return TOTAL_PHRASES.reduce(
    (best, { phrase, weight }) => (weight > best && hasPhrase(lineNorm, phrase) ? weight : best),
    0
  );
}

type LineKind = "total" | "change" | "subtotal" | "tax" | "discount" | "paid" | "other" | "ignored";

function classifyLine(lineNorm: string): { kind: LineKind; weight: number } {
  const weight = totalWeight(lineNorm);
  if (hasAny(lineNorm, CHANGE_PHRASES)) return { kind: "change", weight: 0 };
  if (hasAny(lineNorm, SUBTOTAL_PHRASES)) return { kind: "subtotal", weight: 0 };
  // "TOTAL TTC (dont TVA)" is still the total, "TOTAL TVA" is not.
  if (weight >= 0.9) return { kind: "total", weight };
  if (hasAny(lineNorm, TAX_PHRASES)) return { kind: "tax", weight: 0 };
  if (hasAny(lineNorm, DISCOUNT_PHRASES)) return { kind: "discount", weight: 0 };
  if (hasAny(lineNorm, QUANTITY_PHRASES)) return { kind: "ignored", weight: 0 };
  if (weight > 0) return { kind: "total", weight };
  if (hasAny(lineNorm, NOT_MONEY_PHRASES)) return { kind: "ignored", weight: 0 };
  if (hasAny(lineNorm, PAID_PHRASES)) return { kind: "paid", weight: 0 };
  return { kind: "other", weight: 0 };
}

const closeTo = (a: number, b: number) => Math.abs(a - b) < 0.011;

// ---------------------------------------------------------------------------
// Date
// ---------------------------------------------------------------------------

const MONTH_NAMES: [string, number][] = [
  ["janvier|january|janv|jan", 1],
  ["fevrier|february|fevr|fev|feb", 2],
  ["mars|march|mar", 3],
  ["avril|april|avr|apr", 4],
  ["mai|may", 5],
  ["juin|june|jun", 6],
  ["juillet|july|juil|jul", 7],
  ["aout|august|aug", 8],
  ["septembre|september|sept|sep", 9],
  ["octobre|october|oct", 10],
  ["novembre|november|nov", 11],
  ["decembre|december|dec", 12],
];
const MONTH_GROUP = `(${MONTH_NAMES.map(([names]) => names).join("|")})\\.?`;
const monthNumber = (name: string) =>
  MONTH_NAMES.find(([names]) => names.split("|").includes(name))?.[1] ?? 0;

const DATE_PATTERNS: { regex: RegExp; read: (m: string[]) => [number, number, number] }[] = [
  {
    regex: /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/i,
    read: (m) => [+m[1], +m[2], +m[3]],
  },
  {
    // Day first, except when only month-first makes sense (12/25/2026).
    regex: /(?<!\d)(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/i,
    read: (m) => (+m[3] > 12 ? [+m[4], +m[1], +m[3]] : [+m[4], +m[3], +m[1]]),
  },
  {
    regex: new RegExp(`(?<!\\d)(\\d{1,2})(?:er)?[ -]${MONTH_GROUP}[ -](\\d{4}|\\d{2})(?!\\d)`, "i"),
    read: (m) => [+m[3], monthNumber(m[2]), +m[1]],
  },
  {
    regex: new RegExp(`(?<![a-z])${MONTH_GROUP} (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})(?!\\d)`, "i"),
    read: (m) => [+m[3], monthNumber(m[1]), +m[2]],
  },
];

function toIsoDay(year: number, month: number, day: number): string | null {
  const fullYear = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  const valid =
    fullYear >= 2000 &&
    fullYear < 2100 &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return valid ? date.toISOString().slice(0, 10) : null;
}

function extractDate(lines: string[]): { date: string; confidence: number } {
  for (const line of lines) {
    const lineNorm = normalizeForMatch(normalizeSpaces(line));
    // Product expiry or offer validity, not the purchase date.
    if (/(?<![a-z])(exp|expire|expiration|peremption|valable|valid)(?![a-z])/.test(lineNorm))
      continue;
    for (const { regex, read } of DATE_PATTERNS) {
      const match = regex.exec(lineNorm);
      const date = match && toIsoDay(...read(match));
      if (date) return { date, confidence: 0.85 };
    }
  }
  return { date: "", confidence: 0 };
}

// ---------------------------------------------------------------------------
// Merchant, currency, category
// ---------------------------------------------------------------------------

function extractCurrency(textNorm: string): { code: string; confidence: number } {
  const found = CURRENCY_TOKENS.find(({ token }) =>
    /^[a-z ]+$/.test(token) ? hasPhrase(textNorm, token) : textNorm.includes(token)
  );
  return found ? { code: found.code, confidence: 0.85 } : { code: "", confidence: 0 };
}

/** The shop name is printed among the first lines, before the figures. */
function extractMerchant(lines: string[]): { merchant: string; confidence: number } {
  const candidates = lines.slice(0, 6).filter((line) => {
    const norm = normalizeForMatch(line);
    const letters = (norm.match(/[a-z]/g) ?? []).length;
    return (
      letters >= 3 &&
      letters >= line.length * 0.5 &&
      line.length < 60 &&
      amountsInLine(line).length === 0 &&
      classifyLine(norm).kind === "other" &&
      !hasAny(norm, GENERIC_HEADER_PHRASES) &&
      !DATE_PATTERNS.some(({ regex }) => regex.test(norm))
    );
  });
  if (candidates.length === 0) return { merchant: "", confidence: 0 };
  const typed = candidates
    .slice(0, 3)
    .find((line) => hasAny(normalizeForMatch(line), MERCHANT_TYPE_KEYWORDS));
  return typed
    ? { merchant: typed, confidence: 0.8 }
    : { merchant: candidates[0], confidence: 0.6 };
}

function extractCategory(textNorm: string, merchantNorm: string): string {
  let best = "";
  let bestScore = 0;
  for (const rule of CATEGORY_RULES) {
    const score = rule.keywords.reduce(
      (sum, k) => sum + (hasPhrase(merchantNorm, k) ? 3 : hasPhrase(textNorm, k) ? 1 : 0),
      0
    );
    if (score > bestScore) {
      best = rule.key;
      bestScore = score;
    }
  }
  return best;
}

export function parseReceiptText(rawText: string): ParsedReceipt {
  const lines = rawText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l.length < 200 && /[\p{L}\d]/u.test(l));
  const textNorm = normalizeForMatch(rawText);

  const found: Partial<Record<LineKind, number>> = {};
  let bestWeight = 0;
  const candidates: number[] = [];

  lines.forEach((line, index) => {
    const { kind, weight } = classifyLine(normalizeForMatch(line));
    if (kind === "ignored") return;
    let amounts = amountsInLine(line);
    // The label and its amount may still be on two consecutive lines.
    if (amounts.length === 0 && kind !== "other") {
      const next = lines[index + 1];
      if (next && !/\p{L}{4,}/u.test(next)) amounts = amountsInLine(next);
    }
    if (amounts.length === 0) return;
    // On a line like "2 x 500 1 000" the total is the last amount.
    const last = amounts[amounts.length - 1];

    if (kind === "total") {
      if (weight > bestWeight || (weight === bestWeight && last > (found.total ?? 0))) {
        found.total = last;
        bestWeight = weight;
      }
      candidates.push(last);
    } else {
      found[kind] = last;
      if (kind === "other") candidates.push(...amounts);
      else if (kind === "paid" || kind === "subtotal") candidates.push(last);
    }
  });

  const { subtotal, tax: taxAmount, paid: paidAmount, change: changeAmount } = found;
  const suggested = Array.from(new Set(candidates)).sort((a, b) => b - a);

  // Explicit total > paid minus change > amount paid > largest candidate.
  let amount = 0;
  let amountConfidence = 0;
  if (found.total) {
    amount = found.total;
    const checked =
      (subtotal != null && closeTo(subtotal + (taxAmount ?? 0), amount)) ||
      (paidAmount != null && closeTo(paidAmount - (changeAmount ?? 0), amount));
    amountConfidence = Math.min(0.55 + bestWeight * 0.4 + (checked ? 0.05 : 0), 1);
  } else if (paidAmount) {
    amount = Math.max(paidAmount - (changeAmount ?? 0), 0) || paidAmount;
    amountConfidence = changeAmount ? 0.7 : 0.55;
  } else if (suggested.length > 0) {
    amount = suggested[0];
    amountConfidence = 0.35;
  }

  const { date, confidence: dateConfidence } = extractDate(lines);
  const { merchant, confidence: merchantConfidence } = extractMerchant(lines);
  const { code: currency, confidence: currencyConfidence } = extractCurrency(textNorm);
  const categoryKey = extractCategory(textNorm, normalizeForMatch(merchant));

  const fieldConfidences: ReceiptFieldConfidences = {
    amount: amountConfidence,
    merchant: merchantConfidence,
    date: dateConfidence,
    category: categoryKey ? 0.7 : 0,
    currency: currencyConfidence,
  };

  return {
    title: merchant,
    amount,
    suggestedAmounts: [amount, ...suggested.filter((a) => a !== amount)]
      .filter(Boolean)
      .slice(0, 5),
    date,
    merchant,
    categoryKey,
    currency,
    taxAmount,
    subtotal,
    paidAmount,
    changeAmount,
    // The amount is what matters most; a missing field counts as zero.
    confidence: amountConfidence * 0.6 + merchantConfidence * 0.2 + dateConfidence * 0.2,
    fieldConfidences,
  };
}

/** Category stable keys matching each receipt category, by order of preference. */
const CATEGORY_STABLE_KEYS: Record<string, string[]> = {
  food: ["expense.food", "family.expense.groceries", "business.expense.purchases"],
  transport: ["expense.transport", "business.expense.logistics"],
  shopping: ["expense.shopping", "expense.clothing", "business.expense.purchases"],
  health: ["expense.health", "family.expense.health"],
  entertainment: ["expense.entertainment"],
  bills: [
    "expense.bills",
    "family.expense.bills",
    "expense.utilities",
    "business.expense.utilities",
  ],
  education: ["expense.education", "family.expense.education"],
};

/** Finds the user's own category for a receipt category. */
export function matchReceiptCategory<
  C extends { stableKey?: string | null; isActive?: boolean | null },
>(categories: C[], categoryKey: string): C | null {
  for (const key of CATEGORY_STABLE_KEYS[categoryKey] ?? []) {
    const match = categories.find(
      (c) => c.stableKey === `categories.${key}` && c.isActive !== false
    );
    if (match) return match;
  }
  return null;
}
