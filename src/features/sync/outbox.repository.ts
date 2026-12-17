import { db } from "@/db";
import { syncOutbox } from "@/db/schema";
import { and, eq, isNull, lte, or } from "drizzle-orm";
import type { SyncOutbox } from "@/types";
import { generateUUID } from "@/utils/uuid";

export interface NewSyncOutbox {
  entity: string;
  entityId: string;
  op: "create" | "update" | "delete";
  payload?: unknown;
  version?: number;
}

export const syncOutboxRepository = {
  async enqueue(newOutbox: NewSyncOutbox): Promise<SyncOutbox> {
    const now = new Date();
    const rows = (await db
      .insert(syncOutbox)
      .values({
        id: generateUUID(),
        entity: newOutbox.entity,
        entityId: newOutbox.entityId,
        op: newOutbox.op,
        payload: (newOutbox.payload ?? {}) as object,
        version: newOutbox.version ?? 0,
        status: "pending",
        attempts: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning()) as SyncOutbox[];
    return rows[0];
  },

  async getPending(limit = 1): Promise<SyncOutbox[]> {
    return (await db
      .select()
      .from(syncOutbox)
      .where(eq(syncOutbox.status, "pending"))
      .orderBy(syncOutbox.createdAt)
      .limit(limit)) as SyncOutbox[];
  },

  async getFailed(limit = 1): Promise<SyncOutbox[]> {
    return (await db
      .select()
      .from(syncOutbox)
      .where(eq(syncOutbox.status, "failed"))
      .orderBy(syncOutbox.updatedAt)
      .limit(limit)) as SyncOutbox[];
  },

  async getById(id: string): Promise<SyncOutbox | null> {
    const [row] = (await db.select().from(syncOutbox).where(eq(syncOutbox.id, id))) as SyncOutbox[];
    return row || null;
  },

  async claimNext(): Promise<SyncOutbox | null> {
    // Single-worker claim in this first slice: returns the oldest pending row.
    const rows = await this.getPending(1);
    return rows[0] ?? null;
  },

  async markDone(id: string): Promise<void> {
    const now = new Date();
    await db
      .update(syncOutbox)
      .set({ status: "done", updatedAt: now })
      .where(eq(syncOutbox.id, id));
  },

  async markFailed(id: string, error: string): Promise<void> {
    const now = new Date();
    const row = await this.getById(id);
    if (!row) return;
    await db
      .update(syncOutbox)
      .set({
        status: "failed",
        attempts: row.attempts + 1,
        lastError: error,
        nextAttemptAt: null,
        updatedAt: now,
      })
      .where(eq(syncOutbox.id, id));
  },

  /**
   * Entries the sync engine should attempt now: pending rows whose backoff
   * has elapsed (or never scheduled), plus failed rows with a due retry time.
   * Oldest first so push order matches mutation order.
   */
  async getDue(limit = 50, now: Date = new Date()): Promise<SyncOutbox[]> {
    return (await db
      .select()
      .from(syncOutbox)
      .where(
        or(
          and(
            eq(syncOutbox.status, "pending"),
            or(isNull(syncOutbox.nextAttemptAt), lte(syncOutbox.nextAttemptAt, now))
          ),
          and(eq(syncOutbox.status, "failed"), lte(syncOutbox.nextAttemptAt, now))
        )
      )
      .orderBy(syncOutbox.createdAt)
      .limit(limit)) as SyncOutbox[];
  },

  /** Requeue an entry for a later attempt (backoff handled by the sync engine). */
  async reschedule(id: string, nextAttemptAt: Date, error: string): Promise<void> {
    const row = await this.getById(id);
    if (!row) return;
    await db
      .update(syncOutbox)
      .set({
        status: "pending",
        attempts: row.attempts + 1,
        lastError: error,
        nextAttemptAt,
        updatedAt: new Date(),
      })
      .where(eq(syncOutbox.id, id));
  },

  async getCounts(): Promise<{ pending: number; failed: number; done: number }> {
    const rows = (await db.select({ status: syncOutbox.status }).from(syncOutbox)) as {
      status: string;
    }[];
    const counts = { pending: 0, failed: 0, done: 0 };
    for (const row of rows) {
      if (row.status === "pending") counts.pending++;
      else if (row.status === "failed") counts.failed++;
      else if (row.status === "done") counts.done++;
    }
    return counts;
  },

  /** Requeues all dead-lettered entries so the user can trigger a manual retry. */
  async retryAllFailed(): Promise<void> {
    await db
      .update(syncOutbox)
      .set({
        status: "pending",
        attempts: 0,
        nextAttemptAt: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(syncOutbox.status, "failed"));
  },

  /** Prunes completed outbox rows older than `olderThanDays` to bound table size. */
  async pruneDoneOlderThan(olderThanDays = 7): Promise<void> {
    const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
    await db
      .delete(syncOutbox)
      .where(and(eq(syncOutbox.status, "done"), lte(syncOutbox.updatedAt, cutoff)));
  },
};

export type { SyncOutbox };
