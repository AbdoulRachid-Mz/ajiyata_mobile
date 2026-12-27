const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_DAYS = 30.44;

/** Below this much history, a monthly average means nothing. */
export const MIN_HISTORY_DAYS = 14;

/**
 * Months of history covered by these dates, between 1 and `maxMonths`.
 * Dividing by a fixed 3 made the averages of a new account up to 3 times too
 * low. Returns null when there is too little history to average.
 */
export function observedMonths(
  dates: readonly (Date | string | number)[],
  maxMonths: number,
  now: Date = new Date()
): number | null {
  const first = dates.reduce<number>((min, date) => {
    const time = new Date(date).getTime();
    return Number.isFinite(time) ? Math.min(min, time) : min;
  }, Infinity);
  const days = (now.getTime() - first) / DAY_MS;
  if (!(days >= MIN_HISTORY_DAYS) || !Number.isFinite(days)) return null;
  return Math.min(Math.max(days / MONTH_DAYS, 1), maxMonths);
}

/** Rounds up to two significant digits: 4 583 is suggested as 4 600. */
export function roundUpSuggestion(amount: number): number {
  if (!(amount > 0)) return 0;
  const step = 10 ** Math.max(Math.floor(Math.log10(amount)) - 1, 0);
  return Math.ceil(amount / step) * step;
}
