import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Switch, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import SafeAreaView from "@/components/ui/safe-area-view";
import { ScreenHeader } from "@/components/ui/screen-header";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import { useAdmin } from "@/contexts/admin-context";
import { useAppConfig } from "@/contexts/app-config-context";
import { useTheme } from "@/contexts/theme-context";
import {
  canManageAdminRecord,
  isAdminRole,
  type AdminPermission,
} from "@/features/app-management/admin-core";
import {
  listAdminRecords,
  removeAdminRecord,
  saveAdminRecord,
} from "@/features/app-management/admin.service";
import { getPendingUsageCount } from "@/features/app-management/usage.service";
import {
  adminDeleteAnnouncement,
  adminDeleteVersion,
  adminListAnnouncements,
  adminListVersions,
  adminSaveAnnouncement,
  adminSaveAppSettings,
  adminSaveVersion,
  adminUpdateVersionFields,
} from "@/features/app-management/settings.service";
import { validateReleaseInput } from "@/features/app-management/version-core";
import type {
  AdminAuthorization,
  AdminRole,
  AnnouncementType,
  AppAnnouncement,
  AppSettingsData,
  AppVersionRecord,
  MaintenanceMode,
  ReleaseChannel,
  ReleasePlatform,
} from "@/features/app-management/types";

type AdminTab = "overview" | "settings" | "versions" | "announcements" | "admins";

const TABS: Array<{ key: AdminTab; labelKey: string; permission: AdminPermission }> = [
  { key: "overview", labelKey: "app_management.tab_overview", permission: "view_admin" },
  { key: "settings", labelKey: "app_management.tab_settings", permission: "manage_settings" },
  { key: "versions", labelKey: "app_management.tab_versions", permission: "manage_versions" },
  {
    key: "announcements",
    labelKey: "app_management.tab_announcements",
    permission: "manage_announcements",
  },
  { key: "admins", labelKey: "app_management.tab_admins", permission: "manage_admins" },
];

const MAINTENANCE_MODES: MaintenanceMode[] = ["full", "sync", "features"];
const ANNOUNCEMENT_TYPES: AnnouncementType[] = [
  "info",
  "important",
  "maintenance",
  "feature",
  "security",
  "update",
];
const ADMIN_ROLES: AdminRole[] = [
  "super_admin",
  "app_manager",
  "support_admin",
  "analytics_viewer",
];
const PLATFORMS: ReleasePlatform[] = ["android", "ios", "web", "universal"];
const CHANNELS: ReleaseChannel[] = ["production", "beta", "preview", "development"];

function Chips<T extends string>({
  options,
  value,
  onChange,
  labelFor,
}: {
  options: T[];
  value: T;
  onChange: (value: T) => void;
  labelFor: (value: T) => string;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {options.map((option) => {
        const active = option === value;
        return (
          <TouchableOpacity
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option)}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: theme.borderRadius.full,
              borderWidth: 1,
              borderColor: active ? theme.colors.primary : theme.colors.border,
              backgroundColor: active ? `${theme.colors.primary}18` : "transparent",
            }}
          >
            <ThemedText
              variant="xs"
              weight={active ? "bold" : "medium"}
              style={{ color: active ? theme.colors.primary : theme.colors.foreground }}
            >
              {labelFor(option)}
            </ThemedText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function ToggleRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 6,
      }}
    >
      <ThemedText style={{ flex: 1 }}>{label}</ThemedText>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
      />
    </View>
  );
}

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function parseOptionalDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

