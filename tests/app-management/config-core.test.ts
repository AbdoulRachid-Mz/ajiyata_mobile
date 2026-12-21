import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEFAULT_CONFIG_TTL_MS,
  defaultAppSettings,
  isAnnouncementActive,
  isAnnouncementDismissed,
  isCacheStale,
  normalizeAnnouncement,
  normalizeAppSettings,
  resolveMaintenancePolicy,
  selectVisibleAnnouncements,
} from "../../src/features/app-management/config-core.ts";
import type { AppAnnouncement } from "../../src/features/app-management/types.ts";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function announcement(overrides: Partial<AppAnnouncement> = {}): AppAnnouncement {
  return {
    id: "ann-1",
    title: "Maintenance",
    description: "Planned work",
    type: "info",
    priority: 0,
    startDate: null,
    endDate: null,
    isEnabled: true,
    targetAudience: "all",
    isDismissible: true,
    revision: 1,
    createdBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    lastSyncedAt: null,
    ...overrides,
  };
}

test("normalizeAppSettings falls back to safe defaults and rejects unsafe URLs", () => {
  const defaults = defaultAppSettings(NOW);
  assert.equal(defaults.maintenanceEnabled, false);
  assert.equal(defaults.forceUpdate, false);
  assert.equal(defaults.announcementEnabled, false);
  assert.equal(defaults.appId, "ajiyata");

  const normalized = normalizeAppSettings(
    {
      maintenanceEnabled: true,
      maintenanceMode: "sync",
      maintenanceAllowOffline: false,
      forceUpdate: true,
      privacyPolicyUrl: "javascript:alert(1)",
      termsUrl: "https://example.com/terms",
      supportUrl: "not-a-url",
      supportEmail: " help@example.com ",
      configVersion: 0,
      lastStatisticsUpdate: { toDate: () => NOW },
    },
    NOW
  );
  assert.equal(normalized.maintenanceEnabled, true);
  assert.equal(normalized.maintenanceMode, "sync");
  assert.equal(normalized.maintenanceAllowOffline, false);
  assert.equal(normalized.maintenanceAllowAdmin, true);
  assert.equal(normalized.privacyPolicyUrl, null);
  assert.equal(normalized.termsUrl, "https://example.com/terms");
  assert.equal(normalized.supportUrl, null);
  assert.equal(normalized.supportEmail, "help@example.com");
  assert.equal(normalized.configVersion, 1);
  assert.equal(normalized.lastStatisticsUpdate?.getTime(), NOW.getTime());
});

test("normalizeAppSettings rejects invalid maintenance mode and unknown types", () => {
  const normalized = normalizeAppSettings(
    { maintenanceMode: "destroy", announcementType: "sales", configVersion: 4.8 },
    NOW
  );
  assert.equal(normalized.maintenanceMode, "full");
  assert.equal(normalized.announcementType, null);
  assert.equal(normalized.configVersion, 4);
});

test("resolveMaintenancePolicy disabled maintenance allows everything", () => {
  const policy = resolveMaintenancePolicy(defaultAppSettings(NOW));
  assert.equal(policy.active, false);
  assert.equal(policy.blocksApp, false);
  assert.equal(policy.allowLocalData, true);
  assert.equal(policy.allowCloudSync, true);
  assert.equal(policy.allowOnlineFeatures, true);
});

test("resolveMaintenancePolicy full mode blocks non-admins and follows offline flag", () => {
  const settings = {
    ...defaultAppSettings(NOW),
    maintenanceEnabled: true,
    maintenanceMode: "full" as const,
    maintenanceAllowOffline: false,
  };
  const policy = resolveMaintenancePolicy(settings);
  assert.equal(policy.active, true);
  assert.equal(policy.blocksApp, true);
  assert.equal(policy.allowLocalData, false);
  assert.equal(policy.allowCloudSync, false);
  assert.equal(policy.allowOnlineFeatures, false);

  const offlineAllowed = resolveMaintenancePolicy({
    ...settings,
    maintenanceAllowOffline: true,
  });
  assert.equal(offlineAllowed.blocksApp, true);
  assert.equal(offlineAllowed.allowLocalData, true);
});

test("resolveMaintenancePolicy exempts admins only when allowAdmin is true", () => {
  const settings = {
    ...defaultAppSettings(NOW),
    maintenanceEnabled: true,
    maintenanceMode: "full" as const,
  };
  const exempt = resolveMaintenancePolicy(settings, { isAdmin: true });
  assert.equal(exempt.adminExempt, true);
  assert.equal(exempt.blocksApp, false);
  assert.equal(exempt.allowCloudSync, true);
  assert.equal(exempt.allowOnlineFeatures, true);

  const notExempt = resolveMaintenancePolicy(
    { ...settings, maintenanceAllowAdmin: false },
    { isAdmin: true }
  );
  assert.equal(notExempt.adminExempt, false);
  assert.equal(notExempt.blocksApp, true);
  assert.equal(notExempt.allowCloudSync, false);
});

