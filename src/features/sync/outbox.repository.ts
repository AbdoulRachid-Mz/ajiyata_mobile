import { db } from "@/db";
import { syncOutbox } from "@/db/schema";
import { and, asc, count, eq, inArray, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import type { SyncOutbox } from "@/types";
import { generateUUID } from "@/utils/uuid";
import { COLLAPSE_SUPERSEDED_SQL } from "./outbox-sql";

export interface NewSyncOutbox {
  entity: string;
  entityId: string;
  op: "create" | "update" | "delete";
  ownerId?: string | null;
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
        ownerId: newOutbox.ownerId ?? null,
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

  async getById(id: string): Promise<SyncOutbox | null> {
    const [row] = (await db.select().from(syncOutbox).where(eq(syncOutbox.id, id))) as SyncOutbox[];
    return row || null;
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
   * Entries of `ownerId` the sync engine should attempt now: pending rows
   * whose backoff has elapsed. Oldest first (rowid breaks same-second ties) so
   * push order matches mutation order.
   */
  async getDue(
    ownerId: string,
    limit = 50,
    now: Date = new Date(),
    excludedEntities: string[] = []
  ): Promise<SyncOutbox[]> {
    return (await db
      .select()
      .from(syncOutbox)
      .where(
        and(
          eq(syncOutbox.ownerId, ownerId),
          eq(syncOutbox.status, "pending"),
          excludedEntities.length > 0 ? notInArray(syncOutbox.entity, excludedEntities) : undefined,
          or(isNull(syncOutbox.nextAttemptAt), lte(syncOutbox.nextAttemptAt, now))
        )
      )
      .orderBy(asc(syncOutbox.createdAt), sql`rowid`)
      .limit(limit)) as SyncOutbox[];
  },

  /** Settles open entries made obsolete by a newer change to the same record. */
  async collapseSuperseded(): Promise<void> {
    await db.run(sql.raw(COLLAPSE_SUPERSEDED_SQL));
  },

  /** True when a change to this record is still waiting to be pushed. */
  async hasOpen(entity: string, entityId: string): Promise<boolean> {
    const [row] = await db
      .select({ id: syncOutbox.id })
      .from(syncOutbox)
      .where(
        and(
          eq(syncOutbox.entity, entity),
          eq(syncOutbox.entityId, entityId),
          inArray(syncOutbox.status, ["pending", "failed"])
        )
      )
      .limit(1);
    return !!row;
  },

  /** Drops queued changes of a record after a newer remote version replaced it. */
  async settleForRecord(entity: string, entityId: string): Promise<void> {
    await db
      .update(syncOutbox)
      .set({ status: "done", updatedAt: new Date() })
      .where(
        and(
          eq(syncOutbox.entity, entity),
          eq(syncOutbox.entityId, entityId),
          inArray(syncOutbox.status, ["pending", "failed"])
        )
      );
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

  async getCounts(ownerId: string): Promise<{ pending: number; failed: number; done: number }> {
    const rows = await db
      .select({ status: syncOutbox.status, total: count() })
      .from(syncOutbox)
      .where(eq(syncOutbox.ownerId, ownerId))
      .groupBy(syncOutbox.status);
    const counts = { pending: 0, failed: 0, done: 0 };
    for (const row of rows) {
      if (row.status in counts) counts[row.status as keyof typeof counts] = Number(row.total) || 0;
    }
    return counts;
  },

  /** Requeues the owner's dead-lettered and backed-off entries (manual retry). */
  async retryNow(ownerId: string): Promise<void> {
    await db
      .update(syncOutbox)
      .set({
        status: "pending",
        attempts: 0,
        nextAttemptAt: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(
        and(eq(syncOutbox.ownerId, ownerId), inArray(syncOutbox.status, ["pending", "failed"]))
      );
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
