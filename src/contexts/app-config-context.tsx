import { useAdmin } from "@/contexts/admin-context";
import { getInstalledAppInfo } from "@/features/app-management/app-info";
import {
  isAnnouncementCacheStale,
  appSettingsRepository,
  loadConfigFromCache,
  refreshAndCacheConfig,
} from "@/features/app-management/settings.service";
import {
  resolveMaintenancePolicy,
  selectVisibleAnnouncements,
  defaultAppSettings,
  type MaintenancePolicy,
} from "@/features/app-management/config-core";
import { evaluateUpdate } from "@/features/app-management/version-core";
import type { MaintenancePolicyContext } from "@/features/app-management/types";
import type {
  AppAnnouncement,
  AppSettingsData,
  AppVersionRecord,
  InstalledAppInfo,
  UpdateDecision,
} from "@/features/app-management/types";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { Storage } from "@/lib/storage";

interface AppConfigContextType {
  settings: AppSettingsData;
  versions: AppVersionRecord[];
  announcements: AppAnnouncement[];
  visibleAnnouncements: AppAnnouncement[];
  policy: MaintenancePolicy;
  updateDecision: UpdateDecision;
  installed: InstalledAppInfo;
  loading: boolean;
  refreshing: boolean;
  lastError: string | null;
  refresh: (options?: { force?: boolean }) => Promise<void>;
  dismissAnnouncement: (announcement: AppAnnouncement) => Promise<void>;
  removedAnnouncementIds: string[];
}

const AppConfigContext = createContext<AppConfigContextType | undefined>(undefined);

export function useAppConfig(): AppConfigContextType {
  const ctx = useContext(AppConfigContext);
  if (!ctx) throw new Error("useAppConfig must be used within an AppConfigProvider");
  return ctx;
}

const STORAGE_KEY_DISMISSALS = "ajiya_announcement_dismissals_local";

interface LocalDismissal {
  announcementId: string;
  revision: number;
  priority: number;
}

function normalizeDismissals(raw: unknown): LocalDismissal[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (d): d is LocalDismissal =>
      d &&
      typeof d === "object" &&
      typeof (d as any).announcementId === "string" &&
      typeof (d as any).revision === "number" &&
      typeof (d as any).priority === "number"
  );
}

export function AppConfigProvider({ children }: { children: ReactNode }) {
  const { isAdmin } = useAdmin();
  const installed = useMemo(() => getInstalledAppInfo(), []);
  const [settings, setSettings] = useState<AppSettingsData>(() => defaultAppSettings());
  const [versions, setVersions] = useState<AppVersionRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AppAnnouncement[]>([]);
  const [dismissals, setDismissals] = useState<LocalDismissal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [removedAnnouncementIds, setRemovedAnnouncementIds] = useState<string[]>([]);
  const mountedRef = useRef(true);

  const loadCache = useCallback(async () => {
    try {
      const cached = await loadConfigFromCache();
      if (!mountedRef.current) return;
      setSettings(cached.settings);
      setVersions(cached.versions);
      setAnnouncements(cached.announcements);
    } catch {
      // defaults are safe
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  const refresh = useCallback(async (_options?: { force?: boolean }) => {
    setRefreshing(true);
    try {
      const net = await NetInfo.fetch().catch(() => null);
      if (net && net.isConnected === false) {
        setLastError("offline");
        return;
      }
      const snapshot = await refreshAndCacheConfig();
      if (!mountedRef.current) return;
      setSettings(snapshot.settings);
      setVersions(snapshot.versions);
      setAnnouncements(snapshot.announcements);
      setLastError(null);
    } catch (error) {
      if (mountedRef.current) {
        setLastError(error instanceof Error ? error.message : "refresh_failed");
      }
      // Keep cached config/state on failure.
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      const stored = await Storage.getItem<LocalDismissal[]>(STORAGE_KEY_DISMISSALS);
      setDismissals(normalizeDismissals(stored));
      await loadCache();
      // On first boot migrations may still be running; retry cache read once.
      setTimeout(() => {
        void loadCache();
      }, 1200);
    })();
    return () => {
      mountedRef.current = false;
    };
  }, [loadCache]);

  useEffect(() => {
    void refresh({ force: true });
    const unsubscribeNet = NetInfo.addEventListener((state) => {
      if (state.isConnected) void refresh();
    });
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      unsubscribeNet();
      appStateSub.remove();
    };
  }, [refresh]);

  // Also reload when announcements/versions cache becomes stale after app resume is covered.
  useEffect(() => {
    if (!isAnnouncementCacheStale(announcements)) return;
    // no immediate loop; refresh above handles the actual network fetch
  }, [announcements]);

  const policy = useMemo<MaintenancePolicy>(() => {
    const ctx: MaintenancePolicyContext = { isAdmin };
    return resolveMaintenancePolicy(settings, ctx);
  }, [settings, isAdmin]);

  const updateDecision = useMemo(
    () => evaluateUpdate(installed, versions, settings),
    [installed, versions, settings]
  );

  const visibleAnnouncements = useMemo(() => {
    const localDismissals = dismissals
      .filter((d) => !removedAnnouncementIds.includes(d.announcementId))
      .map((d) => ({
        announcementId: d.announcementId,
        revision: d.revision,
        priority: d.priority,
      }));
    const list = selectVisibleAnnouncements(announcements, localDismissals, new Date(), "all");
    return list;
  }, [announcements, dismissals, removedAnnouncementIds]);

  const dismissAnnouncement = useCallback(async (announcement: AppAnnouncement) => {
    setRemovedAnnouncementIds((prev) => [...prev, announcement.id]);
    setDismissals((prev) => {
      const next = [
        ...prev.filter((d) => d.announcementId !== announcement.id),
        {
          announcementId: announcement.id,
          revision: announcement.revision,
          priority: announcement.priority,
        },
      ];
      void Storage.setItem(STORAGE_KEY_DISMISSALS, next);
      return next;
    });
    try {
      const deviceId = await Storage.getCurrentDeviceId();
      await appSettingsRepository.addDismissal({
        announcementId: announcement.id,
        revision: announcement.revision,
        priority: announcement.priority,
        deviceId,
      });
    } catch {
      // local AsyncStorage dismissal still applies
    }
  }, []);

  const value = useMemo<AppConfigContextType>(
    () => ({
      settings,
      versions,
      announcements,
      visibleAnnouncements,
      policy,
      updateDecision,
      installed,
      loading,
      refreshing,
      lastError,
      refresh,
      dismissAnnouncement,
      removedAnnouncementIds,
    }),
    [
      settings,
      versions,
      announcements,
      visibleAnnouncements,
      policy,
      updateDecision,
      installed,
      loading,
      refreshing,
      lastError,
      refresh,
      dismissAnnouncement,
      removedAnnouncementIds,
    ]
  );

  return <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>;
}
