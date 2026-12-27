import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useTheme } from "@/contexts/theme-context";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { isRTLLayout } from "@/lib/rtl";
import ThemedText from "@/components/ui/text";
import { formatCurrency } from "@/lib/formatters/currency";
import { roundMoney } from "@/lib/finance/money";
import type { Account } from "@/types";
import {
  SWIPE_ACTION_WIDTH,
  resolveAccountSwipeOpen,
  setOpenAccountCardId,
  subscribeOpenAccountCard,
} from "@/features/accounts/account-card-swipe";

const isWeb = Platform.OS === "web";

export type AccountType = Account["type"];

export const ACCOUNT_TYPES: AccountType[] = [
  "personal",
  "family",
  "business",
  "cash",
  "bank",
  "card",
  "savings",
  "mobile_money",
  "investment",
  "crypto",
];

export function accountTypeIcon(type: AccountType): string {
  switch (type) {
    case "business":
      return "briefcase-outline";
    case "family":
      return "people-outline";
    case "cash":
      return "cash-outline";
    case "bank":
      return "business-outline";
    case "card":
      return "card-outline";
    case "savings":
      return "wallet-outline";
    case "mobile_money":
      return "phone-portrait-outline";
    case "investment":
      return "trending-up-outline";
    case "crypto":
      return "logo-bitcoin";
    default:
      return "person-outline";
  }
}

export function accountTypeAccent(
  theme: ReturnType<typeof useTheme>["theme"],
  type: AccountType
): string {
  switch (type) {
    case "business":
      return theme.financialColors.bank;
    case "family":
      return theme.financialColors.budget;
    case "cash":
      return theme.financialColors.cash;
    case "bank":
      return "#0284C7";
    case "card":
      return "#7C3AED";
    case "savings":
      return "#0D9488";
    case "mobile_money":
      return "#EA580C";
    case "investment":
      return theme.financialColors.investment;
    case "crypto":
      return "#CA8A04";
    default:
      return theme.colors.primary;
  }
}

export function accountTypeLabel(type: AccountType, t: (k: string, d: string) => string): string {
  const fallbacks: Record<AccountType, string> = {
    personal: t("settings.personal", "Personnel"),
    family: t("settings.family", "Famille"),
    business: t("settings.business", "Professionnel"),
    cash: t("accounts.type_cash", "Espèces"),
    bank: t("accounts.type_bank", "Banque"),
    card: t("accounts.type_card", "Carte"),
    savings: t("accounts.type_savings", "Épargne"),
    mobile_money: t("accounts.type_mobile_money", "Mobile Money"),
    investment: t("accounts.type_investment", "Investissement"),
    crypto: t("accounts.type_crypto", "Crypto"),
  };
  return fallbacks[type] || String(type);
}

interface Props {
  account: Account;
  isCurrent: boolean;
  lockedSavings?: number;
  onSelect: (a: Account) => void;
  onEdit: (a: Account) => void;
  onDelete: (a: Account) => void;
  onToggleActive: (a: Account) => void;
}

