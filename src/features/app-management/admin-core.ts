import type { AdminAuthorization, AdminRole } from "./types";

export const ADMIN_COLLECTION = "admins";
export const BOOTSTRAP_ADMIN_EMAIL = "rashwrightmz@gmail.com";
export const ADMIN_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export const ADMIN_ROLE_RANK: Record<AdminRole, number> = {
  super_admin: 40,
  app_manager: 30,
  support_admin: 20,
  analytics_viewer: 10,
};

export type AdminPermission =
  | "view_admin"
  | "view_analytics"
  | "manage_settings"
  | "manage_versions"
  | "manage_announcements"
  | "manage_admins"
  | "manage_restore_points";

const PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  super_admin: [
    "view_admin",
    "view_analytics",
    "manage_settings",
    "manage_versions",
    "manage_announcements",
    "manage_admins",
    "manage_restore_points",
  ],
  app_manager: [
    "view_admin",
    "view_analytics",
    "manage_settings",
    "manage_versions",
    "manage_announcements",
    "manage_restore_points",
  ],
  support_admin: ["view_admin", "view_analytics", "manage_announcements"],
  analytics_viewer: ["view_admin", "view_analytics"],
};

export function hasAdminPermission(
  role: AdminRole | null | undefined,
  permission: AdminPermission
): boolean {
  if (!role) return false;
  return PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isAdminRole(value: unknown): value is AdminRole {
  return (
    value === "super_admin" ||
    value === "app_manager" ||
    value === "support_admin" ||
    value === "analytics_viewer"
  );
}

export interface AdminEvaluationInput {
  authUid: string | null | undefined;
  authEmail: string | null | undefined;
  emailVerified?: boolean;
  record: Partial<AdminAuthorization> | null | undefined;
  now?: Date;
  cacheExpiresAt?: Date | string | number | null;
  fromCache?: boolean;
}

export type AdminDenialReason =
  | "guest"
  | "no_record"
  | "uid_mismatch"
  | "inactive"
  | "invalid_role"
  | "email_mismatch"
  | "cache_expired";

export interface AdminEvaluation {
  isAdmin: boolean;
  role: AdminRole | null;
  reason: AdminDenialReason | null;
  record: AdminAuthorization | null;
}

function normalizeEmail(email: string | null | undefined): string | null {
  if (typeof email !== "string") return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function expiryTime(value: Date | string | number | null | undefined): number | null {
  if (value == null) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value > 10_000_000_000 ? value : value * 1000;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Authoritative client-side mirror of the Firestore admin rule. A local users
 * row, a typed email, or a hidden button can never satisfy this check.
 */
export function evaluateAdminAuthorization(input: AdminEvaluationInput): AdminEvaluation {
  const now = input.now ?? new Date();
  const uid = input.authUid?.trim();
  if (!uid || uid === "local") {
    return { isAdmin: false, role: null, reason: "guest", record: null };
  }
  const record = input.record ?? null;
  if (!record || !record.uid) {
    return { isAdmin: false, role: null, reason: "no_record", record: null };
  }
  if (record.uid !== uid) {
    return { isAdmin: false, role: null, reason: "uid_mismatch", record: null };
  }
  if (!record.isActive) {
    return { isAdmin: false, role: null, reason: "inactive", record: null };
  }
  if (!isAdminRole(record.role)) {
    return { isAdmin: false, role: null, reason: "invalid_role", record: null };
  }
  const authEmail = normalizeEmail(input.authEmail);
  const recordEmail = normalizeEmail(record.email);
  if (recordEmail && authEmail && recordEmail !== authEmail) {
    return { isAdmin: false, role: null, reason: "email_mismatch", record: null };
  }
  if (recordEmail && !authEmail) {
    return { isAdmin: false, role: null, reason: "email_mismatch", record: null };
  }
  if (input.fromCache) {
    const expires = expiryTime(input.cacheExpiresAt);
    if (expires == null || expires <= now.getTime()) {
      return { isAdmin: false, role: null, reason: "cache_expired", record: null };
    }
  }
  return {
    isAdmin: true,
    role: record.role,
    reason: null,
    record: record as AdminAuthorization,
  };
}

export function shouldBootstrapAdmin(input: {
  uid: string | null | undefined;
  email: string | null | undefined;
  emailVerified: boolean;
  existingRecord: unknown;
}): boolean {
  const uid = input.uid?.trim();
  if (!uid || uid === "local") return false;
  if (!input.emailVerified) return false;
  if (normalizeEmail(input.email) !== BOOTSTRAP_ADMIN_EMAIL) return false;
  return input.existingRecord == null;
}

export function isBootstrapAdminEmail(email: string | null | undefined): boolean {
  return normalizeEmail(email) === BOOTSTRAP_ADMIN_EMAIL;
}

/** Super admin cannot be demoted/removed by a non-super-admin (UI guard). */
export function canManageAdminRecord(
  actorRole: AdminRole | null | undefined,
  targetRole: AdminRole | null | undefined
): boolean {
  if (actorRole !== "super_admin") return false;
  if (targetRole === "super_admin") return false;
  return true;
}
