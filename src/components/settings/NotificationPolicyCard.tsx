// src/components/settings/NotificationPolicyCard.tsx
// Central notification policy editor (categories, quiet hours, frequency).
// Persists through the single notification policy repository and asks the
// scheduler to reconcile right after a change so behaviour matches the UI.

import React, { useCallback, useEffect, useState } from "react";
import { Switch, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import Card from "@/components/ui/card";
import ThemedText from "@/components/ui/text";
import { TimePicker } from "@/components/ui/time-picker";
import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import {
  defaultNotificationPolicyState,
  updateCategoryPref,
  updatePolicyNumbers,
  updateQuietHours,
  type NotificationCategory,
  type NotificationFrequencyPolicy,
  type NotificationPolicyState,
} from "@/features/notifications/notification-policy";
import {
  getNotificationPolicyState,
  saveNotificationPolicyState,
} from "@/features/notifications/notification-policy.repository";
import { notificationScheduler } from "@/services/notification-scheduler.service";

interface PolicyRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}

function PolicySwitchRow({ icon, label, description, value, onValueChange }: PolicyRowProps) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.xs,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
          <Ionicons name={icon} size={18} color={theme.colors.foreground} accessible={false} />
          <ThemedText variant="sm" weight="medium">
            {label}
          </ThemedText>
        </View>
        {description ? (
          <ThemedText variant="xs" color="mutedForeground">
            {description}
          </ThemedText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        accessibilityLabel={description ? `${label}. ${description}` : label}
      />
    </View>
  );
}

interface StepperProps {
  label: string;
  value: number;
  suffix: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

function PolicyStepper({ label, value, suffix, min, max, step, onChange }: StepperProps) {
  const { theme } = useTheme();
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: theme.spacing.xs,
      }}
    >
      <ThemedText variant="sm" style={{ flex: 1 }}>
        {label}
      </ThemedText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.xs }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${label} -`}
          hitSlop={8}
          onPress={() => onChange(clamp(value - step))}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Ionicons name="remove" size={16} color={theme.colors.foreground} accessible={false} />
        </TouchableOpacity>
        <ThemedText
          variant="sm"
          weight="bold"
          accessibilityLabel={`${label}: ${value} ${suffix}`}
          style={{ minWidth: 34, textAlign: "center" }}
        >
          {value}
        </ThemedText>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${label} +`}
          hitSlop={8}
          onPress={() => onChange(clamp(value + step))}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Ionicons name="add" size={16} color={theme.colors.foreground} accessible={false} />
        </TouchableOpacity>
        <ThemedText variant="xs" color="mutedForeground">
          {suffix}
        </ThemedText>
      </View>
    </View>
  );
}

