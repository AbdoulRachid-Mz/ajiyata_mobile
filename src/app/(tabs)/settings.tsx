// src/app/(tabs)/settings.tsx

import Button from "@/components/ui/button";
import { forwardIconName } from "@/lib/rtl";
import Card from "@/components/ui/card";
import Drawer from "@/components/ui/drawer";
import SafeAreaView from "@/components/ui/safe-area-view";
import ScrollView from "@/components/ui/scroll-view";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import { TimePicker } from "@/components/ui/time-picker";
import ThemedView from "@/components/ui/view";
import { useAuth } from "@/contexts/auth-context";
import { useSync } from "@/contexts/sync-context";
import { useTheme } from "@/contexts/theme-context";
import { useAdmin } from "@/contexts/admin-context";
import { useAppConfig } from "@/contexts/app-config-context";
import { refreshAndCacheConfig } from "@/features/app-management/settings.service";
import { evaluateUpdate } from "@/features/app-management/version-core";
import { Linking } from "react-native";
import { useAccounts, useSwitchAccount } from "@/features/accounts/hooks";
import { useUpdateUser } from "@/features/users/hooks";
import type { Country } from "@/lib/countries";
import { countries, getDefaultCountry } from "@/lib/countries";
import { useAppStore } from "@/stores/app-store";
import { useUIStore } from "@/stores/ui-store";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Switch,
  TouchableOpacity,
  View,
} from "react-native";
import type { ScrollView as RNScrollView } from "react-native";

import { LanguageSelector } from "@/components/shared/LanguageSelector";
import { NotificationPolicyCard } from "@/components/settings/NotificationPolicyCard";
import { getWidgetAmountsVisible } from "@/features/widgets/widget-settings.repository";
import { syncWidgetAmountsPreference } from "@/features/widgets/widget-snapshot.service";
import {
  accountTypeAccent,
  accountTypeIcon,
  accountTypeLabel,
} from "@/features/accounts/components/AccountCard";
import { formatCurrency } from "@/lib/formatters/currency";
import {
  getNotificationSoundConfig,
  NOTIFICATION_SOUND_PRESETS,
  pickCustomNotificationSound,
  saveNotificationSoundConfig,
  type NotificationSoundConfig,
} from "@/features/notifications/notification-sound";

const isExpoGo = Constants.appOwnership === "expo";
let Notifications: any = null;

if (!isExpoGo) {
  try {
    Notifications = require("expo-notifications");
  } catch {
    console.log("expo-notifications non disponible");
  }
}

import { useTranslation } from "react-i18next";
import { ScreenGuide } from "@/components/ui/screen-guide";

type SettingsSectionId =
  | "profile"
  | "accounts"
  | "display"
  | "application"
  | "data"
  | "privacy"
  | "information"
  | "account";

const SETTINGS_SECTIONS: ReadonlyArray<{ id: SettingsSectionId; labelKey: string }> = [
  { id: "profile", labelKey: "settings.profile" },
  { id: "accounts", labelKey: "settings.financial_accounts" },
  { id: "display", labelKey: "settings.display_preferences" },
  { id: "application", labelKey: "settings.application" },
  { id: "data", labelKey: "settings.data_tools" },
  { id: "privacy", labelKey: "settings.privacy" },
  { id: "information", labelKey: "settings.information" },
  { id: "account", labelKey: "settings.user_account" },
];

function SectionTitle({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <ThemedText variant="lg" weight="semibold" style={{ paddingHorizontal: theme.spacing.xs }}>
      {children}
    </ThemedText>
  );
}

