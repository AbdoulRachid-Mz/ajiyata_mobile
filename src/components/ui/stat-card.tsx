import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/contexts/theme-context";
import Card from "./card";
import ThemedText from "./text";

interface StatCardProps {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  accentColor?: string;
  subtitle?: string;
  onPress?: () => void;
}

export function StatCard({ label, value, icon, accentColor, subtitle, onPress }: StatCardProps) {
  const { theme } = useTheme();
  const color = accentColor ?? theme.colors.primary;
  const content = (
    <Card style={{ padding: theme.spacing.md, gap: theme.spacing.xs, flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.xs }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: color + "1A",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name={icon} size={17} color={color} accessible={false} />
        </View>
        <ThemedText variant="xs" color="mutedForeground" numberOfLines={1} style={{ flex: 1 }}>
          {label}
        </ThemedText>
      </View>
      <ThemedText variant="lg" weight="bold" numberOfLines={1}>
        {value}
      </ThemedText>
      {subtitle ? (
        <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
          {subtitle}
        </ThemedText>
      ) : null}
    </Card>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={subtitle ? `${label}: ${value}, ${subtitle}` : `${label}: ${value}`}
        style={{ flex: 1 }}
      >
        {content}
      </TouchableOpacity>
    );
  }
  return content;
}
