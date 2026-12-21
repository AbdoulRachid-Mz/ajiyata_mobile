import React, { useEffect } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import { useSyncAll, useSyncStatus } from "@/hooks/use-sync";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { useTranslation } from "react-i18next";

export const SyncStatusIndicator = () => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { isConnected } = useNetworkStatus();
  const syncAll = useSyncAll();
  const { data: syncStatus, refetch } = useSyncStatus();

  // Rafraîchir le statut au chargement
  useEffect(() => {
    refetch();
  }, []);

  const isSyncing = syncAll.isPending;
  const hasPending = (syncStatus?.pending || 0) > 0;

  const handlePress = () => {
    if (!isConnected) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    syncAll.mutate();
  };

  if (!isConnected) {
    return (
      <Card
        style={{
          paddingHorizontal: 12,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: theme.colors.destructive + "10",
          borderColor: theme.colors.destructive,
          borderWidth: 1,
        }}
      >
        <Ionicons name="cloud-offline" size={16} color={theme.colors.destructive} accessible={false} />
        <ThemedText variant="xs" style={{ marginLeft: 6, color: theme.colors.destructive }}>
          {t("sync.offline")}
        </ThemedText>
      </Card>
    );
  }

  const statusLabel = isSyncing
    ? t("sync.syncing")
    : hasPending
      ? `${syncStatus?.pending ?? 0} ${t("sync.pending")}`
      : t("sync.synced");

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.7}
      disabled={isSyncing}
      accessibilityRole="button"
      accessibilityLabel={statusLabel}
      accessibilityState={{ busy: isSyncing, disabled: isSyncing }}
      hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center" }}
    >
      <Card
        style={{
          paddingHorizontal: 12,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: hasPending ? theme.financialColors.budget + "10" : "transparent",
          borderColor: hasPending ? theme.financialColors.budget : "transparent",
          borderWidth: hasPending ? 1 : 0,
        }}
      >
        {isSyncing ? (
          <>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <ThemedText variant="xs" style={{ marginLeft: 6 }}>
              {t("sync.syncing")}
            </ThemedText>
          </>
        ) : hasPending ? (
          <>
            <Ionicons
              name="cloud-outline"
              size={16}
              color={theme.financialColors.budget}
              accessible={false}
            />
            <ThemedText variant="xs" style={{ marginLeft: 6, color: theme.financialColors.budget }}>
              {syncStatus?.pending ?? 0} {t("sync.pending")}
            </ThemedText>
          </>
        ) : (
          <>
            <Ionicons
              name="cloud-done"
              size={16}
              color={theme.financialColors.saving}
              accessible={false}
            />
            <ThemedText variant="xs" style={{ marginLeft: 6 }}>
              {t("sync.synced")}
            </ThemedText>
          </>
        )}
      </Card>
    </TouchableOpacity>
  );
};
