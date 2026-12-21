import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { ActivityIndicator, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  interpolate,
} from "react-native-reanimated";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useAccounts, useSwitchAccount } from "@/features/accounts/hooks";
import { useSavingGoals } from "@/features/saving-goals/hooks";
import {
  resolveWalletUiState,
  walletCurrentIndex,
  walletSwipeTarget,
  walletVisibleRels,
} from "@/features/accounts/wallet-state";
import { formatCurrency } from "@/lib/formatters/currency";
import { SyncStatusIndicator } from "@/components/finance/SyncStatusIndicator";
import ThemedText from "@/components/ui/text";
import ThemedView from "@/components/ui/view";
import {
  accountTypeAccent,
  accountTypeIcon,
  accountTypeLabel,
} from "@/features/accounts/components/AccountCard";
import type { Account } from "@/types";

const CARD_H = 168;

function WalletCardFace({
  account,
  isCurrent,
  hidden,
  onToggleHidden,
}: {
  account: Account;
  isCurrent: boolean;
  hidden: boolean;
  onToggleHidden: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { data } = useSavingGoals(account.id);
  const goals = (data as any)?.data ?? (Array.isArray(data) ? data : []);
  const locked = goals.reduce((s: number, g: any) => s + (Number(g.currentAmount) || 0), 0);
  const accent = accountTypeAccent(theme, account.type);
  const iconName = accountTypeIcon(account.type) as any;

  const chip = (label: string, opts?: { tint?: string; fg?: string; icon?: string }) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        backgroundColor: opts?.tint ?? theme.colors.muted,
        borderRadius: theme.borderRadius.full,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      {opts?.icon ? (
        <Ionicons
          name={opts.icon as any}
          size={11}
          color={opts.fg ?? theme.colors.mutedForeground}
        />
      ) : null}
      <ThemedText
        variant="xs"
        weight="semibold"
        style={{ color: opts?.fg ?? theme.colors.mutedForeground }}
      >
        {label}
      </ThemedText>
    </View>
  );

  return (
    <View
      style={{
        height: CARD_H,
        borderRadius: theme.borderRadius["2xl"],
        borderWidth: isCurrent ? theme.borders.strong : theme.borders.thin,
        borderColor: isCurrent ? accent : theme.colors.border,
        backgroundColor: theme.colors.card,
        overflow: "hidden",
        ...theme.shadows.md,
      }}
    >
      {/* Accent gradient band (per-type identity) */}
      <LinearGradient
        colors={[accent, accent + "B3"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ height: 6 }}
      />

      {/* Watermark icon */}
      <View
        style={{ position: "absolute", right: -14, bottom: -18, opacity: 0.07 }}
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Ionicons name={iconName} size={124} color={accent} accessible={false} />
      </View>

      <View
        style={{
          flex: 1,
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.md,
          paddingBottom: theme.spacing.md,
          justifyContent: "space-between",
        }}
      >
        {/* Header: identity + manage */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              backgroundColor: isCurrent ? accent : accent + "22",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={iconName}
              size={21}
              color={isCurrent ? "#FFFFFF" : accent}
              accessible={false}
            />
          </View>
          <View
            style={{ flex: 1 }}
            accessible
            accessibilityRole="text"
            accessibilityLabel={`${account.name}, ${accountTypeLabel(account.type, t)}${
              isCurrent ? `, ${t("accounts.selected")}` : ""
            }`}
            accessibilityState={{ selected: isCurrent }}
          >
            <ThemedText variant="base" weight="bold" numberOfLines={1}>
              {account.name}
            </ThemedText>
            <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
              {accountTypeLabel(account.type, t)}
            </ThemedText>
          </View>
          {isCurrent ? (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
              accessible={false}
              importantForAccessibility="no"
            >
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: accent }} />
              <ThemedText variant="xs" weight="bold" style={{ color: accent }}>
                {t("accounts.selected")}
              </ThemedText>
            </View>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={
              hidden ? t("dashboard.show_balance") : t("dashboard.hide_balance")
            }
            accessibilityState={{ checked: hidden }}
            onPress={onToggleHidden}
            hitSlop={10}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: theme.colors.muted,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={hidden ? "eye-off-outline" : "eye-outline"}
              size={18}
              color={theme.colors.foreground}
              accessible={false}
            />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("accounts.manage")}
            onPress={() => router.push("/accounts" as any)}
            hitSlop={10}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: theme.colors.muted,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name="ellipsis-horizontal"
              size={19}
              color={theme.colors.foreground}
              accessible={false}
            />
          </TouchableOpacity>
        </View>

        {/* Balance */}
        <View style={{ gap: 2 }}>
          <ThemedText
            variant="xs"
            weight="bold"
            color="mutedForeground"
            style={{ letterSpacing: 1 }}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {t("accounts.available").toUpperCase()}
          </ThemedText>
          <ThemedText
            variant="2xl"
            weight="bold"
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityLabel={`${t("accounts.available")}: ${
              hidden
                ? t("dashboard.balance_hidden")
                : formatCurrency(Number(account.balance) || 0, account.currency)
            }`}
            style={{ fontSize: 30, letterSpacing: -0.5 }}
          >
            {hidden ? "••••••" : formatCurrency(Number(account.balance) || 0, account.currency)}
          </ThemedText>
        </View>

        {/* Footer chips */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: theme.spacing.xs,
            alignItems: "center",
          }}
        >
          {chip(account.currency, { tint: accent + "1F", fg: accent })}
          {locked > 0
            ? chip(
                `${t("accounts.locked_savings")} · ${hidden ? "••••" : formatCurrency(locked, account.currency)}`,
                {
                  tint: theme.financialColors.saving + "1F",
                  fg: theme.financialColors.saving,
                  icon: "lock-closed-outline",
                }
              )
            : null}
          <View style={{ flex: 1 }} />
          <Ionicons
            name="swap-vertical-outline"
            size={14}
            color={theme.colors.mutedForeground}
            accessible={false}
          />
        </View>
      </View>
    </View>
  );
}

