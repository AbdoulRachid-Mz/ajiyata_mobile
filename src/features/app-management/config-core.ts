import type {
  AnnouncementType,
  AppAnnouncement,
  AppSettingsData,
  MaintenanceMode,
  MaintenancePolicyContext,
} from "./types";

export const APP_ID = "ajiyata";
export const GLOBAL_SETTINGS_ID = "global";
export const DEFAULT_CONFIG_TTL_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_STATISTICS_TTL_MS = 24 * 60 * 60 * 1000;
export const ANNOUNCEMENT_TTL_MS = 60 * 60 * 1000;

const MAINTENANCE_MODES: MaintenanceMode[] = ["full", "sync", "features"];
const ANNOUNCEMENT_TYPES: AnnouncementType[] = [
  "info",
  "important",
  "maintenance",
  "feature",
  "security",
  "update",
];

function asString(value: unknown, fallback: string | null = null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Accepts Date, Firestore Timestamp-like ({toDate}), ISO strings or epoch ms. */
export function asDate(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "object" && value !== null && "toDate" in value) {
    try {
      const converted = (value as { toDate: () => Date }).toDate();
      return converted instanceof Date && !Number.isNaN(converted.getTime()) ? converted : null;
    } catch {
      return null;
    }
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    // Tolerate both seconds and milliseconds from legacy exports.
    const ms = value > 10_000_000_000 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export function isValidHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function defaultAppSettings(now: Date = new Date()): AppSettingsData {
  return {
    id: GLOBAL_SETTINGS_ID,
    appId: APP_ID,
    currentVersion: null,
    latestVersion: null,
    latestBuildNumber: null,
    maintenanceMode: "full",
    maintenanceEnabled: false,
    maintenanceTitle: null,
    maintenanceDescription: null,
    maintenanceStartedAt: null,
    maintenanceEstimatedEndAt: null,
    maintenanceAllowOffline: true,
    maintenanceAllowAdmin: true,
    globalAnnouncement: null,
    announcementTitle: null,
    announcementDescription: null,
    announcementType: null,
    announcementEnabled: false,
    minimumSupportedVersion: null,
    forceUpdate: false,
    updateMessage: null,
    privacyPolicyUrl: null,
    termsUrl: null,
    supportEmail: null,
    supportUrl: null,
    totalRegisteredUsers: null,
    totalInstallations: null,
    totalActiveUsers: null,
    lastStatisticsUpdate: null,
    configVersion: 1,
    createdAt: now,
    updatedAt: now,
    lastSyncedAt: null,
  };
}

/**
 * Validates and normalizes a remote/cached configuration. Invalid values fall
 * back to safe defaults: maintenance off, force update off, no URLs trusted.
 */
export function normalizeAppSettings(raw: unknown, now: Date = new Date()): AppSettingsData {
  const base = defaultAppSettings(now);
  if (!raw || typeof raw !== "object") return base;
  const source = raw as Record<string, unknown>;
  const mode = MAINTENANCE_MODES.includes(source.maintenanceMode as MaintenanceMode)
    ? (source.maintenanceMode as MaintenanceMode)
    : base.maintenanceMode;
  const announcementType = ANNOUNCEMENT_TYPES.includes(source.announcementType as AnnouncementType)
    ? (source.announcementType as AnnouncementType)
    : null;

  return {
    ...base,
    id: asString(source.id, GLOBAL_SETTINGS_ID) ?? GLOBAL_SETTINGS_ID,
    appId: asString(source.appId, APP_ID) ?? APP_ID,
    currentVersion: asString(source.currentVersion),
    latestVersion: asString(source.latestVersion),
    latestBuildNumber: asNumber(source.latestBuildNumber),
    maintenanceMode: mode,
    maintenanceEnabled: asBoolean(source.maintenanceEnabled),
    maintenanceTitle: asString(source.maintenanceTitle),
    maintenanceDescription: asString(source.maintenanceDescription),
    maintenanceStartedAt: asDate(source.maintenanceStartedAt),
    maintenanceEstimatedEndAt: asDate(source.maintenanceEstimatedEndAt),
    maintenanceAllowOffline: asBoolean(source.maintenanceAllowOffline, true),
    maintenanceAllowAdmin: asBoolean(source.maintenanceAllowAdmin, true),
    globalAnnouncement: asString(source.globalAnnouncement),
    announcementTitle: asString(source.announcementTitle),
    announcementDescription: asString(source.announcementDescription),
    announcementType,
    announcementEnabled: asBoolean(source.announcementEnabled),
    minimumSupportedVersion: asString(source.minimumSupportedVersion),
    forceUpdate: asBoolean(source.forceUpdate),
    updateMessage: asString(source.updateMessage),
    privacyPolicyUrl: isValidHttpUrl(asString(source.privacyPolicyUrl))
      ? asString(source.privacyPolicyUrl)
      : null,
    termsUrl: isValidHttpUrl(asString(source.termsUrl)) ? asString(source.termsUrl) : null,
    supportEmail: asString(source.supportEmail),
    supportUrl: isValidHttpUrl(asString(source.supportUrl)) ? asString(source.supportUrl) : null,
    totalRegisteredUsers: asNumber(source.totalRegisteredUsers),
    totalInstallations: asNumber(source.totalInstallations),
    totalActiveUsers: asNumber(source.totalActiveUsers),
    lastStatisticsUpdate: asDate(source.lastStatisticsUpdate),
    configVersion: Math.max(1, Math.floor(asNumber(source.configVersion) ?? 1)),
    createdAt: asDate(source.createdAt) ?? now,
    updatedAt: asDate(source.updatedAt) ?? now,
    lastSyncedAt: asDate(source.lastSyncedAt),
  };
}

export interface MaintenancePolicy {
  active: boolean;
  mode: MaintenanceMode;
  /** True when the normal app shell must be replaced by the maintenance screen. */
  blocksApp: boolean;
  /** Local financial records stay readable/writable when true. */
  allowLocalData: boolean;
  /** Automatic cloud synchronization is allowed when true. */
  allowCloudSync: boolean;
  /** Optional network features (announcements, stats refresh) are allowed. */
  allowOnlineFeatures: boolean;
  title: string | null;
  description: string | null;
  estimatedEndAt: Date | null;
  startedAt: Date | null;
  adminExempt: boolean;
}

export function resolveMaintenancePolicy(
  settings: AppSettingsData,
  ctx: MaintenancePolicyContext = {}
): MaintenancePolicy {
  const isAdmin = !!ctx.isAdmin;
  const adminExempt = isAdmin && settings.maintenanceAllowAdmin;
  if (!settings.maintenanceEnabled) {
    return {
      active: false,
      mode: settings.maintenanceMode,
      blocksApp: false,
      allowLocalData: true,
      allowCloudSync: true,
      allowOnlineFeatures: true,
      title: null,
      description: null,
      estimatedEndAt: null,
      startedAt: null,
      adminExempt: false,
    };
  }

  const blocksApp = settings.maintenanceMode === "full" && !adminExempt;
  const allowCloudSync = adminExempt
    ? true
    : settings.maintenanceMode !== "full" && settings.maintenanceMode !== "sync";
  return {
    active: true,
    mode: settings.maintenanceMode,
    blocksApp,
    allowLocalData: adminExempt ? true : settings.maintenanceAllowOffline,
    allowCloudSync,
    allowOnlineFeatures: adminExempt || settings.maintenanceMode !== "full",
    title: settings.maintenanceTitle,
    description: settings.maintenanceDescription,
    estimatedEndAt: settings.maintenanceEstimatedEndAt,
    startedAt: settings.maintenanceStartedAt,
    adminExempt,
  };
}

export function isCacheStale(
  lastSyncedAt: Date | string | number | null | undefined,
  now: Date = new Date(),
  ttlMs: number = DEFAULT_CONFIG_TTL_MS
): boolean {
  const synced = asDate(lastSyncedAt);
  if (!synced) return true;
  return now.getTime() - synced.getTime() > Math.max(0, ttlMs);
}

export function isAnnouncementActive(
  announcement: AppAnnouncement,
  now: Date = new Date(),
  audience = "all"
): boolean {
  if (!announcement.isEnabled) return false;
  const target = announcement.targetAudience || "all";
  if (target !== "all" && target !== audience) return false;
  if (announcement.startDate && announcement.startDate.getTime() > now.getTime()) return false;
  if (announcement.endDate && announcement.endDate.getTime() < now.getTime()) return false;
  return true;
}

export interface AnnouncementDismissalLike {
  announcementId: string;
  revision: number;
  priority?: number | null;
}

export function isAnnouncementDismissed(
  announcement: AppAnnouncement,
  dismissals: AnnouncementDismissalLike[]
): boolean {
  return dismissals.some(
    (dismissal) =>
      dismissal.announcementId === announcement.id &&
      dismissal.revision === announcement.revision &&
      (dismissal.priority ?? announcement.priority) === announcement.priority
  );
}

/** Active, non-dismissed announcements, highest priority first. */
export function selectVisibleAnnouncements(
  announcements: AppAnnouncement[],
  dismissals: AnnouncementDismissalLike[],
  now: Date = new Date(),
  audience = "all"
): AppAnnouncement[] {
  return announcements
    .filter((a) => isAnnouncementActive(a, now, audience))
    .filter((a) => !isAnnouncementDismissed(a, dismissals))
    .sort((a, b) => b.priority - a.priority || b.updatedAt.getTime() - a.updatedAt.getTime());
}

export function normalizeAnnouncement(
  raw: unknown,
  now: Date = new Date()
): AppAnnouncement | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const title = asString(source.title);
  const description = asString(source.description);
  if (!title || !description) return null;
  const type = ANNOUNCEMENT_TYPES.includes(source.type as AnnouncementType)
    ? (source.type as AnnouncementType)
    : "info";
  return {
    id: asString(source.id) ?? "",
    title,
    description,
    type,
    priority: Math.floor(asNumber(source.priority) ?? 0),
    startDate: asDate(source.startDate),
    endDate: asDate(source.endDate),
    isEnabled: asBoolean(source.isEnabled, true),
    targetAudience: asString(source.targetAudience, "all") ?? "all",
    isDismissible: asBoolean(source.isDismissible, true),
    revision: Math.max(1, Math.floor(asNumber(source.revision) ?? 1)),
    createdBy: asString(source.createdBy),
    createdAt: asDate(source.createdAt) ?? now,
    updatedAt: asDate(source.updatedAt) ?? now,
    lastSyncedAt: asDate(source.lastSyncedAt),
  };
}
