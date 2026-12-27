// src/app/(tabs)/about.tsx
// About screen: real installed app info, real features, support, legal links,
// published version history, licenses, copyright and an optional rating CTA.

import { Image } from "@/components/ui";
import { formatDate } from "@/lib/formatters/date";
import { forwardIconName } from "@/lib/rtl";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Drawer from "@/components/ui/drawer";
import SafeAreaView from "@/components/ui/safe-area-view";
import ScrollView from "@/components/ui/scroll-view";
import ThemedText from "@/components/ui/text";
import { RatingDialog } from "@/components/rating/RatingDialog";
import { useAppConfig } from "@/contexts/app-config-context";
import { useTheme } from "@/contexts/theme-context";
import { useUIStore } from "@/stores/ui-store";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenGuide } from "@/components/ui/screen-guide";
import {
  Clipboard,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Share,
  TouchableOpacity,
  View,
} from "react-native";
import Toast from "react-native-toast-message";

const SUPPORT_EMAIL = "rashwrightmz@gmail.com";
const SUPPORT_PHONE = "+22796021553";

const FEATURE_KEYS: Array<{
  key: "offline" | "accounts" | "budgets" | "savings" | "insights" | "privacy";
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: "offline", icon: "cloud-offline-outline" },
  { key: "accounts", icon: "layers-outline" },
  { key: "budgets", icon: "speedometer-outline" },
  { key: "savings", icon: "flag-outline" },
  { key: "insights", icon: "analytics-outline" },
  { key: "privacy", icon: "shield-checkmark-outline" },
];