function WalletCardAnimated({
  rel,
  dragX,
  dragY,
  children,
}: {
  rel: number;
  dragX: { value: number };
  dragY: { value: number };
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const dx = dragX.value;
    const dy = dragY.value;
    const dominantDrag = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    const depth = Math.abs(rel);
    const pullNext = Math.min(Math.max(-dominantDrag / 220, 0), 1);
    const pullPrev = Math.min(Math.max(dominantDrag / 220, 0), 1);
    let translateX = 0;
    let translateY: number;
    let scale: number;
    let opacity: number;
    if (rel === 0) {
      translateX = dx;
      translateY = dy;
      scale = interpolate(Math.max(Math.abs(dx), Math.abs(dy)), [0, 220], [1, 0.96]);
      opacity = 1;
    } else if (rel > 0) {
      translateY = depth * 16 - pullNext * 16 * (rel === 1 ? 1 : 0.4);
      scale = interpolate(depth, [0, 1, 2], [1, 0.94, 0.88]) + (rel === 1 ? pullNext * 0.06 : 0);
      opacity = interpolate(depth, [0, 1, 2], [1, 0.85, 0.55]) + (rel === 1 ? pullNext * 0.15 : 0);
    } else {
      translateY = -16 + pullPrev * 16;
      scale = 0.94 + pullPrev * 0.06;
      opacity = 0.55 + pullPrev * 0.45;
    }
    return {
      transform: [{ translateX }, { translateY }, { scale }],
      opacity,
      zIndex: 10 - depth,
    };
  });
  return (
    <Animated.View style={[{ position: "absolute", top: 0, left: 0, right: 0 }, style]}>
      {children}
    </Animated.View>
  );
}

