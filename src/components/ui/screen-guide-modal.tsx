import React from "react";
import { I18nManager, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import ThemedModal from "@/components/ui/modal";
import ThemedText from "@/components/ui/text";
import Button from "@/components/ui/button";
import { useTheme } from "@/contexts/theme-context";
import { SCREEN_GUIDES, type ScreenGuideId } from "@/features/screen-guides/screen-guides";

type Props = {
  screenId: ScreenGuideId;
  visible: boolean;
  onDismiss: () => void | Promise<void>;
};

function normalizeItems(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0
    );
  }
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0
    );
  }
  return [];
}

export function ScreenGuideModal({ screenId, visible, onDismiss }: Props) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const isRTL = I18nManager.isRTL;
  const def = SCREEN_GUIDES[screenId];
  const base = def.i18nKey;

  const title = t(`${base}.title`);
  const intro = t(`${base}.intro`);
  const tip = t(`${base}.tip`, { defaultValue: "" });
  const items = normalizeItems(t(`${base}.items`, { returnObjects: true }) as unknown);
  const actionLabel = t("screen_guides.action_understood", { defaultValue: t("common.ok") });
  const closeLabel = t("common.close");

  return (
    <ThemedModal visible={visible} onClose={() => void onDismiss()} dismissOnOverlayPress={false}>
      <View
        style={{
          backgroundColor: theme.colors.card,
          borderRadius: theme.borderRadius.xl,
          borderWidth: 1,
          borderColor: theme.colors.border,
          width: "100%",
          maxWidth: 560,
          // Let the dialog shrink inside the modal's max height so the
          // scroll area is bounded and the footer stays pinned at the bottom.
          flexShrink: 1,
          overflow: "hidden",
        }}
        accessibilityViewIsModal
      >
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.lg,
            paddingBottom: theme.spacing.sm,
            flexDirection: isRTL ? "row-reverse" : "row",
            alignItems: "flex-start",
            gap: theme.spacing.sm,
            flexShrink: 0,
          }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <ThemedText
              variant="xs"
              color="mutedForeground"
              style={{ textAlign: isRTL ? "right" : "left" }}
            >
              {t("screen_guides.badge")}
            </ThemedText>
            <ThemedText variant="xl" weight="bold" style={{ textAlign: isRTL ? "right" : "left" }}>
              {title}
            </ThemedText>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            onPress={() => void onDismiss()}
            hitSlop={8}
            style={{
              minWidth: 44,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              marginTop: -4,
            }}
          >
            <Ionicons name="close" size={22} color={theme.colors.foreground} />
          </TouchableOpacity>
        </View>

        <ScrollView
          // Bounded by the remaining space between header and footer:
          // shrinks and scrolls when the text is long, stays compact otherwise.
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.md,
            gap: theme.spacing.md,
          }}
          showsVerticalScrollIndicator
        >
          <ThemedText
            color="mutedForeground"
            style={{ textAlign: isRTL ? "right" : "left", lineHeight: 22 }}
          >
            {intro}
          </ThemedText>

          {items.length > 0 ? (
            <View style={{ gap: 10 }}>
              <ThemedText weight="semibold" style={{ textAlign: isRTL ? "right" : "left" }}>
                {t("screen_guides.section_can_do")}
              </ThemedText>
              {items.map((item, index) => (
                <View
                  key={`${screenId}-item-${index}`}
                  style={{
                    flexDirection: isRTL ? "row-reverse" : "row",
                    alignItems: "flex-start",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      marginTop: 8,
                      backgroundColor: theme.colors.primary,
                    }}
                  />
                  <ThemedText
                    style={{ flex: 1, textAlign: isRTL ? "right" : "left", lineHeight: 22 }}
                  >
                    {item}
                  </ThemedText>
                </View>
              ))}
            </View>
          ) : null}

          {tip ? (
            <View
              style={{
                padding: theme.spacing.md,
                borderRadius: theme.borderRadius.lg,
                backgroundColor: theme.colors.accent,
                borderWidth: 1,
                borderColor: theme.colors.border,
                gap: 4,
              }}
            >
              <ThemedText
                variant="sm"
                weight="semibold"
                style={{ textAlign: isRTL ? "right" : "left" }}
              >
                {t("screen_guides.section_tip")}
              </ThemedText>
              <ThemedText
                variant="sm"
                color="mutedForeground"
                style={{ textAlign: isRTL ? "right" : "left", lineHeight: 20 }}
              >
                {tip}
              </ThemedText>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={{
            padding: theme.spacing.lg,
            paddingTop: theme.spacing.sm,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            flexShrink: 0,
            alignItems: "center",
          }}
        >
          <Button
            onPress={() => void onDismiss()}
            accessibilityLabel={actionLabel}
            // Button defaults to alignSelf "flex-start", which pushes it to
            // the right in RTL. Keep the footer action centered in both
            // directions.
            style={{ alignSelf: "center" }}
          >
            {actionLabel}
          </Button>
        </View>
      </View>
    </ThemedModal>
  );
}
