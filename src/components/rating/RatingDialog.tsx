// src/components/rating/RatingDialog.tsx
// Localized 5-star + optional comment dialog. Never forces a positive review:
// after submission the optional store review CTA is offered for every score,
// and the user can always close without rating.

import React, { useEffect, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import ThemedModal from "@/components/ui/modal";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import Button from "@/components/ui/button";
import { useTheme } from "@/contexts/theme-context";
import type { RatingPromptContext } from "@/features/rating/rating-core";
import { ratingRepository } from "@/features/rating/rating.repository";
import { requestNativeStoreReview } from "@/features/rating/store-review";

interface RatingDialogProps {
  visible: boolean;
  context: RatingPromptContext;
  manual?: boolean;
  onClose: (submitted: boolean) => void;
}

export function RatingDialog({ visible, context, manual = false, onClose }: RatingDialogProps) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [phase, setPhase] = useState<"form" | "thanks">("form");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setStars(0);
      setComment("");
      setPhase("form");
      setError(null);
      setSubmitting(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (stars < 1 || stars > 5) {
      setError(t("rating.error"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await ratingRepository.submit({ stars, comment, context });
      setPhase("thanks");
    } catch {
      setError(t("rating.error"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStoreReview = async () => {
    try {
      await requestNativeStoreReview();
      await ratingRepository.markNativeReview();
    } catch {
      // best-effort; native review is always optional
    }
  };

  const handleClose = () => {
    const submitted = phase === "thanks";
    if (!submitted && !manual) {
      void ratingRepository.dismissPrompt().catch(() => undefined);
    }
    onClose(submitted);
  };

  return (
    <ThemedModal visible={visible} onClose={handleClose} dismissOnOverlayPress={false}>
      <View style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
        {phase === "form" ? (
          <>
            <View style={{ alignItems: "center", gap: theme.spacing.xs }}>
              <ThemedText variant="xl" weight="bold" style={{ textAlign: "center" }}>
                {manual ? t("rating.manual_title") : t("rating.title")}
              </ThemedText>
              <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
                {manual ? t("rating.manual_desc") : t("rating.subtitle")}
              </ThemedText>
            </View>

            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={t("rating.stars_label")}
              style={{
                flexDirection: "row",
                justifyContent: "center",
                gap: theme.spacing.sm,
                paddingVertical: theme.spacing.sm,
              }}
            >
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= stars;
                return (
                  <TouchableOpacity
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${value}/5 - ${t(`rating.stars.${value}`)}`}
                    accessibilityState={{ selected: stars === value }}
                    onPress={() => {
                      setStars(value);
                      setError(null);
                    }}
                    hitSlop={6}
                  >
                    <Ionicons
                      name={active ? "star" : "star-outline"}
                      size={36}
                      color={active ? "#f59e0b" : theme.colors.mutedForeground}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
            {stars > 0 ? (
              <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
                {t(`rating.stars.${stars}`)}
              </ThemedText>
            ) : null}

            <TextInput
              value={comment}
              onChangeText={(text) => setComment(text.slice(0, 1000))}
              placeholder={t("rating.comment_placeholder")}
              multiline
              numberOfLines={3}
              maxLength={1000}
              style={{ minHeight: 80, textAlignVertical: "top" }}
            />
            {error ? (
              <ThemedText variant="xs" color="destructive">
                {error}
              </ThemedText>
            ) : null}

            <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
              <Button variant="outline" onPress={handleClose} style={{ flex: 1 }}>
                {t("rating.not_now")}
              </Button>
              <Button
                onPress={() => void handleSubmit()}
                loading={submitting}
                disabled={submitting || stars < 1}
                style={{ flex: 1 }}
              >
                {t("rating.submit")}
              </Button>
            </View>
          </>
        ) : (
          <>
            <View style={{ alignItems: "center", gap: theme.spacing.sm }}>
              <Ionicons name="checkmark-circle" size={48} color={theme.colors.primary} />
              <ThemedText variant="xl" weight="bold" style={{ textAlign: "center" }}>
                {t("rating.thanks_title")}
              </ThemedText>
              <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
                {t("rating.thanks_desc")}
              </ThemedText>
            </View>
            <Button variant="secondary" isFullWidth onPress={() => void handleStoreReview()}>
              {t("rating.rate_native")}
            </Button>
            <Button variant="ghost" isFullWidth onPress={handleClose}>
              {t("common.close")}
            </Button>
          </>
        )}
      </View>
    </ThemedModal>
  );
}
