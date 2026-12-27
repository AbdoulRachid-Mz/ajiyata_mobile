import { firestore } from "@/configs/firebase/config";
import { db } from "@/db";
import { accounts, syncOutbox } from "@/db/schema";
import { getSyncTable, resetPullCursor } from "@/features/sync/firestore.adapter";
import { runSyncPass } from "@/features/sync/sync-runner";
import type { SyncEntity } from "@/features/sync/types";
import { Storage } from "@/lib/storage";
import { eq, inArray } from "drizzle-orm";
import {
  collection,
  doc,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type DocumentReference,
} from "firebase/firestore";

/** Every synced entity, children before parents (safe deletion order). */
const DATA_ENTITIES: SyncEntity[] = [
  "attachments",
  "savingGoalEntries",
  "transfers",
  "transactions",
  "budgets",
  "savingGoals",
  "categories",
  "accounts",
  "settings",
];

const COLLECTIONS: Partial<Record<SyncEntity, string>> = {
  savingGoals: "saving_goals",
  savingGoalEntries: "saving_goal_entries",
};

const FIRESTORE_BATCH_SIZE = 400;

export interface SyncIdentity {
  /** Firebase uid (cloud owner). */
  uid: string;
  /** Local user row linked to that uid. */
  localOwnerId: string;
  deviceId: string;
}

const STORAGE_KEY_LAST_BACKUP = "ajiya_last_backup";
const STORAGE_KEY_LAST_RESTORE = "ajiya_last_restore";

export class SyncService {
  private static instance: SyncService;

  private constructor() {}

  static getInstance(): SyncService {
    if (!SyncService.instance) {
      SyncService.instance = new SyncService();
    }
    return SyncService.instance;
  }

  // ============================================
  // HELPER METHODS
  // ============================================
  private getCollectionName(entity: SyncEntity): string {
    return COLLECTIONS[entity] ?? entity;
  }

  private prepareForFirestore(data: any): any {
    const result = { ...data };
    for (const [key, value] of Object.entries(result)) {
      if (value instanceof Date) result[key] = Timestamp.fromDate(value);
    }
    delete result.syncStatus;
    delete result.isSynced;
    return result;
  }

  // ============================================
  // BACKUP TO FIRESTORE
  // ============================================
  /**
   * Complete copy of the user's data. A sync pass runs first so records edited
   * on another device are merged instead of being overwritten, and only rows
   * owned by this user are uploaded (the device may hold several profiles).
   */
  async backupToCloud({ uid, localOwnerId, deviceId }: SyncIdentity): Promise<number> {
    await runSyncPass({ userId: uid, localOwnerId, deviceId });

    const owned = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.userId, localOwnerId));
    const accountIds = owned.map((a) => a.id);

    let batch = writeBatch(firestore);
    let batchSize = 0;
    let count = 0;

    for (const entity of DATA_ENTITIES) {
      const table = getSyncTable(entity);
      const byUser = entity === "accounts" || entity === "settings" || entity === "transfers";
      if (!byUser && accountIds.length === 0) continue;
      const items = (await db
        .select()
        .from(table)
        .where(
          byUser ? eq(table.userId, localOwnerId) : inArray(table.accountId, accountIds)
        )) as any[];

      for (const item of items) {
        const data = this.prepareForFirestore({ ...item, userId: uid });
        // A path on this device means nothing elsewhere.
        if (entity === "attachments") delete data.localUri;
        data.syncedAt = serverTimestamp();
        data.backedUpAt = serverTimestamp();
        batch.set(doc(firestore, this.getCollectionName(entity), item.id), data, { merge: true });
        batchSize++;
        count++;
        if (batchSize >= FIRESTORE_BATCH_SIZE) {
          await batch.commit();
          batch = writeBatch(firestore);
          batchSize = 0;
        }
      }
    }
    if (batchSize > 0) await batch.commit();

    await Storage.setItem(STORAGE_KEY_LAST_BACKUP, new Date().toISOString());
    return count;
  }

  // ============================================
  // RESTORE FROM FIRESTORE (controlled merge import)
  // ============================================
  /**
   * Reads every cloud record again and merges it without ever wiping local
   * rows: local-only rows and newer local edits are preserved.
   */
  async restoreFromCloud({ uid, localOwnerId, deviceId }: SyncIdentity): Promise<number> {
    const { pulled } = await runSyncPass({ userId: uid, localOwnerId, deviceId }, { full: true });
    if (pulled.failedEntities.length > 0) {
      throw new Error(`Cloud restore incomplete: ${pulled.failedEntities.join(", ")}`);
    }
    await Storage.setItem(STORAGE_KEY_LAST_RESTORE, new Date().toISOString());
    return pulled.inserted + pulled.updated;
  }

  // ============================================
  // DELETE DATA METHODS
  // ============================================
  async deleteLocalData(uid: string | null): Promise<void> {
    // Queued pushes for wiped rows must not be replayed on other devices.
    await db.delete(syncOutbox);
    for (const entity of DATA_ENTITIES) {
      await db.delete(getSyncTable(entity));
    }
    // Everything still in the cloud must be readable again on the next sync.
    if (uid) await resetPullCursor(uid);
    await Storage.removeItem(STORAGE_KEY_LAST_BACKUP);
    await Storage.removeItem(STORAGE_KEY_LAST_RESTORE);
  }

  async deleteCloudData(userId: string): Promise<void> {
    try {
      let batch = writeBatch(firestore);
      let batchSize = 0;
      const remove = async (ref: DocumentReference) => {
        batch.delete(ref);
        batchSize++;
        if (batchSize >= FIRESTORE_BATCH_SIZE) {
          await batch.commit();
          batch = writeBatch(firestore);
          batchSize = 0;
        }
      };

      // Cloud backups hold a full copy of the data. A subcollection is not
      // deleted with its document.
      const backups = await getDocsFromServer(
        query(
          collection(firestore, "users", userId, "restore_points"),
          where("ownerUid", "==", userId)
        )
      );
      for (const backup of backups.docs) {
        const chunks = await getDocsFromServer(collection(backup.ref, "chunks"));
        for (const chunk of chunks.docs) await remove(chunk.ref);
        await remove(backup.ref);
      }

      for (const entity of DATA_ENTITIES) {
        const collectionName = this.getCollectionName(entity);
        const q = query(collection(firestore, collectionName), where("userId", "==", userId));
        const snapshot = await getDocsFromServer(q);

        for (const docSnapshot of snapshot.docs) {
          await remove(docSnapshot.ref);
        }
      }

      if (batchSize > 0) {
        await batch.commit();
      }

      await Storage.removeItem(STORAGE_KEY_LAST_BACKUP);
      await Storage.removeItem(STORAGE_KEY_LAST_RESTORE);
    } catch (error) {
      console.error("Error deleting cloud data:", error);
      throw error;
    }
  }

  // ============================================
  // STATUS METHODS
  // ============================================
  async hasCloudData(userId: string): Promise<boolean> {
    try {
      const q = query(collection(firestore, "accounts"), where("userId", "==", userId), limit(1));
      const snapshot = await getDocsFromServer(q);
      return !snapshot.empty;
    } catch (error) {
      console.warn("Cloud data check unavailable", error);
      return false;
    }
  }

  async getLastBackupDate(): Promise<string | null> {
    return await Storage.getItem<string>(STORAGE_KEY_LAST_BACKUP);
  }

  async getLastRestoreDate(): Promise<string | null> {
    return await Storage.getItem<string>(STORAGE_KEY_LAST_RESTORE);
  }
}

export const syncService = SyncService.getInstance();
