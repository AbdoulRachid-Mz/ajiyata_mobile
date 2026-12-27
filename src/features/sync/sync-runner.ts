import { db } from "@/db";
import { accounts } from "@/db/schema";
import { savingGoalRepository } from "@/features/saving-goals/repositories";
import { transactionRepository } from "@/features/transactions/repositories";
import type { SyncOutbox } from "@/types";
import { eq, inArray, sql } from "drizzle-orm";
import { enqueueSyncEvent } from "./enqueue";
import {
  createFirestorePusher,
  getSyncTable,
  markLocalSynced,
  pullAndMerge,
  type FirestoreSyncContext,
  type PullMergeResult,
} from "./firestore.adapter";
import { orphanedChangesSql } from "./outbox-sql";
import { syncOutboxRepository } from "./outbox.repository";
import { processOutbox } from "./sync-engine";
import type { SyncEntity } from "./types";

const PUSH_BATCH = 50;
const PUSH_CONCURRENCY = 5;
/** Upper bound per pass; the rest goes with the next one. */
const MAX_PUSH_BATCHES = 40;

export interface SyncPassResult {
  pulled: PullMergeResult;
  pushed: number;
  /** Local data changed: cached queries must be refreshed. */
  localChanged: boolean;
  /** The cloud became unreachable while pushing. */
  interrupted: boolean;
}

const OWNED_TABLES: Array<{ entity: SyncEntity; table: string; byAccount: boolean }> = [
  { entity: "accounts", table: "accounts", byAccount: false },
  { entity: "categories", table: "categories", byAccount: true },
  { entity: "transactions", table: "transactions", byAccount: true },
  { entity: "transfers", table: "transfers", byAccount: false },
  { entity: "budgets", table: "budgets", byAccount: true },
  { entity: "savingGoals", table: "saving_goals", byAccount: true },
  { entity: "savingGoalEntries", table: "saving_goal_entries", byAccount: true },
  { entity: "attachments", table: "attachments", byAccount: true },
  { entity: "settings", table: "settings", byAccount: false },
];

/** Re-queues local changes whose outbox entry was lost. */
async function requeueOrphanedChanges(ownerId: string): Promise<void> {
  // ownerId is a locally generated UUID, but it is still escaped as a literal.
  const owner = `'${ownerId.replace(/'/g, "''")}'`;
  for (const { entity, table, byAccount } of OWNED_TABLES) {
    const filter = byAccount
      ? `account_id IN (SELECT id FROM accounts WHERE user_id = ${owner})`
      : `user_id = ${owner}`;
    const orphans = await db.all<{ id: string }>(
      sql.raw(orphanedChangesSql(table, entity, filter))
    );
    const drizzleTable = getSyncTable(entity);
    for (const { id } of orphans) {
      const [row] = (await db.select().from(drizzleTable).where(eq(drizzleTable.id, id))) as Record<
        string,
        unknown
      >[];
      if (row) await enqueueSyncEvent(entity, id, "update", row);
    }
  }
}

/**
 * Derived amounts are recomputed from the merged records instead of trusting
 * whichever device wrote its own total last.
 */
async function recomputeDerivedValues(pulled: PullMergeResult): Promise<void> {
  for (const goalId of pulled.goalIds) {
    const entries = await savingGoalRepository.getEntries(goalId);
    if (entries.length > 0) await savingGoalRepository.recomputeGoalAmount(goalId);
  }
  if (pulled.accountIds.length === 0) return;
  const existing = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(inArray(accounts.id, pulled.accountIds));
  for (const { id } of existing) await transactionRepository.recalculateSideEffects(id);
}

/**
 * One complete sync pass for one user.
 *
 * The pull runs FIRST: pushing first would let an edit made offline days ago
 * overwrite a more recent one from another device. The merge settles the
 * queued changes the cloud already superseded; what remains is safe to push.
 */
export async function runSyncPass(
  ctx: FirestoreSyncContext,
  options: { full?: boolean } = {}
): Promise<SyncPassResult> {
  await requeueOrphanedChanges(ctx.localOwnerId);
  await syncOutboxRepository.collapseSuperseded();

  const pulled = await pullAndMerge(ctx, options);
  await recomputeDerivedValues(pulled);
  // Recomputed totals are queued as new changes of the same records.
  await syncOutboxRepository.collapseSuperseded();

  const blocked = new Set<string>(pulled.failedEntities);
  const pusher = createFirestorePusher(ctx);
  let pushed = 0;
  let interrupted = false;

  for (let i = 0; i < MAX_PUSH_BATCHES; i++) {
    const due = await syncOutboxRepository.getDue(ctx.localOwnerId, PUSH_BATCH, new Date(), [
      ...blocked,
    ]);
    if (due.length === 0) break;
    const result = await processOutbox<SyncOutbox>(
      due,
      pusher,
      {
        markDone: (id) => syncOutboxRepository.markDone(id),
        reschedule: (id, next, err) => syncOutboxRepository.reschedule(id, next, err),
        markDead: (id, err) => syncOutboxRepository.markFailed(id, err),
      },
      {
        concurrency: PUSH_CONCURRENCY,
        onPushed: async (entry) => {
          if (entry.op !== "delete") await markLocalSynced(entry);
        },
      }
    );
    pushed += result.pushed;
    interrupted = result.aborted;
    if (interrupted) break;
  }

  await syncOutboxRepository.pruneDoneOlderThan(7);

  return {
    pulled,
    pushed,
    localChanged: pulled.inserted + pulled.updated + pulled.deleted > 0,
    interrupted,
  };
}
