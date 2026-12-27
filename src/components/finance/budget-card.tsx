// src/components/finance/budget-card.tsx

import React, { useRef } from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import type { SharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

import Card from "@/components/ui/card";
import { SwipeActionsContainer } from "@/components/finance/swipe-actions-container";
import ThemedText from "@/components/ui/text";
import { useTheme } from "@/contexts/theme-context";
import { formatCurrency } from "@/lib/formatters/currency";
import { BudgetWithRelations, Category } from "@/types";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { useTranslation } from "react-i18next";

interface BudgetCardProps {
  budget: BudgetWithRelations;
  category?: Category;
  onPress?: (budget: BudgetWithRelations) => void;
  onEdit?: (budget: BudgetWithRelations) => void;
  onDelete?: (budget: BudgetWithRelations) => void;
  onDuplicate?: (budget: BudgetWithRelations) => void;
  showActions?: boolean;
}

export const BudgetCard = ({
  budget,
  category,
  onPress,
  onEdit,
  onDelete,
  onDuplicate,
  showActions = true,
}: BudgetCardProps) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const swipeableRef = useRef<SwipeableMethods>(null);

  const progress = Math.min(budget.spent / budget.limit, 1);
  const isExceeded = budget.spent > budget.limit;
  const isNearLimit = progress >= 0.8 && !isExceeded;
  const currency = budget?.account?.currency || "XOF";
  const categoryLabel = category ? resolveCategoryLabel(category, t) : t("common.unknown");
  const periodLabel =
    budget.period === "daily"
      ? t("budgets.daily")
      : budget.period === "weekly"
        ? t("budgets.weekly")
        : t("budgets.monthly");
  const statusLabel =
    budget.status === "completed"
      ? t("budgets.completed")
      : isExceeded
        ? t("budgets.exceeded")
        : isNearLimit
          ? t("budgets.near_limit")
          : t("budgets.on_track");
  const percent = budget.limit > 0 ? Math.round((budget.spent / budget.limit) * 100) : 0;
  const accessibilityLabel = [
    categoryLabel,
    periodLabel,
    `${t("budgets.spent")} ${formatCurrency(budget.spent, currency)}`,
    `${t(isExceeded ? "budgets.over_by" : "budgets.remaining")} ${formatCurrency(Math.abs(budget.limit - budget.spent), currency)}`,
    `${t("budgets.total")} ${formatCurrency(budget.limit, currency)}`,
    `${percent}%`,
    statusLabel,
  ].join(", ");

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onPress) {
      onPress(budget);
    }
  };

  // Render des actions de swipe
  const renderRightActions = (progress: SharedValue<number>) => {
    return (
      <SwipeActionsContainer
        progress={progress}
        translateFrom={120}
        translateTo={0}
        style={styles.swipeActionsContainer}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.duplicate")}
          style={[styles.swipeAction, { backgroundColor: theme.financialColors.transfer }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (onDuplicate) {
              onDuplicate(budget);
            }
            swipeableRef.current?.close();
          }}
        >
          <Ionicons
            name="copy-outline"
            size={24}
            color={theme.colors.primaryForeground}
            accessible={false}
          />
          <ThemedText style={styles.swipeActionText} color="primaryForeground">
            {t("common.duplicate")}
          </ThemedText>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.edit")}
          style={[styles.swipeAction, { backgroundColor: theme.financialColors.saving }]}
          onPress={() => {
            if (onEdit) {
              onEdit(budget);
            }
            swipeableRef.current?.close();
          }}
        >
          <Ionicons
            name="create-outline"
            size={24}
            color={theme.colors.primaryForeground}
            accessible={false}
          />
          <ThemedText style={styles.swipeActionText} color="primaryForeground">
            {t("common.edit")}
          </ThemedText>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.delete")}
          style={[styles.swipeAction, { backgroundColor: theme.colors.destructive }]}
          onPress={() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            if (onDelete) {
              onDelete(budget);
            }
            swipeableRef.current?.close();
          }}
        >
          <Ionicons
            name="trash-outline"
            size={24}
            color={theme.colors.primaryForeground}
            accessible={false}
          />
          <ThemedText style={styles.swipeActionText} color="primaryForeground">
            {t("common.delete")}
          </ThemedText>
        </TouchableOpacity>
      </SwipeActionsContainer>
    );
  };

  // Rendu du statut
  const renderStatus = () => {
    if (budget.status === "completed") {
      return (
        <View style={[styles.statusBadge, { backgroundColor: theme.colors.muted }]}>
          <Ionicons name="flag-outline" size={14} color={theme.colors.mutedForeground} />
          <ThemedText style={[styles.statusText, { color: theme.colors.mutedForeground }]}>
            {t("budgets.completed")}
          </ThemedText>
        </View>
      );
    }

    if (isExceeded) {
      return (
        <View style={[styles.statusBadge, { backgroundColor: theme.colors.destructive }]}>
          <Ionicons name="alert-circle" size={14} color={theme.colors.primaryForeground} />
          <ThemedText style={styles.statusText} color="destructiveForeground">
            {t("budgets.exceeded")}
          </ThemedText>
        </View>
      );
    }

    if (isNearLimit) {
      return (
        <View style={[styles.statusBadge, { backgroundColor: theme.financialColors.budget }]}>
          <Ionicons name="warning" size={14} color={theme.colors.primaryForeground} />
          <ThemedText style={styles.statusText} color="primaryForeground">
            {t("budgets.near_limit")}
          </ThemedText>
        </View>
      );
    }

    return (
      <View style={[styles.statusBadge, { backgroundColor: theme.financialColors.saving }]}>
        <Ionicons name="checkmark-circle" size={14} color={theme.colors.primaryForeground} />
        <ThemedText style={styles.statusText} color="primaryForeground">
          {t("budgets.on_track")}
        </ThemedText>
      </View>
    );
  };

  return (
    <GestureHandlerRootView>
      <Swipeable
        containerStyle={{ marginBottom: 12, borderRadius: theme.borderRadius.lg }}
        ref={swipeableRef}
        renderRightActions={showActions ? renderRightActions : undefined}
        overshootRight={false}
        rightThreshold={40}
        friction={2}
      >
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handlePress}
          disabled={!onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={{ disabled: !onPress }}
        >
          <Card style={{ ...styles.container, marginBottom: 0 }}>
            {/* En-tête */}
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.categoryColor,
                    {
                      backgroundColor: category?.color || theme.financialColors.budget,
                    },
                  ]}
                />
                <ThemedText weight="semibold" style={{ fontSize: 16 }}>
                  {categoryLabel}
                </ThemedText>
              </View>
              <View style={styles.headerRight}>
                <View style={[styles.periodBadge, { backgroundColor: theme.colors.muted }]}>
                  <ThemedText variant="xs" color="mutedForeground">
                    {periodLabel}
                  </ThemedText>
                </View>
              </View>
            </View>

            {/* Progression */}
            <View
              style={[styles.progressContainer, { backgroundColor: theme.colors.muted }]}
              accessibilityRole="progressbar"
              accessibilityLabel={`${categoryLabel} ${percent}%`}
              accessibilityValue={{ min: 0, max: 100, now: Math.min(percent, 100) }}
            >
              <View
                style={[
                  styles.progressBar,
                  {
                    width: `${Math.min(progress * 100, 100)}%`,
                    backgroundColor: isExceeded
                      ? theme.colors.destructive
                      : isNearLimit
                        ? theme.financialColors.budget
                        : theme.financialColors.saving,
                  },
                ]}
              />
            </View>

            {/* Détails */}
            <View style={styles.details}>
              <View>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("budgets.spent")}
                </ThemedText>
                <ThemedText weight="semibold">
                  {formatCurrency(budget.spent, budget?.account?.currency || "XOF")}
                </ThemedText>
              </View>

              <View style={styles.detailCenter}>
                <ThemedText variant="sm" color="mutedForeground">
                  {t(isExceeded ? "budgets.over_by" : "budgets.remaining")}
                </ThemedText>
                <ThemedText
                  weight="semibold"
                  style={{
                    color: isExceeded
                      ? theme.colors.destructive
                      : isNearLimit
                        ? theme.financialColors.budget
                        : theme.financialColors.saving,
                  }}
                >
                  {formatCurrency(
                    Math.abs(budget.limit - budget.spent),
                    budget?.account?.currency || "XOF"
                  )}
                </ThemedText>
              </View>

              <View style={styles.detailRight}>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("budgets.total")}
                </ThemedText>
                <ThemedText weight="semibold">
                  {formatCurrency(budget.limit, budget?.account?.currency || "XOF")}
                </ThemedText>
              </View>
            </View>

            {/* Indicateur de statut */}
            <View style={styles.statusContainer}>
              {renderStatus()}
              <ThemedText variant="xs" color="mutedForeground">
                {percent}%
              </ThemedText>
            </View>
          </Card>
        </TouchableOpacity>
      </Swipeable>
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  categoryColor: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  periodBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  progressContainer: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    marginBottom: 12,
  },
  progressBar: {
    height: "100%",
    borderRadius: 4,
  },
  details: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  detailCenter: {
    alignItems: "center",
  },
  detailRight: {
    alignItems: "flex-end",
  },
  statusContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "600",
  },
  swipeActionsContainer: {
    flexDirection: "row",
    height: "100%",
  },
  swipeAction: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    minWidth: 80,
  },
  swipeActionText: {
    fontSize: 10,
    marginTop: 2,
    fontWeight: "600",
  },
});
