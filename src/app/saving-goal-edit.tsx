// src/app/saving-goal-edit.tsx

import { useEffect, useState } from "react";
import { backIconName } from "@/lib/rtl";
import { Alert, ScrollView, TouchableOpacity, View } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import Button from "@/components/ui/button";
import KeyboardAvoidingView from "@/components/ui/keyboard-avoiding-view";
import SafeAreaView from "@/components/ui/safe-area-view";
import Spacer from "@/components/ui/spacer";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import ThemedView from "@/components/ui/view";
import { useTheme } from "@/contexts/theme-context";
import { useUpdateSavingGoal } from "@/features/saving-goals/hooks";
import { savingGoalRepository } from "@/features/saving-goals/repositories";
import { SavingGoalFormData, SavingGoalFormInput, savingGoalFormSchema } from "@/lib/validation";
import { useTranslation } from "react-i18next";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function SavingGoalEdit() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const updateGoal = useUpdateSavingGoal();
  const [isLoading, setIsLoading] = useState(true);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SavingGoalFormInput, any, SavingGoalFormData>({
    resolver: zodResolver(savingGoalFormSchema),
    defaultValues: {
      title: "",
      targetAmount: "",
    },
  });

  useEffect(() => {
    const loadGoal = async () => {
      if (!id) {
        Alert.alert(t("common.error"), t("errors.not_found"));
        router.back();
        return;
      }
      const result = await savingGoalRepository.getById(id);
      if (result?.goal) {
        const goal = result.goal;
        reset({
          title: goal.title,
          targetAmount: goal.targetAmount.toString(),
        });
      } else {
        Alert.alert(t("common.error"), t("errors.not_found"));
        router.back();
      }
      setIsLoading(false);
    };
    loadGoal();
  }, [id, reset, router, t]);

  const onSubmit = async (data: SavingGoalFormData) => {
    if (!id) return;

    try {
      await updateGoal.mutateAsync({
        goalId: id,
        data: {
          title: data.title,
          targetAmount: data.targetAmount,
        },
      });
      Toast.show({ type: "success", text1: t("goals.edit_success") });
      router.back();
    } catch (error) {
      console.error("Failed to update saving goal:", error);
      Alert.alert(t("common.error"), t("errors.update_failed"));
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: theme.colors.background,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
      <ScreenGuide screenId="saving_goal_edit" />
        <ThemedText>{t("common.loading")}</ThemedText>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="saving_goal_edit" />
      <KeyboardAvoidingView style={{ flex: 1 }}>
        {/* Fixed Header */}
        <ThemedView
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
            borderBottomWidth: theme.borders.hairline,
            borderBottomColor: theme.colors.border,
          }}
        >
          <TouchableOpacity
            onPress={() => router.back()}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: theme.colors.primary + "1A",
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Ionicons name={backIconName()} size={22} color={theme.colors.primary} />
          </TouchableOpacity>
          <ThemedText variant="lg" weight="bold">
            {t("goals.edit")}
          </ThemedText>
          <View style={{ width: 44 }} />
        </ThemedView>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: theme.spacing.lg }}
          keyboardShouldPersistTaps="handled"
        >
          <Controller
            control={control}
            name="title"
            render={({ field: { onChange, value } }) => (
              <TextInput
                label={t("goals.title_label")}
                placeholder={t("goals.title_placeholder")}
                onChangeText={onChange}
                value={value}
                error={!!errors.title}
              />
            )}
          />
          {errors.title && (
            <ThemedText variant="xs" style={{ color: theme.colors.destructive }}>
              {errors.title.message}
            </ThemedText>
          )}

          <Spacer height={theme.spacing.lg} />

          <Controller
            control={control}
            name="targetAmount"
            render={({ field: { onChange, value } }) => (
              <TextInput
                label={t("goals.target_label")}
                placeholder={t("common.amount_placeholder")}
                keyboardType="decimal-pad"
                onChangeText={onChange}
                value={value}
                error={!!errors.targetAmount}
              />
            )}
          />
          {errors.targetAmount && (
            <ThemedText variant="xs" style={{ color: theme.colors.destructive }}>
              {errors.targetAmount.message}
            </ThemedText>
          )}
        </ScrollView>

        <ThemedView
          style={{
            padding: theme.spacing.lg,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}
        >
          <Button size="lg" disabled={isSubmitting} isFullWidth onPress={handleSubmit(onSubmit)}>
            {isSubmitting ? t("common.loading") : t("common.save")}
          </Button>
        </ThemedView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
