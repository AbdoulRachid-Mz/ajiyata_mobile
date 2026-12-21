import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import { backIconName } from "@/lib/rtl";
import ThemedText from "./text";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  showBack?: boolean;
  rightAction?: React.ReactNode;
  backAccessibilityLabel?: string;
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  showBack = true,
  rightAction,
  backAccessibilityLabel,
}: ScreenHeaderProps) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const backLabel = backAccessibilityLabel ?? t("common.back");

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderBottomWidth: theme.borders.thin,
        borderBottomColor: theme.colors.border,
        backgroundColor: theme.colors.card,
        minHeight: 56,
      }}
    >
      <View style={{ width: 48, alignItems: "flex-start" }}>
        {showBack ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={onBack ?? (() => router.back())}
            hitSlop={8}
            style={{
              minWidth: theme.touchTarget.comfortable,
              minHeight: theme.touchTarget.comfortable,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name={backIconName()} size={24} color={theme.colors.foreground} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={{ flex: 1, alignItems: "center" }}>
        <ThemedText variant="lg" weight="bold" numberOfLines={1} accessibilityRole="header">
          {title}
        </ThemedText>
        {subtitle ? (
          <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>

      <View style={{ minWidth: 48, alignItems: "flex-end" }}>{rightAction ?? null}</View>
    </View>
  );
}
