import { Chip } from "@/components/ui/chip";
import { endOfDay, startOfDay } from "date-fns";
// Statistics screen (Final Polish Phase 5).
// Data comes from FULL flat loads + SQL-backed repos (never a paginated
// page); all aggregation is the pure, unit-tested stats module.

import React, { useMemo, useState } from "react";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { IncomeExpenseChart } from "@/components/charts/income-expense-chart";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DateField } from "@/components/ui/date-field";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useAccounts } from "@/features/accounts/hooks";
import { transactionRepository } from "@/features/transactions/repositories";
import { categoryRepository } from "@/features/categories/repositories";
import { getLocalizedCategoryName } from "@/lib/i18n/category-name";
import {
  NO_CATEGORY,
  OTHER_CATEGORIES,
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

import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import Spacer from "@/components/ui/spacer";
import type { Account } from "@/types";
import { ScreenGuide } from "@/components/ui/screen-guide";

const PRESETS: StatsPeriodPreset[] = ["7d", "30d", "90d", "6m", "year", "custom", "all"];

export default function StatsScreen() {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);

  const [accountFilter, setAccountFilter] = useState<string>("current"); // "current" | "all" | accountId
  const [preset, setPreset] = useState<StatsPeriodPreset>("30d");
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [custom, setCustom] = useState(() => rangeForPreset("30d"));
  const [currencyChoice, setCurrencyChoice] = useState<string | null>(null);

  const { data: accountsResult } = useAccounts(currentUser?.id ?? "");
  const accounts = useMemo(() => (accountsResult?.data ?? []) as Account[], [accountsResult]);

  const selectedIds = useMemo(() => {
    if (accountFilter === "all") return accounts.map((a) => a.id);
    if (accountFilter === "current") return currentAccount ? [currentAccount.id] : [];
    return [accountFilter];
  }, [accountFilter, accounts, currentAccount]);

  const range = useMemo(() => rangeForPreset(preset, custom), [preset, custom]);

  const { data: txs, isLoading } = useQuery({
    queryKey: ["transactions", "stats-flat", selectedIds.join(","), i18n.language],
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
        // By name: each account has its own copy of the shared categories.
        categoryId: tx.categoryId ? (catName.get(tx.categoryId) ?? tx.categoryId) : null,
        categoryName: tx.categoryId ? (catName.get(tx.categoryId) ?? null) : null,
        title: tx.title,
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
    // Amounts in different currencies are never added up.
    const primary = summaries.find((s) => s.currency === currencyChoice) ?? summaries[0];
    const sameCurrency = filtered.filter((tx) => (tx.currency || "XOF") === primary?.currency);
    const delta = primary
      ? expenseDeltaPercent(
          primary,
          prevSummaries.find((s) => s.currency === primary.currency)
        )
      : null;
    const breakdown = expenseBreakdown(sameCurrency);
    const buckets = timeBuckets(sameCurrency, range.start, range.end);
    const recent = recentTransactions(sameCurrency, 8);
    return { summaries, primary, delta, breakdown, buckets, recent };
  }, [txs, range, typeFilter, currencyChoice]);

  const { primary } = model;
  const row = { gap: theme.spacing.xs };

  const categoryLabel = (b: { categoryId: string; name: string }) =>
    b.categoryId === NO_CATEGORY
      ? t("stats.no_category")
      : b.categoryId === OTHER_CATEGORIES
        ? t("stats.other_categories")
        : b.name;

  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <Chip key={label} label={label} selected={selected} onPress={onPress} />
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="stats" />
      <ScreenHeader title={t("stats.title")} subtitle={t("stats.subtitle")} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        {accounts.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={row}>
            {chip(t("stats.all_accounts"), accountFilter === "all", () => setAccountFilter("all"))}
            {currentAccount
              ? chip(currentAccount.name, accountFilter === "current", () =>
                  setAccountFilter("current")
                )
              : null}
            {accounts
              .filter((a) => a.id !== currentAccount?.id)
              .map((a) => chip(a.name, accountFilter === a.id, () => setAccountFilter(a.id)))}
          </ScrollView>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={row}>
          {PRESETS.map((p) => chip(t(`stats.period_${p}`), preset === p, () => setPreset(p)))}
        </ScrollView>
        {preset === "custom" ? (
          <View style={{ gap: theme.spacing.sm }}>
            <DateField
              label={t("stats.custom_start")}
              value={custom.start}
              onChange={(date) => {
                const start = startOfDay(date);
                setCustom((c) => ({ start, end: c.end < start ? endOfDay(date) : c.end }));
              }}
            />
            <DateField
              label={t("stats.custom_end")}
              value={custom.end}
              minimumDate={custom.start}
              onChange={(date) => setCustom((c) => ({ ...c, end: endOfDay(date) }))}
            />
          </View>
        ) : null}

        <SegmentedControl
          options={[
            { value: "all", label: t("common.all") },
            { value: "income", label: t("stats.income") },
            { value: "expense", label: t("stats.expense") },
          ]}
          value={typeFilter}
          onChange={setTypeFilter}
        />

        {model.summaries.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={row}>
            {model.summaries.map((s) =>
              chip(s.currency, s.currency === model.primary?.currency, () =>
                setCurrencyChoice(s.currency)
              )
            )}
          </ScrollView>
        ) : null}

        {isLoading ? (
          <View style={{ alignItems: "center", paddingVertical: theme.spacing.xl }}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : !primary ? (
          <Card style={{ padding: theme.spacing.xl, alignItems: "center", gap: theme.spacing.sm }}>
            <Ionicons name="stats-chart-outline" size={40} color={theme.colors.mutedForeground} />
            <ThemedText variant="sm" color="mutedForeground">
              {t("stats.empty")}
            </ThemedText>
          </Card>
        ) : (
          <>
            <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
              <View>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("stats.net")}
                </ThemedText>
                <ThemedText variant="2xl" weight="bold" numberOfLines={1} adjustsFontSizeToFit>
                  {formatCurrency(primary.net, primary.currency)}
                </ThemedText>
              </View>
              <View style={{ flexDirection: "row", gap: theme.spacing.md }}>
                {(["income", "expense"] as const).map((side) => (
                  <View key={side} style={{ flex: 1 }}>
                    <ThemedText variant="xs" color="mutedForeground">
                      {t(`stats.${side}`)}
                    </ThemedText>
                    <ThemedText
                      weight="semibold"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={{ color: theme.financialColors[side] }}
                    >
                      {formatCurrency(
                        side === "income" ? primary.totalIncome : primary.totalExpense,
                        primary.currency
                      )}
                    </ThemedText>
                  </View>
                ))}
              </View>
              <View style={{ gap: theme.spacing.xs }}>
                <ThemedText variant="sm" color="mutedForeground">
                  {t("stats.count")} : {primary.count}
                </ThemedText>
                {primary.totalExpense > 0 ? (
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("stats.avg_expense")} :{" "}
                    {formatCurrency(primary.avgExpense, primary.currency)}
                  </ThemedText>
                ) : null}
                {model.delta != null ? (
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("stats.expense")} {t("stats.vs_previous")} : {model.delta > 0 ? "+" : ""}
                    {Math.round(model.delta)} %
                  </ThemedText>
                ) : null}
                {primary.transferCount > 0 ? (
                  <ThemedText variant="sm" color="mutedForeground">
                    {t("stats.transfers_separate")} :{" "}
                    {formatCurrency(primary.transferTotal, primary.currency)}
                  </ThemedText>
                ) : null}
              </View>
            </Card>

            {model.buckets.length > 0 ? (
              <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
                <ThemedText variant="lg" weight="bold" accessibilityRole="header">
                  {t("stats.evolution")}
                </ThemedText>
                <IncomeExpenseChart
                  buckets={model.buckets}
                  currency={primary.currency}
                  show={typeFilter}
                />
              </Card>
            ) : null}

            {model.breakdown.length > 0 ? (
              <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
                <ThemedText variant="lg" weight="bold" accessibilityRole="header">
                  {t("stats.breakdown")}
                </ThemedText>
                {model.breakdown.map((b) => (
                  <View key={b.categoryId} accessible style={{ gap: 6 }}>
                    <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
                      <ThemedText
                        variant="sm"
                        weight="medium"
                        numberOfLines={1}
                        style={{ flex: 1 }}
                      >
                        {categoryLabel(b)}
                      </ThemedText>
                      <ThemedText variant="sm" color="mutedForeground">
                        {Math.round(b.percent)} %
                      </ThemedText>
                      <ThemedText variant="sm" weight="semibold">
                        {formatCurrency(b.total, primary.currency)}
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
                          backgroundColor: theme.colors.primary,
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
                      {tx.title || tx.categoryName || t(`finance.${tx.type}`)}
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

        {model.summaries.length > 1 ? (
          <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
            {t("stats.no_currency_mix")}
          </ThemedText>
        ) : null}
        <Spacer height={theme.spacing.xl} />
      </ScrollView>
    </SafeAreaView>
  );
}
