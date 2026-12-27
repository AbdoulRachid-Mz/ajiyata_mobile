import { budgetPeriodRange, hasOverlappingBudget } from "@/features/budgets/budget-period";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { goBackOrHome } from "@/lib/navigation";
// src/app/budget-create.tsx

import Button from "@/components/ui/button";
import { ScreenHeader } from "@/components/ui/screen-header";
import KeyboardAvoidingView from "@/components/ui/keyboard-avoiding-view";
import SafeAreaView from "@/components/ui/safe-area-view";
import Spacer from "@/components/ui/spacer";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import ThemedView from "@/components/ui/view";
import { useTheme } from "@/contexts/theme-context";
import { useCreateBudget, useBudgets } from "@/features/budgets/hooks";
import { CategoryPicker } from "@/features/categories/components/category-picker";
import { BudgetFormData, BudgetFormInput, budgetFormSchema } from "@/lib/validation";
import { useAppStore } from "@/stores/app-store";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";
import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { ScrollView, TouchableOpacity, View, Alert } from "react-native";
import { useMemo } from "react";
import Toast from "react-native-toast-message";
import { useDevice } from "@/hooks/use-device";
import { useTranslation } from "react-i18next";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function BudgetCreate() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { currentAccount } = useAppStore();
  const createBudget = useCreateBudget();
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
    watch,
  } = useForm<BudgetFormInput, any, BudgetFormData>({
    resolver: zodResolver(budgetFormSchema),
    defaultValues: {
      categoryId: "",
      limit: "",
      period: "monthly" as "monthly" | "weekly" | "daily",
      count: 1,
    },
  });

  const { data: bgResult } = useBudgets(currentAccount?.id || "");
  const existingBudgets = useMemo(
    () => bgResult?.data || (Array.isArray(bgResult) ? bgResult : []),
    [bgResult]
  );
  const { deviceId } = useDevice();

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
    if (!currentAccount) {
      Alert.alert(t("common.error"), t("errors.account_missing"));
      return;
    }

    const now = new Date();
    const ranges = Array.from({ length: data.count }, (_, i) =>
      budgetPeriodRange(data.period, now, i)
    );

    const performCreation = async () => {
      try {
        // One after the other: each creation also recomputes the spent amounts.
        for (const range of ranges) {
          await createBudget.mutateAsync({
            id: generateUUID(),
            accountId: currentAccount.id,
            categoryId: data.categoryId,
            limit: data.limit,
            spent: 0,
            period: data.period,
            ...range,
            status: "active",
            createdAt: getCurrentTimestamp(),
            updatedAt: getCurrentTimestamp(),
            deviceId,
            version: 1,
            syncStatus: "pending",
            metadata: {},
          });
        }
        Toast.show({
          type: "success",
          text1:
            ranges.length > 1
              ? t("budgets.create_success_multiple", { count: ranges.length })
              : t("budgets.create_success"),
        });
        goBackOrHome();
      } catch (error) {
        console.error("Failed to create budget:", error);
        Alert.alert(t("common.error"), t("errors.create_failed"));
      }
    };

    const candidate = { categoryId: data.categoryId, period: data.period, ranges };
    if (hasOverlappingBudget(existingBudgets, candidate)) {
      Alert.alert(t("budgets.duplicate_title"), t("budgets.duplicate_message"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("budgets.create_anyway"), onPress: performCreation },
      ]);
    } else {
      await performCreation();
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="budget_create" />
      <KeyboardAvoidingView style={{ flex: 1 }}>
        <ScreenHeader title={t("budgets.create")} />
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

          {/* Nombre de budgets à créer */}
          <ThemedText
            variant="sm"
            weight="medium"
            style={{ marginBottom: theme.spacing.xs, marginTop: theme.spacing.lg }}
          >
            {t("budgets.create_count")}
          </ThemedText>
          <Controller
            control={control}
            name="count"
            render={({ field: { onChange, value } }) => (
              <View style={{ gap: theme.spacing.sm }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: theme.spacing.md,
                    justifyContent: "center",
                  }}
                >
                  <TouchableOpacity
                    accessibilityLabel={t("common.decrease")}
                    accessibilityRole="button"
                    onPress={() => onChange(Math.max(1, (value || 1) - 1))}
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 24,
                      backgroundColor: theme.colors.primary + "20",
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    <Ionicons name="remove" size={26} color={theme.colors.primary} />
                  </TouchableOpacity>

                  <ThemedText
                    variant="3xl"
                    weight="bold"
                    style={{ minWidth: 40, textAlign: "center" }}
                  >
                    {value || 1}
                  </ThemedText>

                  <TouchableOpacity
                    accessibilityLabel={t("common.increase")}
                    accessibilityRole="button"
                    onPress={() => onChange((value || 1) + 1)}
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 24,
                      backgroundColor: theme.colors.primary + "20",
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    <Ionicons name="add" size={26} color={theme.colors.primary} />
                  </TouchableOpacity>
                </View>

                {/* Info sur l'intervalle */}
                <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
                  {value > 1
                    ? t("budgets.create_count_info", {
                        count: value,
                      })
                    : t("budgets.single_budget")}
                </ThemedText>
              </View>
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
            disabled={isSubmitting || createBudget.isPending}
            loading={isSubmitting || createBudget.isPending}
            isFullWidth
            onPress={() => {
              void handleSubmit(onSubmit)();
            }}
          >
            {isSubmitting || createBudget.isPending ? t("common.loading") : t("budgets.create")}
          </Button>
        </ThemedView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
