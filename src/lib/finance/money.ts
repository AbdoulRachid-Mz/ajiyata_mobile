/**
 * Money representation & currency precision strategy (Phase 1).
 *
 * Storage stays REAL major units (existing schema/data), while every
 * arithmetic operation goes through integer minor units to avoid
 * binary floating-point drift. Precision is currency-aware (0dp for
 * XOF/XAF/JPY/etc., 3dp for KWD/BHD/TND/etc., 2dp default) with
 * deterministic half-up rounding at boundaries.
 */

export const MINOR_PER_MAJOR = 100;

const ZERO_DECIMAL_CURRENCIES = new Set([
  "XOF",
  "XAF",
  "JPY",
  "KRW",
  "VND",
  "GNF",
  "BIF",
  "DJF",
  "KMF",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VUV",
]);

const THREE_DECIMAL_CURRENCIES = new Set(["KWD", "BHD", "OMR", "JOD", "TND", "LYD", "IQD"]);

export function getCurrencyDecimals(currency?: string | null): number {
  const code = (currency || "").trim().toUpperCase();
  if (!code) return 2;
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

export function getMinorFactor(currency?: string | null): number {
  const decimals = getCurrencyDecimals(currency);
  return decimals === 0 ? 1 : decimals === 3 ? 1000 : 100;
}

/** Rounds a major-unit amount to the currency's decimal precision (half-up, epsilon-safe). */
export function roundMoney(value: number, currency?: string | null): number {
  if (!Number.isFinite(value)) return 0;
  const factor = getMinorFactor(currency);
  const scaled = value * factor;
  const nudged = scaled + (scaled >= 0 ? 1e-9 : -1e-9);
  const rounded = Math.round(nudged) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Converts a major-unit amount to integer minor units for the given currency. */
export function toMinorUnits(value: number, currency?: string | null): number {
  const factor = getMinorFactor(currency);
  return Math.round(roundMoney(value, currency) * factor);
}

/** Converts integer minor units back to major units for the given currency. */
export function fromMinorUnits(minor: number, currency?: string | null): number {
  const factor = getMinorFactor(currency);
  const val = minor / factor;
  return Object.is(val, -0) ? 0 : val;
}

/** Sums major-unit amounts via integer minor units (drift-free). */
export function sumMoney(values: Iterable<number>, currency?: string | null): number {
  let minor = 0;
  for (const value of values) {
    minor += toMinorUnits(Number(value) || 0, currency);
  }
  return fromMinorUnits(minor, currency);
}

/** a - b in minor units, rounded to currency precision. */
export function subtractMoney(a: number, b: number, currency?: string | null): number {
  return fromMinorUnits(toMinorUnits(a, currency) - toMinorUnits(b, currency), currency);
}

/** Parses user/DB input into a valid rounded amount, or null when invalid. */
export function parseMoneyAmount(value: unknown, currency?: string | null): number | null {
  const num = typeof value === "string" ? Number(value.trim().replace(",", ".")) : Number(value);
  if (!Number.isFinite(num)) return null;
  return roundMoney(num, currency);
}

/** True for finite amounts > 0 (after currency rounding). */
export function isPositiveMoneyAmount(value: unknown, currency?: string | null): boolean {
  const parsed = parseMoneyAmount(value, currency);
  return parsed != null && parsed > 0;
}