function SettingRow({
  icon,
  label,
  value,
  onPress,
  topBorder = false,
}: {
  icon: string;
  label: string;
  value?: string;
  onPress?: () => void;
  topBorder?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole={onPress ? "button" : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: theme.spacing.sm,
        paddingHorizontal: theme.spacing.xs,
        minHeight: theme.touchTarget.comfortable,
        borderTopWidth: topBorder ? 1 : 0,
        borderTopColor: theme.colors.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, flex: 1 }}>
        <Ionicons name={icon as any} size={20} color={theme.colors.foreground} />
        <ThemedText numberOfLines={1}>{label}</ThemedText>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.xs }}>
        {value ? (
          <ThemedText color="mutedForeground" numberOfLines={1}>
            {value}
          </ThemedText>
        ) : null}
        {onPress ? (
          <Ionicons name={forwardIconName()} size={16} color={theme.colors.mutedForeground} />
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { theme, isDark, toggleTheme } = useTheme();
  const router = useRouter();
  const { isAdmin } = useAdmin();
  const { installed } = useAppConfig();
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const {
    currentUser,
    setCurrentUser,
    currentAccount,
    setCurrentAccount,
    isAppLockEnabled,
    setAppLockEnabled,
    reminderEnabled,
    setReminderEnabled,
    reminderTime,
    lockTimeoutMinutes,
    setLockTimeoutMinutes,
    setReminderTime,
  } = useAppStore();
  const {
    user,
    isAuthenticated,
    logout,
    updateProfile,
    enableBiometric,
    disableBiometric,
    isBiometricEnabled,
    isBiometricAvailable,
  } = useAuth();
  const {
    isSyncing,
    hasCloudData,
    lastBackupDate,
    lastRestoreDate,
    backupToCloud,
    restoreFromCloud,
    deleteLocalData,
    deleteCloudData,
    syncEnabled,
    setSyncEnabled,
    pendingCount,
    failedCount,
  } = useSync();
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [isLockTimeoutPickerOpen, setIsLockTimeoutPickerOpen] = useState(false);

  useEffect(() => {
    const checkBiometrics = async () => {
      const result = await isBiometricAvailable();
      setBiometricAvailable(result.available);
    };
    checkBiometrics();
  }, [isBiometricAvailable]);

  const updateUser = useUpdateUser();
  const switchAccount = useSwitchAccount();
  const accountsQuery = useAccounts(currentUser?.id ?? "");
  const userAccounts = accountsQuery.data?.data ?? [];
  const accountsCount = userAccounts.length > 0 ? userAccounts.length : null;
  const { setTabBarVisible } = useUIStore();
  const scrollRef = useRef<RNScrollView>(null);
  const sectionOffsetsRef = useRef<Partial<Record<SettingsSectionId, number>>>({});
  const scrollMetricsRef = useRef({ contentHeight: 0, layoutHeight: 0 });
  const lastScrollY = useRef(0);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("profile");

  const updateActiveSection = (scrollY: number) => {
    const offsets = sectionOffsetsRef.current;
    const threshold = scrollY + 32;
    let current: SettingsSectionId = SETTINGS_SECTIONS[0].id;
    for (const section of SETTINGS_SECTIONS) {
      const offset = offsets[section.id];
      if (offset != null && offset <= threshold) current = section.id;
    }
    // The last section may not reach the top when the content is short:
    // mark it active once the scroll view is at the bottom.
    const { contentHeight, layoutHeight } = scrollMetricsRef.current;
    if (contentHeight > 0 && layoutHeight > 0 && scrollY + layoutHeight >= contentHeight - 24) {
      current = SETTINGS_SECTIONS[SETTINGS_SECTIONS.length - 1].id;
    }
    setActiveSection((prev) => (prev === current ? prev : current));
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const currentScrollY = event.nativeEvent.contentOffset.y;
    updateActiveSection(Math.max(0, currentScrollY));
    if (currentScrollY < 0) return;
    if (currentScrollY > lastScrollY.current + 10) {
      setTabBarVisible(false);
    } else if (currentScrollY < lastScrollY.current - 10) {
      setTabBarVisible(true);
    }
    lastScrollY.current = currentScrollY;
  };

  const scrollToSection = (id: SettingsSectionId) => {
    const offset = sectionOffsetsRef.current[id];
    setActiveSection(id);
    if (offset == null) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, offset - theme.spacing.md), animated: true });
  };

  const captureSectionOffset = (id: SettingsSectionId) => (event: LayoutChangeEvent) => {
    sectionOffsetsRef.current[id] = event.nativeEvent.layout.y;
  };

  // States for modals and editing
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);
  const [isCurrencyPickerOpen, setIsCurrencyPickerOpen] = useState(false);
  const [isAccountTypePickerOpen, setIsAccountTypePickerOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isTimePickerOpen, setIsTimePickerOpen] = useState(false);
  const [widgetAmountsVisible, setWidgetAmountsVisible] = useState(false);
  const [deleteOptions, setDeleteOptions] = useState({
    local: false,
    cloud: false,
    account: false,
  });

  // Détermination initiale des valeurs avec fallback sur Auth user si AppStore user est incomplet
  const initialName = currentUser?.name || user?.displayName || "";
  const initialPhone = currentUser?.phoneNumber || user?.phoneNumber || "";
  const initialCountry = currentUser?.country || "NE";
  const initialCurrency = currentUser?.defaultCurrency || "XOF";

  const [editingName, setEditingName] = useState(initialName);
  const [editingPhone, setEditingPhone] = useState(initialPhone);
  const [selectedCountry, setSelectedCountry] = useState<Country>(
    getDefaultCountry(initialCountry)
  );
  const [selectedCurrency, setSelectedCurrency] = useState(initialCurrency);

  useEffect(() => {
    let cancelled = false;
    void getWidgetAmountsVisible().then((visible) => {
      if (!cancelled) setWidgetAmountsVisible(visible);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Synchronisation sécurisée dès que currentUser ou Auth User change
  useEffect(() => {
    const nameToSet = currentUser?.name || user?.displayName || "";
    const phoneToSet = currentUser?.phoneNumber || user?.phoneNumber || "";
    const countryToSet = currentUser?.country || "NE";
    const currencyToSet = currentUser?.defaultCurrency || "XOF";

    if (nameToSet) setEditingName(nameToSet);
    if (phoneToSet) setEditingPhone(phoneToSet);
    if (countryToSet) setSelectedCountry(getDefaultCountry(countryToSet));
    if (currencyToSet) setSelectedCurrency(currencyToSet);
  }, [currentUser, user]);

  const handleSaveProfile = async () => {
    const userId = currentUser?.id || user?.uid;
    if (!userId) {
      Alert.alert(t("common.error"), "Utilisateur non identifié.");
      return;
    }

    try {
      // 1. Mise à jour dans la base locale / distante via la mutation
      await updateUser.mutateAsync({
        userId: userId,
        updates: {
          name: editingName,
          phoneNumber: editingPhone,
          country: selectedCountry.code,
          defaultCurrency: selectedCurrency,
        },
      });

      // 2. Mise à jour du profil Firebase / Auth context
      await updateProfile({
        displayName: editingName,
        phoneNumber: editingPhone,
      });

      // 3. Mise à jour immédiate du store global Zustand pour éviter le reset UI
      if (currentUser) {
        setCurrentUser({
          ...currentUser,
          name: editingName,
          phoneNumber: editingPhone,
          country: selectedCountry.code,
          defaultCurrency: selectedCurrency,
        });
      }

      Alert.alert(t("common.success"), t("settings.profile_updated"));
    } catch (error) {
      console.error("Erreur mise à jour profil:", error);
      Alert.alert(t("common.error"), "Impossible de mettre à jour le profil.");
    }
  };

  const handleSwitchAccountFromSettings = async (accountId: string) => {
    if (!currentUser?.id) return;
    if (accountId === currentAccount?.id) {
      setIsAccountTypePickerOpen(false);
      return;
    }
    try {
      await switchAccount.mutateAsync({ accountId, userId: currentUser.id });
      setIsAccountTypePickerOpen(false);
    } catch (error) {
      console.error("Erreur changement de compte:", error);
      Alert.alert(
        t("common.error"),
        t("settings.account_switch_error", "Impossible de changer de compte.")
      );
    }
  };

  const handleLogout = async () => {
    const response = await logout();
    if (response.success) {
      setCurrentUser(null);
      setCurrentAccount(null);
    }
  };

  const handleDeleteData = async () => {
    if (!deleteOptions.local && !deleteOptions.cloud && !deleteOptions.account) {
      Alert.alert(t("common.error"), t("settings.delete_select_one"));
      return;
    }

    Alert.alert(t("settings.delete_confirm_title"), t("settings.delete_confirm_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          setIsDeleteModalOpen(false);

          try {
            if (deleteOptions.local) {
              await deleteLocalData();
            }

            if (deleteOptions.cloud && isAuthenticated) {
              await deleteCloudData();
            }

            if (deleteOptions.account && isAuthenticated) {
              await logout();
              setCurrentUser(null);
              setCurrentAccount(null);
            }

            setDeleteOptions({ local: false, cloud: false, account: false });
            Alert.alert(t("common.success"), t("settings.delete_success"));
          } catch {
            Alert.alert(t("common.error"), t("settings.delete_error"));
          }
        },
      },
    ]);
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const snapshot = await refreshAndCacheConfig();
      const decision = evaluateUpdate(installed, snapshot.versions, snapshot.settings);
      if (decision.status === "up_to_date") {
        Alert.alert(t("app_management.check_updates"), t("app_management.up_to_date"));
        return;
      }
      const latest = decision.latest;
      const url =
        decision.action === "store"
          ? latest?.storeUrl
          : decision.action === "download" || decision.action === "web"
            ? latest?.downloadUrl
            : null;
      if (!url) {
        Alert.alert(t("app_management.update_title"), t("app_management.update_unavailable"));
        return;
      }
      Alert.alert(
        t("app_management.update_title"),
        t("app_management.update_available_message", { version: latest?.version ?? "" }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("app_management.update_now"),
            onPress: () => {
              void Linking.openURL(url).catch(() => {});
            },
          },
        ]
      );
    } catch {
      Alert.alert(t("common.error"), t("app_management.check_update_failed"));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleBackup = async () => {
    Alert.alert(t("settings.backup_title"), t("settings.backup_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("settings.backup_confirm"),
        onPress: async () => {
          const result = await backupToCloud();
          if (result.success) {
            Alert.alert(t("common.success"), result.message);
          } else {
            Alert.alert(t("common.error"), result.message);
          }
        },
      },
    ]);
  };

  const handleRestore = async () => {
    Alert.alert(t("settings.restore_title"), t("settings.restore_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("settings.restore_confirm"),
        style: "destructive",
        onPress: async () => {
          const result = await restoreFromCloud();
          if (result.success) {
            Alert.alert(t("common.success"), result.message);
          } else {
            Alert.alert(t("common.error"), result.message);
          }
        },
      },
    ]);
  };

  const currencies = ["XOF", "XAF", "EUR", "USD", "NGN", "GHS", "MAD", "DZD"];

  const handleToggleWidgetAmounts = async (value: boolean) => {
    setWidgetAmountsVisible(value);
    try {
      await syncWidgetAmountsPreference(value);
    } catch {
      // Best-effort preference sync; never block the settings toggle.
    }
  };

  const handleNotificationPermission = async (value: boolean) => {
    if (!value) {
      setReminderEnabled(value);
      return;
    }

    if (isExpoGo) {
      Alert.alert(t("common.not_available"), t("notifications.expo_go_warning"));
      return;
    }

    try {
      if (!Notifications) {
        Alert.alert(t("common.not_available"), t("common.not_available"));
        return;
      }

      const { status } = await Notifications.getPermissionsAsync();
      if (status !== "granted") {
        const { status: newStatus } = await Notifications.requestPermissionsAsync();
        if (newStatus !== "granted") {
          Alert.alert(t("common.error"), t("settings.permission_denied"));
          return;
        }
      }
      setReminderEnabled(value);
    } catch (error) {
      console.error("Erreur de permission:", error);
      Alert.alert(t("common.error"), t("common.error"));
    }
  };

  const switchTrack = {
    false: theme.colors.border,
    true: theme.colors.primary,
  };
  const avatarLabel = (editingName || currentUser?.name || user?.displayName || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const [soundConfig, setSoundConfig] = useState<NotificationSoundConfig>({ preset: "default" });

  useEffect(() => {
    void getNotificationSoundConfig().then(setSoundConfig);
  }, []);

  const handleSelectSound = async (presetId: NotificationSoundConfig["preset"]) => {
    if (presetId === "custom") {
      const picked = await pickCustomNotificationSound();
      if (picked) setSoundConfig(picked);
      return;
    }
    const saved = await saveNotificationSoundConfig({ preset: presetId });
    setSoundConfig(saved);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="settings" />
      <View
        style={{
          backgroundColor: theme.colors.background,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          paddingTop: theme.spacing.sm,
          gap: theme.spacing.sm,
        }}
      >
        <ThemedText variant="2xl" weight="bold" style={{ paddingHorizontal: theme.spacing.lg }}>
          {t("settings.title")}
        </ThemedText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.sm,
            gap: theme.spacing.sm,
            alignItems: "center",
          }}
        >
          {SETTINGS_SECTIONS.map((section) => {
            const active = activeSection === section.id;
            return (
              <TouchableOpacity
                key={section.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => scrollToSection(section.id)}
                style={{
                  minHeight: theme.touchTarget.comfortable,
                  paddingHorizontal: theme.spacing.md,
                  paddingVertical: theme.spacing.xs,
                  borderRadius: theme.borderRadius.full,
                  borderWidth: 1,
                  borderColor: active ? theme.colors.primary : theme.colors.border,
                  backgroundColor: active ? theme.colors.primary : theme.colors.card,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ThemedText
                  variant="sm"
                  weight={active ? "bold" : "medium"}
                  numberOfLines={1}
                  style={{
                    color: active ? theme.colors.primaryForeground : theme.colors.foreground,
                  }}
                >
                  {t(section.labelKey)}
                </ThemedText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: theme.spacing.lg,
          paddingBottom: 120,
          gap: theme.spacing.xl,
        }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onContentSizeChange={(_width, height) => {
          scrollMetricsRef.current.contentHeight = height;
        }}
        onLayout={(event) => {
          scrollMetricsRef.current.layoutHeight = event.nativeEvent.layout.height;
        }}
      >
        {/* A. Profil */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("profile")}>
          <SectionTitle>{t("settings.profile")}</SectionTitle>
          <Card style={{ padding: theme.spacing.md, gap: theme.spacing.md }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.md }}>
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: theme.colors.primary,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ThemedText
                  variant="lg"
                  weight="bold"
                  style={{ color: theme.colors.primaryForeground }}
                >
                  {avatarLabel || "?"}
                </ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText variant="lg" weight="bold" numberOfLines={1}>
                  {editingName || t("settings.profile")}
                </ThemedText>
                <ThemedText variant="sm" color="mutedForeground" numberOfLines={1}>
                  {user?.email || editingPhone || currentUser?.phoneNumber || ""}
                </ThemedText>
              </View>
            </View>

            <TextInput
              label={t("settings.name")}
              value={editingName}
              onChangeText={setEditingName}
              leftIcon={
                <Ionicons name="person-outline" size={20} color={theme.colors.mutedForeground} />
              }
            />
            <TextInput
              label={t("settings.phone")}
              value={editingPhone}
              onChangeText={setEditingPhone}
              keyboardType="phone-pad"
              leftIcon={
                <Ionicons name="call-outline" size={20} color={theme.colors.mutedForeground} />
              }
            />
            <SettingRow
              icon="globe-outline"
              label={t("settings.country")}
              value={`${selectedCountry.flag} ${selectedCountry.name}`}
              onPress={() => setIsCountryPickerOpen(true)}
            />
            <Button onPress={handleSaveProfile} isFullWidth disabled={updateUser.isPending}>
              {updateUser.isPending ? t("common.loading") : t("settings.save_profile")}
            </Button>
          </Card>
        </View>

        {/* B. Comptes financiers */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("accounts")}>
          <SectionTitle>{t("settings.financial_accounts")}</SectionTitle>
          <Card style={{ padding: theme.spacing.md }}>
            <SettingRow
              icon="wallet-outline"
              label={t("accounts.manage")}
              value={accountsCount != null ? `${accountsCount}` : undefined}
              onPress={() => router.push("/accounts" as any)}
            />
            <ThemedText
              variant="xs"
              color="mutedForeground"
              style={{ paddingHorizontal: theme.spacing.xs, paddingBottom: theme.spacing.sm }}
            >
              {t("accounts.subtitle")}
            </ThemedText>
            <SettingRow
              icon={currentAccount ? accountTypeIcon(currentAccount.type) : "business-outline"}
              label={t("settings.active_account", "Compte actif")}
              value={
                currentAccount
                  ? `${currentAccount.name} · ${accountTypeLabel(currentAccount.type, t)}`
                  : t("accounts.empty", "Aucun compte")
              }
              topBorder
              onPress={() => setIsAccountTypePickerOpen(true)}
            />
          </Card>
        </View>

        {/* C. Préférences d'affichage */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("display")}>
          <SectionTitle>{t("settings.display_preferences")}</SectionTitle>
          <Card style={{ padding: theme.spacing.md }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: theme.spacing.sm,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
                <Ionicons name="moon-outline" size={20} color={theme.colors.foreground} />
                <ThemedText>{t("settings.dark_mode")}</ThemedText>
              </View>
              <Switch value={isDark} onValueChange={toggleTheme} trackColor={switchTrack} />
            </View>
            <View
              style={{
                borderTopWidth: 1,
                borderTopColor: theme.colors.border,
                paddingTop: theme.spacing.sm,
              }}
            >
              <LanguageSelector />
            </View>
            <SettingRow
              icon="cash-outline"
              label={t("settings.currency")}
              value={selectedCurrency}
              topBorder
              onPress={() => setIsCurrencyPickerOpen(true)}
            />
          </Card>
        </View>

        {/* D. Application : notifications, synchro, sécurité */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("application")}>
          <SectionTitle>{t("settings.application")}</SectionTitle>

          <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: theme.spacing.sm,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
                <Ionicons name="notifications-outline" size={20} color={theme.colors.foreground} />
                <ThemedText>{t("settings.reminders")}</ThemedText>
              </View>
              <Switch
                value={reminderEnabled}
                onValueChange={handleNotificationPermission}
                trackColor={switchTrack}
              />
            </View>
            {reminderEnabled ? (
              <SettingRow
                icon="time-outline"
                label={t("settings.reminder_time")}
                value={reminderTime}
                topBorder
                onPress={() => setIsTimePickerOpen(true)}
              />
            ) : null}
            <TimePicker
              visible={isTimePickerOpen}
              value={reminderTime || "09:00"}
              onConfirm={(time) => {
                setReminderTime(time);
                setIsTimePickerOpen(false);
              }}
              onClose={() => setIsTimePickerOpen(false)}
            />

            <View
              style={{
                paddingTop: theme.spacing.sm,
                borderTopWidth: 1,
                borderTopColor: theme.colors.border,
                gap: theme.spacing.xs,
              }}
            >
              <ThemedText variant="sm" weight="semibold">
                {t("notifications.sound_title", "Son des notifications")}
              </ThemedText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {NOTIFICATION_SOUND_PRESETS.map((p) => {
                  const active = soundConfig.preset === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => void handleSelectSound(p.id)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: theme.borderRadius.full,
                        borderWidth: 1,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                        backgroundColor: active ? theme.colors.primary + "18" : "transparent",
                      }}
                    >
                      <ThemedText
                        variant="xs"
                        weight={active ? "bold" : "medium"}
                        style={{ color: active ? theme.colors.primary : theme.colors.foreground }}
                      >
                        {p.id === "custom" && soundConfig.customName
                          ? soundConfig.customName
                          : t(p.labelKey, p.fallback)}
                      </ThemedText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </Card>

          <NotificationPolicyCard />

          <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
            <ThemedText variant="base" weight="bold">
              {t("settings.sync")}
            </ThemedText>
            {isAuthenticated ? (
              <>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("settings.cloud_connected")} · {user?.email ?? ""}
                </ThemedText>
                {lastBackupDate ? (
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("settings.last_backup")} : {new Date(lastBackupDate).toLocaleDateString()}
                  </ThemedText>
                ) : null}
                {lastRestoreDate ? (
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("settings.last_restore")} : {new Date(lastRestoreDate).toLocaleDateString()}
                  </ThemedText>
                ) : null}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingVertical: theme.spacing.sm,
                  }}
                >
                  <ThemedText>{t("settings.sync_enabled")}</ThemedText>
                  <Switch
                    value={syncEnabled}
                    onValueChange={(value) => {
                      void setSyncEnabled(value);
                    }}
                    trackColor={switchTrack}
                  />
                </View>
                {pendingCount > 0 || failedCount > 0 ? (
                  <ThemedText variant="sm" color="mutedForeground">
                    {pendingCount} {t("settings.sync_pending")}
                    {failedCount > 0 ? ` · ${failedCount} ${t("settings.sync_failed")}` : ""}
                  </ThemedText>
                ) : null}
                <Button
                  variant="default"
                  onPress={handleBackup}
                  isFullWidth
                  disabled={isSyncing}
                  loading={isSyncing}
                >
                  {t("settings.sync_now")}
                </Button>
                {hasCloudData ? (
                  <Button
                    variant="secondary"
                    onPress={handleRestore}
                    isFullWidth
                    disabled={isSyncing}
                  >
                    {t("settings.restore")}
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("settings.offline_description")}
                </ThemedText>
                <Button variant="default" isFullWidth onPress={() => router.push("/auth/login")}>
                  {t("auth.login")}
                </Button>
              </>
            )}
          </Card>

          {biometricAvailable ? (
            <Card style={{ padding: theme.spacing.md }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingVertical: theme.spacing.sm,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
                  <Ionicons name="finger-print-outline" size={20} color={theme.colors.foreground} />
                  <ThemedText>{t("settings.biometric")}</ThemedText>
                </View>
                <Switch
                  value={isBiometricEnabled}
                  onValueChange={async (value) => {
                    if (value) {
                      const success = await enableBiometric();
                      if (!success) Alert.alert(t("common.error"), t("auth.biometric_failed"));
                    } else {
                      await disableBiometric();
                      setAppLockEnabled(false);
                    }
                  }}
                  trackColor={switchTrack}
                />
              </View>
              {isBiometricEnabled ? (
                <>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingVertical: theme.spacing.sm,
                      borderTopWidth: 1,
                      borderTopColor: theme.colors.border,
                    }}
                  >
                    <View
                      style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}
                    >
                      <Ionicons
                        name="lock-open-outline"
                        size={20}
                        color={theme.colors.foreground}
                      />
                      <ThemedText>{t("settings.app_lock")}</ThemedText>
                    </View>
                    <Switch
                      value={isAppLockEnabled}
                      onValueChange={setAppLockEnabled}
                      trackColor={switchTrack}
                    />
                  </View>
                  {isAppLockEnabled ? (
                    <SettingRow
                      icon="lock-closed-outline"
                      label={t("settings.lock_timeout")}
                      value={`${lockTimeoutMinutes} ${t("settings.minutes")}`}
                      topBorder
                      onPress={() => setIsLockTimeoutPickerOpen(true)}
                    />
                  ) : null}
                </>
              ) : null}
              <TimePicker
                visible={isLockTimeoutPickerOpen}
                value={`${String(lockTimeoutMinutes).padStart(2, "0")}:00`}
                onConfirm={(time) => {
                  const minutes = parseInt(time.split(":")[0], 10);
                  if (!isNaN(minutes) && minutes > 0) setLockTimeoutMinutes(minutes);
                  setIsLockTimeoutPickerOpen(false);
                }}
                onClose={() => setIsLockTimeoutPickerOpen(false)}
              />
            </Card>
          ) : null}
        </View>

        {/* E. Données et outils */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("data")}>
          <SectionTitle>{t("settings.data_tools")}</SectionTitle>
          <Card style={{ padding: theme.spacing.md }}>
            <SettingRow
              icon="download-outline"
              label={t("settings.export")}
              onPress={() => router.push("/export")}
            />
            <SettingRow
              icon="pricetag-outline"
              label={t("settings.categories")}
              topBorder
              onPress={() => router.push("/categories" as any)}
            />
            <SettingRow
              icon="archive-outline"
              label={t("app_management.restore_points_short")}
              topBorder
              onPress={() => router.push("/restore-points" as any)}
            />
            <SettingRow
              icon="stats-chart-outline"
              label={t("stats.title")}
              topBorder
              onPress={() => router.push("/stats" as any)}
            />
          </Card>
        </View>

        {/* E-bis. Confidentialité : montants dans les widgets */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("privacy")}>
          <SectionTitle>{t("settings.privacy")}</SectionTitle>
          <Card style={{ padding: theme.spacing.md, gap: theme.spacing.xs }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: theme.spacing.sm,
                gap: theme.spacing.sm,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.spacing.sm,
                  flex: 1,
                }}
              >
                <Ionicons name="eye-off-outline" size={20} color={theme.colors.foreground} />
                <ThemedText style={{ flex: 1 }}>{t("settings.widget_amounts_visible")}</ThemedText>
              </View>
              <Switch
                accessibilityLabel={t("settings.widget_amounts_visible")}
                value={widgetAmountsVisible}
                onValueChange={(value) => void handleToggleWidgetAmounts(value)}
                trackColor={switchTrack}
              />
            </View>
            <ThemedText variant="xs" color="mutedForeground">
              {t("settings.widget_amounts_hint")}
            </ThemedText>
          </Card>
        </View>

        {/* F. Informations */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("information")}>
          <SectionTitle>{t("settings.information")}</SectionTitle>
          <Card style={{ padding: theme.spacing.md }}>
            <SettingRow
              icon="information-circle-outline"
              label={t("tabs.about")}
              onPress={() => router.push("/about")}
            />
            <SettingRow
              icon="keypad-outline"
              label={t("settings.version")}
              value={
                checkingUpdate
                  ? t("app_management.checking_updates")
                  : `${installed.version}${installed.buildNumber != null ? ` (${installed.buildNumber})` : ""}`
              }
              topBorder
              onPress={() => void handleCheckUpdates()}
            />
            <SettingRow
              icon="document-text-outline"
              label={t("settings.terms_of_use")}
              topBorder
              onPress={() => router.push("/terms")}
            />
            <SettingRow
              icon="lock-closed-outline"
              label={t("settings.privacy_policy")}
              topBorder
              onPress={() => router.push("/privacy")}
            />
            {isAdmin ? (
              <SettingRow
                icon="shield-checkmark-outline"
                label={t("app_management.admin_title")}
                topBorder
                onPress={() => router.push("/admin" as any)}
              />
            ) : null}
          </Card>
        </View>

        {/* G. Compte utilisateur */}
        <View style={{ gap: theme.spacing.md }} onLayout={captureSectionOffset("account")}>
          <SectionTitle>{t("settings.user_account")}</SectionTitle>
          <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
            <Button variant="destructive" isFullWidth onPress={() => setIsDeleteModalOpen(true)}>
              {t("settings.delete_data")}
            </Button>
            {isAuthenticated ? (
              <Button variant="outline" isFullWidth onPress={handleLogout}>
                {t("auth.logout")}
              </Button>
            ) : null}
          </Card>
        </View>
      </ScrollView>

      {/* Country Picker Drawer */}
      <Drawer visible={isCountryPickerOpen} onClose={() => setIsCountryPickerOpen(false)}>
        <ThemedView style={{ padding: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="bold" style={{ marginBottom: theme.spacing.md }}>
            {t("settings.country")}
          </ThemedText>
          <ScrollView style={{ maxHeight: 400 }}>
            {countries.map((country) => (
              <TouchableOpacity
                key={country.code}
                onPress={() => {
                  setSelectedCountry(country);
                  setIsCountryPickerOpen(false);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: theme.spacing.sm,
                  borderBottomWidth: 1,
                  borderBottomColor: theme.colors.border,
                }}
              >
                <ThemedText style={{ fontSize: 24, marginRight: theme.spacing.sm }}>
                  {country.flag}
                </ThemedText>
                <ThemedText>{country.name}</ThemedText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </ThemedView>
      </Drawer>

      {/* Currency Picker Drawer */}
      <Drawer visible={isCurrencyPickerOpen} onClose={() => setIsCurrencyPickerOpen(false)}>
        <ThemedView style={{ padding: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="bold" style={{ marginBottom: theme.spacing.md }}>
            {t("settings.currency")}
          </ThemedText>
          {currencies.map((currency) => (
            <TouchableOpacity
              key={currency}
              onPress={() => {
                setSelectedCurrency(currency);
                setIsCurrencyPickerOpen(false);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: theme.spacing.sm,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <ThemedText>{currency}</ThemedText>
            </TouchableOpacity>
          ))}
        </ThemedView>
      </Drawer>

      {/* User Accounts Switcher Drawer */}
      <Drawer visible={isAccountTypePickerOpen} onClose={() => setIsAccountTypePickerOpen(false)}>
        <ThemedView style={{ padding: theme.spacing.md, gap: theme.spacing.xs }}>
          <ThemedText variant="lg" weight="bold" style={{ marginBottom: theme.spacing.sm }}>
            {t("settings.switch_account", "Changer de compte")}
          </ThemedText>
          {accountsQuery.isLoading ? (
            <View style={{ paddingVertical: theme.spacing.lg, alignItems: "center" }}>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          ) : userAccounts.length === 0 ? (
            <ThemedText
              variant="sm"
              color="mutedForeground"
              style={{ paddingVertical: theme.spacing.md }}
            >
              {t("accounts.empty", "Aucun compte disponible")}
            </ThemedText>
          ) : (
            userAccounts.map((acc) => {
              const isSelected = acc.id === currentAccount?.id;
              const accent = accountTypeAccent(theme, acc.type);
              return (
                <TouchableOpacity
                  key={acc.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  disabled={switchAccount.isPending || acc.isActive === false}
                  onPress={() => void handleSwitchAccountFromSettings(acc.id)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: theme.spacing.sm,
                    paddingHorizontal: theme.spacing.sm,
                    borderRadius: theme.borderRadius.md,
                    borderWidth: isSelected ? 1.5 : 1,
                    borderColor: isSelected ? accent : theme.colors.border,
                    backgroundColor: isSelected ? `${accent}12` : theme.colors.card,
                    opacity: acc.isActive === false ? 0.5 : 1,
                    gap: theme.spacing.sm,
                  }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      backgroundColor: `${accent}20`,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name={accountTypeIcon(acc.type) as any} size={18} color={accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText weight={isSelected ? "bold" : "semibold"} numberOfLines={1}>
                      {acc.name}
                    </ThemedText>
                    <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
                      {accountTypeLabel(acc.type, t)} ·{" "}
                      {formatCurrency(Number(acc.balance) || 0, acc.currency)}
                      {acc.isActive === false
                        ? ` · ${t("categories_manage.inactive", "Inactif")}`
                        : ""}
                    </ThemedText>
                  </View>
                  {switchAccount.isPending && isSelected ? (
                    <ActivityIndicator size="small" color={accent} />
                  ) : isSelected ? (
                    <Ionicons name="checkmark-circle" size={20} color={accent} />
                  ) : null}
                </TouchableOpacity>
              );
            })
          )}
          <Button
            variant="outline"
            style={{ marginTop: theme.spacing.md }}
            onPress={() => {
              setIsAccountTypePickerOpen(false);
              router.push("/accounts" as any);
            }}
            isFullWidth
          >
            {t("accounts.manage")}
          </Button>
        </ThemedView>
      </Drawer>

      {/* Delete Data Drawer */}
      <Drawer
        visible={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeleteOptions({ local: false, cloud: false, account: false });
        }}
      >
        <ThemedView style={{ padding: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="bold" style={{ marginBottom: theme.spacing.lg }}>
            {t("settings.delete_data")}
          </ThemedText>

          <TouchableOpacity
            onPress={() => setDeleteOptions((prev) => ({ ...prev, local: !prev.local }))}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingVertical: theme.spacing.md,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: theme.spacing.sm,
              }}
            >
              <Ionicons name="phone-portrait-outline" size={20} color={theme.colors.foreground} />
              <View>
                <ThemedText>{t("settings.delete_local")}</ThemedText>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("settings.delete_local_desc") ||
                    "Supprime les données stockées sur cet appareil"}
                </ThemedText>
              </View>
            </View>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 4,
                borderWidth: 2,
                borderColor: deleteOptions.local ? theme.colors.primary : theme.colors.border,
                backgroundColor: deleteOptions.local ? theme.colors.primary : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {deleteOptions.local && <Ionicons name="checkmark" size={16} color="white" />}
            </View>
          </TouchableOpacity>

          {isAuthenticated && (
            <TouchableOpacity
              onPress={() => setDeleteOptions((prev) => ({ ...prev, cloud: !prev.cloud }))}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: theme.spacing.md,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.spacing.sm,
                }}
              >
                <Ionicons name="cloud-outline" size={20} color={theme.colors.foreground} />
                <View>
                  <ThemedText>{t("settings.delete_cloud")}</ThemedText>
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("settings.delete_cloud_desc") ||
                      "Supprime les données sauvegardées en ligne"}
                  </ThemedText>
                </View>
              </View>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 4,
                  borderWidth: 2,
                  borderColor: deleteOptions.cloud ? theme.colors.primary : theme.colors.border,
                  backgroundColor: deleteOptions.cloud ? theme.colors.primary : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {deleteOptions.cloud && <Ionicons name="checkmark" size={16} color="white" />}
              </View>
            </TouchableOpacity>
          )}

          {isAuthenticated && (
            <TouchableOpacity
              onPress={() =>
                setDeleteOptions((prev) => ({
                  ...prev,
                  account: !prev.account,
                }))
              }
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: theme.spacing.md,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.spacing.sm,
                }}
              >
                <Ionicons name="person-remove-outline" size={20} color={theme.colors.foreground} />
                <View>
                  <ThemedText>{t("settings.delete_account")}</ThemedText>
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("settings.delete_account_desc") || "Déconnecte et supprime votre session"}
                  </ThemedText>
                </View>
              </View>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 4,
                  borderWidth: 2,
                  borderColor: deleteOptions.account ? theme.colors.primary : theme.colors.border,
                  backgroundColor: deleteOptions.account ? theme.colors.primary : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {deleteOptions.account && <Ionicons name="checkmark" size={16} color="white" />}
              </View>
            </TouchableOpacity>
          )}

          <View style={{ marginTop: theme.spacing.xl, gap: theme.spacing.sm }}>
            <Button variant="destructive" onPress={handleDeleteData}>
              {t("common.confirm")}
            </Button>
            <Button
              variant="secondary"
              onPress={() => {
                setIsDeleteModalOpen(false);
                setDeleteOptions({
                  local: false,
                  cloud: false,
                  account: false,
                });
              }}
            >
              {t("common.cancel")}
            </Button>
          </View>
        </ThemedView>
      </Drawer>
    </SafeAreaView>
  );
}
