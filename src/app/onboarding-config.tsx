// src/app/onboarding-config.tsx

import { useTheme } from "@/contexts/theme-context";
import { initializeAccount } from "@/features/accounts/services";
import { useAppStore } from "@/stores/app-store";
import { useDevice } from "@/hooks/use-device";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, View, TouchableOpacity } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Toast from "react-native-toast-message";

// i18n
import { useTranslation } from "react-i18next";

// Ajouter l'import du LanguageSelector
import { LanguageSelector } from "@/components/shared/LanguageSelector";
import {
  ACCOUNT_TYPES,
  accountTypeAccent,
  accountTypeIcon,
  accountTypeLabel,
  type AccountType,
} from "@/features/accounts/components/AccountCard";

// Composants UI
import Button from "@/components/ui/button";
import SafeAreaView from "@/components/ui/safe-area-view";
import Spacer from "@/components/ui/spacer";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import { Ionicons } from "@expo/vector-icons";
import { ScrollView } from "@/components/ui";
import { ScreenGuide } from "@/components/ui/screen-guide";

const CURRENCIES = ["XOF", "XAF", "EUR", "USD", "NGN", "GHS", "MAD", "DZD"] as const;

export default function OnboardingConfig() {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { setCurrentUser, setCurrentAccount } = useAppStore();
  const { deviceId } = useDevice();

  const [step, setStep] = useState(0);
  const [userName, setUserName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("personal");
  const [phoneNumber, setPhoneNumber] = useState<string | number>("");
  const [currency, setCurrency] = useState<string>("XOF");
  const [initialBalance, setInitialBalance] = useState("");
  const [loading, setLoading] = useState(false);

  const steps = [
    { title: t("onboarding_config.step_identity"), icon: "person-outline" },
    { title: t("onboarding_config.step_account"), icon: "business-outline" },
    { title: t("onboarding_config.step_balance"), icon: "wallet-outline" },
    { title: t("onboarding_config.step_currency"), icon: "cash-outline" },
  ];

  const handleNext = () => {
    if (step < steps.length - 1) {
      setStep(step + 1);
    } else {
      handleComplete();
    }
  };

  const handleComplete = async () => {
    if (!userName.trim() || !accountName.trim()) {
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t(
          "onboarding_config.required_fields",
          "Veuillez renseigner votre nom et le nom du compte."
        ),
      });
      return;
    }
    try {
      setLoading(true);
      const normalizedBalance = initialBalance.replace(",", ".").trim();
      const parsedInitialBalance = Math.max(0, parseFloat(normalizedBalance) || 0);
      const { user, account } = await initializeAccount(
        userName.trim(),
        accountName.trim(),
        phoneNumber.toString().trim(),
        accountType,
        currency,
        parsedInitialBalance,
        deviceId
      );
      setCurrentUser(user);
      setCurrentAccount(account);

      // If the user is also signed in with Firebase (e.g. re-authenticating),
      // link the newly created local user profile to the Firebase identity.
      try {
        const authService = (await import("@/services/auth/AuthService")).authService;
        const authUser = authService.getCurrentUser();
        if (authUser && authUser.uid !== "local") {
          const { linkFirebaseIdentity } = await import("@/features/users/identity.service");
          await linkFirebaseIdentity(
            {
              uid: authUser.uid,
              email: authUser.email,
              displayName: authUser.displayName,
              phoneNumber: authUser.phoneNumber,
              photoURL: authUser.photoURL,
            },
            { localUserId: user.id }
          );
        }
      } catch {
        // Identity linking is best-effort; onboarding data is preserved.
      }

      await AsyncStorage.setItem("hasCompletedOnboarding", "true");
      router.replace("/(tabs)/dashboard");
    } catch (error) {
      console.error("Setup error:", error);
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("onboarding_config.setup_error", "Impossible de créer le compte pour le moment."),
      });
    } finally {
      setLoading(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case 0:
        return (
          <View style={{ gap: theme.spacing.lg }}>
            <ThemedText variant="lg" weight="semibold">
              {t("onboarding_config.whats_your_name")}
            </ThemedText>
            <TextInput
              placeholder={t("onboarding_config.name_placeholder")}
              value={userName}
              onChangeText={setUserName}
              label={t("auth.full_name")}
              leftIcon={
                <Ionicons name="person-outline" size={20} color={theme.colors.mutedForeground} />
              }
            />
            <TextInput
              placeholder={t("onboarding_config.phone_placeholder")}
              value={phoneNumber.toString() || ""}
              onChangeText={setPhoneNumber}
              label={t("settings.phone")}
              keyboardType="phone-pad"
              leftIcon={
                <Ionicons name="call-outline" size={20} color={theme.colors.mutedForeground} />
              }
            />
            {/* Sélecteur de langue dans l'onboarding */}
            <View style={{ marginTop: theme.spacing.sm }}>
              <ThemedText variant="sm" weight="medium" style={{ marginBottom: theme.spacing.xs }}>
                {t("settings.language")}
              </ThemedText>
              <LanguageSelector />
            </View>

            <Spacer height={theme.spacing.sm} />
            <ThemedText variant="sm" color="mutedForeground">
              {t("onboarding_config.name_hint")}
            </ThemedText>
          </View>
        );

      case 1:
        return (
          <View style={{ gap: theme.spacing.lg }}>
            <ThemedText variant="lg" weight="semibold">
              {t("onboarding_config.choose_account_name")}
            </ThemedText>
            <ThemedText variant="sm" color="mutedForeground">
              {t("accounts.subtitle")}
            </ThemedText>
            <TextInput
              placeholder={t("onboarding_config.account_name_placeholder")}
              value={accountName}
              onChangeText={setAccountName}
              label={t("onboarding_config.account_name")}
              leftIcon={
                <Ionicons name="business-outline" size={20} color={theme.colors.mutedForeground} />
              }
            />

            <Spacer height={theme.spacing.sm} />

            <ThemedText variant="sm" weight="medium" style={{ marginBottom: theme.spacing.xs }}>
              {t("settings.account_type")}
            </ThemedText>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: theme.spacing.sm,
              }}
            >
              {ACCOUNT_TYPES.map((tp) => {
                const selected = accountType === tp;
                const accent = accountTypeAccent(theme, tp);
                return (
                  <TouchableOpacity
                    key={tp}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setAccountType(tp)}
                    style={{
                      width: "31.5%",
                      alignItems: "center",
                      gap: 6,
                      paddingVertical: theme.spacing.md,
                      paddingHorizontal: theme.spacing.xs,
                      borderRadius: theme.borderRadius.md,
                      borderWidth: selected ? 2 : 1,
                      borderColor: selected ? accent : theme.colors.border,
                      backgroundColor: selected ? accent + "14" : theme.colors.card,
                    }}
                  >
                    <Ionicons
                      name={accountTypeIcon(tp) as any}
                      size={22}
                      color={selected ? accent : theme.colors.mutedForeground}
                    />
                    <ThemedText
                      variant="xs"
                      weight={selected ? "bold" : "medium"}
                      numberOfLines={1}
                      style={{ textAlign: "center" }}
                    >
                      {accountTypeLabel(tp, t)}
                    </ThemedText>
                  </TouchableOpacity>
                );
              })}
            </View>
            <ThemedText variant="xs" color="mutedForeground">
              {accountType === "business"
                ? t("onboarding_config.business_desc")
                : accountType === "family"
                  ? t("onboarding_config.family_desc")
                  : t("onboarding_config.personal_desc")}
            </ThemedText>
          </View>
        );

      case 2:
        return (
          <View style={{ gap: theme.spacing.lg }}>
            <ThemedText variant="lg" weight="semibold">
              {t("onboarding_config.whats_your_balance")}
            </ThemedText>
            <TextInput
              placeholder={t("onboarding_config.balance_placeholder")}
              value={initialBalance}
              onChangeText={setInitialBalance}
              label={t("onboarding_config.initial_balance")}
              keyboardType="numeric"
              leftIcon={
                <Ionicons name="wallet-outline" size={20} color={theme.colors.mutedForeground} />
              }
            />
            <Spacer height={theme.spacing.sm} />
            <ThemedText variant="sm" color="mutedForeground">
              {t("onboarding_config.balance_hint")}
            </ThemedText>
          </View>
        );

      case 3:
        return (
          <View style={{ gap: theme.spacing.lg }}>
            <ThemedText variant="lg" weight="semibold">
              {t("onboarding_config.choose_currency")}
            </ThemedText>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm }}>
              {CURRENCIES.map((curr) => {
                const selected = currency === curr;
                return (
                  <TouchableOpacity
                    key={curr}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={{
                      width: "23%",
                      paddingVertical: theme.spacing.md,
                      borderRadius: theme.borderRadius.md,
                      borderWidth: selected ? 2 : 1,
                      borderColor: selected ? theme.colors.primary : theme.colors.border,
                      backgroundColor: selected ? theme.colors.primary + "14" : theme.colors.card,
                      alignItems: "center",
                    }}
                    onPress={() => setCurrency(curr)}
                  >
                    <Ionicons
                      name={selected ? "checkmark-circle" : "ellipse-outline"}
                      size={20}
                      color={selected ? theme.colors.primary : theme.colors.mutedForeground}
                    />
                    <ThemedText variant="base" weight="bold" style={{ marginTop: 6 }}>
                      {curr}
                    </ThemedText>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
              {t("onboarding_config.currency_hint")}
            </ThemedText>
          </View>
        );

      default:
        return null;
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="profile_config" />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          padding: theme.spacing.lg,
          paddingBottom: theme.spacing.xl * 2,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Indicateur de progression */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: theme.spacing.sm,
            marginBottom: theme.spacing.xl,
            marginTop: Platform.OS === "ios" ? 0 : theme.spacing.md,
          }}
        >
          {steps.map((_, index) => (
            <View
              key={index}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: index <= step ? theme.colors.primary : theme.colors.border,
              }}
            />
          ))}
        </View>

        {/* Header */}
        <View style={{ marginBottom: theme.spacing.xl }}>
          <ThemedText variant="2xl" weight="bold">
            {steps[step].title}
          </ThemedText>
          <ThemedText variant="base" color="mutedForeground">
            {t("onboarding_config.step_prefix")} {step + 1} {t("onboarding_config.step_of")}{" "}
            {steps.length}
          </ThemedText>
        </View>

        {/* Contenu */}
        {renderStep()}

        <Spacer height={theme.spacing.xl} />

        {/* Boutons */}
        <View
          style={{
            marginTop: "auto",
            flexDirection: "row",
            gap: theme.spacing.md,
          }}
        >
          {step > 0 && (
            <Button variant="outline" style={{ flex: 1 }} onPress={() => setStep(step - 1)}>
              {t("common.back")}
            </Button>
          )}
          <Button
            style={{ flex: step > 0 ? 2 : 1 }}
            onPress={handleNext}
            disabled={
              loading || (step === 0 && !userName.trim()) || (step === 1 && !accountName.trim())
            }
          >
            {loading
              ? t("common.loading")
              : step === steps.length - 1
                ? t("common.finish")
                : t("common.continue")}
          </Button>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
