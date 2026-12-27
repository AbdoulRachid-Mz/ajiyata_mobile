import { useCategories } from "@/features/categories/hooks";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import React, { useRef } from "react";
import { formatDate } from "@/lib/formatters/date";
import { View, StyleSheet, TouchableOpacity, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Swipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import type { SharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

import ThemedText from "@/components/ui/text";
import { SwipeActionsContainer } from "@/components/finance/swipe-actions-container";
import { useTheme } from "@/contexts/theme-context";
import { Transaction } from "@/types";
import { formatAmountWithSign } from "@/lib/formatters/currency";
import { useTranslation } from "react-i18next";

// Types pour les actions
interface TransactionItemProps {
  transaction: Transaction;
  onPress?: (transaction: Transaction) => void;
  onLongPress?: (transaction: Transaction) => void;
  onDoubleTap?: (transaction: Transaction) => void;
  onDelete?: (transaction: Transaction) => void;
  onEdit?: (transaction: Transaction) => void;
  onSwipeLeft?: (transaction: Transaction) => void;
  onSwipeRight?: (transaction: Transaction) => void;
  showActions?: boolean;
  style?: ViewStyle;
}

export const TransactionItem = ({
  transaction,
  onPress,
  onLongPress,
  onDoubleTap,
  onDelete,
  onEdit,
  onSwipeLeft,
  onSwipeRight,
  showActions = true,
  style,
}: TransactionItemProps) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { data: categories } = useCategories(transaction.accountId);
  const swipeableRef = useRef<SwipeableMethods>(null);
  const lastTap = useRef<number>(0);

  const isIncome = transaction.type === "income";
  const isExpense = transaction.type === "expense";
  const formattedAmount = formatAmountWithSign(
    transaction.amount,
    transaction.type,
    transaction.currency
  );
  // The title defaults to the category name: do not repeat it.
  const category = categories?.find((c) => c.id === transaction.categoryId);
  const categoryName = category ? resolveCategoryLabel(category, t) : null;
  const categoryLabel = categoryName === transaction.title ? null : categoryName;
  const typeLabel = isIncome
    ? t("finance.income")
    : isExpense
      ? t("finance.expense")
      : t("finance.transfer");
  const accessibilityLabel = [
    transaction.title,
    `${typeLabel} ${formattedAmount}`,
    categoryLabel,
    formatDate(transaction.date, "long"),
    transaction.metadata?.client
      ? `${t("transaction_item.client")}: ${transaction.metadata.client}`
      : null,
    transaction.metadata?.paidBy
      ? `${t("transaction_item.paid_by")}: ${transaction.metadata.paidBy}`
      : null,
  ]
    .filter(Boolean)
    .join(", ");

  // Gestion du double tap
  const handlePress = () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 300;

    if (now - lastTap.current < DOUBLE_TAP_DELAY) {
      // Double tap
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (onDoubleTap) {
        onDoubleTap(transaction);
      } else if (onEdit) {
        onEdit(transaction);
      }
      lastTap.current = 0;
    } else {
      lastTap.current = now;
      // Simple tap avec délai pour exécuter l'action
      setTimeout(() => {
        if (lastTap.current !== 0 && onPress) {
          onPress(transaction);
        }
        lastTap.current = 0;
      }, DOUBLE_TAP_DELAY + 50);
    }
  };

  // Gestion du long press
  const handleLongPress = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    if (onLongPress) {
      onLongPress(transaction);
    }
  };

  // Render des actions de swipe
  const renderLeftActions = (progress: SharedValue<number>) => {
    return (
      <SwipeActionsContainer
        progress={progress}
        translateFrom={-100}
        translateTo={0}
        style={[
          styles.swipeAction,
          styles.swipeRightAction,
          { backgroundColor: theme.financialColors.income },
        ]}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("transaction_item.validate")}
          style={styles.swipeActionButton}
          onPress={() => {
            if (onSwipeRight) {
              onSwipeRight(transaction);
            }
            swipeableRef.current?.close();
          }}
        >
          <Ionicons
            name="checkmark-circle"
            size={28}
            color={theme.colors.primaryForeground}
            accessible={false}
          />
          <ThemedText style={styles.swipeActionText} color="primaryForeground">
            {t("transaction_item.validate")}
          </ThemedText>
        </TouchableOpacity>
      </SwipeActionsContainer>
    );
  };

  const renderRightActions = (progress: SharedValue<number>) => {
    return (
      <SwipeActionsContainer
        progress={progress}
        translateFrom={100}
        translateTo={0}
        style={[styles.swipeAction, styles.swipeLeftActions]}
      >
        {/* Action Modifier */}
        {onEdit ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("common.edit")}
            style={[styles.swipeActionButton, { backgroundColor: theme.financialColors.saving }]}
            onPress={() => {
              if (onEdit) {
                onEdit(transaction);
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
        ) : null}

        {/* Action Supprimer */}
        {onDelete ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("common.delete")}
            style={[styles.swipeActionButton, { backgroundColor: theme.colors.destructive }]}
            onPress={() => {
              if (onDelete) {
                onDelete(transaction);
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
        ) : null}
      </SwipeActionsContainer>
    );
  };

  return (
    <GestureHandlerRootView>
      <Swipeable
        ref={swipeableRef}
        renderLeftActions={showActions && onSwipeRight ? renderLeftActions : undefined}
        renderRightActions={showActions && (onEdit || onDelete) ? renderRightActions : undefined}
        overshootLeft={false}
        overshootRight={false}
        onSwipeableOpen={(direction) => {
          // ReanimatedSwipeable reports the swipe direction: swiping right
          // opens the left actions panel (legacy onSwipeableLeftOpen).
          if (direction === SwipeDirection.RIGHT) {
            onSwipeLeft?.(transaction);
          } else {
            onSwipeRight?.(transaction);
          }
        }}
        friction={2}
        rightThreshold={40}
        leftThreshold={40}
        containerStyle={{ borderRadius: theme.borderRadius.lg }}
      >
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handlePress}
          onLongPress={handleLongPress}
          delayLongPress={500}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
        >
          <View
            style={[
              styles.container,
              style,
              {
                backgroundColor: theme.colors.card,
                borderBottomColor: theme.colors.border,
                borderRadius: theme.borderRadius.lg,
                paddingVertical: 12,
              },
            ]}
          >
            {/* Icône */}
            <View
              style={[
                styles.iconContainer,
                {
                  backgroundColor: isIncome
                    ? theme.financialColors.income + "20"
                    : isExpense
                      ? theme.financialColors.expense + "20"
                      : theme.financialColors.budget + "20",
                },
              ]}
            >
              <Ionicons
                name={isIncome ? "arrow-up" : isExpense ? "arrow-down" : "swap-horizontal"}
                size={20}
                color={
                  isIncome
                    ? theme.financialColors.income
                    : isExpense
                      ? theme.financialColors.expense
                      : theme.financialColors.budget
                }
                accessible={false}
              />
            </View>

            {/* Contenu */}
            <View style={styles.content}>
              <ThemedText weight="semibold" numberOfLines={1}>
                {transaction.title}
              </ThemedText>
              {!!transaction.metadata?.client && (
                <ThemedText variant="xs" color="primary" numberOfLines={1}>
                  {t("transaction_item.client")}: {transaction.metadata.client}
                </ThemedText>
              )}
              {!!transaction.metadata?.paidBy && (
                <ThemedText variant="xs" color="primary" numberOfLines={1}>
                  {t("transaction_item.paid_by")}: {transaction.metadata.paidBy}
                </ThemedText>
              )}
              <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
                {[formatDate(transaction.date), categoryLabel].filter(Boolean).join(" · ")}
              </ThemedText>
            </View>

            {/* Montant */}
            <ThemedText
              weight="bold"
              style={{
                color: isIncome
                  ? theme.financialColors.income
                  : isExpense
                    ? theme.financialColors.expense
                    : theme.financialColors.budget,
                fontSize: 16,
              }}
            >
              {formattedAmount}
            </ThemedText>
          </View>
        </TouchableOpacity>
      </Swipeable>
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    position: "relative",
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  content: {
    flex: 1,
    marginRight: 8,
    gap: 2,
  },
  swipeAction: {
    justifyContent: "center",
    alignItems: "center",
    height: "100%",
  },
  swipeRightAction: {
    paddingHorizontal: 16,
  },
  swipeLeftActions: {
    flexDirection: "row",
    backgroundColor: "transparent",
  },
  swipeActionButton: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    height: "100%",
    minWidth: 80,
  },
  swipeActionText: {
    fontSize: 10,
    marginTop: 2,
    fontWeight: "600",
  },
});
