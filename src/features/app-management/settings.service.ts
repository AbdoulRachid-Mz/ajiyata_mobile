import { firestore } from "@/configs/firebase/config";
import { db } from "@/db";
import { announcementDismissals, appAnnouncements, appSettings, appVersions } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { generateUUID } from "@/utils/uuid";
import {
  ANNOUNCEMENT_TTL_MS,
  APP_ID,
  DEFAULT_CONFIG_TTL_MS,
  GLOBAL_SETTINGS_ID,
  asDate,
  defaultAppSettings,
  isCacheStale,
  normalizeAnnouncement,
  normalizeAppSettings,
} from "./config-core";
import type {
  AnnouncementType,
  AppAnnouncement,
  AppSettingsData,
  AppVersionRecord,
  ReleaseChannel,
  ReleasePlatform,
} from "./types";

function toDateOrNull(value: unknown): Date | null {
  return asDate(value);
}

function normalizeVersionRecord(raw: any): AppVersionRecord {
  const now = new Date();
  return {
    id: String(raw?.id ?? ""),
    version: String(raw?.version ?? ""),
    buildNumber:
      raw?.buildNumber == null || Number.isNaN(Number(raw.buildNumber))
        ? null
        : Number(raw.buildNumber),
    platform: (raw?.platform ?? "universal") as ReleasePlatform,
    releaseChannel: (raw?.releaseChannel ?? "production") as ReleaseChannel,
    title: String(raw?.title ?? ""),
    description: raw?.description ?? null,
    changelog: raw?.changelog ?? null,
    newFeatures: Array.isArray(raw?.newFeatures) ? raw.newFeatures.map(String) : [],
    bugFixes: Array.isArray(raw?.bugFixes) ? raw.bugFixes.map(String) : [],
    improvements: Array.isArray(raw?.improvements) ? raw.improvements.map(String) : [],
    isMandatory: !!raw?.isMandatory,
    minimumSupportedVersion: raw?.minimumSupportedVersion ?? null,
    downloadUrl: raw?.downloadUrl ?? null,
    storeUrl: raw?.storeUrl ?? null,
    releaseDate: toDateOrNull(raw?.releaseDate),
    isPublished: raw?.isPublished !== false,
    createdAt: toDateOrNull(raw?.createdAt) ?? now,
    updatedAt: toDateOrNull(raw?.updatedAt) ?? now,
  };
}

function normalizeVersionRow(row: typeof appVersions.$inferSelect): AppVersionRecord {
  return normalizeVersionRecord(row);
}

function normalizeAnnouncementRow(row: typeof appAnnouncements.$inferSelect): AppAnnouncement {
  return {
    ...row,
    type: row.type as AnnouncementType,
    startDate: row.startDate ?? null,
    endDate: row.endDate ?? null,
    createdBy: row.createdBy ?? null,
    lastSyncedAt: row.lastSyncedAt ?? null,
  };
}

function toDbSettings(settings: AppSettingsData): typeof appSettings.$inferInsert {
  return {
    id: GLOBAL_SETTINGS_ID,
    appId: settings.appId || APP_ID,
    currentVersion: settings.currentVersion,
    latestVersion: settings.latestVersion,
    latestBuildNumber: settings.latestBuildNumber,
    maintenanceMode: settings.maintenanceMode,
    maintenanceEnabled: settings.maintenanceEnabled,
    maintenanceTitle: settings.maintenanceTitle,
    maintenanceDescription: settings.maintenanceDescription,
    maintenanceStartedAt: settings.maintenanceStartedAt,
    maintenanceEstimatedEndAt: settings.maintenanceEstimatedEndAt,
    maintenanceAllowOffline: settings.maintenanceAllowOffline,
    maintenanceAllowAdmin: settings.maintenanceAllowAdmin,
    globalAnnouncement: settings.globalAnnouncement,
    announcementTitle: settings.announcementTitle,
    announcementDescription: settings.announcementDescription,
    announcementType: settings.announcementType,
    announcementEnabled: settings.announcementEnabled,
    minimumSupportedVersion: settings.minimumSupportedVersion,
    forceUpdate: settings.forceUpdate,
    updateMessage: settings.updateMessage,
    privacyPolicyUrl: settings.privacyPolicyUrl,
    termsUrl: settings.termsUrl,
    supportEmail: settings.supportEmail,
    supportUrl: settings.supportUrl,
    totalRegisteredUsers: settings.totalRegisteredUsers,
    totalInstallations: settings.totalInstallations,
    totalActiveUsers: settings.totalActiveUsers,
    lastStatisticsUpdate: settings.lastStatisticsUpdate,
    configVersion: settings.configVersion,
    createdAt: settings.createdAt,
    updatedAt: settings.updatedAt,
    lastSyncedAt: settings.lastSyncedAt,
  };
}