export default function AboutScreen() {
  const { theme } = useTheme();
  const { setTabBarVisible } = useUIStore();
  const { t } = useTranslation();
  const router = useRouter();
  const { installed, versions, settings } = useAppConfig();
  const lastScrollY = useRef(0);

  const [isSupportDrawerOpen, setIsSupportDrawerOpen] = useState(false);
  const [isRatingOpen, setIsRatingOpen] = useState(false);

  const supportEmail = settings.supportEmail || SUPPORT_EMAIL;

  const publishedVersions = useMemo(
    () =>
      [...versions]
        .filter((version) => version.isPublished)
        .sort((a, b) => {
          const dateA = new Date(a.releaseDate || a.createdAt).getTime();
          const dateB = new Date(b.releaseDate || b.createdAt).getTime();
          return dateB - dateA;
        }),
    [versions]
  );

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const currentScrollY = event.nativeEvent.contentOffset.y;
    if (currentScrollY < 0) return;
    if (currentScrollY > lastScrollY.current + 10) {
      setTabBarVisible(false);
    } else if (currentScrollY < lastScrollY.current - 10) {
      setTabBarVisible(true);
    }
    lastScrollY.current = currentScrollY;
  };

  const handleOpenEmail = () => {
    void Linking.openURL(`mailto:${supportEmail}`);
  };

  const handleOpenContact = (number: string) => {
    void Linking.openURL(`tel:${number}`);
  };

  const handleCopyNumber = (num: string) => {
    Clipboard.setString(num);
    Toast.show({
      type: "success",
      text1: t("about.support_copied"),
    });
  };

  const handleShareApp = async () => {
    try {
      await Share.share({
        message: t("about.share_message"),
        title: "Ajiya Ta",
      });
    } catch (e) {
      console.error("Error sharing app:", e);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="about" />
      <ScreenHeader title={t("about.title")} />
      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing.lg,
          paddingBottom: 120,
        }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {/* Hero + real app information */}
        <View
          style={{
            alignItems: "center",
            marginBottom: theme.spacing.lg,
          }}
        >
          <Image
            source={require("@/assets/primary.png")}
            style={{ width: "100%", height: 215, borderRadius: 12 }}
          />
          <ThemedText variant="lg" weight="bold" style={{ marginTop: theme.spacing.md }}>
            Ajiya Ta
          </ThemedText>
          <ThemedText variant="sm" color="mutedForeground">
            {t("about.version")} {installed.version}
            {installed.buildNumber != null ? ` (${installed.buildNumber})` : ""}
          </ThemedText>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: theme.spacing.xs,
              marginTop: theme.spacing.xs,
            }}
          >
            <ThemedText variant="xs" color="mutedForeground">
              {t("about.platform")}: {installed.platform}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              ·
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {t("about.channel")}: {installed.channel || "production"}
            </ThemedText>
          </View>
        </View>

        {/* Description App */}
        <Card style={{ padding: theme.spacing.md, marginBottom: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
            {t("about.app_description_title")}
          </ThemedText>
          <ThemedText style={{ lineHeight: 22 }}>{t("about.app_description")}</ThemedText>
        </Card>

        {/* Rating CTA */}
        <Card
          style={{
            padding: theme.spacing.md,
            marginBottom: theme.spacing.lg,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: theme.spacing.sm,
              marginBottom: theme.spacing.sm,
            }}
          >
            <Ionicons name="star-outline" size={22} color={theme.colors.primary} />
            <ThemedText variant="base" weight="semibold">
              {t("about.rate_app")}
            </ThemedText>
          </View>
          <ThemedText
            variant="sm"
            color="mutedForeground"
            style={{ marginBottom: theme.spacing.md }}
          >
            {t("about.rate_app_desc")}
          </ThemedText>
          <Button variant="outline" isFullWidth onPress={() => setIsRatingOpen(true)}>
            {t("about.rate_app")}
          </Button>
        </Card>

        {/* Real features */}
        <Card style={{ padding: theme.spacing.md, marginBottom: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="semibold" style={{ marginBottom: theme.spacing.md }}>
            {t("about.features_title")}
          </ThemedText>
          <View style={{ gap: theme.spacing.md }}>
            {FEATURE_KEYS.map((feature) => (
              <View
                key={feature.key}
                style={{ flexDirection: "row", alignItems: "flex-start", gap: theme.spacing.sm }}
              >
                <Ionicons name={feature.icon} size={22} color={theme.colors.primary} />
                <View style={{ flex: 1 }}>
                  <ThemedText variant="sm" weight="semibold">
                    {t(`about.features.${feature.key}.title`)}
                  </ThemedText>
                  <ThemedText variant="xs" color="mutedForeground">
                    {t(`about.features.${feature.key}.description`)}
                  </ThemedText>
                </View>
              </View>
            ))}
          </View>
        </Card>

        {/* Version history */}
        <Card style={{ padding: theme.spacing.md, marginBottom: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="semibold" style={{ marginBottom: theme.spacing.md }}>
            {t("about.version_history")}
          </ThemedText>
          {publishedVersions.length === 0 ? (
            <ThemedText variant="sm" color="mutedForeground">
              {t("about.version_history_empty")}
            </ThemedText>
          ) : (
            <View style={{ gap: theme.spacing.md }}>
              {publishedVersions.slice(0, 8).map((version) => (
                <View key={version.id} style={{ gap: 2 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <ThemedText variant="sm" weight="semibold">
                      {version.title || `v${version.version}`}
                    </ThemedText>
                    <ThemedText variant="xs" color="mutedForeground">
                      {formatDate(version.releaseDate || version.createdAt)}
                    </ThemedText>
                  </View>
                  {version.description ? (
                    <ThemedText variant="xs" color="mutedForeground">
                      {version.description}
                    </ThemedText>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </Card>

        {/* Developer */}
        <Card style={{ padding: theme.spacing.md, marginBottom: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
            {t("about.developer")}
          </ThemedText>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <Ionicons
              name="person-circle-outline"
              size={40}
              color={theme.colors.primary}
              style={{ marginRight: 12 }}
            />
            <View>
              <ThemedText weight="semibold" variant="base">
                Abdoul Rachid
              </ThemedText>
              <ThemedText variant="sm" color="mutedForeground">
                {t("about.developer_role")}
              </ThemedText>
            </View>
          </View>
        </Card>

        {/* Support and contact */}
        <Card style={{ padding: theme.spacing.md, marginBottom: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
            {t("about.contact_title")}
          </ThemedText>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={handleOpenEmail}
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginVertical: 8,
            }}
          >
            <Ionicons
              name="mail-outline"
              size={20}
              color={theme.colors.primary}
              style={{ marginRight: 12 }}
            />
            <ThemedText>{supportEmail}</ThemedText>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginVertical: 8,
            }}
            onPress={() => handleOpenContact(SUPPORT_PHONE)}
          >
            <Ionicons
              name="call-outline"
              size={20}
              color={theme.colors.primary}
              style={{ marginRight: 12 }}
            />
            <ThemedText>+227 96021553</ThemedText>
          </TouchableOpacity>
        </Card>

        {/* Bouton Nous soutenir (Support Us CTA) */}
        <Card
          style={{
            padding: theme.spacing.md,
            marginBottom: theme.spacing.lg,
            backgroundColor: theme.colors.primary + "15",
            borderColor: theme.colors.primary + "40",
            borderWidth: 1,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "center",
              alignItems: "center",
              marginBottom: theme.spacing.xs,
            }}
          >
            <Ionicons
              name="heart"
              size={24}
              color={theme.colors.primary}
              style={{ marginRight: 8 }}
            />
            <ThemedText variant="lg" weight="bold" style={{ color: theme.colors.primary }}>
              {t("about.support_button")}
            </ThemedText>
          </View>
          <ThemedText
            variant="sm"
            color="mutedForeground"
            style={{ marginBottom: theme.spacing.md }}
          >
            {t("about.support_desc")}
          </ThemedText>
          <Button
            variant="default"
            size="md"
            isFullWidth
            onPress={() => setIsSupportDrawerOpen(true)}
            style={{ borderRadius: theme.borderRadius.lg }}
          >
            <Ionicons
              name="heart-outline"
              size={18}
              color={theme.colors.primaryForeground}
              style={{ marginRight: 8 }}
            />
            <ThemedText weight="bold" style={{ color: theme.colors.primaryForeground }}>
              {t("about.support_button")}
            </ThemedText>
          </Button>
        </Card>

        {/* Legal */}
        <Card style={{ padding: theme.spacing.md, marginBottom: theme.spacing.lg }}>
          <ThemedText variant="lg" weight="semibold" style={{ marginBottom: theme.spacing.md }}>
            {t("about.legal")}
          </ThemedText>

          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push("/privacy")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingVertical: theme.spacing.sm,
            }}
          >
            <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
              <ThemedText>{t("about.privacy_policy")}</ThemedText>
              <ThemedText variant="xs" color="mutedForeground">
                {t("about.privacy_note")}
              </ThemedText>
            </View>
            <Ionicons name={forwardIconName()} size={20} color={theme.colors.mutedForeground} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push("/terms")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingVertical: theme.spacing.sm,
            }}
          >
            <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
              <ThemedText>{t("about.terms_of_use")}</ThemedText>
              <ThemedText variant="xs" color="mutedForeground">
                {t("about.terms_note")}
              </ThemedText>
            </View>
            <Ionicons name={forwardIconName()} size={20} color={theme.colors.mutedForeground} />
          </TouchableOpacity>

          <View
            style={{
              marginTop: theme.spacing.sm,
              paddingTop: theme.spacing.sm,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
          >
            <ThemedText variant="sm" weight="semibold" style={{ marginBottom: 4 }}>
              {t("about.licenses")}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {t("about.licenses_note")}
            </ThemedText>
          </View>

          <ThemedText
            variant="xs"
            color="mutedForeground"
            style={{ marginTop: theme.spacing.md, textAlign: "center" }}
          >
            {t("about.copyright")}
          </ThemedText>
        </Card>
      </ScrollView>

      {/* Drawer Nous Soutenir */}
      <Drawer visible={isSupportDrawerOpen} onClose={() => setIsSupportDrawerOpen(false)}>
        <View style={{ padding: theme.spacing.lg }}>
          <View style={{ alignItems: "center", marginBottom: theme.spacing.md }}>
            <Ionicons name="heart-circle" size={56} color={theme.colors.primary} />
            <ThemedText variant="xl" weight="bold" style={{ marginTop: 8 }}>
              {t("about.support_title")}
            </ThemedText>
            <ThemedText
              variant="sm"
              color="mutedForeground"
              style={{ textAlign: "center", marginTop: 4, paddingHorizontal: 16 }}
            >
              {t("about.support_desc")}
            </ThemedText>
          </View>

          {/* Option Mobile Money */}
          <Card
            style={{
              padding: theme.spacing.md,
              marginBottom: theme.spacing.md,
              backgroundColor: theme.colors.muted + "40",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View style={{ flex: 1 }}>
                <ThemedText weight="semibold" variant="base">
                  {t("about.support_mobile_money")}
                </ThemedText>
                <ThemedText variant="xs" color="mutedForeground">
                  {t("about.support_mobile_money_desc")}
                </ThemedText>
                <ThemedText
                  weight="bold"
                  style={{ marginTop: 6, color: theme.colors.primary, fontSize: 16 }}
                >
                  +227 96 02 15 53
                </ThemedText>
              </View>
              <Button
                accessibilityLabel={t("common.copy")}
                variant="outline"
                size="sm"
                onPress={() => handleCopyNumber(SUPPORT_PHONE)}
              >
                <Ionicons name="copy-outline" size={16} color={theme.colors.primary} />
              </Button>
            </View>
          </Card>

          {/* Option Partage */}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => void handleShareApp()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              padding: theme.spacing.md,
              borderRadius: theme.borderRadius.lg,
              backgroundColor: theme.colors.muted + "20",
              marginBottom: theme.spacing.lg,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons
                name="share-social-outline"
                size={22}
                color={theme.colors.primary}
                style={{ marginRight: 12 }}
              />
              <ThemedText weight="semibold">{t("about.support_share_app")}</ThemedText>
            </View>
            <Ionicons name={forwardIconName()} size={18} color={theme.colors.mutedForeground} />
          </TouchableOpacity>

          <ThemedText
            variant="xs"
            color="mutedForeground"
            style={{ textAlign: "center", fontStyle: "italic" }}
          >
            {t("about.support_thanks")}
          </ThemedText>
        </View>
      </Drawer>

      <RatingDialog
        visible={isRatingOpen}
        context="manual"
        manual
        onClose={() => setIsRatingOpen(false)}
      />
    </SafeAreaView>
  );
}
