import { parseMoneyAmount, roundMoney, sumMoney } from "@/lib/finance/money";

/**
 * Pure savings-ledger rules (Phase F). The ledger entries are the source
 * of truth for a goal's currentAmount:
 * - contribution / opening: +amount
 * - withdrawal: -amount
 * - reversal: undoes the original entry (sign flipped by reversesKind)
 */

export type GoalEntryKind = "contribution" | "withdrawal" | "opening" | "reversal";
export type ReversibleKind = "contribution" | "withdrawal" | "opening";

export interface GoalEntryLike {
  id: string;
  kind: GoalEntryKind | string;
  amount: number;
  reversesEntryId?: string | null;
  reversesKind?: ReversibleKind | string | null;
  idempotencyKey?: string | null;
}

export function signedEntryAmount(entry: GoalEntryLike): number {
  const amount = roundMoney(Number(entry.amount) || 0);
  switch (entry.kind) {
    case "contribution":
    case "opening":
      return amount;
    case "withdrawal":
      return -amount;
    case "reversal":
      return entry.reversesKind === "withdrawal" ? amount : -amount;
    default:
      return 0;
  }
}

/** Current goal amount derived from its ledger entries (minor-unit exact). */
export function computeGoalAmount(entries: GoalEntryLike[]): number {
  return sumMoney(entries.map((e) => signedEntryAmount(e)));
}

export function findEntryByIdempotencyKey(
  entries: GoalEntryLike[],
  key: string | null | undefined
): GoalEntryLike | null {
  if (!key) return null;
  return entries.find((e) => e.idempotencyKey === key) ?? null;
}

export function findReversalFor(entries: GoalEntryLike[], entryId: string): GoalEntryLike | null {
  return entries.find((e) => e.kind === "reversal" && e.reversesEntryId === entryId) ?? null;
}

/** True for any operation whose amount is not a positive rounded amount. */
export function validateLedgerAmount(amount: unknown): boolean {
  const parsed = parseMoneyAmount(amount);
  return parsed != null && parsed > 0;
}

export type GoalStatusLike = "active" | "completed" | "paused";

/** Status after an amount change: reaching target completes; leaving completed reactivates (unless paused). */
export function nextGoalStatus(
  currentAmount: number,
  targetAmount: number,
  previousStatus: GoalStatusLike | string | null | undefined
): GoalStatusLike {
  const target = Number(targetAmount) || 0;
  if (target > 0 && currentAmount >= target) return "completed";
  if (previousStatus === "completed") return "active";
  return previousStatus === "paused" ? "paused" : "active";
}

/**
 * Legacy goals created before the ledger carry currentAmount without any
 * entries. The first ledger operation materializes that amount as an
 * `opening` entry so recomputation never loses it.
 */
export function needsOpeningBaseline(
  entries: GoalEntryLike[],
  legacyCurrentAmount: number
): boolean {
  return entries.length === 0 && roundMoney(legacyCurrentAmount) > 0;
}
