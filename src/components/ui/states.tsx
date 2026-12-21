import React from "react";
import { ActivityIndicator, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "./text";
import Button from "./button";
import Card from "./card";

export function EmptyState({
  icon = "folder-open-outline",
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Card
      variant="outlined"
      style={{
        padding: theme.spacing.xl,
        alignItems: "center",
        gap: theme.spacing.sm,
      }}
    >
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: theme.colors.secondary,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: theme.spacing.xs,
        }}
      >
        <Ionicons
          name={icon}
          size={28}
          color={theme.colors.mutedForeground}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </View>
      <ThemedText
        variant="base"
        weight="bold"
        style={{ textAlign: "center" }}
        accessibilityRole="header"
      >
        {title}
      </ThemedText>
      {description ? (
        <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
          {description}
        </ThemedText>
      ) : null}
      {actionLabel && onAction ? (
        <Button onPress={onAction} style={{ marginTop: theme.spacing.sm }}>
          {actionLabel}
        </Button>
      ) : null}
    </Card>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        padding: theme.spacing.xl,
        alignItems: "center",
        justifyContent: "center",
        gap: theme.spacing.sm,
      }}
    >
      <ActivityIndicator
        size="large"
        color={theme.colors.primary}
        accessibilityLabel={label}
      />
      {label ? (
        <ThemedText variant="sm" color="mutedForeground">
          {label}
        </ThemedText>
      ) : null}
    </View>
  );
}

export function ErrorState({
  title,
  description,
  retryLabel,
  onRetry,
}: {
  title: string;
  description?: string;
  retryLabel?: string;
  onRetry?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Card
      variant="outlined"
      accessibilityLabel={title}
      style={{
        padding: theme.spacing.xl,
        alignItems: "center",
        gap: theme.spacing.sm,
        borderColor: theme.colors.destructive + "55",
      }}
    >
      <Ionicons
        name="alert-circle-outline"
        size={36}
        color={theme.colors.destructive}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <ThemedText
        variant="base"
        weight="bold"
        style={{ textAlign: "center" }}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        {title}
      </ThemedText>
      {description ? (
        <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
          {description}
        </ThemedText>
      ) : null}
      {retryLabel && onRetry ? (
        <Button variant="outline" onPress={onRetry} style={{ marginTop: theme.spacing.xs }}>
          {retryLabel}
        </Button>
      ) : null}
    </Card>
  );
}
