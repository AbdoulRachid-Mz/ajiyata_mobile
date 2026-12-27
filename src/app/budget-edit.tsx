import { budgetPeriodRange, hasOverlappingBudget } from "@/features/budgets/budget-period";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { goBackOrHome } from "@/lib/navigation";
// src/app/budget-edit.tsx

import Button from "@/components/ui/button";
import { ScreenHeader } from "@/components/ui/screen-header";
import KeyboardAvoidingView from "@/components/ui/keyboard-avoiding-view";
import SafeAreaView from "@/components/ui/safe-area-view";
import Spacer from "@/components/ui/spacer";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import ThemedView from "@/components/ui/view";
import { useTheme } from "@/contexts/theme-context";
import { useUpdateBudget, useBudgets } from "@/features/budgets/hooks";
import { CategoryPicker } from "@/features/categories/components/category-picker";
import { BudgetFormData, BudgetFormInput, budgetFormSchema } from "@/lib/validation";
import { useAppStore } from "@/stores/app-store";
import { getCurrentTimestamp } from "@/utils/uuid";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { ScrollView, Alert } from "react-native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";
import { Budget } from "@/types";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function BudgetEdit() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const params = useLocalSearchParams();
  const budgetId = params.id as string;
  const { currentAccount } = useAppStore();

  const accountId = currentAccount?.id || "";
  const { data: bgResult } = useBudgets(accountId);
  const bgList = useMemo(
    () => bgResult?.data || (Array.isArray(bgResult) ? bgResult : []),
    [bgResult]
  );
  const budget = useMemo(() => {
    return bgList.find((b: Budget) => b.id === budgetId);
  }, [bgList, budgetId]);

  const updateBudget = useUpdateBudget();
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BudgetFormInput, any, BudgetFormData>({
    resolver: zodResolver(budgetFormSchema),
    defaultValues: {
      categoryId: "",
      limit: "",
      period: "monthly",
    },
  });

  useEffect(() => {
    if (budget) {
      reset({
        categoryId: budget.categoryId,
        limit: budget.limit.toString(),
        period: budget.period as typeof budget.period._.data,
      });
    }
  }, [budget, reset]);

  // Helper pour le libellé de la période
  const getPeriodLabel = (period: string): string => {
    switch (period) {
      case "daily":
        return t("budgets.daily");
      case "weekly":
        return t("budgets.weekly");
      case "monthly":
        return t("budgets.monthly");
      default:
        return "";
    }
  };

  const onSubmit = async (data: BudgetFormData) => {
    if (!currentAccount) return;

    // Changing the limit of a past or future budget must not move it to today.
    const range =
      budget && budget.period === data.period
        ? { startDate: new Date(budget.startDate), endDate: new Date(budget.endDate) }
        : budgetPeriodRange(data.period);
    const hasDuplicate = hasOverlappingBudget(bgList ?? [], {
      id: budgetId,
      categoryId: data.categoryId,
      period: data.period,
      ranges: [range],
    });

    const performUpdate = async () => {
      try {
        await updateBudget.mutateAsync({
          id: budgetId,
          data: {
            categoryId: data.categoryId,
            limit: data.limit,
            period: data.period,
            ...range,
            updatedAt: getCurrentTimestamp(),
            syncStatus: "pending",
          },
        });
        Toast.show({ type: "success", text1: t("budgets.edit_success") });
        goBackOrHome();
      } catch (error) {
        console.error("Failed to update budget:", error);
        Alert.alert(t("common.error"), t("errors.update_failed"));
      }
    };

    if (hasDuplicate) {
      Alert.alert(t("budgets.duplicate_title"), t("budgets.duplicate_edit_message"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("budgets.update_anyway"), onPress: performUpdate },
      ]);
    } else {
      await performUpdate();
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="budget_edit" />
      <KeyboardAvoidingView style={{ flex: 1 }}>
        <ScreenHeader title={t("budgets.edit")} />
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: theme.spacing.md }}
          keyboardShouldPersistTaps="handled"
        >
          <ThemedText variant="sm" weight="medium" style={{ marginBottom: theme.spacing.xs }}>
            {t("finance.category")}
          </ThemedText>
          <Controller
            control={control}
            name="categoryId"
            render={({ field: { onChange, value } }) => (
              <CategoryPicker
                accountId={currentAccount?.id || ""}
                selectedId={value}
                type="expense"
                onSelect={(cat) => onChange(cat.id)}
              />
            )}
          />
          {errors.categoryId && (
            <ThemedText
              variant="xs"
              style={{
                color: theme.colors.destructive,
                marginTop: theme.spacing.xs,
              }}
            >
              {t(errors.categoryId.message ?? "common.error")}
            </ThemedText>
          )}

          <Spacer height={theme.spacing.md} />

          <Controller
            control={control}
            name="limit"
            render={({ field: { onChange, value } }) => (
              <TextInput
                label={t("budgets.limit")}
                placeholder={t("common.amount_placeholder")}
                keyboardType="decimal-pad"
                onChangeText={onChange}
                value={value}
                error={!!errors.limit}
              />
            )}
          />
          {errors.limit && (
            <ThemedText variant="xs" style={{ color: theme.colors.destructive }}>
              {t(errors.limit.message ?? "common.error")}
            </ThemedText>
          )}

          <Spacer height={theme.spacing.lg} />

          <ThemedText variant="sm" weight="medium" style={{ marginBottom: theme.spacing.xs }}>
            {t("budgets.period_type")}
          </ThemedText>
          <Controller
            control={control}
            name="period"
            render={({ field: { onChange, value } }) => (
              <SegmentedControl
                accessibilityLabel={t("budgets.period_type")}
                options={(["daily", "weekly", "monthly"] as const).map((p) => ({
                  value: p,
                  label: getPeriodLabel(p),
                }))}
                value={value}
                onChange={onChange}
              />
            )}
          />
        </ScrollView>

        <ThemedView
          style={{
            padding: theme.spacing.lg,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}
        >
          <Button
            size="lg"
            disabled={isSubmitting}
            isFullWidth
            onPress={() => {
              void handleSubmit(onSubmit)();
            }}
          >
            {isSubmitting ? t("common.loading") : t("common.save")}
          </Button>
        </ThemedView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