export function NotificationPolicyCard() {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const [state, setState] = useState<NotificationPolicyState>(defaultNotificationPolicyState());
  const [timePicker, setTimePicker] = useState<null | "start" | "end">(null);

  useEffect(() => {
    let mounted = true;
    void getNotificationPolicyState().then((loaded) => {
      if (mounted) setState(loaded);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback((next: NotificationFrequencyPolicy) => {
    setState((current) => {
      const nextState: NotificationPolicyState = { ...current, policy: next };
      void saveNotificationPolicyState(nextState).then(() => {
        const app = useAppStore.getState();
        void notificationScheduler
          .reconcileAll({
            enabled: app.reminderEnabled,
            time: app.reminderTime,
            userId: app.currentUser?.id ?? null,
          })
          .catch(() => undefined);
      });
      return nextState;
    });
  }, []);

  const toggleCategory = (category: NotificationCategory, value: boolean) => {
    persist(updateCategoryPref(state.policy, category, value));
  };

  const { policy } = state;
  const categories: Array<{ id: NotificationCategory; label: string; description?: string }> = [
    {
      id: "daily_reminder",
      label: t("notifications.categories.daily_reminder"),
      description: t("settings.reminder_time"),
    },
    {
      id: "savings_reminder",
      label: t("notifications.savings_reminders_label"),
      description: t("notifications.savings_reminders_desc"),
    },
    {
      id: "budget_alerts",
      label: t("notifications.budget_alerts_label"),
      description: t("notifications.budget_alerts_desc"),
    },
    {
      id: "goal_alerts",
      label: t("notifications.goal_alerts_label", "Objectifs atteints"),
      description: t("notifications.goal_alerts_desc", ""),
    },
    { id: "sync", label: t("notifications.sync_label"), description: t("notifications.sync_desc") },
    { id: "tips", label: t("notifications.tips_label"), description: t("notifications.tips_desc") },
  ];

  return (
    <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
      <View style={{ gap: 2 }}>
        <ThemedText variant="base" weight="bold">
          {t("notifications.policy_title")}
        </ThemedText>
        <ThemedText variant="xs" color="mutedForeground">
          {t("notifications.policy_desc")}
        </ThemedText>
      </View>

      <ThemedText variant="sm" weight="semibold" style={{ marginTop: theme.spacing.sm }}>
        {t("notifications.categories_title")}
      </ThemedText>
      {categories.map((category) => (
        <PolicySwitchRow
          key={category.id}
          icon={
            category.id === "sync"
              ? "cloud-outline"
              : category.id === "tips"
                ? "bulb-outline"
                : "notifications-outline"
          }
          label={category.label}
          description={category.description || undefined}
          value={policy.categories[category.id]}
          onValueChange={(value) => toggleCategory(category.id, value)}
        />
      ))}

      <View
        style={{
          marginTop: theme.spacing.sm,
          paddingTop: theme.spacing.sm,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
          gap: theme.spacing.xs,
        }}
      >
        <ThemedText variant="sm" weight="semibold">
          {t("notifications.quiet_hours")}
        </ThemedText>
        <ThemedText variant="xs" color="mutedForeground">
          {t("notifications.quiet_hours_desc")}
        </ThemedText>
        <PolicySwitchRow
          icon="moon-outline"
          label={t("notifications.quiet_hours")}
          value={policy.quietHours.enabled}
          onValueChange={(value) => persist(updateQuietHours(policy, { enabled: value }))}
        />
        {policy.quietHours.enabled ? (
          <>
            <TouchableOpacity
              onPress={() => setTimePicker("start")}
              accessibilityRole="button"
              accessibilityLabel={`${t("notifications.quiet_start")}: ${policy.quietHours.start}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                minHeight: 44,
                paddingVertical: theme.spacing.xs,
              }}
            >
              <ThemedText variant="sm">{t("notifications.quiet_start")}</ThemedText>
              <ThemedText variant="sm" weight="bold">
                {policy.quietHours.start}
              </ThemedText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setTimePicker("end")}
              accessibilityRole="button"
              accessibilityLabel={`${t("notifications.quiet_end")}: ${policy.quietHours.end}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                minHeight: 44,
                paddingVertical: theme.spacing.xs,
              }}
            >
              <ThemedText variant="sm">{t("notifications.quiet_end")}</ThemedText>
              <ThemedText variant="sm" weight="bold">
                {policy.quietHours.end}
              </ThemedText>
            </TouchableOpacity>
          </>
        ) : null}
      </View>

      <View
        style={{
          marginTop: theme.spacing.sm,
          paddingTop: theme.spacing.sm,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
          gap: theme.spacing.xs,
        }}
      >
        <ThemedText variant="sm" weight="semibold">
          {t("notifications.frequency_title")}
        </ThemedText>
        <PolicyStepper
          label={t("notifications.max_per_day")}
          value={policy.maxPerDay}
          suffix={t("notifications.per_day_short")}
          min={1}
          max={12}
          step={1}
          onChange={(value) => persist(updatePolicyNumbers(policy, { maxPerDay: value }))}
        />
        <PolicyStepper
          label={t("notifications.max_per_week")}
          value={policy.maxPerWeek}
          suffix={t("notifications.per_week_short")}
          min={1}
          max={40}
          step={1}
          onChange={(value) => persist(updatePolicyNumbers(policy, { maxPerWeek: value }))}
        />
        <PolicyStepper
          label={t("notifications.min_interval")}
          value={policy.minIntervalMinutes}
          suffix={t("notifications.minutes_short")}
          min={5}
          max={1440}
          step={15}
          onChange={(value) => persist(updatePolicyNumbers(policy, { minIntervalMinutes: value }))}
        />
        <PolicyStepper
          label={t("notifications.recent_activity")}
          value={policy.recentActivityMinutes}
          suffix={t("notifications.minutes_short")}
          min={0}
          max={240}
          step={5}
          onChange={(value) =>
            persist(updatePolicyNumbers(policy, { recentActivityMinutes: value }))
          }
        />
        <ThemedText variant="xs" color="mutedForeground" style={{ marginTop: theme.spacing.xs }}>
          {t("notifications.policy_note")}
        </ThemedText>
      </View>

      <TimePicker
        visible={timePicker !== null}
        value={timePicker === "end" ? policy.quietHours.end : policy.quietHours.start}
        onConfirm={(time) => {
          persist(updateQuietHours(policy, timePicker === "end" ? { end: time } : { start: time }));
          setTimePicker(null);
        }}
        onClose={() => setTimePicker(null)}
      />
    </Card>
  );
}
