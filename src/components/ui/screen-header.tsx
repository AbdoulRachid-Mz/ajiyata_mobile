import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTheme } from "@/contexts/theme-context";
import { backIconName } from "@/lib/rtl";
import ThemedText from "./text";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  showBack?: boolean;
  rightAction?: React.ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  showBack = true,
  rightAction,
}: ScreenHeaderProps) {
  const { theme } = useTheme();
  const router = useRouter();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderBottomWidth: theme.borders.hairline,
        borderBottomColor: theme.colors.border,
        backgroundColor: theme.colors.background,
        minHeight: 56,
      }}
    >
      <View style={{ width: 44, alignItems: "flex-start" }}>
        {showBack ? (
          <TouchableOpacity
            accessibilityRole="button"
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
        <ThemedText variant="lg" weight="bold" numberOfLines={1}>
          {title}
        </ThemedText>
        {subtitle ? (
          <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>

      <View style={{ minWidth: 44, alignItems: "flex-end" }}>{rightAction ?? null}</View>
    </View>
  );
}