export function AccountCard({
  account,
  isCurrent,
  lockedSavings = 0,
  onSelect,
  onEdit,
  onDelete,
  onToggleActive,
}: Props) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const rtl = isRTLLayout();
  const accent = accountTypeAccent(theme, account.type);
  const available = roundMoney(Number(account.balance) || 0);
  const wealth = roundMoney(available + lockedSavings);

  const translateX = useSharedValue(0);
  const openState = useSharedValue(0);
  const [isOpen, setIsOpen] = useState(false);
  const openRef = useRef(false);
  const accountId = account.id;

  const animateTo = useCallback(
    (open: boolean) => {
      openRef.current = open;
      openState.value = open ? 1 : 0;
      setIsOpen(open);
      // Open by swiping right-to-left (LTR): card moves left, tray on the right.
      const target = open ? (rtl ? SWIPE_ACTION_WIDTH : -SWIPE_ACTION_WIDTH) : 0;
      if (reducedMotion) {
        translateX.value = target;
      } else {
        translateX.value = withSpring(target, { damping: 22, stiffness: 220, mass: 0.8 });
      }
    },
    [openState, reducedMotion, rtl, translateX]
  );

  // One open card at a time across the list.
  useEffect(() => {
    const unsubscribe = subscribeOpenAccountCard((openId) => {
      if (openId !== accountId && openRef.current) {
        animateTo(false);
      }
    });
    return () => {
      unsubscribe();
      if (openRef.current) setOpenAccountCardId(null);
    };
  }, [accountId, animateTo]);

  const setOpen = useCallback(
    (open: boolean) => {
      animateTo(open);
      setOpenAccountCardId(open ? accountId : null);
    },
    [accountId, animateTo]
  );

  const settleFromGesture = useCallback(
    (tx: number, velocityX: number) => {
      const shouldOpen = resolveAccountSwipeOpen({ translationX: tx, velocityX, isRTL: rtl });
      setOpen(shouldOpen);
    },
    [rtl, setOpen]
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-12, 12])
        .failOffsetY([-14, 14])
        .onUpdate((event) => {
          // UI-thread worklet: keep the clamp inline (no JS helper calls here).
          const base = openState.value ? (rtl ? SWIPE_ACTION_WIDTH : -SWIPE_ACTION_WIDTH) : 0;
          const next = base + event.translationX;
          translateX.value = rtl
            ? Math.min(SWIPE_ACTION_WIDTH, Math.max(0, next))
            : Math.max(-SWIPE_ACTION_WIDTH, Math.min(0, next));
        })
        .onEnd((event) => {
          runOnJS(settleFromGesture)(translateX.value, event.velocityX);
        }),
    [openState, rtl, settleFromGesture, translateX]
  );

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const trayStyle = StyleSheet.create({
    tray: {
      position: "absolute",
      top: 0,
      bottom: 0,
      width: SWIPE_ACTION_WIDTH,
      flexDirection: "row",
      ...(rtl ? { left: 0 } : { right: 0 }),
      borderRadius: theme.borderRadius.xl,
      overflow: "hidden",
      backgroundColor: theme.colors.muted,
    },
    action: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 4,
    },
  });

  const runAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const label = `${account.name}, ${formatCurrency(available, account.currency)}`;
  const toggleLabel = account.isActive ? t("accounts.deactivate") : t("accounts.activate");

  return (
    <View
      style={{
        borderRadius: theme.borderRadius.xl,
        backgroundColor: theme.colors.muted,
        overflow: "hidden",
      }}
    >
      {/* Hidden swipe actions (revealed by swiping right-to-left, mirrored in RTL) */}
      <View
        style={trayStyle.tray}
        accessibilityElementsHidden={!isOpen}
        importantForAccessibility={isOpen ? "auto" : "no-hide-descendants"}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.edit")}
          onPress={() => runAction(() => onEdit(account))}
          style={[trayStyle.action, { backgroundColor: theme.colors.primary }]}
        >
          <Ionicons name="pencil-outline" size={20} color={theme.colors.primaryForeground} />
          <ThemedText variant="xs" weight="bold" style={{ color: theme.colors.primaryForeground }}>
            {t("common.edit")}
          </ThemedText>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={toggleLabel}
          onPress={() => runAction(() => onToggleActive(account))}
          style={[trayStyle.action, { backgroundColor: theme.financialColors.saving }]}
        >
          <Ionicons
            name={account.isActive ? "pause-outline" : "play-outline"}
            size={20}
            color="#FFFFFF"
          />
          <ThemedText variant="xs" weight="bold" style={{ color: "#FFFFFF" }}>
            {toggleLabel}
          </ThemedText>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("accounts.delete")}
          onPress={() => runAction(() => onDelete(account))}
          style={[trayStyle.action, { backgroundColor: theme.colors.destructive }]}
        >
          <Ionicons name="trash-outline" size={20} color={theme.colors.destructiveForeground} />
          <ThemedText
            variant="xs"
            weight="bold"
            style={{ color: theme.colors.destructiveForeground }}
          >
            {t("accounts.delete")}
          </ThemedText>
        </TouchableOpacity>
      </View>

      <GestureDetector gesture={pan}>
        <Animated.View
          accessible={!isWeb}
          accessibilityRole={isWeb ? undefined : "button"}
          accessibilityLabel={isWeb ? undefined : label}
          accessibilityState={{ selected: isCurrent, disabled: !account.isActive }}
          accessibilityActions={[
            { name: "activate", label: t("accounts.select") },
            { name: "edit", label: t("common.edit") },
            { name: "toggle", label: toggleLabel },
            { name: "delete", label: t("accounts.delete") },
          ]}
          onAccessibilityAction={(event) => {
            switch (event.nativeEvent.actionName) {
              case "activate":
                runAction(() => onSelect(account));
                break;
              case "edit":
                runAction(() => onEdit(account));
                break;
              case "toggle":
                runAction(() => onToggleActive(account));
                break;
              case "delete":
                runAction(() => onDelete(account));
                break;
            }
          }}
          style={[
            {
              borderRadius: theme.borderRadius.xl,
              borderWidth: isCurrent ? theme.borders.strong : theme.borders.thin,
              borderColor: isCurrent ? accent : theme.colors.border,
              backgroundColor: theme.colors.card,
              padding: theme.spacing.lg,
              gap: theme.spacing.sm,
              opacity: account.isActive ? 1 : 0.65,
              ...theme.shadows.sm,
            },
            cardStyle,
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            disabled={isCurrent || isOpen}
            onPress={() => onSelect(account)}
            // On a phone the card around it is the accessible button, with the
            // swipe actions. A browser needs the pressable element itself.
            accessible={isWeb}
            accessibilityRole={isWeb ? "button" : undefined}
            accessibilityLabel={isWeb ? label : undefined}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: accent + "22",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name={accountTypeIcon(account.type) as any} size={22} color={accent} />
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText variant="lg" weight="bold" numberOfLines={1}>
                  {account.name}
                </ThemedText>
                <ThemedText variant="sm" color="mutedForeground">
                  {accountTypeLabel(account.type, t)} • {account.currency}
                </ThemedText>
              </View>
              {isCurrent ? (
                <View
                  style={{
                    backgroundColor: accent,
                    borderRadius: theme.borderRadius.full,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                  }}
                >
                  <ThemedText
                    variant="xs"
                    weight="bold"
                    style={{ color: theme.colors.primaryForeground }}
                  >
                    {t("accounts.selected")}
                  </ThemedText>
                </View>
              ) : null}
            </View>

            <View
              style={{
                flexDirection: "row",
                gap: theme.spacing.lg,
                flexWrap: "wrap",
                marginTop: theme.spacing.sm,
              }}
            >
              <View>
                <ThemedText variant="xs" color="mutedForeground">
                  {t("accounts.available")}
                </ThemedText>
                <ThemedText variant="xl" weight="bold">
                  {formatCurrency(available, account.currency)}
                </ThemedText>
              </View>
              {lockedSavings > 0 ? (
                <View>
                  <ThemedText variant="xs" color="mutedForeground">
                    {t("accounts.locked_savings")}
                  </ThemedText>
                  <ThemedText variant="lg" weight="semibold">
                    {formatCurrency(lockedSavings, account.currency)}
                  </ThemedText>
                  <ThemedText variant="xs" color="mutedForeground">
                    {t("accounts.total_wealth")}: {formatCurrency(wealth, account.currency)}
                  </ThemedText>
                </View>
              ) : null}
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginTop: theme.spacing.xs,
              }}
            >
              <ThemedText variant="xs" color="mutedForeground">
                {account.isActive ? t("accounts.active") : t("accounts.inactive")}
              </ThemedText>
              <ThemedText variant="xs" color="mutedForeground">
                {t("accounts.swipe_hint")}
              </ThemedText>
            </View>
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
