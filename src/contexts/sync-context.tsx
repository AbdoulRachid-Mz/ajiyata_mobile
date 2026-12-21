// @/contexts/sync-context.tsx
//
// Single sync provider (Phase C): drives the outbox-based SyncEngine,
// gates automatic sync on the per-user `syncEnabled` setting, syncs on
// auth + connectivity restore, and exposes a real status model
// (idle / syncing / error / offline / disabled + pending/failed counts).
// Manual backup/restore stay available from Settings; restore is now a
// controlled merge import (see SyncService.restoreFromCloud).

import { db } from "@/db";
import { settings as settingsTable, syncOutbox as syncOutboxTable } from "@/db/schema";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import {
  createFirestorePusher,
  markLocalSynced,
  pullAndMerge,
} from "@/features/sync/firestore.adapter";
import { syncOutboxRepository } from "@/features/sync/outbox.repository";
import { processOutbox } from "@/features/sync/sync-engine";
import { Storage } from "@/lib/storage";
import { syncService } from "@/services/sync/SyncService";
import { syncPendingUsageAggregates } from "@/features/app-management/usage.service";
import { syncPendingRatingFeedback } from "@/features/rating/rating.repository";
import { useAppConfig } from "@/contexts/app-config-context";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { eq } from "drizzle-orm";
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/stores/app-store";
import { useAuth } from "./auth-context";

export type SyncUiStatus = "idle" | "syncing" | "error" | "offline" | "disabled";

interface BackupResult {
  success: boolean;
  message: string;
  count: number;
}

interface SyncContextType {
  isSyncing: boolean;
  status: SyncUiStatus;
  pendingCount: number;
  failedCount: number;
  lastSyncAt: string | null;
  /** Legacy shape kept for hooks/useSyncStatus consumers. */
  syncStatus: { pending: number; total: number; lastSyncAt: string | null } | null;
  syncEnabled: boolean;
  setSyncEnabled: (enabled: boolean) => Promise<void>;
  hasCloudData: boolean;
  lastBackupDate: string | null;
  lastRestoreDate: string | null;
  syncNow: () => Promise<void>;
  /** Alias kept for the legacy providers/sync-provider API. */
  syncAll: () => Promise<void>;
  backupToCloud: () => Promise<BackupResult>;
  restoreFromCloud: () => Promise<BackupResult>;
  deleteLocalData: () => Promise<{ success: boolean; message: string }>;
  deleteCloudData: () => Promise<{ success: boolean; message: string }>;
  refreshStatus: () => Promise<void>;
  /** Alias kept for the legacy providers/sync-provider API. */
  refreshSyncStatus: () => Promise<void>;
}

const SyncContext = createContext<SyncContextType | undefined>(undefined);

export const useSync = () => {
  const context = useContext(SyncContext);
  if (!context) {
    throw new Error("useSync must be used within a SyncProvider");
  }
  return context;
};

const STORAGE_KEY_SYNC_ENABLED = "ajiya_sync_enabled";
const STORAGE_KEY_LAST_SYNC = "last_sync_at";
const AUTO_SYNC_INTERVAL_MS = 5 * 60 * 1000;

