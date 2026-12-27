/**
 * Rebuilds the printed lines of a receipt from ML Kit geometry.
 *
 * ML Kit groups text by block, and a receipt prints labels and amounts in two
 * columns: its raw text gives "TOTAL" and "1 200" far apart. Pieces sharing the
 * same height on the paper are joined back into one line.
 */
export interface LayoutPiece {
  text: string;
  frame?: { left: number; top: number; right: number; bottom: number } | null;
}

export function buildReceiptLines(pieces: LayoutPiece[]): string[] {
  const placed = pieces.filter((p) => p.text.trim() && p.frame && p.frame.bottom > p.frame.top);
  if (placed.length === 0) return pieces.map((p) => p.text.trim()).filter(Boolean);

  const items = placed
    .map((p) => ({
      text: p.text.replace(/\s+/g, " ").trim(),
      left: p.frame!.left,
      center: (p.frame!.top + p.frame!.bottom) / 2,
      height: p.frame!.bottom - p.frame!.top,
    }))
    .sort((a, b) => a.center - b.center);

  const rows: (typeof items)[] = [];
  for (const item of items) {
    const row = rows[rows.length - 1];
    const previous = row?.[row.length - 1];
    if (previous && item.center - previous.center < Math.min(item.height, previous.height) * 0.5) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  }
  return rows.map((row) =>
    row
      .sort((a, b) => a.left - b.left)
      .map((item) => item.text)
      .join(" ")
  );
}
