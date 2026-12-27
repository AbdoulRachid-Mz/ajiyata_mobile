import { getCurrencyDecimals } from "@/lib/finance/money";
import { intlLocale } from "./locale";

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * Formats an amount in the app language. Cents are shown for the currencies
 * that have them, and only when there are some: 48,60 €, 50 €, 1 500 F CFA.
 */
export const formatCurrency = (
  amount: number,
  currency: string = "XOF",
  locale: string = intlLocale()
): string => {
  // An invalid ISO 4217 code makes Intl throw.
  const code = /^[A-Z]{3}$/.test(currency) ? currency : "XOF";
  const decimals = getCurrencyDecimals(code);
  const factor = 10 ** decimals;
  const rounded = Math.round((Number(amount) || 0) * factor) / factor;
  const digits = Number.isInteger(rounded) ? 0 : decimals;

  const key = `${locale}:${code}:${digits}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formatters.set(key, formatter);
  }
  // "+ 0" turns -0 into 0.
  return formatter.format(rounded + 0);
};

/** Formats an amount with its sign (+ 1 000 F CFA, - 500 F CFA). */
export const formatAmountWithSign = (
  amount: number,
  type: "income" | "expense" | "transfer",
  currency: string = "XOF"
): string => {
  const formatted = formatCurrency(Math.abs(amount), currency);
  if (type === "income") return `+ ${formatted}`;
  if (type === "expense") return `- ${formatted}`;
  return formatted;
};

/** Short number for a chart axis: 5 k, 1,5 M. */
export const formatCompact = (value: number, locale: string = intlLocale()): string => {
  const key = `${locale}:compact`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
    formatters.set(key, formatter);
  }
  return formatter.format(value);
};