export const SyncProvider = ({ children }: { children: ReactNode }) => {
  const [isSyncing, setIsSyncing] = useState(false);
  const [status, setStatus] = useState<SyncUiStatus>("idle");
  const [pendingCount, setPendingCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [hasCloudData, setHasCloudData] = useState(false);
  const [lastBackupDate, setLastBackupDate] = useState<string | null>(null);
  const [lastRestoreDate, setLastRestoreDate] = useState<string | null>(null);
  const [syncEnabled, setSyncEnabledState] = useState(true);

  const { user, isAuthenticated } = useAuth();
  const { policy } = useAppConfig();
  const currentUser = useAppStore((s) => s.currentUser);
  const syncingRef = useRef(false);
  const syncEnabledRef = useRef(true);
  const uidRef = useRef<string | null>(null);
  const cloudSyncAllowedRef = useRef(policy.allowCloudSync);
  cloudSyncAllowedRef.current = policy.allowCloudSync;

  uidRef.current = isAuthenticated && user?.uid && user.uid !== "local" ? user.uid : null;
  syncEnabledRef.current = syncEnabled;

  // --- syncEnabled: settings row (source of truth) + storage fallback ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let enabled: boolean | null = null;
        if (currentUser?.id) {
          const [row] = (await db
            .select()
            .from(settingsTable)
            .where(eq(settingsTable.userId, currentUser.id))) as any[];
          if (row) enabled = !!row.syncEnabled;
        }
        if (enabled == null) {
          const stored = await Storage.getItem<boolean>(STORAGE_KEY_SYNC_ENABLED);
          enabled = stored ?? true;
        }
        if (!cancelled) setSyncEnabledState(enabled);
      } catch {
        if (!cancelled) setSyncEnabledState(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  const setSyncEnabled = async (enabled: boolean): Promise<void> => {
    setSyncEnabledState(enabled);
    syncEnabledRef.current = enabled;
    try {
      await Storage.setItem(STORAGE_KEY_SYNC_ENABLED, enabled);
    } catch {
      // storage is best-effort; the settings row below is authoritative
    }
    if (currentUser?.id) {
      try {
        const [row] = (await db
          .select()
          .from(settingsTable)
          .where(eq(settingsTable.userId, currentUser.id))) as any[];
        if (row) {
          const [updated] = (await db
            .update(settingsTable)
            .set({ syncEnabled: enabled, updatedAt: new Date(), syncStatus: "pending" } as any)
            .where(eq(settingsTable.id, row.id))
            .returning()) as any[];
          if (updated) {
            await enqueueSyncEvent("settings", updated.id, "update", updated);
          }
        }
      } catch (error) {
        console.warn("Failed to persist syncEnabled setting", error);
      }
    }
    if (!enabled) setStatus("disabled");
    else setStatus((s) => (s === "disabled" ? "idle" : s));
  };

  const refreshStatus = async (): Promise<void> => {
    try {
      const counts = await syncOutboxRepository.getCounts();
      setPendingCount(counts.pending);
      setFailedCount(counts.failed);
      setTotalCount(counts.pending + counts.failed + counts.done);
    } catch {
      // outbox not ready yet (migrations pending) — counts stay at defaults
    }
    try {
      const uid = uidRef.current;
      if (uid) {
        setHasCloudData(await syncService.hasCloudData(uid));
      }
      setLastBackupDate(await syncService.getLastBackupDate());
      setLastRestoreDate(await syncService.getLastRestoreDate());
      setLastSyncAt(await Storage.getItem<string>(STORAGE_KEY_LAST_SYNC));
    } catch (error) {
      console.error("Error refreshing sync status:", error);
    }
  };

  const syncNow = async (): Promise<void> => {
    if (syncingRef.current) return;
    const uid = uidRef.current;
    if (!uid) return;
    if (!syncEnabledRef.current) {
      setStatus("disabled");
      return;
    }
    // Maintenance "sync"/"full" modes pause cloud sync; local data stays intact.
    if (!cloudSyncAllowedRef.current) {
      return;
    }

    const net = await NetInfo.fetch().catch(() => null);
    if (!net?.isConnected) {
      setStatus("offline");
      return;
    }

    syncingRef.current = true;
    setIsSyncing(true);
    setStatus("syncing");
    try {
      const deviceId = (await Storage.getCurrentDeviceId().catch(() => null)) || "unknown-device";
      const ctx = { userId: uid, deviceId };

      const due = await syncOutboxRepository.getDue(50);
      const result = await processOutbox(
        due,
        createFirestorePusher(ctx),
        {
          markDone: (id) => syncOutboxRepository.markDone(id),
          reschedule: (id, next, err) => syncOutboxRepository.reschedule(id, next, err),
          markDead: (id, err) => syncOutboxRepository.markFailed(id, err),
        },
        {
          onPushed: async (entry) => {
            if (entry.op !== "delete") {
              await markLocalSynced(entry.entity, entry.entityId);
            }
          },
        }
      );

      await pullAndMerge(ctx);

      // Usage analytics use a dedicated aggregated batch step (never the
      // business outbox). Failures must not block business synchronization.
      try {
        await syncPendingUsageAggregates(uid);
      } catch (usageError) {
        console.warn("Usage events upload failed", usageError);
      }

      // In-app rating feedback uses its own owner-scoped doc per submission.
      try {
        await syncPendingRatingFeedback(uid);
      } catch (feedbackError) {
        console.warn("Rating feedback sync failed", feedbackError);
      }

      const nowIso = new Date().toISOString();
      await Storage.setItem(STORAGE_KEY_LAST_SYNC, nowIso);
      setLastSyncAt(nowIso);
      setStatus(result.deadLettered > 0 ? "error" : "idle");
    } catch (error) {
      console.error("Sync error:", error);
      setStatus("error");
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
      await refreshStatus();
    }
  };

  // Auto-sync: on auth, on connectivity restore, and every 5 minutes.
  // All gated by syncEnabled inside syncNow.
  useEffect(() => {
    if (!uidRef.current) return;

    void syncNow();
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected) {
        void syncNow();
      }
    });
    // Resume (Phase L): returning to foreground retries due outbox entries
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void syncNow();
      }
    });
    const interval = setInterval(() => {
      void syncNow();
    }, AUTO_SYNC_INTERVAL_MS);

    return () => {
      unsubscribe();
      appStateSub.remove();
      clearInterval(interval);
    };
    // syncNow is stable enough via refs; re-run when identity/enabled changes
  }, [isAuthenticated, user?.uid, syncEnabled]);

  useEffect(() => {
    void refreshStatus();
  }, [isAuthenticated, user?.uid, currentUser?.id]);

  const requireUid = (): string | null => uidRef.current;

  const backupToCloud = async (): Promise<BackupResult> => {
    const uid = requireUid();
    if (!uid) {
      return {
        success: false,
        message: "Veuillez vous connecter pour sauvegarder vos données",
        count: 0,
      };
    }
    setIsSyncing(true);
    try {
      const result = await syncService.backupToCloud(uid);
      await refreshStatus();
      return result;
    } catch (error) {
      console.error("Backup error:", error);
      return { success: false, message: "Erreur lors de la sauvegarde", count: 0 };
    } finally {
      setIsSyncing(false);
    }
  };

  const restoreFromCloud = async (): Promise<BackupResult> => {
    const uid = requireUid();
    if (!uid) {
      return {
        success: false,
        message: "Veuillez vous connecter pour restaurer vos données",
        count: 0,
      };
    }
    setIsSyncing(true);
    try {
      const result = await syncService.restoreFromCloud(uid);
      await refreshStatus();
      return result;
    } catch (error) {
      console.error("Restore error:", error);
      return { success: false, message: "Erreur lors de la restauration", count: 0 };
    } finally {
      setIsSyncing(false);
    }
  };

  const deleteLocalData = async (): Promise<{ success: boolean; message: string }> => {
    setIsSyncing(true);
    try {
      await syncService.deleteLocalData();
      // Queued pushes for wiped rows must not resurrect them on other devices.
      await db.delete(syncOutboxTable).catch(() => undefined);
      await refreshStatus();
      return { success: true, message: "Données locales supprimées avec succès" };
    } catch (error) {
      console.error("Delete local data error:", error);
      return {
        success: false,
        message: "Erreur lors de la suppression des données locales",
      };
    } finally {
      setIsSyncing(false);
    }
  };

  const deleteCloudData = async (): Promise<{ success: boolean; message: string }> => {
    const uid = requireUid();
    if (!uid) {
      return {
        success: false,
        message: "Veuillez vous connecter pour supprimer les données cloud",
      };
    }
    setIsSyncing(true);
    try {
      await syncService.deleteCloudData(uid);
      await refreshStatus();
      return { success: true, message: "Données cloud supprimées avec succès" };
    } catch (error) {
      console.error("Delete cloud data error:", error);
      return {
        success: false,
        message: "Erreur lors de la suppression des données cloud",
      };
    } finally {
      setIsSyncing(false);
    }
  };

  const value: SyncContextType = {
    isSyncing,
    status,
    pendingCount,
    failedCount,
    lastSyncAt,
    syncStatus: { pending: pendingCount, total: totalCount, lastSyncAt },
    syncEnabled,
    setSyncEnabled,
    hasCloudData,
    lastBackupDate,
    lastRestoreDate,
    syncNow,
    syncAll: syncNow,
    backupToCloud,
    restoreFromCloud,
    deleteLocalData,
    deleteCloudData,
    refreshStatus,
    refreshSyncStatus: refreshStatus,
  };

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};
