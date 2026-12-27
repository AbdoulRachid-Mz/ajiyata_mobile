// src/app/auth/login.tsx

import Button from "@/components/ui/button";
import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import { useAuth } from "@/contexts/auth-context";
import { useTheme } from "@/contexts/theme-context";
import { useBiometricAuth } from "@/hooks/use-biometric-auth";
import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAppStore } from "@/stores/app-store";
import {
  ONBOARDING_STORAGE_KEY,
  shouldRedirectAwayFromAuth,
} from "@/features/onboarding/onboarding-flow";
import {
  ensureGuestLocalWorkspace,
  ensureLocalWorkspaceForAuthUser,
} from "@/features/onboarding/local-workspace";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { z } from "zod";
import { Image } from "@/components/ui";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

const loginSchema = z.object({
  email: z.string().email("auth.invalid_email"),
  password: z.string().min(6, "auth.password_too_short"),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function LoginScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { t } = useTranslation();
  const { login, loginWithGoogle, isLoading, isInitialized, isAuthenticated } = useAuth();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);
  const redirectedRef = useRef(false);
  const [showPassword, setShowPassword] = useState(false);
  const { isBiometricAvailable, isBiometricEnabled, toggleBiometric } = useBiometricAuth();

  // One-shot guard: never ping-pong between index/login for an authenticated
  // user whose workspace is ready.
  useEffect(() => {
    if (redirectedRef.current) return;
    if (
      shouldRedirectAwayFromAuth({
        isInitialized,
        isAuthenticated,
        hasWorkspace: !!(currentUser && currentAccount),
      })
    ) {
      redirectedRef.current = true;
      router.replace("/(tabs)/dashboard");
    }
  }, [isInitialized, isAuthenticated, currentUser, currentAccount, router]);

  const goDashboard = () => {
    redirectedRef.current = true;
    router.replace("/(tabs)/dashboard");
  };

  const finishAuth = async (workspaceUser: any, fallbackName?: string) => {
    const workspace = await ensureLocalWorkspaceForAuthUser(workspaceUser, {
      userName: workspaceUser?.displayName || fallbackName || t("auth.local_user"),
      accountName: t("auth.guest_account_name", "Mon portefeuille"),
    });
    if (!workspace) {
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("auth.local_init_failed", "Impossible d'initialiser votre espace local."),
      });
      return;
    }
    await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
    goDashboard();
  };

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const handleSkipAuth = async () => {
    const workspace = await ensureGuestLocalWorkspace({
      userName: t("auth.local_user", "Utilisateur local"),
      accountName: t("auth.guest_account_name", "Mon portefeuille"),
    });
    if (!workspace) {
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("auth.local_init_failed", "Impossible d'initialiser votre espace local."),
      });
      return;
    }
    await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
    goDashboard();
  };

  const onSubmit = async (data: LoginFormData) => {
    const response = await login(data);
    if (response.success) {
      await finishAuth(response.data, data.email.split("@")[0]);

      if (isBiometricAvailable && !isBiometricEnabled) {
        Alert.alert(t("auth.secure_account"), t("auth.biometric_prompt"), [
          { text: t("common.later"), style: "cancel" },
          {
            text: t("auth.enable"),
            onPress: async () => {
              const success = await toggleBiometric(true);
              if (!success) {
                Toast.show({ type: "error", text1: t("common.error") });
              }
            },
          },
        ]);
      }
    } else {
      const msg = response.error || t("auth.login_failed");
      setError("password", { type: "manual", message: msg });
      Toast.show({ type: "error", text1: t("common.error"), text2: msg });
    }
  };

  const handleGoogleLogin = async () => {
    const response = await loginWithGoogle();
    if (response.success) {
      await finishAuth(response.data);
    } else {
      const msg = response.error || t("auth.google_login_failed");
      Toast.show({ type: "error", text1: t("common.error"), text2: msg });
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, padding: theme.spacing.lg }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ alignItems: "flex-end" }}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={handleSkipAuth}
              style={{ paddingHorizontal: 12, paddingVertical: 8 }}
            >
              <ThemedText variant="sm" weight="semibold" style={{ color: theme.colors.primary }}>
                {t("auth.continue_offline", "Continuer sans compte")}
              </ThemedText>
            </TouchableOpacity>
          </View>
          <View
            style={{
              marginBottom: theme.spacing.xl,
              marginTop: theme.spacing.sm,
            }}
          >
            <View style={{ alignItems: "center", marginBottom: theme.spacing.lg }}>
              <Image
                source={require("@/assets/primary.png")}
                style={{ width: "100%", height: 215, borderRadius: 12 }}
              />
            </View>
            <ThemedText variant="3xl" weight="bold" style={{ textAlign: "center" }}>
              {t("auth.login_title")}
            </ThemedText>
            <ThemedText
              variant="base"
              color="mutedForeground"
              style={{ textAlign: "center", marginTop: 8 }}
            >
              {t("auth.login_subtitle")}
            </ThemedText>
          </View>

          <View style={{ paddingHorizontal: theme.spacing.sm }}>
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, value } }) => (
                <TextInput
                  label={t("auth.email")}
                  placeholder={t("auth.email_placeholder")}
                  value={value}
                  onChangeText={onChange}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  error={!!errors.email}
                  containerStyle={{ marginBottom: theme.spacing.md }}
                  leftIcon={
                    <Ionicons name="mail-outline" size={20} color={theme.colors.mutedForeground} />
                  }
                />
              )}
            />
            {errors.email && (
              <ThemedText
                variant="xs"
                style={{
                  color: theme.colors.destructive,
                  marginBottom: theme.spacing.sm,
                }}
              >
                {t(errors.email.message as string)}
              </ThemedText>
            )}

            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, value } }) => (
                <TextInput
                  label={t("auth.password")}
                  placeholder={t("auth.password_placeholder")}
                  value={value}
                  onChangeText={onChange}
                  secureTextEntry={!showPassword}
                  error={!!errors.password}
                  containerStyle={{ marginBottom: theme.spacing.md }}
                  leftIcon={
                    <Ionicons
                      name="lock-closed-outline"
                      size={20}
                      color={theme.colors.mutedForeground}
                    />
                  }
                  rightIcon={
                    <TouchableOpacity
                      accessibilityLabel={t(
                        showPassword ? "auth.hide_password" : "auth.show_password"
                      )}
                      accessibilityRole="button"
                      onPress={() => setShowPassword(!showPassword)}
                    >
                      <Ionicons
                        name={showPassword ? "eye-outline" : "eye-off-outline"}
                        size={20}
                        color={theme.colors.mutedForeground}
                      />
                    </TouchableOpacity>
                  }
                />
              )}
            />
            {errors.password && (
              <ThemedText
                variant="xs"
                style={{
                  color: theme.colors.destructive,
                  marginBottom: theme.spacing.sm,
                }}
              >
                {t(errors.password.message as string)}
              </ThemedText>
            )}

            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => router.push("/auth/forgot-password")}
              style={{ alignSelf: "flex-end", marginBottom: theme.spacing.lg }}
            >
              <ThemedText variant="sm" color="primary" weight="semibold">
                {t("auth.forgot_password")}
              </ThemedText>
            </TouchableOpacity>

            <Button
              size="lg"
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
              disabled={isLoading}
              style={{
                marginBottom: theme.spacing.md,
                borderRadius: theme.borderRadius.xl,
                flex: 1,
              }}
              isFullWidth
            >
              {isLoading ? t("common.loading") : t("auth.sign_in")}
            </Button>

            {/* {isBiometricAvailable && (
              <TouchableOpacity accessibilityRole="button"
                onPress={handleBiometricLogin}
                disabled={isBiometricLoading || isLoading}
                style={{
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: theme.spacing.md,
                  paddingHorizontal: theme.spacing.lg,
                  borderRadius: theme.borderRadius.md,
                  backgroundColor: isBiometricEnabled
                    ? theme.colors.primary + "20"
                    : theme.colors.muted,
                  borderWidth: 1,
                  borderColor: isBiometricEnabled
                    ? theme.colors.primary
                    : theme.colors.border,
                  marginBottom: theme.spacing.lg,
                  opacity: isBiometricLoading || isLoading ? 0.5 : 1,
                }}
              >
                {isBiometricLoading ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.primary}
                  />
                ) : (
                  <>
                    <Ionicons
                      name="finger-print-outline"
                      size={24}
                      color={
                        isBiometricEnabled
                          ? theme.colors.primary
                          : theme.colors.mutedForeground
                      }
                    />
                    <ThemedText
                      style={{ marginLeft: 8 }}
                      color={isBiometricEnabled ? "primary" : "mutedForeground"}
                      weight={isBiometricEnabled ? "semibold" : "normal"}
                    >
                      {isBiometricEnabled
                        ? t("auth.biometric_login")
                        : t("auth.biometric_disabled")}
                    </ThemedText>
                    {!isBiometricEnabled && (
                      <ThemedText
                        variant="xs"
                        color="mutedForeground"
                        style={{ marginLeft: 2 }}
                      >
                        {t("auth.enable_in_settings")}
                      </ThemedText>
                    )}
                  </>
                )}
              </TouchableOpacity>
            )} */}

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginBottom: theme.spacing.lg,
              }}
            >
              <View
                style={{
                  flex: 1,
                  height: 1,
                  backgroundColor: theme.colors.border,
                }}
              />
              <ThemedText
                variant="sm"
                color="mutedForeground"
                style={{ marginHorizontal: theme.spacing.md }}
              >
                {t("auth.or_continue_with")}
              </ThemedText>
              <View
                style={{
                  flex: 1,
                  height: 1,
                  backgroundColor: theme.colors.border,
                }}
              />
            </View>

            <Button
              variant="outline"
              size="lg"
              onPress={handleGoogleLogin}
              disabled={isLoading}
              loading={isLoading}
              style={{
                borderRadius: theme.borderRadius.xl,
                height: 52,
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              }}
              isFullWidth={true}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: "#EA433518",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="logo-google" size={18} color="#EA4335" />
                </View>
                <ThemedText variant="base" weight="semibold" color="foreground">
                  {t("auth.google")}
                </ThemedText>
              </View>
            </Button>
          </View>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "center",
              marginTop: theme.spacing.xl,
            }}
          >
            <ThemedText color="mutedForeground">{t("auth.no_account")} </ThemedText>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => router.push("/auth/register")}
            >
              <ThemedText color="primary" weight="bold">
                {t("auth.create_account")}
              </ThemedText>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