export const appSettingsRepository = {
  async getCachedSettings(): Promise<AppSettingsData> {
    try {
      const [row] = (await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.id, GLOBAL_SETTINGS_ID))
        .limit(1)) as Array<typeof appSettings.$inferSelect>;
      if (!row) return defaultAppSettings();
      return normalizeAppSettings(row);
    } catch {
      return defaultAppSettings();
    }
  },

  async saveCache(settings: AppSettingsData): Promise<void> {
    const values = toDbSettings(settings);
    await db
      .insert(appSettings)
      .values(values)
      .onConflictDoUpdate({ target: appSettings.id, set: values });
  },

  async getCachedVersions(): Promise<AppVersionRecord[]> {
    try {
      const rows = (await db
        .select()
        .from(appVersions)
        .orderBy(desc(appVersions.releaseDate))) as Array<typeof appVersions.$inferSelect>;
      return rows.map(normalizeVersionRow);
    } catch {
      return [];
    }
  },

  async replaceVersionsCache(versions: AppVersionRecord[]): Promise<void> {
    await db.delete(appVersions);
    if (versions.length === 0) return;
    await db.insert(appVersions).values(
      versions.map((v) => ({
        id: v.id,
        version: v.version,
        buildNumber: v.buildNumber,
        platform: v.platform,
        releaseChannel: v.releaseChannel,
        title: v.title,
        description: v.description,
        changelog: v.changelog,
        newFeatures: v.newFeatures,
        bugFixes: v.bugFixes,
        improvements: v.improvements,
        isMandatory: v.isMandatory,
        minimumSupportedVersion: v.minimumSupportedVersion,
        downloadUrl: v.downloadUrl,
        storeUrl: v.storeUrl,
        releaseDate: v.releaseDate,
        isPublished: v.isPublished,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
      }))
    );
  },

  async getCachedAnnouncements(): Promise<AppAnnouncement[]> {
    try {
      const rows = (await db
        .select()
        .from(appAnnouncements)
        .orderBy(desc(appAnnouncements.priority))) as Array<typeof appAnnouncements.$inferSelect>;
      return rows.map(normalizeAnnouncementRow);
    } catch {
      return [];
    }
  },

  async replaceAnnouncementsCache(announcements: AppAnnouncement[]): Promise<void> {
    await db.delete(appAnnouncements);
    if (announcements.length === 0) return;
    await db.insert(appAnnouncements).values(
      announcements.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        type: a.type,
        priority: a.priority,
        startDate: a.startDate,
        endDate: a.endDate,
        isEnabled: a.isEnabled,
        targetAudience: a.targetAudience,
        isDismissible: a.isDismissible,
        revision: a.revision,
        createdBy: a.createdBy,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
        lastSyncedAt: a.lastSyncedAt,
      }))
    );
  },

  async getDismissals(
    deviceId: string
  ): Promise<Array<typeof announcementDismissals.$inferSelect>> {
    try {
      return (await db
        .select()
        .from(announcementDismissals)
        .where(eq(announcementDismissals.deviceId, deviceId))) as Array<
        typeof announcementDismissals.$inferSelect
      >;
    } catch {
      return [];
    }
  },

  async addDismissal(input: {
    announcementId: string;
    revision: number;
    priority: number;
    deviceId: string;
  }): Promise<void> {
    const existing = await db
      .select()
      .from(announcementDismissals)
      .where(
        and(
          eq(announcementDismissals.announcementId, input.announcementId),
          eq(announcementDismissals.revision, input.revision),
          eq(announcementDismissals.priority, input.priority),
          eq(announcementDismissals.deviceId, input.deviceId)
        )
      )
      .limit(1);
    if (existing.length > 0) return;
    await db.insert(announcementDismissals).values({
      id: generateUUID(),
      announcementId: input.announcementId,
      revision: input.revision,
      priority: input.priority,
      deviceId: input.deviceId,
      dismissedAt: new Date(),
    });
  },

  async pruneDismissalsBefore(announcementIds: string[]): Promise<void> {
    try {
      if (announcementIds.length === 0) return;
      const keep = new Set(announcementIds);
      const rows = await db.select().from(announcementDismissals);
      for (const row of rows) {
        if (!keep.has(row.announcementId)) {
          await db.delete(announcementDismissals).where(eq(announcementDismissals.id, row.id));
        }
      }
    } catch {
      // best-effort cleanup
    }
  },
};

