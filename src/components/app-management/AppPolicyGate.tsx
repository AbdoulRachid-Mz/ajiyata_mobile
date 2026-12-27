import { useAppConfig } from "@/contexts/app-config-context";
import { formatDate } from "@/lib/formatters/date";
import { useAdmin } from "@/contexts/admin-context";
import { useTheme } from "@/contexts/theme-context";
import Button from "@/components/ui/button";
import ThemedModal from "@/components/ui/modal";
import ThemedText from "@/components/ui/text";
import { Ionicons } from "@expo/vector-icons";
import { ReactNode, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

function updateUrl(decision: ReturnType<typeof useAppConfig>["updateDecision"]): string | null {
  const latest = decision.latest;
  if (!latest) return null;
  if (decision.action === "store") return latest.storeUrl ?? null;
  if (decision.action === "download" || decision.action === "web")
    return latest.downloadUrl ?? null;
  return null;
}

const TYPE_TINT: Record<string, string> = {
  info: "#0284C7",
  important: "#D97706",
  maintenance: "#DC2626",
  feature: "#16A34A",
  security: "#7C3AED",
  update: "#2563EB",
};

export function AppPolicyGate({ children }: { children: ReactNode }) {
  const {
    policy,
    updateDecision,
    settings,
    visibleAnnouncements,
    dismissAnnouncement,
    refresh,
    refreshing,
    loading,
    installed,
  } = useAppConfig();
  const { theme } = useTheme();
  const { t } = useTranslation();
  const { isAdmin } = useAdmin();
  const insets = useSafeAreaInsets();
  const [postponedVersion, setPostponedVersion] = useState<string | null>(null);
  const [stateDialogOpen, setStateDialogOpen] = useState(false);
  // Authorized admins always keep access to the app, even in maintenance
  // mode or under a forced update. The discreet floating state button
  // (rendered only in that bypass situation) reminds them of the app state.
  const adminBypass = isAdmin;

  const url = useMemo(() => updateUrl(updateDecision), [updateDecision]);
  const latestVersionKey = `${updateDecision.latest?.id ?? ""}:${updateDecision.latest?.version ?? ""}`;
  const isUpdateBlocking =
    updateDecision.status === "mandatory" || updateDecision.status === "unsupported";

  const handleOpenUpdate = async () => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      // platform may refuse/unsupported URL; user can retry
    }
  };

  if (policy.blocksApp && !adminBypass) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            padding: theme.spacing.lg,
            paddingTop: insets.top + theme.spacing.lg,
            paddingBottom: insets.bottom + theme.spacing.lg,
          }}
        >
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 36,
              backgroundColor: theme.colors.accent,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: theme.spacing.md,
            }}
          >
            <Ionicons name="construct-outline" size={34} color={theme.colors.primary} />
          </View>
          <ThemedText variant="xl" weight="bold" style={{ textAlign: "center" }}>
            {policy.title || t("app_management.maintenance_title")}
          </ThemedText>
          <ThemedText
            variant="base"
            color="mutedForeground"
            style={{ textAlign: "center", marginTop: theme.spacing.sm }}
          >
            {policy.description || t("app_management.maintenance_default_desc")}
          </ThemedText>
          {policy.estimatedEndAt ? (
            <ThemedText
              variant="sm"
              color="mutedForeground"
              style={{ textAlign: "center", marginTop: theme.spacing.sm }}
            >
              {t("app_management.maintenance_estimated_end")} :{" "}
              {formatDate(policy.estimatedEndAt, "dateTime")}
            </ThemedText>
          ) : null}
          <View style={{ marginTop: theme.spacing.lg, width: "100%", maxWidth: 320 }}>
            <Button
              variant="outline"
              isFullWidth
              loading={refreshing}
              onPress={() => void refresh({ force: true })}
            >
              {t("app_management.retry")}
            </Button>
          </View>
        </ScrollView>
      </View>
    );
  }

  if (isUpdateBlocking && !adminBypass) {
    const latest = updateDecision.latest;
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            padding: theme.spacing.lg,
            paddingTop: insets.top + theme.spacing.lg,
            paddingBottom: insets.bottom + theme.spacing.lg,
          }}
        >
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 36,
              backgroundColor: theme.colors.accent,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: theme.spacing.md,
            }}
          >
            <Ionicons name="arrow-up-circle-outline" size={36} color={theme.colors.primary} />
          </View>
          <ThemedText variant="xl" weight="bold" style={{ textAlign: "center" }}>
            {updateDecision.status === "unsupported"
              ? t("app_management.update_unsupported")
              : t("app_management.update_title")}
          </ThemedText>
          <ThemedText
            variant="base"
            color="mutedForeground"
            style={{ textAlign: "center", marginTop: theme.spacing.sm }}
          >
            {updateDecision.message || t("app_management.update_message")}
          </ThemedText>
          <View
            style={{
              marginTop: theme.spacing.md,
              width: "100%",
              maxWidth: 340,
              backgroundColor: theme.colors.card,
              borderRadius: theme.borderRadius.lg,
              borderWidth: theme.borders.thin,
              borderColor: theme.colors.border,
              padding: theme.spacing.md,
              gap: 6,
            }}
          >
            <ThemedText variant="sm" color="mutedForeground">
              {t("app_management.update_current")} : {installed.version}
              {installed.buildNumber != null ? ` (${installed.buildNumber})` : ""}
            </ThemedText>
            {latest ? (
              <ThemedText variant="sm" color="mutedForeground">
                {t("app_management.update_latest")} : {latest.version}
                {latest.buildNumber != null ? ` (${latest.buildNumber})` : ""}
              </ThemedText>
            ) : null}
            {updateDecision.minimumSupportedVersion ? (
              <ThemedText variant="sm" color="mutedForeground">
                {t("app_management.minimum_version")} : {updateDecision.minimumSupportedVersion}
              </ThemedText>
            ) : null}
          </View>
          <View style={{ marginTop: theme.spacing.lg, width: "100%", maxWidth: 320, gap: 10 }}>
            {url ? (
              <Button variant="default" isFullWidth onPress={() => void handleOpenUpdate()}>
                {t("app_management.update_now")}
              </Button>
            ) : (
              <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
                {t("app_management.update_unavailable")}
              </ThemedText>
            )}
            <Button
              variant="outline"
              isFullWidth
              loading={refreshing}
              onPress={() => void refresh({ force: true })}
            >
              {t("app_management.retry")}
            </Button>
          </View>
        </ScrollView>
      </View>
    );
  }

  const showOptionalUpdate =
    updateDecision.status === "optional" && !loading && postponedVersion !== latestVersionKey;
  const showMaintenanceBanner = policy.active && (!policy.blocksApp || adminBypass);
  const showAdminStateButton = adminBypass && (settings.maintenanceEnabled || isUpdateBlocking);
  const stateButtonLabel = settings.maintenanceEnabled
    ? policy.title || t("app_management.maintenance_title")
    : updateDecision.status === "unsupported"
      ? t("app_management.update_unsupported")
      : t("app_management.update_title");
  const topAnnouncement =
    settings.announcementEnabled && settings.announcementTitle
      ? {
          id: "global-announcement",
          title: settings.announcementTitle,
          description: settings.announcementDescription ?? settings.globalAnnouncement ?? "",
          type: settings.announcementType ?? "info",
          isDismissible: false,
        }
      : visibleAnnouncements[0]
        ? {
            id: visibleAnnouncements[0].id,
            title: visibleAnnouncements[0].title,
            description: visibleAnnouncements[0].description,
            type: visibleAnnouncements[0].type,
            isDismissible: visibleAnnouncements[0].isDismissible,
          }
        : null;

  const hasOverlay = !!topAnnouncement || showMaintenanceBanner || showOptionalUpdate;

  return (
    <View style={{ flex: 1 }}>
      {children}
      {hasOverlay ? (
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: theme.spacing.md,
            right: theme.spacing.md,
            top: insets.top + 6,
            gap: 8,
            zIndex: 1000,
            elevation: 12,
          }}
        >
          {showMaintenanceBanner ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: theme.colors.card,
                borderRadius: theme.borderRadius.md,
                borderWidth: theme.borders.thin,
                borderColor: theme.financialColors.warning,
                padding: 10,
                ...theme.shadows.sm,
              }}
            >
              <Ionicons name="construct-outline" size={18} color={theme.financialColors.warning} />
              <View style={{ flex: 1 }}>
                <ThemedText variant="sm" weight="semibold">
                  {policy.title ||
                    (policy.mode === "sync"
                      ? t("app_management.maintenance_sync_title")
                      : t("app_management.maintenance_title"))}
                </ThemedText>
                <ThemedText variant="xs" color="mutedForeground" numberOfLines={2}>
                  {policy.description ||
                    (policy.mode === "sync"
                      ? t("app_management.maintenance_sync_desc")
                      : t("app_management.maintenance_features_desc"))}
                </ThemedText>
              </View>
            </View>
          ) : null}

          {showOptionalUpdate ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: theme.colors.card,
                borderRadius: theme.borderRadius.md,
                borderWidth: theme.borders.thin,
                borderColor: theme.colors.primary,
                padding: 10,
                ...theme.shadows.sm,
              }}
            >
              <Ionicons name="cloud-download-outline" size={18} color={theme.colors.primary} />
              <View style={{ flex: 1 }}>
                <ThemedText variant="sm" weight="semibold">
                  {t("app_management.update_optional_title")}
                </ThemedText>
                <ThemedText variant="xs" color="mutedForeground">
                  {t("app_management.update_latest")} : {updateDecision.latest?.version}
                </ThemedText>
              </View>
              {url ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => void handleOpenUpdate()}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: theme.borderRadius.md,
                    backgroundColor: theme.colors.primary,
                  }}
                >
                  <ThemedText variant="xs" weight="bold" color="primaryForeground">
                    {t("app_management.update_now")}
                  </ThemedText>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setPostponedVersion(latestVersionKey)}
                hitSlop={8}
                style={{ padding: 4 }}
              >
                <ThemedText variant="xs" color="mutedForeground">
                  {t("app_management.update_later")}
                </ThemedText>
              </TouchableOpacity>
            </View>
          ) : null}

          {topAnnouncement ? (
            <View
              style={{
                backgroundColor: theme.colors.card,
                borderRadius: theme.borderRadius.md,
                borderWidth: theme.borders.thin,
                borderColor: TYPE_TINT[topAnnouncement.type] ?? theme.colors.primary,
                padding: 10,
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 8,
                ...theme.shadows.md,
              }}
            >
              <Ionicons
                name={
                  topAnnouncement.type === "security"
                    ? "shield-checkmark-outline"
                    : topAnnouncement.type === "maintenance"
                      ? "construct-outline"
                      : topAnnouncement.type === "update"
                        ? "arrow-up-circle-outline"
                        : "megaphone-outline"
                }
                size={18}
                color={TYPE_TINT[topAnnouncement.type] ?? theme.colors.primary}
              />
              <View style={{ flex: 1 }}>
                <ThemedText variant="sm" weight="bold">
                  {topAnnouncement.title}
                </ThemedText>
                <ThemedText variant="xs" color="mutedForeground">
                  {topAnnouncement.description}
                </ThemedText>
              </View>
              {topAnnouncement.isDismissible && topAnnouncement.id !== "global-announcement" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("app_management.announcement_dismiss")}
                  onPress={() => {
                    const target = visibleAnnouncements.find((a) => a.id === topAnnouncement.id);
                    if (target) void dismissAnnouncement(target);
                  }}
                  hitSlop={10}
                  style={{ padding: 2 }}
                >
                  <Ionicons name="close" size={18} color={theme.colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Admin state indicator: nearly-transparent floating button shown
          while an authorized admin bypasses maintenance / forced update.
          Tapping it opens a dialog describing the current app state. */}
      {showAdminStateButton ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={stateButtonLabel}
          onPress={() => setStateDialogOpen(true)}
          style={{
            position: "absolute",
            right: theme.spacing.md,
            bottom: insets.bottom + 84,
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.primary,
            opacity: 0.65,
            zIndex: 1001,
            ...theme.shadows.sm,
          }}
        >
          <Ionicons
            name={settings.maintenanceEnabled ? "construct-outline" : "arrow-up-circle-outline"}
            size={20}
            color={theme.colors.primaryForeground}
          />
        </TouchableOpacity>
      ) : null}

      <ThemedModal
        visible={showAdminStateButton && stateDialogOpen}
        onClose={() => setStateDialogOpen(false)}
        dismissOnOverlayPress
      >
        <View style={{ padding: theme.spacing.lg, gap: theme.spacing.sm }}>
          <ThemedText variant="lg" weight="bold">
            {stateButtonLabel}
          </ThemedText>
          {settings.maintenanceEnabled ? (
            <>
              <ThemedText variant="sm" color="mutedForeground">
                {policy.description || t("app_management.maintenance_default_desc")}
              </ThemedText>
              <ThemedText variant="sm" color="mutedForeground">
                {t("app_management.maintenance_mode")} : {policy.mode}
              </ThemedText>
              {policy.estimatedEndAt ? (
                <ThemedText variant="sm" color="mutedForeground">
                  {t("app_management.maintenance_estimated_end")} :{" "}
                  {formatDate(policy.estimatedEndAt, "dateTime")}
                </ThemedText>
              ) : null}
            </>
          ) : null}
          {isUpdateBlocking ? (
            <>
              <ThemedText variant="sm" color="mutedForeground">
                {updateDecision.message || t("app_management.update_message")}
              </ThemedText>
              <ThemedText variant="sm" color="mutedForeground">
                {t("app_management.update_current")} : {installed.version}
                {installed.buildNumber != null ? ` (${installed.buildNumber})` : ""}
              </ThemedText>
              {updateDecision.latest ? (
                <ThemedText variant="sm" color="mutedForeground">
                  {t("app_management.update_latest")} : {updateDecision.latest.version}
                  {updateDecision.latest.buildNumber != null
                    ? ` (${updateDecision.latest.buildNumber})`
                    : ""}
                </ThemedText>
              ) : null}
              {updateDecision.minimumSupportedVersion ? (
                <ThemedText variant="sm" color="mutedForeground">
                  {t("app_management.minimum_version")} : {updateDecision.minimumSupportedVersion}
                </ThemedText>
              ) : null}
            </>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: theme.spacing.sm }}>
            {isUpdateBlocking && url ? (
              <Button style={{ flex: 1 }} onPress={() => void handleOpenUpdate()}>
                {t("app_management.update_now")}
              </Button>
            ) : null}
            <Button variant="outline" style={{ flex: 1 }} onPress={() => setStateDialogOpen(false)}>
              {t("common.close")}
            </Button>
          </View>
        </View>
      </ThemedModal>
    </View>
  );
}
