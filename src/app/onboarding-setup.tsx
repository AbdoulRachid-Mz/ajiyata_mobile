// src/app/onboarding-setup.tsx
// First-run setup step after the onboarding slides: username, first account
// name/currency and optional initial balance. Continuing without an account
// creates (or reuses) the purely local guest workspace with these values;
// users who prefer Firebase can jump to auth from here instead.

import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

import { useTheme } from "@/contexts/theme-context";
import ThemedSafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import Card from "@/components/ui/card";
import Button from "@/components/ui/button";
import {
  DEFAULT_FIRST_ACCOUNT_CURRENCY,
  DEFAULT_FIRST_ACCOUNT_TYPE,
  FIRST_ACCOUNT_CURRENCIES,
  ONBOARDING_SLIDES_SEEN_KEY,
  ONBOARDING_STORAGE_KEY,
  normalizeFirstAccountDraft,
} from "@/features/onboarding/onboarding-flow";
import { ensureGuestLocalWorkspace } from "@/features/onboarding/local-workspace";
import {
  ACCOUNT_TYPES,
  accountTypeAccent,
  accountTypeIcon,
  accountTypeLabel,
  type AccountType,
} from "@/features/accounts/components/AccountCard";

export default function OnboardingSetup() {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const [userName, setUserName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountType, setAccountType] = useState<AccountType>(DEFAULT_FIRST_ACCOUNT_TYPE);
  const [currency, setCurrency] = useState<string>(DEFAULT_FIRST_ACCOUNT_CURRENCY);
  const [initialBalance, setInitialBalance] = useState("");
  const [saving, setSaving] = useState(false);

  // Default account name follows the selected type (personal by default);
  // a typed custom name always wins over the preview.
  const defaultAccountName = t(
    `onboarding.setup_default_account_name_${accountType}`,
    accountTypeLabel(accountType, t)
  );
  const previewAccountName = accountName.trim() || defaultAccountName;

  const handleContinueOffline = async () => {
    if (saving) return;
    const draft = normalizeFirstAccountDraft(
      { userName, accountName, accountType, currency, initialBalance },
      {
        userName: t("auth.local_user"),
        accountName: defaultAccountName,
        accountType: DEFAULT_FIRST_ACCOUNT_TYPE,
        currency: DEFAULT_FIRST_ACCOUNT_CURRENCY,
      }
    );
    setSaving(true);
    try {
      const workspace = await ensureGuestLocalWorkspace(draft);
      if (!workspace) {
        Toast.show({
          type: "error",
          text1: t("common.error"),
          text2: t("auth.local_init_failed"),
        });
        return;
      }
      try {
        await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
        await AsyncStorage.removeItem(ONBOARDING_SLIDES_SEEN_KEY);
      } catch (error) {
        console.error("Onboarding setup completion failed:", error);
      }
      router.replace("/(tabs)/dashboard");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ThemedSafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.sm,
            paddingBottom: theme.spacing.xl,
            gap: theme.spacing.lg,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: theme.colors.primary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="wallet-outline" size={17} color={theme.colors.primaryForeground} />
            </View>
            <ThemedText variant="base" weight="bold">
              Ajiya Ta
            </ThemedText>
          </View>

          <View style={{ gap: theme.spacing.sm }}>
            <ThemedText variant="3xl" weight="bold" style={{ lineHeight: 36 }}>
              {t("onboarding.setup_title")}
            </ThemedText>
            <ThemedText variant="base" color="mutedForeground" style={{ lineHeight: 24 }}>
              {t("onboarding.setup_subtitle")}
            </ThemedText>
          </View>

          <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
            <TextInput
              label={t("auth.full_name")}
              placeholder={t("auth.name_placeholder")}
              value={userName}
              onChangeText={setUserName}
              autoCapitalize="words"
              returnKeyType="next"
            />

            <View style={{ gap: theme.spacing.xs }}>
              <TextInput
                label={t("accounts.name")}
                placeholder={defaultAccountName}
                value={accountName}
                onChangeText={setAccountName}
                autoCapitalize="sentences"
                returnKeyType="next"
              />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Ionicons name="eye-outline" size={14} color={theme.colors.mutedForeground} />
                <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
                  {t("onboarding.setup_account_preview")} : {previewAccountName}
                </ThemedText>
              </View>
            </View>

            <View style={{ gap: theme.spacing.xs }}>
              <ThemedText variant="sm" weight="medium">
                {t("accounts.type")}
              </ThemedText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.sm }}
              >
                {ACCOUNT_TYPES.map((tp) => {
                  const selected = accountType === tp;
                  const accent = accountTypeAccent(theme, tp);
                  return (
                    <TouchableOpacity
                      key={tp}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={accountTypeLabel(tp, t)}
                      onPress={() => setAccountType(tp)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: theme.borderRadius.full,
                        borderWidth: selected ? 2 : 1,
                        borderColor: selected ? accent : theme.colors.border,
                        backgroundColor: selected ? accent + "18" : theme.colors.card,
                      }}
                    >
                      <Ionicons
                        name={accountTypeIcon(tp) as any}
                        size={16}
                        color={selected ? accent : theme.colors.mutedForeground}
                      />
                      <ThemedText
                        variant="sm"
                        weight={selected ? "bold" : "medium"}
                        style={{ color: selected ? accent : theme.colors.foreground }}
                      >
                        {accountTypeLabel(tp, t)}
                      </ThemedText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <View style={{ gap: theme.spacing.xs }}>
              <ThemedText variant="sm" weight="medium">
                {t("accounts.currency")}
              </ThemedText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
                {FIRST_ACCOUNT_CURRENCIES.map((c) => {
                  const selected = currency === c;
                  return (
                    <TouchableOpacity
                      key={c}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setCurrency(c)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: theme.borderRadius.full,
                        borderWidth: 1,
                        borderColor: selected ? theme.colors.primary : theme.colors.border,
                        backgroundColor: selected ? theme.colors.primary : theme.colors.card,
                      }}
                    >
                      <ThemedText
                        variant="sm"
                        weight="semibold"
                        style={{
                          color: selected
                            ? theme.colors.primaryForeground
                            : theme.colors.foreground,
                        }}
                      >
                        {c}
                      </ThemedText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={{ gap: theme.spacing.xs }}>
              <TextInput
                label={t("accounts.initial_balance")}
                placeholder="0"
                keyboardType="decimal-pad"
                value={initialBalance}
                onChangeText={setInitialBalance}
                returnKeyType="done"
              />
              <ThemedText variant="xs" color="mutedForeground">
                {t("onboarding.setup_initial_balance_hint")}
              </ThemedText>
            </View>
          </Card>

          <View style={{ gap: theme.spacing.sm }}>
            <Button
              isFullWidth
              loading={saving}
              disabled={saving}
              onPress={() => void handleContinueOffline()}
              style={{ height: 52 }}
            >
              {t("auth.continue_offline")}
            </Button>
            <Button
              variant="outline"
              isFullWidth
              disabled={saving}
              onPress={() => router.replace("/auth/login")}
              style={{ height: 52 }}
            >
              {t("onboarding.setup_login")}
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedSafeAreaView>
  );
}
