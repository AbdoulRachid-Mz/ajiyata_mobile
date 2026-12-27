// @/contexts/sync-context.tsx
//
// Single sync provider (Phase C): drives the outbox-based SyncEngine,
// gates automatic sync on the per-user `syncEnabled` setting, syncs on
// auth + connectivity restore, and exposes a real status model
// (idle / syncing / error / offline / disabled + pending/failed counts).
// Manual backup/restore stay available from Settings; restore is now a
// controlled merge import (see SyncService.restoreFromCloud).

import { db } from "@/db";
import { settings as settingsTable } from "@/db/schema";
import { queryClient } from "@/configs/query-client";
import { refreshCurrentAccountInStore } from "@/features/accounts/hooks";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncOutboxRepository } from "@/features/sync/outbox.repository";
import { isTransientSyncError } from "@/features/sync/sync-errors";
import { runSyncPass } from "@/features/sync/sync-runner";
import { onLocalChange } from "@/features/sync/sync-signal";
import { syncTouch } from "@/features/sync/touch";
import { userRepository as identityUserRepository } from "@/features/users/identity.service";
import { invalidateFinancialCaches } from "@/lib/query-keys";
import { Storage } from "@/lib/storage";
import { syncService, type SyncIdentity } from "@/services/sync/SyncService";
import { syncPendingUsageAggregates } from "@/features/app-management/usage.service";
import { syncPendingRatingFeedback } from "@/features/rating/rating.repository";
import { useAppConfig } from "@/contexts/app-config-context";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { eq } from "drizzle-orm";
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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
  syncEnabled: boolean;
  setSyncEnabled: (enabled: boolean) => Promise<void>;
  hasCloudData: boolean;
  lastBackupDate: string | null;
  lastRestoreDate: string | null;
  /** `manual` retries failed changes immediately instead of waiting for their backoff. */
  syncNow: (options?: { manual?: boolean }) => Promise<void>;
  backupToCloud: () => Promise<BackupResult>;
  restoreFromCloud: () => Promise<BackupResult>;
  deleteLocalData: () => Promise<{ success: boolean; message: string }>;
  deleteCloudData: () => Promise<{ success: boolean; message: string }>;
  refreshStatus: () => Promise<void>;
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
/** Groups a burst of edits (one action writes several records) into one pass. */
const LOCAL_CHANGE_DEBOUNCE_MS = 3000;

const isOnline = (state: { isConnected: boolean | null; isInternetReachable?: boolean | null }) =>
  !!state.isConnected && state.isInternetReachable !== false;