function WalletStack({
  accounts,
  currentId,
  userId,
  hidden,
  onToggleHidden,
}: {
  accounts: Account[];
  currentId?: string;
  userId: string;
  hidden: boolean;
  onToggleHidden: () => void;
}) {
  const { t } = useTranslation();
  const switchAccount = useSwitchAccount();
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const ids = accounts.map((a) => a.id);
  const currentIndex = walletCurrentIndex(accounts.length, currentId, ids);
  const rels = walletVisibleRels(accounts.length, currentIndex);

  // Reset drag when the active account changes externally.
  useEffect(() => {
    dragX.value = withSpring(0, { damping: 22, stiffness: 220 });
    dragY.value = withSpring(0, { damping: 22, stiffness: 220 });
  }, [currentId, dragX, dragY]);

  // JS-thread callback: ALL business logic (swipe target computation +
  // account switch) runs here. The gesture worklet below only forwards
  // the direction — calling walletSwipeTarget() inside the worklet (even
  // as a runOnJS argument) evaluates it on the UI thread and throws
  // "[Worklets] Tried to synchronously call a non-worklet function".
  const switchByDir = useCallback(
    (dir: 1 | -1) => {
      const target = walletSwipeTarget(accounts.length, currentIndex, dir);
      if (target == null) return;
      const acc = accounts[target];
      if (acc && userId) switchAccount.mutate({ accountId: acc.id, userId });
    },
    [accounts, currentIndex, userId, switchAccount]
  );

  // ONE memoized gesture for the whole stack (never recreated per render,
  // never one detector per card): animation churn cannot unmount cards.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-14, 14])
        .activeOffsetY([-14, 14])
        .onUpdate((e) => {
          if (Math.abs(e.translationX) > Math.abs(e.translationY)) {
            dragX.value = e.translationX * 0.7;
            dragY.value = 0;
          } else {
            dragY.value = e.translationY * 0.7;
            dragX.value = 0;
          }
        })
        .onEnd((e) => {
          const isHorizontal = Math.abs(e.translationX) > Math.abs(e.translationY);
          const dir: 1 | -1 | 0 = isHorizontal
            ? e.translationX < -56 || e.velocityX < -450
              ? 1
              : e.translationX > 56 || e.velocityX > 450
                ? -1
                : 0
            : e.translationY < -56 || e.velocityY < -450
              ? 1
              : e.translationY > 56 || e.velocityY > 450
                ? -1
                : 0;
          dragX.value = withSpring(0, { damping: 22, stiffness: 220 });
          dragY.value = withSpring(0, { damping: 22, stiffness: 220 });
          if (dir !== 0) {
            runOnJS(switchByDir)(dir);
          }
        }),
    [dragX, dragY, switchByDir]
  );

  return (
    <View>
      <GestureDetector gesture={pan}>
        <View style={{ height: CARD_H + 36 }}>
          {rels.map((rel) => {
            const account = accounts[currentIndex + rel];
            if (!account) return null;
            return (
              <WalletCardAnimated key={account.id} rel={rel} dragX={dragX} dragY={dragY}>
                <WalletCardFace
                  account={account}
                  isCurrent={rel === 0}
                  hidden={hidden}
                  onToggleHidden={onToggleHidden}
                />
              </WalletCardAnimated>
            );
          })}
        </View>
      </GestureDetector>
      {accounts.length > 1 ? (
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("wallet.account_switcher_label", {
            current: currentIndex + 1,
            total: accounts.length,
            name: accounts[currentIndex]?.name ?? "",
            defaultValue: `${currentIndex + 1}/${accounts.length}`,
          })}
          accessibilityHint={t("wallet.swipe_hint")}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === "increment") switchByDir(1);
            if (event.nativeEvent.actionName === "decrement") switchByDir(-1);
          }}
          style={{ minHeight: 44, justifyContent: "center", marginTop: 6 }}
        >
          <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
            {t("wallet.swipe_hint")}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

