// Statistics screen (Final Polish Phase 5).
// Data comes from FULL flat loads + SQL-backed repos (never a paginated
// page); all aggregation is the pure, unit-tested stats module.

import React, { useMemo, useState } from "react";
import { ActivityIndicator, Dimensions, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { BarChart, LineChart, PieChart } from "react-native-gifted-charts";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useAccounts } from "@/features/accounts/hooks";
import { transactionRepository } from "@/features/transactions/repositories";
import { categoryRepository } from "@/features/categories/repositories";
import { getLocalizedCategoryName } from "@/lib/i18n/category-name";
import {
  expenseBreakdown,
  expenseDeltaPercent,
  filterTransactions,
  previousRange,
  rangeForPreset,
  recentTransactions,
  summarizeByCurrency,
  timeBuckets,
  type StatsPeriodPreset,
  type StatsTx,
} from "@/features/stats/stats";
import { formatCurrency } from "@/lib/formatters/currency";
import { backIconName } from "@/lib/rtl";

import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedView from "@/components/ui/view";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import TextInput from "@/components/ui/text-input";
import Spacer from "@/components/ui/spacer";
import type { Account } from "@/types";
import { ScreenGuide } from "@/components/ui/screen-guide";

const SCREEN_W = Dimensions.get("window").width - 64;
const PRESETS: StatsPeriodPreset[] = ["7d", "30d", "90d", "6m", "year", "custom", "all"];
const PIE_COLORS = [
  "#15803D",
  "#2563EB",
  "#D97706",
  "#7C3AED",
  "#0891B2",
  "#DC2626",
  "#65A30D",
  "#475569",
];