export interface RemoteConfigSnapshot {
  settings: AppSettingsData;
  versions: AppVersionRecord[];
  announcements: AppAnnouncement[];
}

function toFirestoreTime(date: Date | null | undefined): Timestamp | null {
  return date ? Timestamp.fromDate(date) : null;
}

/** Fetch public config/versions/announcements from Firestore. */
export async function fetchRemoteConfig(): Promise<RemoteConfigSnapshot> {
  const now = new Date();
  let settings = defaultAppSettings(now);
  try {
    const snap = await getDoc(doc(firestore, "app_settings", GLOBAL_SETTINGS_ID));
    if (snap.exists()) {
      settings = normalizeAppSettings({ ...(snap.data() as any), id: snap.id }, now);
    }
  } catch (error) {
    throw error instanceof Error ? error : new Error("settings_fetch_failed");
  }

  let versions: AppVersionRecord[] = [];
  try {
    const snap = await getDocs(
      query(collection(firestore, "app_versions"), where("isPublished", "==", true))
    );
    versions = snap.docs
      .map((d) => normalizeVersionRecord({ ...(d.data() as any), id: d.id }))
      .filter((v) => v.id && v.version && v.isPublished);
  } catch (error) {
    throw error instanceof Error ? error : new Error("versions_fetch_failed");
  }

  let announcements: AppAnnouncement[] = [];
  try {
    const snap = await getDocs(
      query(collection(firestore, "app_announcements"), where("isEnabled", "==", true))
    );
    announcements = snap.docs
      .map((d) => normalizeAnnouncement({ ...(d.data() as any), id: d.id }, now))
      .filter((a): a is AppAnnouncement => a !== null && a.isEnabled);
  } catch (error) {
    throw error instanceof Error ? error : new Error("announcements_fetch_failed");
  }

  settings.lastSyncedAt = now;
  return { settings, versions, announcements };
}

export async function refreshAndCacheConfig(): Promise<RemoteConfigSnapshot> {
  const snapshot = await fetchRemoteConfig();
  try {
    await appSettingsRepository.saveCache(snapshot.settings);
    await appSettingsRepository.replaceVersionsCache(snapshot.versions);
    await appSettingsRepository.replaceAnnouncementsCache(snapshot.announcements);
  } catch (error) {
    console.warn("Failed to cache remote config", error);
  }
  return snapshot;
}

export async function loadConfigFromCache(now: Date = new Date()): Promise<{
  settings: AppSettingsData;
  versions: AppVersionRecord[];
  announcements: AppAnnouncement[];
  stale: boolean;
}> {
  const [settings, versions, announcements] = await Promise.all([
    appSettingsRepository.getCachedSettings(),
    appSettingsRepository.getCachedVersions(),
    appSettingsRepository.getCachedAnnouncements(),
  ]);
  return {
    settings,
    versions,
    announcements,
    stale: isCacheStale(settings.lastSyncedAt, now, DEFAULT_CONFIG_TTL_MS),
  };
}

export function isAnnouncementCacheStale(
  announcements: AppAnnouncement[],
  now: Date = new Date()
): boolean {
  if (announcements.length === 0) return true;
  return announcements.some((a) => isCacheStale(a.lastSyncedAt, now, ANNOUNCEMENT_TTL_MS));
}

// ---------------------------------------------------------------------------
// Admin mutations (Firestore rules are the authority; these only write docs)
// ---------------------------------------------------------------------------

