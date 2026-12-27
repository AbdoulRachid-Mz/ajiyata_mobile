import React from "react";
import { ActivityIndicator, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import ThemedText from "@/components/ui/text";
import { useSync } from "@/contexts/sync-context";
import { useTheme } from "@/contexts/theme-context";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { auth } from "@/configs/firebase/config";

/** Pill showing whether local changes have reached the cloud; tap to sync now. */
export const SyncStatusIndicator = () => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { isConnected } = useNetworkStatus();
  const { isSyncing, pendingCount, failedCount, syncEnabled, syncNow } = useSync();

  const { muted, budget, destructive, saving } = {
    muted: theme.colors.mutedForeground,
    budget: theme.financialColors.budget,
    destructive: theme.colors.destructive,
    saving: theme.financialColors.saving,
  };

  const state: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string } =
    !auth.currentUser
      ? { icon: "phone-portrait-outline", color: muted, label: t("sync.local_only") }
      : !syncEnabled
        ? { icon: "pause-circle-outline", color: muted, label: t("sync.disabled") }
        : !isConnected
          ? {
              icon: "cloud-offline-outline",
              color: muted,
              label:
                pendingCount > 0 ? `${t("sync.offline")} · ${pendingCount}` : t("sync.offline"),
            }
          : isSyncing
            ? { icon: "sync", color: theme.colors.primary, label: t("sync.syncing").trim() }
            : failedCount > 0
              ? {
                  icon: "alert-circle-outline",
                  color: destructive,
                  label: `${failedCount} · ${t("sync.failed")}`,
                }
              : pendingCount > 0
                ? {
                    icon: "cloud-upload-outline",
                    color: budget,
                    label: `${pendingCount} · ${t("sync.pending")}`,
                  }
                : { icon: "cloud-done-outline", color: saving, label: t("sync.synced") };

  const canSync = !!auth.currentUser && syncEnabled && !!isConnected && !isSyncing;

  return (
    <Pressable
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        void syncNow({ manual: true });
      }}
      disabled={!canSync}
      accessibilityRole="button"
      accessibilityLabel={state.label}
      accessibilityHint={canSync ? t("sync.tap_to_sync") : undefined}
      accessibilityState={{ busy: isSyncing, disabled: !canSync }}
      accessibilityLiveRegion="polite"
      hitSlop={8}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 32,
        paddingHorizontal: 12,
        borderRadius: 16,
        backgroundColor: state.color + "14",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {isSyncing ? (
        <ActivityIndicator size="small" color={state.color} />
      ) : (
        <Ionicons name={state.icon} size={16} color={state.color} accessible={false} />
      )}
      <ThemedText variant="xs" weight="medium" style={{ color: state.color }}>
        {state.label}
      </ThemedText>
    </Pressable>
  );
};