export default function StatsScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);

  const [accountFilter, setAccountFilter] = useState<string>("current"); // "current" | "all" | accountId
  const [preset, setPreset] = useState<StatsPeriodPreset>("30d");
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const { data: accountsResult } = useAccounts(currentUser?.id ?? "");
  const accounts = useMemo(() => (accountsResult?.data ?? []) as Account[], [accountsResult]);

  const selectedIds = useMemo(() => {
    if (accountFilter === "all") return accounts.map((a) => a.id);
    if (accountFilter === "current") return currentAccount ? [currentAccount.id] : [];
    return [accountFilter];
  }, [accountFilter, accounts, currentAccount]);

  const customRange = useMemo(() => {
    const s = customStart ? new Date(`${customStart}T00:00:00`) : null;
    const e = customEnd ? new Date(`${customEnd}T23:59:59`) : null;
    return s && e && !isNaN(s.getTime()) && !isNaN(e.getTime()) ? { start: s, end: e } : undefined;
  }, [customStart, customEnd]);

  const range = useMemo(() => rangeForPreset(preset, customRange as any), [preset, customRange]);

  const { data: txs, isLoading } = useQuery({
    queryKey: ["stats-flat", selectedIds.join(","), range.start?.getTime(), range.end?.getTime()],
    enabled: selectedIds.length > 0,
    queryFn: async (): Promise<StatsTx[]> => {
      const lists = await Promise.all(
        selectedIds.map((id) => transactionRepository.getAllForAccountFlat(id))
      );
      const catLists = await Promise.all(
        selectedIds.map((id) => categoryRepository.getAllForAccount(id).catch(() => [] as any[]))
      );
      const catName = new Map<string, string>();
      for (const list of catLists) {
        for (const c of list as any[]) catName.set(c.id, getLocalizedCategoryName(t, c, c.name));
      }
      return lists.flat().map((tx: any) => ({
        id: tx.id,
        type: tx.type,
        amount: Number(tx.amount) || 0,
        currency: tx.currency,
        categoryId: tx.categoryId,
        categoryName: tx.categoryId ? (catName.get(tx.categoryId) ?? null) : null,
        date: tx.date,
      }));
    },
  });

  const model = useMemo(() => {
    const all = txs ?? [];
    const filtered = filterTransactions(all, {
      start: range.start,
      end: range.end,
      type: typeFilter,
    });
    const summaries = summarizeByCurrency(filtered);
    const prev = previousRange(range.start, range.end);
    const prevFiltered = filterTransactions(all, {
      start: prev.start,
      end: prev.end,
      type: typeFilter,
    });
    const prevSummaries = summarizeByCurrency(prevFiltered);
    const primary = summaries[0];
    const delta = primary
      ? expenseDeltaPercent(
          primary,
          prevSummaries.find((s) => s.currency === primary.currency)
        )
      : null;
    const breakdown = expenseBreakdown(filtered);
    const buckets = timeBuckets(filtered, range.start, range.end);
    const recent = recentTransactions(filtered, 8);
    return { filtered, summaries, primary, delta, breakdown, buckets, recent };
  }, [txs, range, typeFilter]);

  const lineData = useMemo(
    () => [
      {
        label: t("stats.income"),
        data: model.buckets.map((b) => b.income),
        color: theme.financialColors.income,
      },
      {
        label: t("stats.expense"),
        data: model.buckets.map((b) => b.expense),
        color: theme.financialColors.expense,
      },
    ],
    [model.buckets, t, theme]
  );

  const pieData = model.breakdown.map((b, i) => ({
    value: b.total,
    color: PIE_COLORS[i % PIE_COLORS.length],
    text: `${Math.round(b.percent)}%`,
  }));

  const barData = model.buckets.map((b) => ({ value: b.count, label: b.label.slice(5) }));

  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <TouchableOpacity
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: theme.borderRadius.full,
        borderWidth: 1,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
        backgroundColor: selected ? theme.colors.primary : theme.colors.card,
      }}
    >
      <ThemedText
        variant="sm"
        weight="semibold"
        style={{ color: selected ? "#fff" : theme.colors.foreground }}
      >
        {label}
      </ThemedText>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="stats" />
      {/* Fixed Header */}
      <ThemedView
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          borderBottomWidth: theme.borders.hairline,
          borderBottomColor: theme.colors.border,
        }}
      >
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => router.back()}
          hitSlop={8}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name={backIconName()} size={24} color={theme.colors.foreground} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <ThemedText variant="lg" weight="bold" numberOfLines={1}>
            {t("stats.title")}
          </ThemedText>
          <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
            {t("stats.subtitle")}
          </ThemedText>
        </View>
        <Ionicons name="stats-chart-outline" size={24} color={theme.colors.primary} />
      </ThemedView>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        {/* Account filter */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
          {chip(t("stats.all_accounts"), accountFilter === "all", () => setAccountFilter("all"))}
          {currentAccount
            ? chip(currentAccount.name, accountFilter === "current", () =>
                setAccountFilter("current")
              )
            : null}
          {accounts
            .filter((a) => a.id !== currentAccount?.id)
            .map((a) => chip(a.name, accountFilter === a.id, () => setAccountFilter(a.id)))}
        </View>

        {/* Period presets */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
          {PRESETS.map((p) => chip(t(`stats.period_${p}`), preset === p, () => setPreset(p)))}
        </View>
        {preset === "custom" ? (
          <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
            <View style={{ flex: 1 }}>
              <TextInput
                label={t("stats.custom_start")}
                placeholder="2026-01-01"
                value={customStart}
                onChangeText={setCustomStart}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextInput
                label={t("stats.custom_end")}
                placeholder="2026-12-31"
                value={customEnd}
                onChangeText={setCustomEnd}
              />
            </View>
          </View>
        ) : null}

        {/* Type filter */}
        <View style={{ flexDirection: "row", gap: theme.spacing.xs }}>
          {chip(t("common.all"), typeFilter === "all", () => setTypeFilter("all"))}
          {chip(t("stats.income"), typeFilter === "income", () => setTypeFilter("income"))}
          {chip(t("stats.expense"), typeFilter === "expense", () => setTypeFilter("expense"))}
        </View>

        {isLoading ? (
          <View style={{ alignItems: "center", paddingVertical: theme.spacing.xl }}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : model.summaries.length === 0 ? (
          <Card style={{ padding: theme.spacing.xl, alignItems: "center", gap: theme.spacing.sm }}>
            <Ionicons name="stats-chart-outline" size={40} color={theme.colors.mutedForeground} />
            <ThemedText variant="sm" color="mutedForeground">
              {t("stats.empty")}
            </ThemedText>
          </Card>
        ) : (
          <>
            {/* Summary per currency (never mixed) */}
            {model.summaries.map((s) => (
              <Card key={s.currency} style={{ padding: theme.spacing.lg, gap: theme.spacing.sm }}>
                <ThemedText variant="sm" weight="bold" color="mutedForeground">
                  {s.currency}
                </ThemedText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.lg }}>
                  <View>
                    <ThemedText variant="xs" color="mutedForeground">
                      {t("stats.income")}
                    </ThemedText>
                    <ThemedText
                      variant="lg"
                      weight="bold"
                      style={{ color: theme.financialColors.income }}
                    >
                      {formatCurrency(s.totalIncome, s.currency)}
                    </ThemedText>
                  </View>
                  <View>
                    <ThemedText variant="xs" color="mutedForeground">
                      {t("stats.expense")}
                    </ThemedText>
                    <ThemedText
                      variant="lg"
                      weight="bold"
                      style={{ color: theme.financialColors.expense }}
                    >
                      {formatCurrency(s.totalExpense, s.currency)}
                    </ThemedText>
                  </View>
                  <View>
                    <ThemedText variant="xs" color="mutedForeground">
                      {t("stats.net")}
                    </ThemedText>
                    <ThemedText variant="lg" weight="bold">
                      {formatCurrency(s.net, s.currency)}
                    </ThemedText>
                  </View>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md }}>
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("stats.count")}: {s.count}
                  </ThemedText>
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("stats.avg_expense")}: {formatCurrency(s.avgExpense, s.currency)}
                  </ThemedText>
                  {s.currency === model.primary?.currency && model.delta != null ? (
                    <ThemedText
                      variant="sm"
                      style={{
                        color:
                          model.delta > 0 ? theme.colors.destructive : theme.financialColors.income,
                      }}
                    >
                      {t("stats.vs_previous")}: {model.delta > 0 ? "+" : ""}
                      {model.delta}%
                    </ThemedText>
                  ) : null}
                </View>
                <ThemedText variant="xs" color="mutedForeground">
                  {t("stats.transfers_separate")}: {s.transferCount} ·{" "}
                  {formatCurrency(s.transferTotal, s.currency)}
                </ThemedText>
              </Card>
            ))}

            {/* Evolution */}
            <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.sm }}>
              <ThemedText variant="lg" weight="bold">
                {t("stats.evolution")}
              </ThemedText>
              <LineChart
                data={lineData as any}
                width={SCREEN_W}
                height={180}
                curved
                isAnimated
                animateOnDataChange
              />
            </Card>

            {/* Breakdown donut */}
            {pieData.length > 0 ? (
              <Card
                style={{ padding: theme.spacing.lg, gap: theme.spacing.sm, alignItems: "center" }}
              >
                <ThemedText variant="lg" weight="bold" style={{ alignSelf: "flex-start" }}>
                  {t("stats.breakdown")}
                </ThemedText>
                <PieChart
                  data={pieData}
                  donut
                  showText
                  textColor="#fff"
                  textSize={12}
                  radius={110}
                  innerRadius={62}
                />
              </Card>
            ) : null}

            {/* Activity bars */}
            {barData.length > 0 ? (
              <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.sm }}>
                <ThemedText variant="lg" weight="bold">
                  {t("stats.activity")}
                </ThemedText>
                <BarChart
                  data={barData}
                  width={SCREEN_W}
                  height={160}
                  isAnimated
                  barBorderRadius={4}
                  color={theme.colors.primary}
                />
              </Card>
            ) : null}

            {/* Top categories */}
            {model.breakdown.length > 0 ? (
              <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.sm }}>
                <ThemedText variant="lg" weight="bold">
                  {t("stats.top_categories")}
                </ThemedText>
                {model.breakdown.map((b, i) => (
                  <View key={b.categoryId} style={{ gap: 4 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <ThemedText variant="sm" weight="medium">
                        {b.name}
                      </ThemedText>
                      <ThemedText variant="sm">
                        {formatCurrency(b.total, model.primary?.currency ?? "XOF")} · {b.percent}%
                      </ThemedText>
                    </View>
                    <View
                      style={{ height: 8, borderRadius: 4, backgroundColor: theme.colors.muted }}
                    >
                      <View
                        style={{
                          width: `${Math.min(100, b.percent)}%`,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: PIE_COLORS[i % PIE_COLORS.length],
                        }}
                      />
                    </View>
                  </View>
                ))}
              </Card>
            ) : null}

            {/* Recent */}
            {model.recent.length > 0 ? (
              <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.xs }}>
                <ThemedText variant="lg" weight="bold">
                  {t("stats.recent")}
                </ThemedText>
                {model.recent.map((tx) => (
                  <TouchableOpacity
                    key={tx.id}
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({ pathname: "/transaction-details", params: { id: tx.id } })
                    }
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      paddingVertical: 8,
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.border,
                    }}
                  >
                    <ThemedText variant="sm" numberOfLines={1} style={{ flex: 1 }}>
                      {tx.categoryName || tx.type}
                    </ThemedText>
                    <ThemedText
                      variant="sm"
                      weight="semibold"
                      style={{
                        color: tx.type === "income" ? theme.financialColors.income : undefined,
                      }}
                    >
                      {formatCurrency(tx.amount, tx.currency)}
                    </ThemedText>
                  </TouchableOpacity>
                ))}
              </Card>
            ) : null}
          </>
        )}

        <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
          {t("stats.no_currency_mix")}
        </ThemedText>
        <Spacer height={theme.spacing.xl} />
      </ScrollView>
    </SafeAreaView>
  );
}