export default function AdminScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { isAdmin, role, record, loading, source, can, refresh: refreshAdmin } = useAdmin();
  const {
    settings: liveSettings,
    versions: liveVersions,
    refresh: refreshAppConfig,
    installed,
    updateDecision,
  } = useAppConfig();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [saving, setSaving] = useState<string | null>(null);
  const [localPendingUsage, setLocalPendingUsage] = useState(0);

  // Settings draft
  const [draft, setDraft] = useState<AppSettingsData>(liveSettings);
  useEffect(() => {
    setDraft(liveSettings);
  }, [liveSettings]);

  // Versions
  const [versions, setVersions] = useState<AppVersionRecord[]>([]);
  const [versionForm, setVersionForm] = useState({
    id: "",
    version: "",
    buildNumber: "",
    platform: "android" as ReleasePlatform,
    releaseChannel: "production" as ReleaseChannel,
    title: "",
    description: "",
    storeUrl: "",
    downloadUrl: "",
    minimumSupportedVersion: "",
    isMandatory: false,
    isPublished: true,
    releaseDate: "",
  });
  const [versionCreatedAt, setVersionCreatedAt] = useState<Date | undefined>(undefined);

  // Announcements
  const [announcements, setAnnouncements] = useState<AppAnnouncement[]>([]);
  const [announcementForm, setAnnouncementForm] = useState({
    id: "",
    title: "",
    description: "",
    type: "info" as AnnouncementType,
    priority: "0",
    startDate: "",
    endDate: "",
    isEnabled: true,
    isDismissible: true,
  });
  const [editingAnnouncement, setEditingAnnouncement] = useState<AppAnnouncement | null>(null);

  // Admins
  const [admins, setAdmins] = useState<AdminAuthorization[]>([]);
  const [adminForm, setAdminForm] = useState({
    uid: "",
    email: "",
    displayName: "",
    role: "support_admin" as AdminRole,
    isActive: true,
  });

  const allowedTabs = useMemo(() => TABS.filter((item) => can(item.permission)), [can]);

  useEffect(() => {
    if (!allowedTabs.some((item) => item.key === tab) && allowedTabs.length > 0) {
      setTab(allowedTabs[0].key);
    }
  }, [allowedTabs, tab]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      if (can("manage_versions")) {
        const list = await adminListVersions();
        setVersions(list);
        void liveVersions;
      }
      if (can("manage_announcements")) {
        setAnnouncements(await adminListAnnouncements());
      }
      if (can("manage_admins")) {
        setAdmins(await listAdminRecords());
      }
      setLocalPendingUsage(await getPendingUsageCount());
    } catch (error) {
      console.warn("Failed to load admin data", error);
    }
  }, [isAdmin, can, liveVersions]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const run = async (key: string, fn: () => Promise<void>) => {
    if (saving) return;
    setSaving(key);
    try {
      await fn();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      Alert.alert(t("common.error"), message);
    } finally {
      setSaving(null);
    }
  };

  if (loading && !isAdmin) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <ScreenHeader title={t("app_management.admin_title")} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <ScreenHeader title={t("app_management.admin_title")} />
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: theme.spacing.lg,
            gap: theme.spacing.sm,
          }}
        >
          <Ionicons name="lock-closed-outline" size={40} color={theme.colors.mutedForeground} />
          <ThemedText variant="lg" weight="bold">
            {t("app_management.access_denied_title")}
          </ThemedText>
          <ThemedText color="mutedForeground" style={{ textAlign: "center" }}>
            {t("app_management.access_denied_desc")}
          </ThemedText>
          <Button
            isFullWidth
            variant="outline"
            onPress={() => void refreshAdmin()}
            loading={loading}
          >
            {t("app_management.retry")}
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  // -------------------------------------------------------------------------
  // Settings save
  // -------------------------------------------------------------------------
  const handleSaveSettings = () =>
    run("settings", async () => {
      await adminSaveAppSettings(draft);
      await refreshAppConfig({ force: true });
      Alert.alert(t("common.success"), t("app_management.settings_saved"));
    });

  // -------------------------------------------------------------------------
  // Version save/delete
  // -------------------------------------------------------------------------
  const resetVersionForm = () => {
    setVersionForm({
      id: "",
      version: "",
      buildNumber: "",
      platform: "android",
      releaseChannel: "production",
      title: "",
      description: "",
      storeUrl: "",
      downloadUrl: "",
      minimumSupportedVersion: "",
      isMandatory: false,
      isPublished: true,
      releaseDate: "",
    });
    setVersionCreatedAt(undefined);
  };

  const editVersion = (v: AppVersionRecord) => {
    setVersionForm({
      id: v.id,
      version: v.version,
      buildNumber: v.buildNumber != null ? String(v.buildNumber) : "",
      platform: v.platform,
      releaseChannel: v.releaseChannel,
      title: v.title,
      description: v.description ?? "",
      storeUrl: v.storeUrl ?? "",
      downloadUrl: v.downloadUrl ?? "",
      minimumSupportedVersion: v.minimumSupportedVersion ?? "",
      isMandatory: v.isMandatory,
      isPublished: v.isPublished,
      releaseDate: v.releaseDate ? v.releaseDate.toISOString().slice(0, 10) : "",
    });
    setVersionCreatedAt(v.createdAt);
  };

  const handleSaveVersion = () => {
    const buildNumber =
      versionForm.buildNumber.trim() === "" ? null : Number(versionForm.buildNumber);
    const validation = validateReleaseInput({
      version: versionForm.version,
      title: versionForm.title,
      platform: versionForm.platform,
      releaseChannel: versionForm.releaseChannel,
      buildNumber,
      downloadUrl: versionForm.downloadUrl || null,
      storeUrl: versionForm.storeUrl || null,
      minimumSupportedVersion: versionForm.minimumSupportedVersion || null,
    });
    if (!validation.valid) {
      Alert.alert(t("common.error"), validation.errors.join("\n"));
      return;
    }
    void run("version", async () => {
      await adminSaveVersion({
        id: versionForm.id,
        version: versionForm.version.trim(),
        buildNumber,
        platform: versionForm.platform,
        releaseChannel: versionForm.releaseChannel,
        title: versionForm.title.trim(),
        description: versionForm.description.trim() || null,
        changelog: null,
        newFeatures: [],
        bugFixes: [],
        improvements: [],
        isMandatory: versionForm.isMandatory,
        minimumSupportedVersion: versionForm.minimumSupportedVersion.trim() || null,
        downloadUrl: versionForm.downloadUrl.trim() || null,
        storeUrl: versionForm.storeUrl.trim() || null,
        releaseDate: parseOptionalDate(versionForm.releaseDate),
        isPublished: versionForm.isPublished,
        createdAt: versionCreatedAt,
        updatedAt: new Date(),
      });
      await refreshAppConfig({ force: true });
      resetVersionForm();
      setVersions(await adminListVersions());
      Alert.alert(t("common.success"), t("app_management.version_saved"));
    });
  };

  const handleToggleVersionPublished = (v: AppVersionRecord) =>
    run(`version-toggle-${v.id}`, async () => {
      await adminUpdateVersionFields(v.id, { isPublished: !v.isPublished });
      await refreshAppConfig({ force: true });
      setVersions(await adminListVersions());
    });

  const handleDeleteVersion = (v: AppVersionRecord) => {
    Alert.alert(t("app_management.delete_version_title"), v.title, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          void run(`version-delete-${v.id}`, async () => {
            await adminDeleteVersion(v.id);
            await refreshAppConfig({ force: true });
            setVersions(await adminListVersions());
          }),
      },
    ]);
  };

  // -------------------------------------------------------------------------
  // Announcement save/delete
  // -------------------------------------------------------------------------
  const resetAnnouncementForm = () => {
    setAnnouncementForm({
      id: "",
      title: "",
      description: "",
      type: "info",
      priority: "0",
      startDate: "",
      endDate: "",
      isEnabled: true,
      isDismissible: true,
    });
    setEditingAnnouncement(null);
  };

  const editAnnouncement = (a: AppAnnouncement) => {
    setEditingAnnouncement(a);
    setAnnouncementForm({
      id: a.id,
      title: a.title,
      description: a.description,
      type: a.type,
      priority: String(a.priority),
      startDate: a.startDate ? a.startDate.toISOString().slice(0, 16) : "",
      endDate: a.endDate ? a.endDate.toISOString().slice(0, 16) : "",
      isEnabled: a.isEnabled,
      isDismissible: a.isDismissible,
    });
  };

  const handleSaveAnnouncement = () => {
    if (!announcementForm.title.trim() || !announcementForm.description.trim()) {
      Alert.alert(t("common.error"), t("app_management.announcement_required"));
      return;
    }
    void run("announcement", async () => {
      await adminSaveAnnouncement(
        {
          id: announcementForm.id || undefined,
          title: announcementForm.title.trim(),
          description: announcementForm.description.trim(),
          type: announcementForm.type,
          priority: Number(announcementForm.priority) || 0,
          startDate: parseOptionalDate(announcementForm.startDate),
          endDate: parseOptionalDate(announcementForm.endDate),
          isEnabled: announcementForm.isEnabled,
          isDismissible: announcementForm.isDismissible,
          targetAudience: "all",
          revision: editingAnnouncement?.revision ?? 1,
        },
        record?.uid ?? "",
        editingAnnouncement ?? undefined
      );
      await refreshAppConfig({ force: true });
      resetAnnouncementForm();
      setAnnouncements(await adminListAnnouncements());
      Alert.alert(t("common.success"), t("app_management.announcement_saved"));
    });
  };

  const handleDeleteAnnouncement = (a: AppAnnouncement) => {
    Alert.alert(t("app_management.delete_announcement_title"), a.title, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          void run(`announcement-delete-${a.id}`, async () => {
            await adminDeleteAnnouncement(a.id);
            await refreshAppConfig({ force: true });
            setAnnouncements(await adminListAnnouncements());
          }),
      },
    ]);
  };

  // -------------------------------------------------------------------------
  // Admin records
  // -------------------------------------------------------------------------
  const handleSaveAdmin = () => {
    if (!adminForm.uid.trim() || !isAdminRole(adminForm.role)) {
      Alert.alert(t("common.error"), t("app_management.admin_uid_required"));
      return;
    }
    void run("admin-save", async () => {
      await saveAdminRecord({
        uid: adminForm.uid.trim(),
        email: adminForm.email.trim() || null,
        displayName: adminForm.displayName.trim() || null,
        role: adminForm.role,
        isActive: adminForm.isActive,
        actorUid: record?.uid ?? "",
      });
      setAdminForm({
        uid: "",
        email: "",
        displayName: "",
        role: "support_admin",
        isActive: true,
      });
      setAdmins(await listAdminRecords());
      Alert.alert(t("common.success"), t("app_management.admin_saved"));
    });
  };

  const handleRemoveAdmin = (target: AdminAuthorization) => {
    Alert.alert(t("app_management.remove_admin_title"), target.email ?? target.uid, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          void run(`admin-remove-${target.uid}`, async () => {
            await removeAdminRecord(target.uid);
            setAdmins(await listAdminRecords());
          }),
      },
    ]);
  };

  // -------------------------------------------------------------------------
  // Render sections
  // -------------------------------------------------------------------------
  const renderOverview = () => (
    <View style={{ gap: theme.spacing.md }}>
      <Card style={{ padding: theme.spacing.md, gap: 8 }}>
        <ThemedText weight="bold">{t("app_management.overview_account")}</ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_role")} : {role ? t(`app_management.role_${role}`) : "—"}
        </ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_source")} : {source ?? "—"}
        </ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_uid")} : {record?.uid ?? "—"}
        </ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_email")} : {record?.email ?? "—"}
        </ThemedText>
      </Card>

      <Card style={{ padding: theme.spacing.md, gap: 8 }}>
        <ThemedText weight="bold">{t("app_management.overview_release")}</ThemedText>
        <ThemedText variant="sm">
          {t("app_management.overview_installed")} : {installed.version}
          {installed.buildNumber != null ? ` (${installed.buildNumber})` : ""} ·{" "}
          {installed.platform}
        </ThemedText>
        <ThemedText variant="sm">
          {t("app_management.overview_latest")} :{" "}
          {updateDecision.latest
            ? `${updateDecision.latest.version}${
                updateDecision.latest.buildNumber != null
                  ? ` (${updateDecision.latest.buildNumber})`
                  : ""
              }`
            : "—"}
        </ThemedText>
        <ThemedText variant="sm">
          {t("app_management.overview_update_status")} : {updateDecision.status}
        </ThemedText>
        <ThemedText variant="sm">
          {t("app_management.overview_maintenance")} :{" "}
          {draft.maintenanceEnabled
            ? `${t("common.yes")} · ${draft.maintenanceMode}`
            : t("common.no")}
        </ThemedText>
      </Card>

      <Card style={{ padding: theme.spacing.md, gap: 8 }}>
        <ThemedText weight="bold">{t("app_management.overview_statistics")}</ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_registered_users")} : {draft.totalRegisteredUsers ?? "—"}
        </ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_active_users")} : {draft.totalActiveUsers ?? "—"}
        </ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_installations")} : {draft.totalInstallations ?? "—"}
        </ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_last_stats")} : {formatDate(draft.lastStatisticsUpdate)}
        </ThemedText>
        <ThemedText variant="sm" color="mutedForeground">
          {t("app_management.overview_pending_usage")} : {localPendingUsage}
        </ThemedText>
      </Card>

      <Button
        variant="outline"
        isFullWidth
        loading={saving === "overview-refresh"}
        onPress={() =>
          void run("overview-refresh", async () => {
            await refreshAdmin();
            await refreshAppConfig({ force: true });
            await loadAdminData();
          })
        }
      >
        {t("app_management.refresh_data")}
      </Button>
    </View>
  );

  const renderSettings = () => (
    <View style={{ gap: theme.spacing.md }}>
      <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <ThemedText weight="bold">{t("app_management.section_maintenance")}</ThemedText>
        <ToggleRow
          label={t("app_management.maintenance_enabled")}
          value={draft.maintenanceEnabled}
          onValueChange={(v) => setDraft((prev) => ({ ...prev, maintenanceEnabled: v }))}
        />
        <ThemedText variant="xs" color="mutedForeground">
          {t("app_management.maintenance_mode")}
        </ThemedText>
        <Chips
          options={MAINTENANCE_MODES}
          value={draft.maintenanceMode}
          onChange={(v) => setDraft((prev) => ({ ...prev, maintenanceMode: v }))}
          labelFor={(v) => t(`app_management.mode_${v}`)}
        />
        <TextInput
          label={t("app_management.maintenance_title_label")}
          value={draft.maintenanceTitle ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, maintenanceTitle: v }))}
        />
        <TextInput
          label={t("app_management.maintenance_desc_label")}
          value={draft.maintenanceDescription ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, maintenanceDescription: v }))}
        />
        <ToggleRow
          label={t("app_management.maintenance_allow_offline")}
          value={draft.maintenanceAllowOffline}
          onValueChange={(v) => setDraft((prev) => ({ ...prev, maintenanceAllowOffline: v }))}
        />
        <ToggleRow
          label={t("app_management.maintenance_allow_admin")}
          value={draft.maintenanceAllowAdmin}
          onValueChange={(v) => setDraft((prev) => ({ ...prev, maintenanceAllowAdmin: v }))}
        />
      </Card>

      <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <ThemedText weight="bold">{t("app_management.section_updates")}</ThemedText>
        <ToggleRow
          label={t("app_management.force_update")}
          value={draft.forceUpdate}
          onValueChange={(v) => setDraft((prev) => ({ ...prev, forceUpdate: v }))}
        />
        <TextInput
          label={t("app_management.minimum_supported_version")}
          value={draft.minimumSupportedVersion ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, minimumSupportedVersion: v }))}
          placeholder="1.0.0"
        />
        <TextInput
          label={t("app_management.latest_version_label")}
          value={draft.latestVersion ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, latestVersion: v }))}
          placeholder={installed.version}
        />
        <TextInput
          label={t("app_management.update_message_label")}
          value={draft.updateMessage ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, updateMessage: v }))}
        />
      </Card>

      <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <ThemedText weight="bold">{t("app_management.section_global_announcement")}</ThemedText>
        <ToggleRow
          label={t("app_management.announcement_enabled")}
          value={draft.announcementEnabled}
          onValueChange={(v) => setDraft((prev) => ({ ...prev, announcementEnabled: v }))}
        />
        <TextInput
          label={t("app_management.announcement_title_label")}
          value={draft.announcementTitle ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, announcementTitle: v }))}
        />
        <TextInput
          label={t("app_management.announcement_desc_label")}
          value={draft.announcementDescription ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, announcementDescription: v }))}
        />
        <Chips
          options={ANNOUNCEMENT_TYPES}
          value={draft.announcementType ?? "info"}
          onChange={(v) => setDraft((prev) => ({ ...prev, announcementType: v }))}
          labelFor={(v) => t(`app_management.type_${v}`)}
        />
      </Card>

      <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <ThemedText weight="bold">{t("app_management.section_links")}</ThemedText>
        <TextInput
          label={t("app_management.support_email")}
          value={draft.supportEmail ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, supportEmail: v }))}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextInput
          label={t("app_management.support_url")}
          value={draft.supportUrl ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, supportUrl: v }))}
          autoCapitalize="none"
        />
        <TextInput
          label={t("app_management.privacy_url")}
          value={draft.privacyPolicyUrl ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, privacyPolicyUrl: v }))}
          autoCapitalize="none"
        />
        <TextInput
          label={t("app_management.terms_url")}
          value={draft.termsUrl ?? ""}
          onChangeText={(v) => setDraft((prev) => ({ ...prev, termsUrl: v }))}
          autoCapitalize="none"
        />
      </Card>
    </View>
  );

  const renderVersions = () => (
    <View style={{ gap: theme.spacing.md }}>
      <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <ThemedText weight="bold">
          {versionForm.id ? t("app_management.edit_version") : t("app_management.new_version")}
        </ThemedText>
        <TextInput
          label={t("app_management.version_number")}
          value={versionForm.version}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, version: v }))}
          placeholder="2.1.0"
        />
        <TextInput
          label={t("app_management.build_number")}
          value={versionForm.buildNumber}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, buildNumber: v }))}
          keyboardType="number-pad"
        />
        <TextInput
          label={t("app_management.release_title")}
          value={versionForm.title}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, title: v }))}
        />
        <TextInput
          label={t("app_management.release_description")}
          value={versionForm.description}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, description: v }))}
        />
        <ThemedText variant="xs" color="mutedForeground">
          {t("app_management.platform")}
        </ThemedText>
        <Chips
          options={PLATFORMS}
          value={versionForm.platform}
          onChange={(v) => setVersionForm((p) => ({ ...p, platform: v }))}
          labelFor={(v) => v}
        />
        <ThemedText variant="xs" color="mutedForeground">
          {t("app_management.channel")}
        </ThemedText>
        <Chips
          options={CHANNELS}
          value={versionForm.releaseChannel}
          onChange={(v) => setVersionForm((p) => ({ ...p, releaseChannel: v }))}
          labelFor={(v) => v}
        />
        <TextInput
          label={t("app_management.store_url")}
          value={versionForm.storeUrl}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, storeUrl: v }))}
          autoCapitalize="none"
        />
        <TextInput
          label={t("app_management.download_url")}
          value={versionForm.downloadUrl}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, downloadUrl: v }))}
          autoCapitalize="none"
        />
        <TextInput
          label={t("app_management.minimum_supported_version")}
          value={versionForm.minimumSupportedVersion}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, minimumSupportedVersion: v }))}
        />
        <TextInput
          label={t("app_management.release_date")}
          value={versionForm.releaseDate}
          onChangeText={(v) => setVersionForm((p) => ({ ...p, releaseDate: v }))}
          placeholder="YYYY-MM-DD"
        />
        <ToggleRow
          label={t("app_management.is_mandatory")}
          value={versionForm.isMandatory}
          onValueChange={(v) => setVersionForm((p) => ({ ...p, isMandatory: v }))}
        />
        <ToggleRow
          label={t("app_management.is_published")}
          value={versionForm.isPublished}
          onValueChange={(v) => setVersionForm((p) => ({ ...p, isPublished: v }))}
        />
      </Card>

      <ThemedText variant="lg" weight="semibold">
        {t("app_management.existing_versions")}
      </ThemedText>
      {versions.length === 0 ? (
        <ThemedText color="mutedForeground">{t("app_management.no_versions")}</ThemedText>
      ) : (
        versions.map((v) => (
          <Card key={v.id} style={{ padding: theme.spacing.md, gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <ThemedText weight="semibold">
                  {v.version}
                  {v.buildNumber != null ? ` (${v.buildNumber})` : ""} · {v.title}
                </ThemedText>
                <ThemedText variant="xs" color="mutedForeground">
                  {v.platform} · {v.releaseChannel} ·{" "}
                  {v.isPublished ? t("app_management.published") : t("app_management.draft")}
                  {v.isMandatory ? ` · ${t("app_management.mandatory")}` : ""}
                </ThemedText>
              </View>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button
                size="sm"
                variant="outline"
                disabled={!!saving}
                onPress={() => editVersion(v)}
              >
                {t("common.edit")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!!saving}
                onPress={() => void handleToggleVersionPublished(v)}
              >
                {v.isPublished ? t("app_management.unpublish") : t("app_management.publish")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!!saving}
                onPress={() => handleDeleteVersion(v)}
              >
                {t("common.delete")}
              </Button>
            </View>
          </Card>
        ))
      )}
    </View>
  );

  const renderAnnouncements = () => (
    <View style={{ gap: theme.spacing.md }}>
      <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <ThemedText weight="bold">
          {announcementForm.id
            ? t("app_management.edit_announcement")
            : t("app_management.new_announcement")}
        </ThemedText>
        <TextInput
          label={t("app_management.announcement_title_label")}
          value={announcementForm.title}
          onChangeText={(v) => setAnnouncementForm((p) => ({ ...p, title: v }))}
        />
        <TextInput
          label={t("app_management.announcement_desc_label")}
          value={announcementForm.description}
          onChangeText={(v) => setAnnouncementForm((p) => ({ ...p, description: v }))}
        />
        <ThemedText variant="xs" color="mutedForeground">
          {t("app_management.announcement_type")}
        </ThemedText>
        <Chips
          options={ANNOUNCEMENT_TYPES}
          value={announcementForm.type}
          onChange={(v) => setAnnouncementForm((p) => ({ ...p, type: v }))}
          labelFor={(v) => t(`app_management.type_${v}`)}
        />
        <TextInput
          label={t("app_management.priority")}
          value={announcementForm.priority}
          onChangeText={(v) => setAnnouncementForm((p) => ({ ...p, priority: v }))}
          keyboardType="number-pad"
        />
        <TextInput
          label={t("app_management.start_date")}
          value={announcementForm.startDate}
          onChangeText={(v) => setAnnouncementForm((p) => ({ ...p, startDate: v }))}
          placeholder="YYYY-MM-DDTHH:mm"
        />
        <TextInput
          label={t("app_management.end_date")}
          value={announcementForm.endDate}
          onChangeText={(v) => setAnnouncementForm((p) => ({ ...p, endDate: v }))}
          placeholder="YYYY-MM-DDTHH:mm"
        />
        <ToggleRow
          label={t("app_management.announcement_enabled")}
          value={announcementForm.isEnabled}
          onValueChange={(v) => setAnnouncementForm((p) => ({ ...p, isEnabled: v }))}
        />
        <ToggleRow
          label={t("app_management.dismissible")}
          value={announcementForm.isDismissible}
          onValueChange={(v) => setAnnouncementForm((p) => ({ ...p, isDismissible: v }))}
        />
      </Card>

      <ThemedText variant="lg" weight="semibold">
        {t("app_management.existing_announcements")}
      </ThemedText>
      {announcements.length === 0 ? (
        <ThemedText color="mutedForeground">{t("app_management.no_announcements")}</ThemedText>
      ) : (
        announcements.map((a) => (
          <Card key={a.id} style={{ padding: theme.spacing.md, gap: 6 }}>
            <ThemedText weight="semibold">{a.title}</ThemedText>
            <ThemedText variant="sm" color="mutedForeground">
              {a.description}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {a.type} · {t("app_management.priority")} {a.priority} ·{" "}
              {a.isEnabled ? t("app_management.enabled") : t("app_management.disabled")} · rev{" "}
              {a.revision}
            </ThemedText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button size="sm" variant="outline" onPress={() => editAnnouncement(a)}>
                {t("common.edit")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!!saving}
                onPress={() => handleDeleteAnnouncement(a)}
              >
                {t("common.delete")}
              </Button>
            </View>
          </Card>
        ))
      )}
    </View>
  );

  const renderAdmins = () => (
    <View style={{ gap: theme.spacing.md }}>
      <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <ThemedText weight="bold">{t("app_management.add_admin")}</ThemedText>
        <ThemedText variant="xs" color="mutedForeground">
          {t("app_management.add_admin_hint")}
        </ThemedText>
        <TextInput
          label={t("app_management.firebase_uid")}
          value={adminForm.uid}
          onChangeText={(v) => setAdminForm((p) => ({ ...p, uid: v }))}
          autoCapitalize="none"
        />
        <TextInput
          label={t("app_management.admin_email")}
          value={adminForm.email}
          onChangeText={(v) => setAdminForm((p) => ({ ...p, email: v }))}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextInput
          label={t("app_management.admin_display_name")}
          value={adminForm.displayName}
          onChangeText={(v) => setAdminForm((p) => ({ ...p, displayName: v }))}
        />
        <ThemedText variant="xs" color="mutedForeground">
          {t("app_management.admin_role")}
        </ThemedText>
        <Chips
          options={ADMIN_ROLES}
          value={adminForm.role}
          onChange={(v) => setAdminForm((p) => ({ ...p, role: v }))}
          labelFor={(v) => t(`app_management.role_${v}`)}
        />
        <ToggleRow
          label={t("app_management.admin_active")}
          value={adminForm.isActive}
          onValueChange={(v) => setAdminForm((p) => ({ ...p, isActive: v }))}
        />
      </Card>

      <ThemedText variant="lg" weight="semibold">
        {t("app_management.existing_admins")}
      </ThemedText>
      {admins.map((admin) => {
        const canRemove = canManageAdminRecord(role, admin.role) && admin.uid !== record?.uid;
        return (
          <Card key={admin.uid} style={{ padding: theme.spacing.md, gap: 4 }}>
            <ThemedText weight="semibold">{admin.email ?? admin.uid}</ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {t(`app_management.role_${admin.role}`)} ·{" "}
              {admin.isActive
                ? t("app_management.admin_active")
                : t("app_management.admin_inactive")}{" "}
              · {admin.uid}
            </ThemedText>
            {canRemove ? (
              <View style={{ flexDirection: "row", marginTop: 4 }}>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!!saving}
                  onPress={() => handleRemoveAdmin(admin)}
                >
                  {t("app_management.remove_admin")}
                </Button>
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenHeader
        title={t("app_management.admin_title")}
        subtitle={t("app_management.admin_subtitle")}
      />
      <View
        style={{
          paddingHorizontal: theme.spacing.md,
          paddingTop: theme.spacing.sm,
          paddingBottom: theme.spacing.xs,
        }}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {allowedTabs.map((item) => {
              const active = item.key === tab;
              return (
                <TouchableOpacity
                  key={item.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setTab(item.key)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: theme.borderRadius.full,
                    backgroundColor: active ? theme.colors.primary : theme.colors.secondary,
                  }}
                >
                  <ThemedText
                    variant="sm"
                    weight="semibold"
                    style={{
                      color: active
                        ? theme.colors.primaryForeground
                        : theme.colors.secondaryForeground,
                    }}
                  >
                    {t(item.labelKey)}
                  </ThemedText>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: theme.spacing.md,
          paddingBottom: theme.spacing.xl,
          gap: theme.spacing.md,
        }}
      >
        {tab === "overview" ? renderOverview() : null}
        {tab === "settings" ? renderSettings() : null}
        {tab === "versions" ? renderVersions() : null}
        {tab === "announcements" ? renderAnnouncements() : null}
        {tab === "admins" ? renderAdmins() : null}
      </ScrollView>

      {/* Fixed bottom action bar: the tab's save action stays reachable
          while the form scrolls (overview has no save action). */}
      {tab !== "overview" ? (
        <View
          style={{
            paddingHorizontal: theme.spacing.md,
            paddingTop: theme.spacing.sm,
            paddingBottom: theme.spacing.sm,
            borderTopWidth: theme.borders.thin,
            borderTopColor: theme.colors.border,
            backgroundColor: theme.colors.background,
          }}
        >
          {tab === "settings" ? (
            <Button
              isFullWidth
              loading={saving === "settings"}
              disabled={!can("manage_settings") || !!saving}
              onPress={() => void handleSaveSettings()}
            >
              {t("app_management.save_settings")}
            </Button>
          ) : null}
          {tab === "versions" ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                style={{ flex: 1 }}
                loading={saving === "version"}
                disabled={!!saving}
                onPress={handleSaveVersion}
              >
                {t("app_management.save_version")}
              </Button>
              {versionForm.id ? (
                <Button variant="outline" disabled={!!saving} onPress={resetVersionForm}>
                  {t("common.cancel")}
                </Button>
              ) : null}
            </View>
          ) : null}
          {tab === "announcements" ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                style={{ flex: 1 }}
                loading={saving === "announcement"}
                disabled={!!saving}
                onPress={handleSaveAnnouncement}
              >
                {t("app_management.save_announcement")}
              </Button>
              {announcementForm.id ? (
                <Button variant="outline" disabled={!!saving} onPress={resetAnnouncementForm}>
                  {t("common.cancel")}
                </Button>
              ) : null}
            </View>
          ) : null}
          {tab === "admins" ? (
            <Button
              isFullWidth
              loading={saving === "admin-save"}
              disabled={!!saving}
              onPress={handleSaveAdmin}
            >
              {t("app_management.save_admin")}
            </Button>
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
