// src/app/onboarding.tsx
// Short, capability-driven onboarding. Skip and finish both mark the slides
// as seen and hand off to first-account setup (guest/local mode or auth).

import React, { useCallback, useRef, useState } from "react";
import { View, TouchableOpacity, Dimensions, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";

import { useTheme } from "@/contexts/theme-context";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useLanguage } from "@/hooks/use-language";
import { backIconName, forwardIconName, isRTLLayout } from "@/lib/rtl";
import {
  getDeviceLanguage,
  LANGUAGE_FLAGS,
  LANGUAGE_NAMES,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/configs/i18n";
import ThemedSafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import Button from "@/components/ui/button";
import {
  ONBOARDING_SLIDES,
  ONBOARDING_SLIDES_SEEN_KEY,
  resolveOnboardingExitRoute,
} from "@/features/onboarding/onboarding-flow";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export default function Onboarding() {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const { currentLanguage, changeLanguage } = useLanguage();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<Animated.ScrollView>(null);
  const [step, setStep] = useState<"language" | "slides">("language");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [deviceLanguage] = useState<SupportedLanguage>(() => getDeviceLanguage());
  const scrollX = useSharedValue(0);
  const slideCount = ONBOARDING_SLIDES.length;
  const isLastSlide = currentIndex === slideCount - 1;

  const handleSelectLanguage = useCallback(
    (lang: SupportedLanguage) => {
      if (lang === currentLanguage) return;
      // Applies i18n + persists the choice immediately; the grid and all
      // onboarding labels re-render in the selected language right away.
      void changeLanguage(lang);
    },
    [changeLanguage, currentLanguage]
  );

  const finishOnboarding = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    try {
      await AsyncStorage.setItem(ONBOARDING_SLIDES_SEEN_KEY, "true");
      router.replace(resolveOnboardingExitRoute() as any);
    } catch (error) {
      console.error("Onboarding completion failed:", error);
      setFinishing(false);
    }
  }, [finishing, router]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
    onMomentumEnd: (event) => {
      const index = Math.round(Math.abs(event.contentOffset.x) / SCREEN_WIDTH);
      runOnJS(setCurrentIndex)(Math.max(0, Math.min(slideCount - 1, index)));
    },
  });

  const goToIndex = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(slideCount - 1, index));
      scrollRef.current?.scrollTo({ x: clamped * SCREEN_WIDTH, animated: !reducedMotion });
      setCurrentIndex(clamped);
    },
    [reducedMotion, slideCount]
  );

  const goNext = useCallback(() => {
    if (isLastSlide) {
      void finishOnboarding();
      return;
    }
    goToIndex(currentIndex + 1);
  }, [currentIndex, finishOnboarding, goToIndex, isLastSlide]);

  const goBack = useCallback(() => {
    if (currentIndex > 0) goToIndex(currentIndex - 1);
  }, [currentIndex, goToIndex]);

  return (
    <ThemedSafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.sm,
        }}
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
            <Ionicons name="wallet-outline" size={17} color="#FFFFFF" />
          </View>
          <ThemedText variant="base" weight="bold">
            Ajiya Ta
          </ThemedText>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.skip")}
          disabled={finishing}
          onPress={() => void finishOnboarding()}
          style={{ paddingHorizontal: 10, paddingVertical: 8 }}
        >
          <ThemedText variant="sm" weight="semibold" color="mutedForeground">
            {t("common.skip")}
          </ThemedText>
        </TouchableOpacity>
      </View>

      {step === "language" ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: theme.spacing.lg,
            paddingVertical: theme.spacing.lg,
            gap: theme.spacing.lg,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ alignItems: "center", gap: theme.spacing.sm }}>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                backgroundColor: theme.colors.primary + "18",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="language-outline" size={32} color={theme.colors.primary} />
            </View>
            <ThemedText
              variant="3xl"
              weight="bold"
              accessibilityRole="header"
              style={{ textAlign: "center", lineHeight: 36 }}
            >
              {t("onboarding.language.title")}
            </ThemedText>
            <ThemedText
              variant="lg"
              color="mutedForeground"
              style={{ textAlign: "center", lineHeight: 26 }}
            >
              {t("onboarding.language.description")}
            </ThemedText>
          </View>

          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "space-between",
              rowGap: theme.spacing.sm,
            }}
          >
            {SUPPORTED_LANGUAGES.map((lang) => {
              const isSelected = lang === currentLanguage;
              const isDeviceLanguage = lang === deviceLanguage;
              return (
                <TouchableOpacity
                  key={lang}
                  accessibilityRole="button"
                  accessibilityLabel={LANGUAGE_NAMES[lang]}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => handleSelectLanguage(lang)}
                  style={{
                    width: "48%",
                    minHeight: 84,
                    padding: theme.spacing.md,
                    borderRadius: theme.borderRadius.lg,
                    borderWidth: isSelected ? 2 : 1,
                    borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                    backgroundColor: isSelected ? theme.colors.primary + "14" : theme.colors.card,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: theme.spacing.sm,
                  }}
                >
                  <ThemedText style={{ fontSize: 28 }}>{LANGUAGE_FLAGS[lang]}</ThemedText>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ThemedText weight={isSelected ? "bold" : "semibold"} numberOfLines={1}>
                      {LANGUAGE_NAMES[lang]}
                    </ThemedText>
                    {isSelected ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Ionicons
                          name="checkmark-circle"
                          size={14}
                          color={theme.colors.primary}
                          accessible={false}
                        />
                        <ThemedText
                          variant="xs"
                          weight="semibold"
                          style={{ color: theme.colors.primary }}
                          numberOfLines={1}
                        >
                          {t("onboarding.language.selected")}
                        </ThemedText>
                      </View>
                    ) : isDeviceLanguage ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Ionicons
                          name="phone-portrait-outline"
                          size={13}
                          color={theme.colors.mutedForeground}
                          accessible={false}
                        />
                        <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
                          {t("onboarding.language.phone_default")}
                        </ThemedText>
                      </View>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
        >
          {ONBOARDING_SLIDES.map((slide, index) => {
            const input = [
              (index - 1) * SCREEN_WIDTH,
              index * SCREEN_WIDTH,
              (index + 1) * SCREEN_WIDTH,
            ];
            const illustrationStyle = useAnimatedStyle(() => {
              if (reducedMotion) return { opacity: 1, transform: [{ scale: 1 }] };
              return {
                opacity: interpolate(scrollX.value, input, [0.35, 1, 0.35], Extrapolation.CLAMP),
                transform: [
                  {
                    scale: interpolate(scrollX.value, input, [0.82, 1, 0.82], Extrapolation.CLAMP),
                  },
                ],
              };
            });
            const textStyle = useAnimatedStyle(() => {
              if (reducedMotion) return { opacity: 1, transform: [{ translateY: 0 }] };
              return {
                opacity: interpolate(scrollX.value, input, [0.2, 1, 0.2], Extrapolation.CLAMP),
                transform: [
                  {
                    translateY: interpolate(scrollX.value, input, [24, 0, 24], Extrapolation.CLAMP),
                  },
                ],
              };
            });
            return (
              <View
                key={slide.id}
                style={{
                  width: SCREEN_WIDTH,
                  paddingHorizontal: theme.spacing.xl,
                  justifyContent: "center",
                  alignItems: "center",
                  gap: theme.spacing.xl,
                }}
              >
                <Animated.View style={[{ width: "100%", alignItems: "center" }, illustrationStyle]}>
                  <LinearGradient
                    colors={[slide.accent + "26", slide.accent + "05"]}
                    style={{
                      width: 228,
                      height: 228,
                      borderRadius: 114,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 1,
                      borderColor: slide.accent + "33",
                    }}
                  >
                    <View
                      style={{
                        width: 132,
                        height: 132,
                        borderRadius: 66,
                        backgroundColor: slide.accent + "22",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Ionicons name={slide.icon as any} size={68} color={slide.accent} />
                    </View>
                  </LinearGradient>
                </Animated.View>

                <Animated.View
                  style={[
                    { width: "100%", alignItems: "center", gap: theme.spacing.md },
                    textStyle,
                  ]}
                >
                  <View
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: theme.borderRadius.full,
                      backgroundColor: slide.accent + "18",
                    }}
                  >
                    <ThemedText variant="xs" weight="bold" style={{ color: slide.accent }}>
                      {String(index + 1).padStart(2, "0")} / {String(slideCount).padStart(2, "0")}
                    </ThemedText>
                  </View>
                  <ThemedText
                    variant="3xl"
                    weight="bold"
                    style={{ textAlign: "center", lineHeight: 36 }}
                  >
                    {t(`onboarding.${slide.id}.title`)}
                  </ThemedText>
                  <ThemedText
                    variant="lg"
                    color="mutedForeground"
                    style={{ textAlign: "center", lineHeight: 26 }}
                  >
                    {t(`onboarding.${slide.id}.description`)}
                  </ThemedText>
                </Animated.View>
              </View>
            );
          })}
        </Animated.ScrollView>
      )}

      <View
        style={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        {step === "language" ? (
          <>
            <Button
              isFullWidth
              disabled={finishing}
              onPress={() => setStep("slides")}
              style={{ borderRadius: theme.borderRadius.full, height: 52 }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <ThemedText weight="bold" style={{ color: theme.colors.primaryForeground }}>
                  {t("onboarding.language.cta_continue")}
                </ThemedText>
                <Ionicons
                  name={forwardIconName() as any}
                  size={19}
                  color={theme.colors.primaryForeground}
                />
              </View>
            </Button>
            <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
              {t("onboarding.language.hint")}
            </ThemedText>
          </>
        ) : (
          <>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "center",
                alignItems: "center",
                gap: 6,
              }}
            >
              {ONBOARDING_SLIDES.map((slide, index) => (
                <View
                  key={slide.id}
                  style={{
                    width: index === currentIndex ? 26 : 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor:
                      index === currentIndex ? theme.colors.primary : theme.colors.border,
                  }}
                />
              ))}
            </View>

            <View style={{ flexDirection: "row", gap: theme.spacing.sm, alignItems: "center" }}>
              {currentIndex > 0 ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t("common.back")}
                  onPress={goBack}
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.card,
                  }}
                >
                  <Ionicons
                    name={(isRTLLayout() ? forwardIconName() : backIconName()) as any}
                    size={22}
                    color={theme.colors.foreground}
                  />
                </TouchableOpacity>
              ) : null}
              <View style={{ flex: 1 }}>
                <Button
                  isFullWidth
                  loading={finishing}
                  disabled={finishing}
                  onPress={goNext}
                  style={{ borderRadius: theme.borderRadius.full, height: 52 }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <ThemedText weight="bold" style={{ color: theme.colors.primaryForeground }}>
                      {isLastSlide ? t("onboarding.cta_start") : t("onboarding.cta_next")}
                    </ThemedText>
                    <Ionicons
                      name={(isLastSlide ? "checkmark" : forwardIconName()) as any}
                      size={19}
                      color={theme.colors.primaryForeground}
                    />
                  </View>
                </Button>
              </View>
            </View>

            <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
              {t("onboarding.footer_hint")}
            </ThemedText>
          </>
        )}
      </View>
    </ThemedSafeAreaView>
  );
}
