import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_CACHE_TTL_MS,
  BOOTSTRAP_ADMIN_EMAIL,
  canManageAdminRecord,
  evaluateAdminAuthorization,
  hasAdminPermission,
  isAdminRole,
  isBootstrapAdminEmail,
  shouldBootstrapAdmin,
} from "../../src/features/app-management/admin-core.ts";
import type { AdminAuthorization } from "../../src/features/app-management/types.ts";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function record(overrides: Partial<AdminAuthorization> = {}): AdminAuthorization {
  return {
    uid: "uid-1",
    email: "rashwrightmz@gmail.com",
    displayName: "Owner",
    role: "super_admin",
    isActive: true,
    ...overrides,
  };
}

test("evaluateAdminAuthorization rejects guests and local users", () => {
  for (const uid of [null, undefined, "", "local"]) {
    const result = evaluateAdminAuthorization({
      authUid: uid,
      authEmail: BOOTSTRAP_ADMIN_EMAIL,
      record: record(),
    });
    assert.equal(result.isAdmin, false);
    assert.equal(result.reason, "guest");
  }
});

test("evaluateAdminAuthorization requires a matching active role record", () => {
  assert.equal(
    evaluateAdminAuthorization({ authUid: "uid-1", authEmail: null, record: null }).reason,
    "no_record"
  );
  assert.equal(
    evaluateAdminAuthorization({
      authUid: "uid-1",
      authEmail: null,
      record: record({ uid: "uid-2" }),
    }).reason,
    "uid_mismatch"
  );
  assert.equal(
    evaluateAdminAuthorization({
      authUid: "uid-1",
      authEmail: null,
      record: record({ isActive: false }),
    }).reason,
    "inactive"
  );
  assert.equal(
    evaluateAdminAuthorization({
      authUid: "uid-1",
      authEmail: null,
      record: record({ role: "root" as any }),
    }).reason,
    "invalid_role"
  );
});

test("evaluateAdminAuthorization enforces email match only when record email exists", () => {
  assert.equal(
    evaluateAdminAuthorization({
      authUid: "uid-1",
      authEmail: "other@example.com",
      record: record(),
    }).reason,
    "email_mismatch"
  );
  assert.equal(
    evaluateAdminAuthorization({
      authUid: "uid-1",
      authEmail: null,
      record: record(),
    }).reason,
    "email_mismatch"
  );

  const noRecordEmail = evaluateAdminAuthorization({
    authUid: "uid-1",
    authEmail: "any@example.com",
    record: record({ email: null }),
  });
  assert.equal(noRecordEmail.isAdmin, true);
  assert.equal(noRecordEmail.role, "super_admin");

  const caseInsensitive = evaluateAdminAuthorization({
    authUid: "uid-1",
    authEmail: "  RASHWRIGHTMZ@Gmail.com ",
    record: record(),
  });
  assert.equal(caseInsensitive.isAdmin, true);
});

test("evaluateAdminAuthorization rejects expired cached authorizations", () => {
  const base = {
    authUid: "uid-1",
    authEmail: BOOTSTRAP_ADMIN_EMAIL,
    record: record(),
    fromCache: true,
    now: NOW,
  };
  const valid = evaluateAdminAuthorization({
    ...base,
    cacheExpiresAt: new Date(NOW.getTime() + ADMIN_CACHE_TTL_MS),
  });
  assert.equal(valid.isAdmin, true);

  const expired = evaluateAdminAuthorization({
    ...base,
    cacheExpiresAt: new Date(NOW.getTime() - 1),
  });
  assert.equal(expired.isAdmin, false);
  assert.equal(expired.reason, "cache_expired");

  const missingExpiry = evaluateAdminAuthorization({ ...base, cacheExpiresAt: null });
  assert.equal(missingExpiry.reason, "cache_expired");
});

test("shouldBootstrapAdmin requires verified initial owner email and no existing record", () => {
  assert.equal(
    shouldBootstrapAdmin({
      uid: "uid-1",
      email: BOOTSTRAP_ADMIN_EMAIL,
      emailVerified: true,
      existingRecord: null,
    }),
    true
  );
  assert.equal(
    shouldBootstrapAdmin({
      uid: "uid-1",
      email: "  RASHWRIGHTMZ@GMAIL.COM ",
      emailVerified: true,
      existingRecord: undefined,
    }),
    true
  );
  assert.equal(
    shouldBootstrapAdmin({
      uid: "uid-1",
      email: BOOTSTRAP_ADMIN_EMAIL,
      emailVerified: false,
      existingRecord: null,
    }),
    false
  );
  assert.equal(
    shouldBootstrapAdmin({
      uid: "uid-1",
      email: "attacker@example.com",
      emailVerified: true,
      existingRecord: null,
    }),
    false
  );
  assert.equal(
    shouldBootstrapAdmin({
      uid: "uid-1",
      email: BOOTSTRAP_ADMIN_EMAIL,
      emailVerified: true,
      existingRecord: record(),
    }),
    false
  );
  assert.equal(
    shouldBootstrapAdmin({
      uid: "local",
      email: BOOTSTRAP_ADMIN_EMAIL,
      emailVerified: true,
      existingRecord: null,
    }),
    false
  );
  assert.equal(isBootstrapAdminEmail("rashwrightmz@gmail.com"), true);
  assert.equal(isBootstrapAdminEmail("other@example.com"), false);
});

test("admin roles and permissions follow least privilege", () => {
  assert.equal(isAdminRole("super_admin"), true);
  assert.equal(isAdminRole("app_manager"), true);
  assert.equal(isAdminRole("support_admin"), true);
  assert.equal(isAdminRole("analytics_viewer"), true);
  assert.equal(isAdminRole("admin"), false);

  assert.equal(hasAdminPermission("super_admin", "manage_admins"), true);
  assert.equal(hasAdminPermission("app_manager", "manage_admins"), false);
  assert.equal(hasAdminPermission("app_manager", "manage_settings"), true);
  assert.equal(hasAdminPermission("app_manager", "manage_versions"), true);
  assert.equal(hasAdminPermission("app_manager", "manage_announcements"), true);
  assert.equal(hasAdminPermission("support_admin", "manage_announcements"), true);
  assert.equal(hasAdminPermission("support_admin", "manage_settings"), false);
  assert.equal(hasAdminPermission("support_admin", "manage_versions"), false);
  assert.equal(hasAdminPermission("analytics_viewer", "view_analytics"), true);
  assert.equal(hasAdminPermission("analytics_viewer", "manage_announcements"), false);
  assert.equal(hasAdminPermission(null, "view_admin"), false);
});

test("canManageAdminRecord lets only a super admin manage non-super records", () => {
  assert.equal(canManageAdminRecord("super_admin", "app_manager"), true);
  assert.equal(canManageAdminRecord("super_admin", "support_admin"), true);
  assert.equal(canManageAdminRecord("super_admin", "super_admin"), false);
  assert.equal(canManageAdminRecord("app_manager", "support_admin"), false);
  assert.equal(canManageAdminRecord(null, "support_admin"), false);
});
