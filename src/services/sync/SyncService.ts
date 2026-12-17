import { firestore } from "@/configs/firebase/config";
import { db } from "@/db";
import * as schema from "@/db/schema";
import type { SyncEntity } from "@/features/sync/types";
import { Storage } from "@/lib/storage";
import { collection, doc, getDocs, query, Timestamp, where, writeBatch } from "firebase/firestore";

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
  private getTable(entity: SyncEntity) {
    const tables = {
      users: schema.users,
      accounts: schema.accounts,
      transactions: schema.transactions,
      categories: schema.categories,
      budgets: schema.budgets,
      savingGoals: schema.savingGoals,
      savingGoalEntries: schema.savingGoalEntries,
      // No dedicated transfers table: transfers are transactions with type="transfer".
      transfers: schema.transactions,
      attachments: schema.attachments,
      settings: schema.settings,
    };
    return tables[entity];
  }

  private getCollectionName(entity: SyncEntity): string {
    const collections: Record<SyncEntity, string> = {
      users: "users",
      accounts: "accounts",
      transactions: "transactions",
      categories: "categories",
      budgets: "budgets",
      savingGoals: "saving_goals",
      savingGoalEntries: "saving_goal_entries",
      transfers: "transfers",
      attachments: "attachments",
      settings: "settings",
    };
    return collections[entity];
  }

  private prepareForFirestore(data: any): any {
    const result = { ...data };
    const dateFields = [
      "createdAt",
      "updatedAt",
      "deletedAt",
      "lastSyncedAt",
      "date",
      "startDate",
      "endDate",
      "deadline",
      "lastActiveAt",
    ];

    for (const field of dateFields) {
      if (result[field] && result[field] instanceof Date) {
        result[field] = Timestamp.fromDate(result[field]);
      }
    }

    delete result.syncStatus;
    delete result.isSynced;
    return result;
  }

  private prepareForSQLite(data: any): any {
    const result = { ...data };
    const dateFields = [
      "createdAt",
      "updatedAt",
      "deletedAt",
      "lastSyncedAt",
      "date",
      "startDate",
      "endDate",
      "deadline",
      "lastActiveAt",
    ];

    for (const field of dateFields) {
      if (result[field] && result[field].toDate) {
        result[field] = result[field].toDate();
      }
    }

    return result;
  }

  // ============================================
  // BACKUP TO FIRESTORE
  // ============================================
  async backupToCloud(
    userId: string
  ): Promise<{ success: boolean; message: string; count: number }> {
    let backedUpCount = 0;

    try {
      // Skip 'users' entity for backup - we'll handle user profile separately
      const entities: SyncEntity[] = [
        "accounts",
        "categories",
        "transactions",
        "budgets",
        "savingGoals",
        "settings",
      ];
      let batch = writeBatch(firestore);
      const batchSize = 500;
      let currentBatchSize = 0;

      for (const entity of entities) {
        const table = this.getTable(entity);
        if (!table) continue;

        // @ts-ignore - Dynamic query
        const items = await db.select().from(table);

        for (const item of items) {
          // Exclude default categories from being backed up to cloud
          if (entity === "categories" && (item as any).isDefault) {
            continue;
          }

          const itemWithUserId = { ...item, userId };
          // Idempotent by construction: docs are keyed by local id and
          // written with merge semantics (Phase K removed the per-row
          // duplicate-check Firestore queries — N network calls per backup).
          const collectionName = this.getCollectionName(entity);
          const docRef = doc(firestore, collectionName, item.id);
          const firestoreData = this.prepareForFirestore(itemWithUserId);
          firestoreData.backedUpAt = Timestamp.now();

          batch.set(docRef, firestoreData, { merge: true });
          currentBatchSize++;
          backedUpCount++;

          if (currentBatchSize >= batchSize) {
            await batch.commit();
            batch = writeBatch(firestore);
            currentBatchSize = 0;
          }
        }
      }

      if (currentBatchSize > 0) {
        await batch.commit();
      }

      await Storage.setItem(STORAGE_KEY_LAST_BACKUP, new Date().toISOString());

      return {
        success: true,
        message: `Sauvegarde terminée avec succès (${backedUpCount} éléments)`,
        count: backedUpCount,
      };
    } catch (error) {
      console.error("Backup error:", error);
      return {
        success: false,
        message: "Erreur lors de la sauvegarde",
        count: backedUpCount,
      };
    }
  }

  // ============================================
  // RESTORE FROM FIRESTORE (controlled merge import)
  // ============================================
  /**
   * Merges cloud records into the local db without ever wiping local rows:
   * each remote record is applied only if it wins the LWW decision against
   * the local row (see pullAndMerge / decideRemoteAction). Local-only rows
   * and newer local pending edits are preserved. This replaced the previous
   * destructive implementation (delete-all + insert) which could lose
   * offline-created data.
   */
  async restoreFromCloud(
    userId: string
  ): Promise<{ success: boolean; message: string; count: number }> {
    try {
      const { pullAndMerge } = await import("@/features/sync/firestore.adapter");
      const merged = await pullAndMerge({ userId, deviceId: "restore-import" });

      await Storage.setItem(STORAGE_KEY_LAST_RESTORE, new Date().toISOString());

      const count = merged.inserted + merged.updated;
      return {
        success: true,
        message: `Restauration terminée avec succès (${count} éléments fusionnés)`,
        count,
      };
    } catch (error) {
      console.error("Restore error:", error);
      return {
        success: false,
        message: "Erreur lors de la restauration",
        count: 0,
      };
    }
  }

  // ============================================
  // DELETE DATA METHODS
  // ============================================
  async deleteLocalData(): Promise<void> {
    try {
      const entities: SyncEntity[] = [
        "accounts",
        "categories",
        "transactions",
        "budgets",
        "savingGoals",
        "attachments",
        "settings",
      ];

      for (const entity of entities) {
        const table = this.getTable(entity);
        if (!table) continue;

        // @ts-ignore - Dynamic delete
        await db.delete(table);
      }

      // Also clear sync-related storage
      await Storage.removeItem(STORAGE_KEY_LAST_BACKUP);
      await Storage.removeItem(STORAGE_KEY_LAST_RESTORE);
    } catch (error) {
      console.error("Error deleting local data:", error);
      throw error;
    }
  }

  async deleteCloudData(userId: string): Promise<void> {
    try {
      const entities: SyncEntity[] = [
        "accounts",
        "categories",
        "transactions",
        "budgets",
        "savingGoals",
        "attachments",
        "settings",
      ];
      let batch = writeBatch(firestore);
      let batchSize = 0;
      const maxBatchSize = 500;

      for (const entity of entities) {
        const collectionName = this.getCollectionName(entity);
        const q = query(collection(firestore, collectionName), where("userId", "==", userId));
        const snapshot = await getDocs(q);

        for (const docSnapshot of snapshot.docs) {
          batch.delete(doc(firestore, collectionName, docSnapshot.id));
          batchSize++;

          if (batchSize >= maxBatchSize) {
            await batch.commit();
            batch = writeBatch(firestore);
            batchSize = 0;
          }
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
      const q = query(collection(firestore, "accounts"), where("userId", "==", userId));
      const snapshot = await getDocs(q);
      return !snapshot.empty;
    } catch (error) {
      console.error("Error checking cloud data:", error);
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
