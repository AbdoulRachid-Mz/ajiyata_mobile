import React from "react";
import { View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "@/components/ui/text";
import { formatCurrency } from "@/lib/formatters/currency";
import { roundMoney } from "@/lib/finance/money";
import type { Account } from "@/types";

export type AccountType = Account["type"];

export const ACCOUNT_TYPES: AccountType[] = [
  "personal",
  "family",
  "business",
  "cash",
  "bank",
  "card",
  "savings",
  "mobile_money",
  "investment",
  "crypto",
];

export function accountTypeIcon(type: AccountType): string {
  switch (type) {
    case "business":
      return "briefcase-outline";
    case "family":
      return "people-outline";
    case "cash":
      return "cash-outline";
    case "bank":
      return "business-outline";
    case "card":
      return "card-outline";
    case "savings":
      return "wallet-outline";
    case "mobile_money":
      return "phone-portrait-outline";
    case "investment":
      return "trending-up-outline";
    case "crypto":
      return "logo-bitcoin";
    default:
      return "person-outline";
  }
}

export function accountTypeAccent(
  theme: ReturnType<typeof useTheme>["theme"],
  type: AccountType
): string {
  switch (type) {
    case "business":
      return theme.financialColors.bank;
    case "family":
      return theme.financialColors.budget;
    case "cash":
      return theme.financialColors.cash;
    case "bank":
      return "#0284C7";
    case "card":
      return "#7C3AED";
    case "savings":
      return "#0D9488";
    case "mobile_money":
      return "#EA580C";
    case "investment":
      return theme.financialColors.investment;
    case "crypto":
      return "#CA8A04";
    default:
      return theme.colors.primary;
  }
}

export function accountTypeLabel(type: AccountType, t: (k: string, d: string) => string): string {
  const fallbacks: Record<AccountType, string> = {
    personal: t("settings.personal", "Personnel"),
    family: t("settings.family", "Famille"),
    business: t("settings.business", "Professionnel"),
    cash: t("accounts.type_cash", "Espèces"),
    bank: t("accounts.type_bank", "Banque"),
    card: t("accounts.type_card", "Carte"),
    savings: t("accounts.type_savings", "Épargne"),
    mobile_money: t("accounts.type_mobile_money", "Mobile Money"),
    investment: t("accounts.type_investment", "Investissement"),
    crypto: t("accounts.type_crypto", "Crypto"),
  };
  return fallbacks[type] || String(type);
}

interface Props {
  account: Account;
  isCurrent: boolean;
  lockedSavings?: number;
  onSelect: (a: Account) => void;
  onEdit: (a: Account) => void;
  onDelete: (a: Account) => void;
  onToggleActive: (a: Account) => void;
}

export function AccountCard({
  account,
  isCurrent,
  lockedSavings = 0,
  onSelect,
  onEdit,
  onDelete,
  onToggleActive,
}: Props) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const accent = accountTypeAccent(theme, account.type);
  const available = roundMoney(Number(account.balance) || 0);
  const wealth = roundMoney(available + lockedSavings);

  return (
    <View
      style={{
        borderRadius: theme.borderRadius.xl,
        borderWidth: isCurrent ? theme.borders.strong : theme.borders.thin,
        borderColor: isCurrent ? accent : theme.colors.border,
        backgroundColor: theme.colors.card,
        padding: theme.spacing.lg,
        gap: theme.spacing.sm,
        opacity: account.isActive ? 1 : 0.65,
        ...theme.shadows.sm,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: accent + "22",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name={accountTypeIcon(account.type) as any} size={22} color={accent} />
        </View>
        <View style={{ flex: 1 }}>
          <ThemedText variant="lg" weight="bold" numberOfLines={1}>
            {account.name}
          </ThemedText>
          <ThemedText variant="sm" color="mutedForeground">
            {accountTypeLabel(account.type, t)} · {account.currency}
          </ThemedText>
        </View>
        {isCurrent ? (
          <View
            style={{
              backgroundColor: accent,
              borderRadius: theme.borderRadius.full,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}
          >
            <ThemedText variant="xs" weight="bold" style={{ color: "#fff" }}>
              {t("accounts.selected")}
            </ThemedText>
          </View>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", gap: theme.spacing.lg, flexWrap: "wrap" }}>
        <View>
          <ThemedText variant="xs" color="mutedForeground">
            {t("accounts.available")}
          </ThemedText>
          <ThemedText variant="xl" weight="bold">
            {formatCurrency(available, account.currency)}
          </ThemedText>
        </View>
        {lockedSavings > 0 ? (
          <View>
            <ThemedText variant="xs" color="mutedForeground">
              {t("accounts.locked_savings")}
            </ThemedText>
            <ThemedText variant="lg" weight="semibold">
              {formatCurrency(lockedSavings, account.currency)}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {t("accounts.total_wealth")}: {formatCurrency(wealth, account.currency)}
            </ThemedText>
          </View>
        ) : null}
      </View>

      <ThemedText variant="xs" color="mutedForeground">
        {account.isActive ? t("accounts.active") : t("accounts.inactive")}
      </ThemedText>

      <View style={{ flexDirection: "row", gap: theme.spacing.sm, flexWrap: "wrap" }}>
        {!isCurrent ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => onSelect(account)}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: theme.borderRadius.md,
              backgroundColor: accent,
            }}
          >
            <ThemedText variant="sm" weight="semibold" style={{ color: "#fff" }}>
              {t("accounts.select")}
            </ThemedText>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onEdit(account)}
          style={{
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: theme.borderRadius.md,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <ThemedText variant="sm" weight="semibold">
            {t("common.edit")}
          </ThemedText>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onToggleActive(account)}
          style={{
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: theme.borderRadius.md,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <ThemedText variant="sm" weight="semibold">
            {account.isActive ? t("accounts.inactive") : t("accounts.active")}
          </ThemedText>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onDelete(account)}
          style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: theme.borderRadius.md }}
        >
          <ThemedText variant="sm" weight="semibold" style={{ color: theme.colors.destructive }}>
            {t("accounts.delete")}
          </ThemedText>
        </TouchableOpacity>
      </View>
    </View>
  );
}
