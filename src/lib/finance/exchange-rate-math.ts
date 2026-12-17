/**
 * Pure cross-rate math (no native deps, unit-testable).
 * `rates` are relative to `base`: 1 unit of base = rates[X] units of X.
 * Returns null when conversion is impossible (never a fake result).
 */
export function calcCrossRate(
  amount: number,
  from: string,
  to: string,
  rates: Record<string, number>,
  base: string
): number | null {
  if (!Number.isFinite(amount)) return null;
  if (from === to) return amount;
  const rateOf = (code: string): number | null => {
    if (code === base) return 1;
    const r = rates[code];
    return typeof r === "number" && r > 0 ? r : null;
  };
  const fromRate = rateOf(from);
  const toRate = rateOf(to);
  if (fromRate == null || toRate == null) return null;
  return (amount / fromRate) * toRate;
}
