export type MaintenanceMode = "full" | "sync" | "features";
export type AnnouncementType =
  | "info"
  | "important"
  | "maintenance"
  | "feature"
  | "security"
  | "update";

export interface AppSettingsData {
  id: string;
  appId: string;
  currentVersion: string | null;
  latestVersion: string | null;
  latestBuildNumber: number | null;
  maintenanceMode: MaintenanceMode;
  maintenanceEnabled: boolean;
  maintenanceTitle: string | null;
  maintenanceDescription: string | null;
  maintenanceStartedAt: Date | null;
  maintenanceEstimatedEndAt: Date | null;
  maintenanceAllowOffline: boolean;
  maintenanceAllowAdmin: boolean;
  globalAnnouncement: string | null;
  announcementTitle: string | null;
  announcementDescription: string | null;
  announcementType: AnnouncementType | null;
  announcementEnabled: boolean;
  minimumSupportedVersion: string | null;
  forceUpdate: boolean;
  updateMessage: string | null;
  privacyPolicyUrl: string | null;
  termsUrl: string | null;
  supportEmail: string | null;
  supportUrl: string | null;
  totalRegisteredUsers: number | null;
  totalInstallations: number | null;
  totalActiveUsers: number | null;
  lastStatisticsUpdate: Date | null;
  configVersion: number;
  createdAt: Date;
  updatedAt: Date;
  lastSyncedAt: Date | null;
}

export type ReleasePlatform = "android" | "ios" | "web" | "universal";
export type ReleaseChannel = "production" | "beta" | "preview" | "development";

export interface AppVersionRecord {
  id: string;
  version: string;
  buildNumber: number | null;
  platform: ReleasePlatform;
  releaseChannel: ReleaseChannel;
  title: string;
  description: string | null;
  changelog: string | null;
  newFeatures: string[];
  bugFixes: string[];
  improvements: string[];
  isMandatory: boolean;
  minimumSupportedVersion: string | null;
  downloadUrl: string | null;
  storeUrl: string | null;
  releaseDate: Date | null;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AppAnnouncement {
  id: string;
  title: string;
  description: string;
  type: AnnouncementType;
  priority: number;
  startDate: Date | null;
  endDate: Date | null;
  isEnabled: boolean;
  targetAudience: string;
  isDismissible: boolean;
  revision: number;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastSyncedAt: Date | null;
}

export type AdminRole = "super_admin" | "app_manager" | "support_admin" | "analytics_viewer";

export interface AdminAuthorization {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: AdminRole;
  isActive: boolean;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
  createdBy?: string | null;
}

export interface InstalledAppInfo {
  version: string;
  buildNumber: number | null;
  platform: "android" | "ios" | "web";
  channel?: ReleaseChannel;
}

export type UpdateStatus = "up_to_date" | "optional" | "mandatory" | "unsupported";

export interface MaintenancePolicyContext {
  isAdmin?: boolean;
  online?: boolean;
}

export interface UpdateDecision {
  status: UpdateStatus;
  latest: AppVersionRecord | null;
  minimumSupportedVersion: string | null;
  currentVersion: string;
  message: string | null;
  action: "store" | "download" | "web" | "none";
  canPostpone: boolean;
}

export interface AppUsageEvent {
  id: string;
  userId: string | null;
  firebaseUid: string | null;
  installationId: string;
  deviceId: string;
  platform: "android" | "ios" | "web";
  appVersion: string;
  buildNumber: string | null;
  eventType: "app_opened" | "app_session" | "version_checked";
  openedAt: Date;
  closedAt: Date | null;
  isSynced: boolean;
  syncedAt: Date | null;
  syncAttempts: number;
  lastSyncError: string | null;
  createdAt: Date;
}

export interface AppStatistics {
  totalRegisteredUsers: number | null;
  totalInstallations: number | null;
  totalActiveUsers: number | null;
  dailyActiveUsers: number | null;
  weeklyActiveUsers: number | null;
  monthlyActiveUsers: number | null;
  totalOpenings: number | null;
  activeVersions: Record<string, number>;
  platformDistribution: Record<string, number>;
  lastActivity: Date | null;
  updatedAt: Date | null;
  source: "cloud_aggregate" | "unavailable";
}