test("resolveMaintenancePolicy sync and features modes", () => {
  const base = {
    ...defaultAppSettings(NOW),
    maintenanceEnabled: true,
    maintenanceMode: "sync" as const,
  };
  const sync = resolveMaintenancePolicy(base);
  assert.equal(sync.blocksApp, false);
  assert.equal(sync.allowCloudSync, false);
  assert.equal(sync.allowLocalData, true);
  assert.equal(sync.allowOnlineFeatures, true);

  const features = resolveMaintenancePolicy({ ...base, maintenanceMode: "features" });
  assert.equal(features.blocksApp, false);
  assert.equal(features.allowCloudSync, true);
  assert.equal(features.allowOnlineFeatures, true);
  assert.equal(features.allowLocalData, true);
});

test("isCacheStale respects null, TTL boundary and explicit TTL", () => {
  assert.equal(isCacheStale(null, NOW), true);
  assert.equal(isCacheStale(new Date(NOW.getTime() - 1000), NOW), false);
  assert.equal(isCacheStale(new Date(NOW.getTime() - DEFAULT_CONFIG_TTL_MS), NOW), false);
  assert.equal(isCacheStale(new Date(NOW.getTime() - DEFAULT_CONFIG_TTL_MS - 1), NOW), true);
  assert.equal(isCacheStale(new Date(NOW.getTime() - 61_000), NOW, 60_000), true);
});

test("announcement normalization requires title and description", () => {
  assert.equal(normalizeAnnouncement({ title: "Only title" }, NOW), null);
  assert.equal(normalizeAnnouncement({ description: "Only description" }, NOW), null);
  const normalized = normalizeAnnouncement(
    {
      id: "a1",
      title: "Hello",
      description: "World",
      type: "invalid",
      priority: 3.9,
      revision: 0,
      isEnabled: "yes",
    },
    NOW
  );
  assert.ok(normalized);
  assert.equal(normalized?.type, "info");
  assert.equal(normalized?.priority, 3);
  assert.equal(normalized?.revision, 1);
  assert.equal(normalized?.isEnabled, true);
});

test("announcement visibility checks enabled flag, audience and schedule", () => {
  assert.equal(isAnnouncementActive(announcement({ isEnabled: false }), NOW), false);
  assert.equal(isAnnouncementActive(announcement({ targetAudience: "beta" }), NOW, "all"), false);
  assert.equal(isAnnouncementActive(announcement({ targetAudience: "beta" }), NOW, "beta"), true);
  assert.equal(
    isAnnouncementActive(announcement({ startDate: new Date(NOW.getTime() + 1) }), NOW),
    false
  );
  assert.equal(
    isAnnouncementActive(announcement({ endDate: new Date(NOW.getTime() - 1) }), NOW),
    false
  );
  assert.equal(isAnnouncementActive(announcement(), NOW), true);
});

test("dismissals depend on announcement id, revision and priority", () => {
  const item = announcement({ id: "a1", revision: 2, priority: 5 });
  const dismissals = [{ announcementId: "a1", revision: 2, priority: 5 }];
  assert.equal(isAnnouncementDismissed(item, dismissals), true);
  assert.equal(isAnnouncementDismissed({ ...item, revision: 3 }, dismissals), false);
  assert.equal(isAnnouncementDismissed({ ...item, priority: 6 }, dismissals), false);
  assert.equal(isAnnouncementDismissed({ ...item, id: "a2" }, dismissals), false);
});

test("selectVisibleAnnouncements filters then sorts by priority and recency", () => {
  const announcements = [
    announcement({ id: "low", priority: 1, updatedAt: new Date(NOW.getTime() + 10) }),
    announcement({ id: "high-old", priority: 5, updatedAt: new Date(NOW.getTime() - 10) }),
    announcement({ id: "high-new", priority: 5, updatedAt: NOW }),
    announcement({ id: "disabled", priority: 99, isEnabled: false }),
    announcement({
      id: "dismissed",
      priority: 50,
      revision: 2,
      updatedAt: NOW,
    }),
  ];
  const visible = selectVisibleAnnouncements(
    announcements,
    [{ announcementId: "dismissed", revision: 2, priority: 50 }],
    NOW
  );
  assert.deepEqual(
    visible.map((a) => a.id),
    ["high-new", "high-old", "low"]
  );
});

test("policy gate always lets authorized admins through and shows a floating state button", () => {
  const source = fs.readFileSync("src/components/app-management/AppPolicyGate.tsx", "utf8");
  // Admin bypass covers BOTH blocking states (maintenance and forced update).
  assert.match(source, /const \{ isAdmin \} = useAdmin\(\)/);
  assert.match(source, /if \(policy\.blocksApp && !adminBypass\)/);
  assert.match(source, /if \(isUpdateBlocking && !adminBypass\)/);
  // Discreet floating indicator + state dialog for bypassing admins.
  assert.match(source, /showAdminStateButton = adminBypass &&/);
  assert.match(source, /opacity: 0\.65/);
  assert.match(source, /setStateDialogOpen\(true\)/);
  assert.match(source, /<ThemedModal/);
  assert.match(source, /maintenance_default_desc/);
  assert.match(source, /update_current/);
});
