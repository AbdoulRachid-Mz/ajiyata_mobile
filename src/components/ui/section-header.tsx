import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/contexts/theme-context";
import { forwardIconName } from "@/lib/rtl";
import ThemedText from "./text";

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: theme.spacing.xs,
        marginBottom: theme.spacing.xs,
      }}
    >
      <ThemedText variant="base" weight="bold" numberOfLines={1} style={{ flex: 1 }}>
        {title}
      </ThemedText>
      {actionLabel && onAction ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onAction}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            minHeight: theme.touchTarget.min,
            paddingHorizontal: theme.spacing.xs,
          }}
        >
          <ThemedText variant="xs" weight="semibold" style={{ color: theme.colors.primary }}>
            {actionLabel}
          </ThemedText>
          <Ionicons name={forwardIconName()} size={14} color={theme.colors.primary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
