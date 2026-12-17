import React, { useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import Button from "@/components/ui/button";
import type { Category } from "@/types";
import type { Account } from "@/types";

export const CATEGORY_ICONS = [
  "cash-outline",
  "card-outline",
  "cart-outline",
  "restaurant-outline",
  "cafe-outline",
  "bus-outline",
  "car-outline",
  "airplane-outline",
  "medical-outline",
  "heart-outline",
  "fitness-outline",
  "game-controller-outline",
  "document-text-outline",
  "receipt-outline",
  "bag-outline",
  "shirt-outline",
  "school-outline",
  "phone-portrait-outline",
  "wifi-outline",
  "flash-outline",
  "water-outline",
  "home-outline",
  "briefcase-outline",
  "construct-outline",
  "gift-outline",
  "paw-outline",
  "people-outline",
  "megaphone-outline",
  "trending-up-outline",
  "stats-chart-outline",
];

export const CATEGORY_COLORS = [
  "#16A34A",
  "#059669",
  "#0F766E",
  "#0891B2",
  "#0284C7",
  "#2563EB",
  "#7C3AED",
  "#9333EA",
  "#DB2777",
  "#E11D48",
  "#DC2626",
  "#EA580C",
  "#D97706",
  "#CA8A04",
  "#65A30D",
  "#475569",
];

export interface CategoryFormData {
  name: string;
  type: "income" | "expense";
  icon: string;
  color: string;
  scope: "user" | "account";
  accountId: string;
}

export function CategoryForm({
  initial,
  accounts,
  defaultAccountId,
  onSubmit,
  onCancel,
  saving,
}: {
  initial?: Category | null;
  accounts: Account[];
  defaultAccountId: string;
  onSubmit: (data: CategoryFormData) => void;
  onCancel: () => void;
  saving?: boolean;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<"income" | "expense">((initial?.type as any) ?? "expense");
  const [icon, setIcon] = useState(initial?.icon ?? "cash-outline");
  const [color, setColor] = useState(initial?.color ?? CATEGORY_COLORS[0]);
  const [scope, setScope] = useState<"user" | "account">(
    initial?.scope === "user" ? "user" : "account"
  );
  const [accountId, setAccountId] = useState(initial?.accountId ?? defaultAccountId);

  const chip = (label: string, selected: boolean, onPress: () => void, disabled = false) => (
    <TouchableOpacity
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: theme.borderRadius.full,
        borderWidth: 1,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
        backgroundColor: selected ? theme.colors.primary : theme.colors.card,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <ThemedText
        variant="sm"
        weight="semibold"
        style={{ color: selected ? "#fff" : theme.colors.foreground }}
      >
        {label}
      </ThemedText>
    </TouchableOpacity>
  );

  return (
    <View style={{ gap: theme.spacing.md }}>
      <TextInput
        label={t("categories_manage.name")}
        placeholder={t("categories_manage.name")}
        value={name}
        onChangeText={setName}
      />

      <View style={{ gap: theme.spacing.xs }}>
        <ThemedText variant="sm" weight="medium">
          {t("categories_manage.type")}
        </ThemedText>
        <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
          <View style={{ flex: 1 }}>
            {chip(t("categories_manage.expense"), type === "expense", () => setType("expense"))}
          </View>
          <View style={{ flex: 1 }}>
            {chip(t("categories_manage.income"), type === "income", () => setType("income"))}
          </View>
        </View>
      </View>

      <View style={{ gap: theme.spacing.xs }}>
        <ThemedText variant="sm" weight="medium">
          {t("categories_manage.icon")}
        </ThemedText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
          {CATEGORY_ICONS.map((ic) => {
            const selected = icon === ic;
            return (
              <TouchableOpacity
                key={ic}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setIcon(ic)}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: selected ? 2 : 1,
                  borderColor: selected ? color : theme.colors.border,
                  backgroundColor: selected ? color + "22" : theme.colors.card,
                }}
              >
                <Ionicons
                  name={ic as any}
                  size={20}
                  color={selected ? color : theme.colors.mutedForeground}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={{ gap: theme.spacing.xs }}>
        <ThemedText variant="sm" weight="medium">
          {t("categories_manage.color")}
        </ThemedText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm }}>
          {CATEGORY_COLORS.map((c) => (
            <TouchableOpacity
              key={c}
              accessibilityRole="button"
              accessibilityState={{ selected: color === c }}
              onPress={() => setColor(c)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: c,
                borderWidth: color === c ? 3 : 1,
                borderColor: color === c ? theme.colors.foreground : theme.colors.border,
              }}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: theme.spacing.xs }}>
        <ThemedText variant="sm" weight="medium">
          {t("categories_manage.scope")}
        </ThemedText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
          {chip(t("categories_manage.scope_user"), scope === "user", () => setScope("user"))}
          {chip(t("categories_manage.scope_account"), scope === "account", () =>
            setScope("account")
          )}
        </View>
        <ThemedText variant="xs" color="mutedForeground">
          {scope === "user"
            ? t("categories_manage.scope_user_hint")
            : t("categories_manage.scope_account_hint")}
        </ThemedText>
      </View>

      {scope === "account" ? (
        <View style={{ gap: theme.spacing.xs }}>
          <ThemedText variant="sm" weight="medium">
            {t("categories_manage.account_filter")}
          </ThemedText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
            {accounts.map((a) => chip(a.name, accountId === a.id, () => setAccountId(a.id)))}
          </View>
        </View>
      ) : null}

      <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
        <Button variant="outline" style={{ flex: 1 }} onPress={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button
          style={{ flex: 2 }}
          disabled={saving || !name.trim()}
          loading={saving}
          onPress={() => onSubmit({ name: name.trim(), type, icon, color, scope, accountId })}
        >
          {t("common.save")}
        </Button>
      </View>
    </View>
  );
}
