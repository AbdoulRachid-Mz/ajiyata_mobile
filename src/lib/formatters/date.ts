import { formatDistanceToNow } from "date-fns";
import { arSA, enUS, fr, type Locale } from "date-fns/locale";
import i18next from "i18next";
import { intlLocale } from "./locale";

const STYLES = {
  /** 9 mars */
  dayMonth: { day: "numeric", month: "short" },
  /** mars */
  month: { month: "short" },
  /** mars 2026 */
  monthYear: { month: "long", year: "numeric" },
  /** 09/03/2026 */
  numeric: { day: "2-digit", month: "2-digit", year: "numeric" },
  /** 9 mars 2026, abbreviated month */
  medium: { day: "numeric", month: "short", year: "numeric" },
  /** 9 mars 2026 */
  long: { day: "numeric", month: "long", year: "numeric" },
  /** lundi 9 mars 2026 */
  full: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  dateTime: {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  },
  time: { hour: "2-digit", minute: "2-digit" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export type DateStyle = keyof typeof STYLES;

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Formats a date in the app language. Empty string for an invalid date. */
export function formatDate(value: Date | string | number, style: DateStyle = "medium"): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const locale = intlLocale();
  const key = `${locale}:${style}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, STYLES[style]);
    formatters.set(key, formatter);
  }
  return formatter.format(date);
}

const RELATIVE_LOCALES: Record<string, Locale> = { fr, en: enUS, ar: arSA, ha: enUS, zrm: fr };

/** "il y a 5 minutes". date-fns has no Hausa or Zarma: closest known language. */
export function formatRelativeToNow(value: Date): string {
  const locale = RELATIVE_LOCALES[i18next.language?.split("-")[0]] ?? fr;
  return formatDistanceToNow(value, { addSuffix: true, locale });
}

/** "1 déc. 2026 – 31 déc. 2026", or a single date when both are the same day. */
export function formatPeriod(start: Date, end: Date): string {
  const from = formatDate(start);
  const to = formatDate(end);
  return from === to ? from : `${from} – ${to}`;
}
