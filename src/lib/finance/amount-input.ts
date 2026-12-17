/**
 * Pure amount-input sanitizing for the hero amount field (Phase 4).
 * Keeps the raw editable string stable while typing (no thousands
 * reformatting, so the cursor never jumps); only the decimal separator
 * is normalized (`,` -> `.`) and non-numeric junk is dropped.
 */
export function sanitizeAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.,]/g, "").replace(",", ".");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
}

/** Parse a sanitized amount string; null when empty/invalid. */
export function parseAmountInput(value: string): number | null {
  const s = sanitizeAmountInput(value);
  if (!s || s === ".") return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}
