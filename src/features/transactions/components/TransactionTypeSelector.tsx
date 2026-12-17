import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "@/components/ui/text";

export type TransactionTypeValue = "income" | "expense" | "transfer";

const OPTIONS: Array<{ value: TransactionTypeValue; icon: string; labelKey: string }> = [
  { value: "income", icon: "arrow-up-circle-outline", labelKey: "finance.income" },
  { value: "expense", icon: "arrow-down-circle-outline", labelKey: "finance.expense" },
  { value: "transfer", icon: "swap-horizontal-outline", labelKey: "finance.transfer" },
];

/** Visual immediate type selector shared by create/edit forms (Phase 6). */
export function TransactionTypeSelector({
  value,
  onChange,
}: {
  value: TransactionTypeValue;
  onChange: (v: TransactionTypeValue) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const colorFor = (v: TransactionTypeValue, selected: boolean) => {
    if (!selected) return theme.colors.mutedForeground;
    if (v === "income") return theme.financialColors.income;
    if (v === "expense") return theme.financialColors.expense;
    return theme.financialColors.budget;
  };
  return (
    <View style={{ flexDirection: "row", gap: theme.spacing.sm, marginBottom: theme.spacing.lg }}>
      {OPTIONS.map((opt) => {
        const selected = value === opt.value;
        const color = colorFor(opt.value, selected);
        return (
          <TouchableOpacity
            key={opt.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={t(opt.labelKey)}
            onPress={() => onChange(opt.value)}
            style={{
              flex: 1,
              alignItems: "center",
              gap: 6,
              paddingVertical: 14,
              borderRadius: theme.borderRadius.lg,
              borderWidth: selected ? 2 : 1,
              borderColor: selected ? color : theme.colors.border,
              backgroundColor: selected ? color + "18" : theme.colors.card,
            }}
          >
            <Ionicons name={opt.icon as any} size={26} color={color} />
            <ThemedText
              variant="sm"
              weight={selected ? "bold" : "medium"}
              style={{ color: selected ? color : theme.colors.foreground }}
            >
              {t(opt.labelKey)}
            </ThemedText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
