import { goBackOrHome } from "@/lib/navigation";
import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import { backIconName } from "@/lib/rtl";
import { IconButton } from "./icon-button";
import ThemedText from "./text";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  showBack?: boolean;
  /** "close" for screens that are dismissed rather than navigated back from. */
  backIcon?: "back" | "close";
  rightAction?: React.ReactNode;
  backAccessibilityLabel?: string;
}

/** The one header of every secondary screen. */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  showBack = true,
  backIcon = "back",
  rightAction,
  backAccessibilityLabel,
}: ScreenHeaderProps) {
  const { theme } = useTheme();
  const { t } = useTranslation();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.sm,
        minHeight: 56,
      }}
    >
      <View style={{ minWidth: theme.touchTarget.comfortable, alignItems: "flex-start" }}>
        {showBack ? (
          <IconButton
            icon={backIcon === "close" ? "close" : backIconName()}
            label={
              backAccessibilityLabel ?? t(backIcon === "close" ? "common.close" : "common.back")
            }
            onPress={onBack ?? goBackOrHome}
          />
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

      <View
        style={{
          minWidth: theme.touchTarget.comfortable,
          flexDirection: "row",
          justifyContent: "flex-end",
        }}
      >
        {rightAction ?? null}
      </View>
    </View>
  );
}
