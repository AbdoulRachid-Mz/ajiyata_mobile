/** Round axis steps covering 0..max: 12 500 gives 0, 5 000, 10 000, 15 000. */
export function axisTicks(max: number, count = 3): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const ticks = [0];
  while (ticks[ticks.length - 1] < max) ticks.push(ticks.length * step);
  return ticks;
}

/** Indexes to label so that at most `max` labels show, always with the last. */
export function labelledIndexes(length: number, max: number): Set<number> {
  const every = Math.max(1, Math.ceil(length / max));
  const indexes = new Set<number>();
  for (let i = length - 1; i >= 0; i -= every) indexes.add(i);
  return indexes;
}