export const SyncProvider = ({ children }: { children: ReactNode }) => {
  const [isSyncing, setIsSyncing] = useState(false);
  const [status, setStatus] = useState<SyncUiStatus>("idle");
  const [pendingCount, setPendingCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [hasCloudData, setHasCloudData] = useState(false);
  const [lastBackupDate, setLastBackupDate] = useState<string | null>(null);
  const [lastRestoreDate, setLastRestoreDate] = useState<string | null>(null);
  const [syncEnabled, setSyncEnabledState] = useState(true);

  const { t } = useTranslation();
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
            .set({ syncEnabled: enabled, ...syncTouch(settingsTable) } as any)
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
      const ownerId = useAppStore.getState().currentUser?.id;
      const counts = ownerId
        ? await syncOutboxRepository.getCounts(ownerId)
        : { pending: 0, failed: 0 };
      setPendingCount(counts.pending);
      setFailedCount(counts.failed);
    } catch {
      // outbox not ready yet (migrations pending) — counts stay at defaults
    }
    try {
      setLastBackupDate(await syncService.getLastBackupDate());
      setLastRestoreDate(await syncService.getLastRestoreDate());
      setLastSyncAt(await Storage.getItem<string>(STORAGE_KEY_LAST_SYNC));
    } catch (error) {
      console.error("Error refreshing sync status:", error);
    }
  };

  /** Cloud account + the local profile linked to it, or null when either is missing. */
  const resolveIdentity = async (): Promise<SyncIdentity | null> => {
    const uid = uidRef.current;
    if (!uid) return null;
    const localUser = await identityUserRepository.findByFirebaseUid(uid);
    if (!localUser) return null;
    const deviceId = (await Storage.getCurrentDeviceId().catch(() => null)) || "unknown-device";
    return { uid, localOwnerId: localUser.id, deviceId };
  };

  /** Screens read cached queries: they must be told that merged data arrived. */
  const refreshScreens = async (): Promise<void> => {
    await Promise.all([invalidateFinancialCaches(queryClient), refreshCurrentAccountInStore()]);
  };

  const syncNow = async ({ manual = false }: { manual?: boolean } = {}): Promise<void> => {
    if (syncingRef.current || !uidRef.current) return;
    if (!syncEnabledRef.current) {
      setStatus("disabled");
      return;
    }
    // Maintenance "sync"/"full" modes pause cloud sync; local data stays intact.
    if (!cloudSyncAllowedRef.current) return;

    // Taken before the first await: two triggers firing together must not both run.
    syncingRef.current = true;
    try {
      const net = await NetInfo.fetch().catch(() => null);
      if (!net || !isOnline(net)) {
        setStatus("offline");
        return;
      }
      const identity = await resolveIdentity();
      if (!identity) return;

      setIsSyncing(true);
      setStatus("syncing");
      if (manual) await syncOutboxRepository.retryNow(identity.localOwnerId);

      const result = await runSyncPass({
        userId: identity.uid,
        localOwnerId: identity.localOwnerId,
        deviceId: identity.deviceId,
      });
      if (result.localChanged) await refreshScreens();

      // Usage analytics use a dedicated aggregated batch step (never the
      // business outbox). Failures must not block business synchronization.
      try {
        await syncPendingUsageAggregates(identity.uid);
      } catch (usageError) {
        console.warn("Usage events upload failed", usageError);
      }

      // In-app rating feedback uses its own owner-scoped doc per submission.
      try {
        await syncPendingRatingFeedback(identity.uid);
      } catch (feedbackError) {
        console.warn("Rating feedback sync failed", feedbackError);
      }

      const { failed } = await syncOutboxRepository.getCounts(identity.localOwnerId);
      if (result.interrupted) {
        setStatus("offline");
      } else if (failed > 0 || result.pulled.failedEntities.length > 0) {
        setStatus("error");
      } else {
        const nowIso = new Date().toISOString();
        await Storage.setItem(STORAGE_KEY_LAST_SYNC, nowIso);
        setLastSyncAt(nowIso);
        setStatus("idle");
      }
    } catch (error) {
      if (isTransientSyncError(error)) {
        setStatus("offline");
      } else {
        console.error("Sync error:", error);
        setStatus("error");
      }
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
      await refreshStatus();
    }
  };

  const syncNowRef = useRef(syncNow);
  useEffect(() => {
    syncNowRef.current = syncNow;
  });

  // Auto-sync: on auth, when the connection comes back, on resume, shortly
  // after a local change, and every 5 minutes. All gated inside syncNow.
  useEffect(() => {
    if (!uidRef.current || !currentUser?.id) return;
    const run = () => void syncNowRef.current();

    run();
    let wasOnline: boolean | null = null;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = isOnline(state);
      if (online && wasOnline === false) run();
      if (!online) setStatus((s) => (s === "disabled" ? s : "offline"));
      wasOnline = online;
    });
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") run();
    });
    const interval = setInterval(run, AUTO_SYNC_INTERVAL_MS);

    let debounce: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        // An edit made during a pass waits for that pass to finish.
        if (syncingRef.current) schedule();
        else run();
      }, LOCAL_CHANGE_DEBOUNCE_MS);
    };
    const unsubscribeChanges = onLocalChange(schedule);

    return () => {
      unsubscribe();
      appStateSub.remove();
      clearInterval(interval);
      clearTimeout(debounce);
      unsubscribeChanges();
    };
  }, [isAuthenticated, user?.uid, syncEnabled, currentUser?.id]);

  useEffect(() => {
    let cancelled = false;
    void refreshStatus();
    const uid = uidRef.current;
    if (uid) {
      void syncService.hasCloudData(uid).then((value) => {
        if (!cancelled) setHasCloudData(value);
      });
    } else {
      setHasCloudData(false);
    }
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.uid, currentUser?.id]);

  // The pending counter follows local edits even while offline or signed out.
  useEffect(() => onLocalChange(() => void refreshStatus()), []);

  /** Runs an exclusive cloud operation and turns its outcome into a localized result. */
  const runCloudTask = async (
    task: (identity: SyncIdentity) => Promise<number>,
    messages: { success: (count: number) => string; error: string }
  ): Promise<BackupResult> => {
    if (syncingRef.current) return { success: false, message: t("sync.busy"), count: 0 };
    syncingRef.current = true;
    setIsSyncing(true);
    try {
      const identity = await resolveIdentity();
      if (!identity) return { success: false, message: t("sync.login_required"), count: 0 };
      const count = await task(identity);
      return { success: true, message: messages.success(count), count };
    } catch (error) {
      console.warn("Cloud operation failed", error);
      const message = isTransientSyncError(error) ? t("sync.unreachable") : messages.error;
      return { success: false, message, count: 0 };
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
      await refreshStatus();
    }
  };

  const backupToCloud = async (): Promise<BackupResult> => {
    const result = await runCloudTask((identity) => syncService.backupToCloud(identity), {
      success: (count) => t("sync.backup_success", { count }),
      error: t("sync.backup_error"),
    });
    if (result.success) setHasCloudData(result.count > 0);
    await refreshScreens();
    return result;
  };

  const restoreFromCloud = async (): Promise<BackupResult> => {
    const result = await runCloudTask((identity) => syncService.restoreFromCloud(identity), {
      success: (count) => t("sync.restore_success", { count }),
      error: t("sync.restore_error"),
    });
    await refreshScreens();
    return result;
  };

  const deleteLocalData = async (): Promise<{ success: boolean; message: string }> => {
    if (syncingRef.current) return { success: false, message: t("sync.busy") };
    syncingRef.current = true;
    setIsSyncing(true);
    try {
      await syncService.deleteLocalData(uidRef.current);
      await refreshScreens();
      return { success: true, message: t("sync.delete_local_success") };
    } catch (error) {
      console.error("Delete local data error:", error);
      return { success: false, message: t("sync.delete_local_error") };
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
      await refreshStatus();
    }
  };

  const deleteCloudData = async (): Promise<{ success: boolean; message: string }> => {
    const uid = uidRef.current;
    if (!uid) return { success: false, message: t("sync.login_required") };
    if (syncingRef.current) return { success: false, message: t("sync.busy") };
    syncingRef.current = true;
    setIsSyncing(true);
    try {
      await syncService.deleteCloudData(uid);
      setHasCloudData(false);
      return { success: true, message: t("sync.delete_cloud_success") };
    } catch (error) {
      console.error("Delete cloud data error:", error);
      return { success: false, message: t("sync.delete_cloud_error") };
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
      await refreshStatus();
    }
  };

  const value: SyncContextType = {
    isSyncing,
    status,
    pendingCount,
    failedCount,
    lastSyncAt,
    syncEnabled,
    setSyncEnabled,
    hasCloudData,
    lastBackupDate,
    lastRestoreDate,
    syncNow,
    backupToCloud,
    restoreFromCloud,
    deleteLocalData,
    deleteCloudData,
    refreshStatus,
  };

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};
