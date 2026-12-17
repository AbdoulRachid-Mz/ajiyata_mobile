import React from "react";
import { TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "@/components/ui/text";
import { formatCurrency } from "@/lib/formatters/currency";
import { parseAmountInput, sanitizeAmountInput } from "@/lib/finance/amount-input";
import type { TransactionTypeValue } from "./TransactionTypeSelector";

/**
 * Premium hero amount field (Phase 4): the amount is the visual anchor of
 * the form — very large, centered, type-colored, currency as a distinct
 * pill. Input stays a raw decimal string while typing (sanitized only),
 * so focus/cursor/value never drift; formatting is preview-only.
 */
export function AmountHero({
  value,
  onChangeText,
  type,
  currency,
  errorMessage,
}: {
  value: string;
  onChangeText: (v: string) => void;
  type: TransactionTypeValue;
  currency: string;
  errorMessage?: string;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();

  const color =
    type === "income"
      ? theme.financialColors.income
      : type === "expense"
        ? theme.financialColors.expense
        : theme.financialColors.budget;
  const parsed = parseAmountInput(value);

  return (
    <View style={{ marginBottom: theme.spacing.lg }}>
      <View
        style={{
          borderRadius: theme.borderRadius["2xl"],
          borderWidth: 2,
          borderColor: errorMessage ? theme.colors.destructive : color,
          backgroundColor: color + "14",
          paddingVertical: theme.spacing.lg,
          paddingHorizontal: theme.spacing.md,
          alignItems: "center",
          gap: theme.spacing.sm,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
          <ThemedText
            variant="xs"
            weight="bold"
            color="mutedForeground"
            style={{ letterSpacing: 1.2 }}
          >
            {t("finance.amount").toUpperCase()}
          </ThemedText>
          <View
            style={{
              backgroundColor: color,
              borderRadius: theme.borderRadius.full,
              paddingHorizontal: 10,
              paddingVertical: 3,
            }}
          >
            <ThemedText variant="xs" weight="bold" style={{ color: "#fff" }}>
              {currency}
            </ThemedText>
          </View>
        </View>

        <TextInput
          accessibilityLabel={t("finance.amount")}
          value={value}
          onChangeText={(raw) => onChangeText(sanitizeAmountInput(raw))}
          keyboardType="decimal-pad"
          returnKeyType="done"
          placeholder="0"
          placeholderTextColor={color + "66"}
          selectionColor={color}
          style={
            {
              fontSize: 44,
              fontWeight: "800",
              textAlign: "center",
              color,
              minWidth: "70%",
              paddingVertical: theme.spacing.xs,
            } as any
          }
        />

        <View style={{ minHeight: 18, alignItems: "center" }}>
          {parsed != null && parsed > 0 ? (
            <ThemedText variant="sm" color="mutedForeground">
              = {formatCurrency(parsed, currency)}
            </ThemedText>
          ) : null}
        </View>
      </View>
      {errorMessage ? (
        <ThemedText
          variant="xs"
          style={{ color: theme.colors.destructive, marginTop: theme.spacing.xs }}
        >
          {errorMessage}
        </ThemedText>
      ) : null}
    </View>
  );
}
