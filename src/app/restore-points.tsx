import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import SafeAreaView from "@/components/ui/safe-area-view";
import ScrollView from "@/components/ui/scroll-view";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenGuide } from "@/components/ui/screen-guide";
import ThemedText from "@/components/ui/text";
import Switch from "@/components/ui/switch";
import { useAuth } from "@/contexts/auth-context";
import { useTheme } from "@/contexts/theme-context";
import { Storage } from "@/lib/storage";
import { useAppStore } from "@/stores/app-store";
import { useAutoRestore } from "@/hooks/use-auto-restore";
import type { AutoRestoreFrequency } from "@/features/restore-points/auto-restore-policy";
import type { RestoreSummary } from "@/features/restore-points/restore-core";
import {
  createCloudRestorePoint,
  createLocalRestorePoint,
  deleteRestorePoint,
  detectRecoveryCandidates,
  downloadAndRegisterCloudRestorePoint,
  exportRestorePoint,
  importRecoveryCandidate,
  importRestorePointFromFile,
  listCloudRestorePoints,
  listRestorePoints,
  restoreFromRestorePoint,
  validateRestorePointIntegrity,
  type RecoveryCandidate,
  type RestorePointRecord,
} from "@/features/restore-points/restore.service";

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function formatBytes(value: number | null | undefined): string {
  const size = Number(value) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export default function RestorePointsScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { user, isAuthenticated, isLocal } = useAuth();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);

  const [points, setPoints] = useState<RestorePointRecord[]>([]);
  const [recovery, setRecovery] = useState<RecoveryCandidate[]>([]);
  const [cloudPoints, setCloudPoints] = useState<Array<Record<string, any> & { id: string }>>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [scopeCurrentAccount, setScopeCurrentAccount] = useState(false);
  const {
    config: autoConfig,
    loading: autoLoading,
    running: autoRunning,
    setEnabled: setAutoEnabled,
    setFrequency: setAutoFrequency,
    runIfDue: runAutoIfDue,
  } = useAutoRestore();

  const firebaseUid =
    isAuthenticated && !isLocal && user?.uid && user.uid !== "local" ? user.uid : null;
  const userId = currentUser?.id ?? null;
  const scopeIds = useMemo(
    () => (scopeCurrentAccount && currentAccount?.id ? [currentAccount.id] : null),
    [scopeCurrentAccount, currentAccount?.id]
  );

  const refreshAll = useCallback(async () => {
    try {
      const [localPoints, candidates] = await Promise.all([
        listRestorePoints(),
        detectRecoveryCandidates(),
      ]);
      setPoints(localPoints);
      setRecovery(candidates);
      if (firebaseUid) {
        const cloud = await listCloudRestorePoints(firebaseUid);
        setCloudPoints(cloud);
      } else {
        setCloudPoints([]);
      }
    } catch (error) {
      console.warn("Failed to load restore points", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [firebaseUid]);

  useEffect(() => {
    Storage.getCurrentDeviceId()
      .then((id) => setDeviceId(id))
      .catch(() => setDeviceId("unknown-device"));
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const runBusy = async (key: string, fn: () => Promise<void>) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      Alert.alert(t("common.error"), message || t("restore_points.operation_failed"));
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateLocal = () =>
    runBusy("create-local", async () => {
      const created = await createLocalRestorePoint({
        userId,
        firebaseUid,
        deviceId,
        accountIds: scopeIds,
      });
      await refreshAll();
      Alert.alert(
        t("common.success"),
        t("restore_points.created_message", { count: created.manifest.totalRecords })
      );
    });

  const handleCreateCloud = () => {
    if (!firebaseUid) {
      Alert.alert(
        t("restore_points.cloud_required_title"),
        t("restore_points.cloud_required_desc")
      );
      return;
    }
    void runBusy("create-cloud", async () => {
      const created = await createCloudRestorePoint({
        firebaseUid,
        userId,
        deviceId,
        accountIds: scopeIds,
      });
      await refreshAll();
      Alert.alert(
        t("common.success"),
        t("restore_points.cloud_created_message", {
          chunks: created.chunkCount,
          count: created.manifest.totalRecords,
        })
      );
    });
  };

  const handleImportFile = () =>
    runBusy("import-file", async () => {
      const imported = await importRestorePointFromFile({
        userId,
        firebaseUid,
        deviceId,
      });
      if (!imported) return;
      await refreshAll();
      Alert.alert(
        t("restore_points.imported_title"),
        t("restore_points.imported_message", {
          date: formatDate(imported.preview.createdAt),
          records: imported.preview.totalRecords,
        })
      );
    });

  const confirmRestore = (record: RestorePointRecord) => {
    Alert.alert(t("restore_points.restore_title"), t("restore_points.restore_choose_mode"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("restore_points.mode_merge"),
        onPress: () => void executeRestore(record, "merge"),
      },
      {
        text: t("restore_points.mode_replace"),
        style: "destructive",
        onPress: () => {
          Alert.alert(
            t("restore_points.replace_confirm_title"),
            t("restore_points.replace_confirm_desc"),
            [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("restore_points.mode_replace"),
                style: "destructive",
                onPress: () => void executeRestore(record, "replace"),
              },
            ]
          );
        },
      },
    ]);
  };

  const executeRestore = (record: RestorePointRecord, mode: "replace" | "merge") =>
    runBusy(`restore-${record.id}`, async () => {
      const result = await restoreFromRestorePoint({
        id: record.id,
        mode,
        userId,
        firebaseUid,
        deviceId,
      });
      await refreshAll();
      const summary = result.summary;
      Alert.alert(
        t("restore_points.restore_done_title"),
        t("restore_points.restore_done_message", {
          inserted: summary.inserted,
          updated: summary.updated,
          skipped: summary.skipped,
          deleted: summary.deleted,
          conflicts: summary.conflicts,
        }) + (result.safetyRestorePoint ? `\n${t("restore_points.safety_created")}` : "")
      );
    });

  const handleValidate = (record: RestorePointRecord) =>
    runBusy(`validate-${record.id}`, async () => {
      const result = await validateRestorePointIntegrity(record.id);
      await refreshAll();
      Alert.alert(
        result.valid ? t("restore_points.valid_title") : t("restore_points.invalid_title"),
        result.valid ? t("restore_points.valid_message") : result.errors.join("\n")
      );
    });

  const handleExport = (record: RestorePointRecord) =>
    runBusy(`export-${record.id}`, async () => {
      const result = await exportRestorePoint(record.id);
      if (!result.shared) {
        Alert.alert(t("restore_points.exported_title"), result.uri);
      }
    });

  const handleDelete = (record: RestorePointRecord) => {
    Alert.alert(t("restore_points.delete_title"), t("restore_points.delete_confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          void runBusy(`delete-${record.id}`, async () => {
            await deleteRestorePoint(record.id);
            await refreshAll();
          }),
      },
    ]);
  };

  const handleCloudDownload = (cloudId: string, _name: string) => {
    if (!firebaseUid) return;
    void runBusy(`cloud-download-${cloudId}`, async () => {
      const imported = await downloadAndRegisterCloudRestorePoint(firebaseUid, cloudId, {
        userId,
        deviceId,
      });
      await refreshAll();
      Alert.alert(
        t("restore_points.cloud_downloaded_title"),
        t("restore_points.imported_message", {
          date: formatDate(imported.preview.createdAt),
          records: imported.preview.totalRecords,
        })
      );
    });
  };

  const handleRecoveryImport = (candidate: RecoveryCandidate) =>
    runBusy(`recovery-${candidate.uri}`, async () => {
      const imported = await importRecoveryCandidate(candidate, {
        userId,
        firebaseUid,
        deviceId,
      });
      await refreshAll();
      if (!imported) {
        Alert.alert(
          t("restore_points.recovery_unavailable_title"),
          t("restore_points.recovery_unavailable_desc")
        );
        return;
      }
      Alert.alert(
        t("restore_points.imported_title"),
        t("restore_points.imported_message", {
          date: formatDate(imported.preview.createdAt),
          records: imported.preview.totalRecords,
        })
      );
    });

  const statusColor = (status: RestorePointRecord["status"]) => {
    if (status === "ready") return theme.financialColors.success;
    if (status === "failed" || status === "corrupted") return theme.colors.destructive;
    return theme.financialColors.warning;
  };

  const renderPoint = (record: RestorePointRecord) => {
    const isBusy = busyKey === `restore-${record.id}` || busyKey === `validate-${record.id}`;
    return (
      <Card key={record.id} style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: theme.spacing.sm }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor:
                record.type === "local" ? theme.colors.accent : `${theme.financialColors.info}20`,
            }}
          >
            <Ionicons
              name={record.type === "local" ? "archive-outline" : "cloud-outline"}
              size={20}
              color={record.type === "local" ? theme.colors.primary : theme.financialColors.info}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ThemedText weight="semibold" numberOfLines={2}>
              {record.name}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {formatDate(record.createdAt)} · v{record.appVersion} · {record.type}
            </ThemedText>
          </View>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: theme.borderRadius.full,
              backgroundColor: `${statusColor(record.status)}18`,
            }}
          >
            <ThemedText
              variant="xs"
              weight="semibold"
              style={{ color: statusColor(record.status) }}
            >
              {t(`restore_points.status_${record.status}`)}
            </ThemedText>
          </View>
        </View>

        <ThemedText variant="xs" color="mutedForeground">
          {t("restore_points.summary_meta", {
            records: record.totalRecords,
            accounts: (record.accountsIncluded ?? []).length,
            size: formatBytes(record.totalSize),
          })}
        </ThemedText>
        {record.syncState === "pending_changes" ? (
          <ThemedText variant="xs" style={{ color: theme.financialColors.warning }}>
            {t("restore_points.pending_warning")}
          </ThemedText>
        ) : null}
        {record.validationError ? (
          <ThemedText variant="xs" color="destructive" numberOfLines={2}>
            {record.validationError}
          </ThemedText>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button
            size="sm"
            disabled={!!busyKey || record.status === "restoring"}
            loading={busyKey === `restore-${record.id}`}
            onPress={() => confirmRestore(record)}
          >
            {t("restore_points.restore")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!!busyKey}
            onPress={() => void handleValidate(record)}
          >
            {t("restore_points.validate")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!!busyKey || record.type === "cloud"}
            onPress={() => void handleExport(record)}
          >
            {t("restore_points.export")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!!busyKey || isBusy}
            onPress={() => handleDelete(record)}
          >
            {t("restore_points.delete")}
          </Button>
        </View>
      </Card>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="restore_points" />
      <ScreenHeader
        title={t("restore_points.title")}
        subtitle={t("restore_points.subtitle")}
        rightAction={
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("restore_points.refresh")}
            onPress={() => {
              setRefreshing(true);
              void refreshAll();
            }}
            hitSlop={8}
            style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="refresh-outline" size={22} color={theme.colors.foreground} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        style={{ flex: 1 }}
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void refreshAll();
        }}
        contentContainerStyle={{
          padding: theme.spacing.md,
          paddingBottom: 120,
          gap: theme.spacing.lg,
        }}
      >
        <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
          <ThemedText weight="bold">{t("restore_points.create_section")}</ThemedText>
          <ThemedText variant="sm" color="mutedForeground">
            {t("restore_points.create_hint")}
          </ThemedText>
          {currentAccount ? (
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: scopeCurrentAccount }}
              onPress={() => setScopeCurrentAccount((v) => !v)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingVertical: 6,
              }}
            >
              <Ionicons
                name={scopeCurrentAccount ? "checkbox" : "square-outline"}
                size={20}
                color={scopeCurrentAccount ? theme.colors.primary : theme.colors.mutedForeground}
              />
              <ThemedText variant="sm">
                {t("restore_points.scope_current_account", { account: currentAccount.name })}
              </ThemedText>
            </TouchableOpacity>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button
              size="sm"
              loading={busyKey === "create-local"}
              disabled={!!busyKey}
              onPress={() => void handleCreateLocal()}
            >
              {t("restore_points.create_local")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={busyKey === "create-cloud"}
              disabled={!!busyKey}
              onPress={handleCreateCloud}
            >
              {t("restore_points.create_cloud")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={busyKey === "import-file"}
              disabled={!!busyKey}
              onPress={() => void handleImportFile()}
            >
              {t("restore_points.import_file")}
            </Button>
          </View>
          {!firebaseUid ? (
            <ThemedText variant="xs" color="mutedForeground">
              {t("restore_points.cloud_signin_hint")}
            </ThemedText>
          ) : null}
        </Card>

        <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: theme.spacing.sm,
            }}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <ThemedText weight="bold">{t("restore_points.auto_title")}</ThemedText>
              <ThemedText variant="sm" color="mutedForeground">
                {t("restore_points.auto_hint")}
              </ThemedText>
            </View>
            <Switch
              value={autoConfig.enabled}
              disabled={autoLoading || autoRunning}
              onValueChange={(value) => void setAutoEnabled(value)}
              accessibilityLabel={t("restore_points.auto_title")}
            />
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(
              [
                ["every_2_days", t("restore_points.auto_every_2_days")],
                ["weekly", t("restore_points.auto_weekly")],
                ["monthly", t("restore_points.auto_monthly")],
              ] as const
            ).map(([value, label]) => {
              const selected = autoConfig.frequency === value;
              return (
                <TouchableOpacity
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{
                    selected,
                    disabled: !autoConfig.enabled || autoLoading || autoRunning,
                  }}
                  onPress={() => void setAutoFrequency(value as AutoRestoreFrequency)}
                  disabled={!autoConfig.enabled || autoLoading || autoRunning}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: theme.borderRadius.full,
                    borderWidth: 1,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                    backgroundColor: selected ? theme.colors.accent : theme.colors.card,
                    opacity: !autoConfig.enabled ? 0.6 : 1,
                  }}
                >
                  <ThemedText variant="xs" weight={selected ? "semibold" : "normal"}>
                    {label}
                  </ThemedText>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={{ gap: 2 }}>
            <ThemedText variant="xs" color="mutedForeground">
              {t("restore_points.auto_last_success")}: {formatDate(autoConfig.lastSuccessAt)}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {t("restore_points.auto_next_due")}:{" "}
              {autoConfig.enabled
                ? formatDate(autoConfig.nextDueAt)
                : t("restore_points.auto_disabled")}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {t("restore_points.auto_last_status")}:{" "}
              {t(`restore_points.auto_status_${autoConfig.lastStatus}`)}
              {autoConfig.lastStatus === "failed" && autoConfig.lastError
                ? ` (${autoConfig.lastError})`
                : ""}
            </ThemedText>
          </View>

          <ThemedText variant="xs" color="mutedForeground">
            {t("restore_points.auto_background_note")}
          </ThemedText>

          {autoConfig.enabled ? (
            <Button
              size="sm"
              variant="outline"
              disabled={autoRunning || autoLoading}
              loading={autoRunning}
              onPress={() => void runAutoIfDue()}
            >
              {t("restore_points.auto_run_now")}
            </Button>
          ) : null}
        </Card>

        {recovery.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <ThemedText variant="lg" weight="semibold">
              {t("restore_points.recovery_section")}
            </ThemedText>
            <ThemedText variant="sm" color="mutedForeground">
              {t("restore_points.recovery_hint")}
            </ThemedText>
            {recovery.map((candidate) => (
              <Card
                key={`${candidate.kind}-${candidate.uri}`}
                style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Ionicons
                    name="warning-outline"
                    size={18}
                    color={theme.financialColors.warning}
                  />
                  <View style={{ flex: 1 }}>
                    <ThemedText weight="semibold" numberOfLines={1}>
                      {candidate.name}
                    </ThemedText>
                    <ThemedText variant="xs" color="mutedForeground">
                      {t(`restore_points.recovery_kind_${candidate.kind}`)}
                      {candidate.size != null ? ` · ${formatBytes(candidate.size)}` : ""}
                    </ThemedText>
                  </View>
                </View>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busyKey}
                  loading={busyKey === `recovery-${candidate.uri}`}
                  onPress={() => void handleRecoveryImport(candidate)}
                >
                  {t("restore_points.recovery_inspect")}
                </Button>
              </Card>
            ))}
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.sm }}>
          <ThemedText variant="lg" weight="semibold">
            {t("restore_points.local_section")}
          </ThemedText>
          {loading ? (
            <View style={{ paddingVertical: theme.spacing.lg, alignItems: "center" }}>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          ) : points.length === 0 ? (
            <Card style={{ padding: theme.spacing.lg, alignItems: "center", gap: 6 }}>
              <Ionicons name="archive-outline" size={28} color={theme.colors.mutedForeground} />
              <ThemedText color="mutedForeground">{t("restore_points.empty_local")}</ThemedText>
            </Card>
          ) : (
            points.map(renderPoint)
          )}
        </View>

        {firebaseUid ? (
          <View style={{ gap: theme.spacing.sm }}>
            <ThemedText variant="lg" weight="semibold">
              {t("restore_points.cloud_section")}
            </ThemedText>
            {cloudPoints.length === 0 ? (
              <Card style={{ padding: theme.spacing.lg, alignItems: "center", gap: 6 }}>
                <Ionicons name="cloud-outline" size={28} color={theme.colors.mutedForeground} />
                <ThemedText color="mutedForeground">{t("restore_points.empty_cloud")}</ThemedText>
              </Card>
            ) : (
              cloudPoints.map((cloud) => (
                <Card key={cloud.id} style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Ionicons
                      name="cloud-done-outline"
                      size={20}
                      color={theme.financialColors.info}
                    />
                    <View style={{ flex: 1 }}>
                      <ThemedText weight="semibold" numberOfLines={1}>
                        {cloud.name || cloud.id}
                      </ThemedText>
                      <ThemedText variant="xs" color="mutedForeground">
                        {formatDate(
                          cloud.createdAt?.toDate ? cloud.createdAt.toDate() : cloud.createdAt
                        )}{" "}
                        · {cloud.totalRecords ?? 0} · {cloud.status}
                      </ThemedText>
                    </View>
                  </View>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busyKey || cloud.status !== "ready"}
                    loading={busyKey === `cloud-download-${cloud.id}`}
                    onPress={() => handleCloudDownload(cloud.id, cloud.name)}
                  >
                    {t("restore_points.download_cloud")}
                  </Button>
                </Card>
              ))
            )}
          </View>
        ) : null}

        <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
          {t("restore_points.security_note")}
        </ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

// Keep RestoreSummary type referenced for future detailed summary UI.
export type { RestoreSummary };
