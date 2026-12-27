import { parseAmountToken } from "./receipt-parser";

export interface QrPayload {
  title?: string;
  amount?: number;
  /** ISO 4217 alphabetic code. */
  currency?: string;
  note?: string;
}

const NUMERIC_CURRENCIES: Record<string, string> = {
  "952": "XOF",
  "950": "XAF",
  "566": "NGN",
  "936": "GHS",
  "840": "USD",
  "978": "EUR",
  "826": "GBP",
};

/** EMVCo merchant QR (mobile money, bank): two-digit tag, two-digit length, value. */
function parseEmv(raw: string): Map<string, string> | null {
  if (!raw.startsWith("0002")) return null;
  const fields = new Map<string, string>();
  let i = 0;
  while (i < raw.length) {
    const length = Number(raw.slice(i + 2, i + 4));
    if (!/^\d{4}$/.test(raw.slice(i, i + 4)) || i + 4 + length > raw.length) return null;
    fields.set(raw.slice(i, i + 2), raw.slice(i + 4, i + 4 + length));
    i += 4 + length;
  }
  return fields;
}

function toAmount(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  return parseAmountToken(String(value)) ?? undefined;
}

/**
 * Reads a scanned QR code. Only structured payloads give an amount: guessing
 * one from any number found in a link or a reference would be wrong.
 */
export function parseQrPayload(data: string): QrPayload {
  const raw = data.trim();
  const emv = parseEmv(raw);
  if (emv) {
    return {
      title: emv.get("59")?.trim() || undefined,
      amount: toAmount(emv.get("54")),
      currency: NUMERIC_CURRENCIES[emv.get("53") ?? ""],
      note: emv.get("60")?.trim() || undefined,
    };
  }
  try {
    const json = JSON.parse(raw);
    if (json && typeof json === "object" && !Array.isArray(json)) {
      const text = (value: unknown) =>
        typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : undefined;
      return {
        title: text(json.title) ?? text(json.merchant) ?? text(json.name),
        amount: toAmount(json.amount ?? json.total),
        currency: text(json.currency)?.toUpperCase(),
        note: text(json.note) ?? text(json.reference),
      };
    }
  } catch {
    // Not JSON: plain text or a link.
  }
  try {
    const url = new URL(raw);
    if (/^https?:$/.test(url.protocol)) {
      return {
        title: url.hostname.replace(/^www\./, ""),
        amount: toAmount(url.searchParams.get("amount")),
        note: raw,
      };
    }
  } catch {
    // Plain text.
  }
  return { title: raw.slice(0, 60) || undefined, note: raw.length > 60 ? raw : undefined };
}