function WalletLoadingPlaceholder() {
  const { theme } = useTheme();
  const { t } = useTranslation();
  return (
    <View
      style={{
        height: CARD_H,
        borderRadius: theme.borderRadius.xl,
        borderWidth: theme.borders.thin,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.card,
        alignItems: "center",
        justifyContent: "center",
        gap: theme.spacing.sm,
      }}
    >
      <ActivityIndicator color={theme.colors.primary} accessibilityLabel={t("common.loading")} />
      <View
        style={{ width: "55%", height: 14, borderRadius: 7, backgroundColor: theme.colors.muted }}
      />
      <View
        style={{ width: "35%", height: 22, borderRadius: 11, backgroundColor: theme.colors.muted }}
      />
    </View>
  );
}

export function DashboardHeader() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const currentAccount = useAppStore((s) => s.currentAccount);
  const currentUser = useAppStore((s) => s.currentUser);
  const { data: accountsResult, isPending } = useAccounts(currentUser?.id || "");

  // Stabilized snapshot: once accounts have loaded, a transient empty
  // query result (refetch / key switch / enabled flip) can never replace
  // them with nothing. Data availability is now independent from animation.
  const snapshotRef = useRef<Account[]>([]);
  const fresh = (accountsResult?.data ?? []) as Account[];
  if (fresh.length > 0) snapshotRef.current = fresh;
  const accounts = fresh.length > 0 ? fresh : snapshotRef.current;

  const uiState = resolveWalletUiState({
    isPending,
    hasUser: !!currentUser?.id,
    accountsCount: accounts.length,
    hasSnapshot: snapshotRef.current.length > 0,
  });

  const [balanceHidden, setBalanceHidden] = React.useState(false);

  return (
    <ThemedView style={{ marginBottom: theme.spacing.lg, gap: theme.spacing.md }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: theme.spacing.sm,
        }}
      >
        <View style={{ flex: 1 }}>
          <ThemedText
            variant="xs"
            color="mutedForeground"
            accessible
            accessibilityLabel={t("dashboard.hello")}
          >
            {t("dashboard.hello")}
          </ThemedText>
          <ThemedText
            variant="xl"
            weight="bold"
            numberOfLines={1}
            accessibilityRole="header"
          >
            {currentUser?.name || currentAccount?.name || t("dashboard.title")}
          </ThemedText>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SyncStatusIndicator />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("stats.title")}
            onPress={() => router.push("/stats" as any)}
            hitSlop={8}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: theme.colors.card,
              borderWidth: theme.borders.thin,
              borderColor: theme.colors.border,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name="stats-chart-outline"
              size={19}
              color={theme.colors.foreground}
              accessible={false}
            />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("tabs.settings")}
            onPress={() => router.push("/settings")}
            hitSlop={8}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: theme.colors.card,
              borderWidth: theme.borders.thin,
              borderColor: theme.colors.border,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name="settings-outline"
              size={19}
              color={theme.colors.foreground}
              accessible={false}
            />
          </TouchableOpacity>
        </View>
      </View>

      {uiState === "loading" ? (
        <WalletLoadingPlaceholder />
      ) : uiState === "empty" ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${t("accounts.empty")}. ${t("accounts.create")}`}
          onPress={() => router.push("/accounts" as any)}
          style={{
            height: CARD_H,
            borderRadius: theme.borderRadius.xl,
            borderWidth: theme.borders.thin,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.card,
            alignItems: "center",
            justifyContent: "center",
            gap: theme.spacing.sm,
            padding: theme.spacing.lg,
          }}
        >
          <Ionicons name="wallet-outline" size={36} color={theme.colors.mutedForeground} />
          <ThemedText variant="base" weight="semibold" style={{ textAlign: "center" }}>
            {t("accounts.empty")}
          </ThemedText>
          <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
            {t("accounts.create")}
          </ThemedText>
        </TouchableOpacity>
      ) : (
        <WalletStack
          accounts={accounts}
          currentId={currentAccount?.id}
          userId={currentUser?.id ?? ""}
          hidden={balanceHidden}
          onToggleHidden={() => setBalanceHidden((v) => !v)}
        />
      )}
    </ThemedView>
  );
}