export async function adminSaveAppSettings(input: AppSettingsData): Promise<void> {
  const now = new Date();
  const normalized = normalizeAppSettings({ ...input, updatedAt: now }, now);
  const payload = {
    ...normalized,
    createdAt: Timestamp.fromDate(normalized.createdAt),
    updatedAt: Timestamp.fromDate(now),
    maintenanceStartedAt: toFirestoreTime(normalized.maintenanceStartedAt),
    maintenanceEstimatedEndAt: toFirestoreTime(normalized.maintenanceEstimatedEndAt),
    lastStatisticsUpdate: toFirestoreTime(normalized.lastStatisticsUpdate),
    lastSyncedAt: null,
    id: GLOBAL_SETTINGS_ID,
  };
  await setDoc(doc(firestore, "app_settings", GLOBAL_SETTINGS_ID), payload, { merge: true });
}

export async function adminSaveVersion(
  version: Omit<AppVersionRecord, "createdAt" | "updatedAt"> &
    Partial<Pick<AppVersionRecord, "createdAt" | "updatedAt">>
): Promise<void> {
  const now = new Date();
  const id =
    version.id ||
    `${version.version}-${version.buildNumber ?? 0}-${version.platform}-${version.releaseChannel}`;
  const createdAt = version.createdAt ?? now;
  await setDoc(
    doc(firestore, "app_versions", id),
    {
      ...version,
      id,
      releaseDate: toFirestoreTime(version.releaseDate),
      createdAt: Timestamp.fromDate(createdAt),
      updatedAt: Timestamp.fromDate(now),
    },
    { merge: true }
  );
}

export async function adminUpdateVersionFields(
  id: string,
  fields: Partial<AppVersionRecord>
): Promise<void> {
  const payload: Record<string, unknown> = { ...fields, updatedAt: Timestamp.now() };
  if (fields.releaseDate !== undefined) {
    payload.releaseDate = toFirestoreTime(fields.releaseDate);
  }
  delete payload.id;
  await setDoc(doc(firestore, "app_versions", id), payload, { merge: true });
}

export async function adminDeleteVersion(id: string): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");
  await deleteDoc(doc(firestore, "app_versions", id));
}

export async function adminSaveAnnouncement(
  announcement: Partial<AppAnnouncement> & {
    title: string;
    description: string;
    type: AnnouncementType;
  },
  actorUid: string,
  existing?: Partial<AppAnnouncement>
): Promise<string> {
  const id = announcement.id || generateUUID();
  const now = new Date();
  const revision = (existing?.revision ?? announcement.revision ?? 1) + (existing ? 1 : 0);
  await setDoc(
    doc(firestore, "app_announcements", id),
    {
      id,
      title: announcement.title,
      description: announcement.description,
      type: announcement.type,
      priority: announcement.priority ?? existing?.priority ?? 0,
      startDate: toFirestoreTime(announcement.startDate ?? existing?.startDate ?? null),
      endDate: toFirestoreTime(announcement.endDate ?? existing?.endDate ?? null),
      isEnabled: announcement.isEnabled ?? existing?.isEnabled ?? true,
      targetAudience: announcement.targetAudience ?? existing?.targetAudience ?? "all",
      isDismissible: announcement.isDismissible ?? existing?.isDismissible ?? true,
      revision,
      createdBy: existing?.createdBy ?? actorUid,
      createdAt: Timestamp.fromDate(existing?.createdAt ?? now),
      updatedAt: Timestamp.fromDate(now),
    },
    { merge: true }
  );
  return id;
}

export async function adminDeleteAnnouncement(id: string): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");
  await deleteDoc(doc(firestore, "app_announcements", id));
}

/** Admin-only unfiltered reads (rules restrict writes to admins; reads remain public). */
export async function adminListVersions(): Promise<AppVersionRecord[]> {
  const snap = await getDocs(collection(firestore, "app_versions"));
  return snap.docs
    .map((d) => normalizeVersionRecord({ ...(d.data() as any), id: d.id }))
    .filter((v) => v.id && v.version);
}

export async function adminListAnnouncements(now: Date = new Date()): Promise<AppAnnouncement[]> {
  const snap = await getDocs(collection(firestore, "app_announcements"));
  return snap.docs
    .map((d) => normalizeAnnouncement({ ...(d.data() as any), id: d.id }, now))
    .filter((a): a is AppAnnouncement => a !== null);
}
