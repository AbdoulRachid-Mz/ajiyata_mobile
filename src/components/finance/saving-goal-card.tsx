// src/components/finance/saving-goal-card.tsx

import React, { useRef } from "react";
import { formatDate } from "@/lib/formatters/date";
import { View, StyleSheet, Pressable, TouchableOpacity } from "react-native";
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
import { SavingGoal, SavingGoalWithRelations } from "@/types";
import { useTranslation } from "react-i18next";

interface SavingGoalCardProps {
  goal: SavingGoalWithRelations;
  onPress?: (goal: SavingGoal) => void;
  onEdit?: (goal: SavingGoal) => void;
  onDelete?: (goal: SavingGoal) => void;
  onAddFunds?: (goal: SavingGoal) => void;
  onWithdraw?: (goal: SavingGoal) => void;
  showActions?: boolean;
}

export const SavingGoalCard = ({
  goal,
  onPress,
  onEdit,
  onDelete,
  onAddFunds,
  onWithdraw,
  showActions = true,
}: SavingGoalCardProps) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const swipeableRef = useRef<SwipeableMethods>(null);

  const progress = Math.min(goal.currentAmount / goal.targetAmount, 1);
  const isCompleted = goal.status === "completed";
  const isPaused = goal.status === "paused";
  const currency = goal.account.currency || "XOF";
  const percent = Math.round(progress * 100);
  const statusLabel = isCompleted
    ? t("saving_goal_card.completed")
    : isPaused
      ? t("saving_goal_card.paused")
      : t("saving_goal_card.active");
  const accessibilityLabel = [
    goal.title,
    statusLabel,
    `${t("saving_goal_card.saved")} ${formatCurrency(goal.currentAmount, currency)}`,
    `${t("saving_goal_card.goal")} ${formatCurrency(goal.targetAmount, currency)}`,
    `${t("saving_goal_card.progress")} ${percent}%`,
  ].join(", ");

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onPress) {
      onPress(goal);
    }
  };

  // Render des actions de swipe
  const renderRightActions = (progress: SharedValue<number>) => {
    return (
      <SwipeActionsContainer
        progress={progress}
        translateFrom={160}
        translateTo={0}
        style={styles.swipeActionsContainer}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("saving_goal_card.add_funds")}
          style={[styles.swipeAction, { backgroundColor: theme.financialColors.income }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (onAddFunds) {
              onAddFunds(goal);
            }
            swipeableRef.current?.close();
          }}
        >
          <Ionicons
            name="add-circle-outline"
            size={24}
            color={theme.colors.primaryForeground}
            accessible={false}
          />
          <ThemedText style={styles.swipeActionText} color="primaryForeground">
            {t("common.add")}
          </ThemedText>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.edit")}
          style={[styles.swipeAction, { backgroundColor: theme.financialColors.saving }]}
          onPress={() => {
            if (onEdit) {
              onEdit(goal);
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
              onDelete(goal);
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
        {/* Not one accessible block: it would hide the buttons inside from VoiceOver. */}
        <Pressable accessible={false} onPress={onPress ? handlePress : undefined}>
          <Card style={StyleSheet.flatten([styles.container, { marginBottom: 0 }])}>
            {/* En-tête */}
            <View style={styles.header} accessible accessibilityLabel={accessibilityLabel}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.iconContainer,
                    {
                      backgroundColor: isCompleted
                        ? theme.financialColors.saving + "20"
                        : isPaused
                          ? theme.colors.muted
                          : theme.financialColors.saving + "20",
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      isCompleted ? "checkmark-circle" : isPaused ? "pause-circle" : "trending-up"
                    }
                    size={24}
                    color={
                      isCompleted
                        ? theme.financialColors.saving
                        : isPaused
                          ? theme.colors.mutedForeground
                          : theme.financialColors.saving
                    }
                  />
                </View>
                <View>
                  <ThemedText weight="semibold" style={{ fontSize: 16 }}>
                    {goal.title}
                  </ThemedText>
                  {goal.deadline && (
                    <ThemedText variant="xs" color="mutedForeground">
                      {t("saving_goal_card.deadline")} : {formatDate(goal.deadline)}
                    </ThemedText>
                  )}
                </View>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: isCompleted
                      ? theme.financialColors.saving
                      : isPaused
                        ? theme.colors.muted
                        : theme.financialColors.budget,
                  },
                ]}
              >
                <ThemedText
                  variant="xs"
                  weight="medium"
                  style={{
                    color: isCompleted
                      ? theme.colors.primaryForeground
                      : isPaused
                        ? theme.colors.mutedForeground
                        : theme.colors.primaryForeground,
                  }}
                >
                  {statusLabel}
                </ThemedText>
              </View>
            </View>

            {/* Progression */}
            <View
              style={[styles.progressContainer, { backgroundColor: theme.colors.muted }]}
              accessibilityRole="progressbar"
              accessibilityLabel={`${goal.title} ${percent}%`}
              accessibilityValue={{ min: 0, max: 100, now: percent }}
            >
              <View
                style={[
                  styles.progressBar,
                  {
                    width: `${Math.min(progress * 100, 100)}%`,
                    backgroundColor: isCompleted
                      ? theme.financialColors.saving
                      : isPaused
                        ? theme.colors.muted
                        : theme.financialColors.saving,
                  },
                ]}
              />
            </View>

            {/* Détails */}
            <View style={styles.details}>
              <View>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("saving_goal_card.saved")}
                </ThemedText>
                <ThemedText weight="semibold" style={{ fontSize: 18 }}>
                  {formatCurrency(goal.currentAmount, goal.account.currency || "XOF")}
                </ThemedText>
              </View>

              <View style={styles.detailCenter}>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("saving_goal_card.goal")}
                </ThemedText>
                <ThemedText weight="semibold" style={{ fontSize: 18 }}>
                  {formatCurrency(goal.targetAmount, goal.account.currency || "XOF")}
                </ThemedText>
              </View>

              <View style={styles.detailRight}>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("saving_goal_card.progress")}
                </ThemedText>
                <ThemedText
                  weight="bold"
                  style={{
                    fontSize: 18,
                    color: isCompleted
                      ? theme.financialColors.saving
                      : isPaused
                        ? theme.colors.mutedForeground
                        : theme.financialColors.saving,
                  }}
                >
                  {percent}%
                </ThemedText>
              </View>
            </View>

            {/* Actions rapides */}
            {!isCompleted && !isPaused && onAddFunds && (
              <View style={styles.quickActions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t("saving_goal_card.add_funds")}
                  style={[
                    styles.quickAction,
                    {
                      backgroundColor: theme.financialColors.saving + "15",
                      borderColor: theme.financialColors.saving + "30",
                    },
                  ]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    if (onAddFunds) {
                      onAddFunds(goal);
                    }
                  }}
                >
                  <Ionicons
                    name="add"
                    size={20}
                    color={theme.financialColors.saving}
                    accessible={false}
                  />
                  <ThemedText variant="sm" style={{ color: theme.financialColors.saving }}>
                    {t("saving_goal_card.add_funds")}
                  </ThemedText>
                </TouchableOpacity>

                {onWithdraw && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t("saving_goal_card.withdraw")}
                    style={[
                      styles.quickAction,
                      {
                        backgroundColor: theme.colors.destructive + "15",
                        borderColor: theme.colors.destructive + "30",
                      },
                    ]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      if (onWithdraw) {
                        onWithdraw(goal);
                      }
                    }}
                  >
                    <Ionicons
                      name="remove"
                      size={20}
                      color={theme.colors.destructive}
                      accessible={false}
                    />
                    <ThemedText variant="sm" style={{ color: theme.colors.destructive }}>
                      {t("saving_goal_card.withdraw")}
                    </ThemedText>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </Card>
        </Pressable>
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
    gap: 12,
    flex: 1,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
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
  quickActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  quickAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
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
