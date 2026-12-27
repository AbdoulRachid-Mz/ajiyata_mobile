import { budgetPeriodRange, nextFreePeriod } from "@/features/budgets/budget-period";
import { formatPeriod } from "@/lib/formatters/date";
import Button from "@/components/ui/button";
// src/app/(tabs)/budgets.tsx

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { formatCurrency } from "@/lib/formatters/currency";
import {
  View,
  TouchableOpacity,
  Alert,
  NativeSyntheticEvent,
  NativeScrollEvent,
  TextInput,
  SectionList,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import ThemedView from "@/components/ui/view";
import Card from "@/components/ui/card";
import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useUIStore } from "@/stores/ui-store";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";
import { useBudgetsWithPeriod, useCreateBudget, useDeleteBudget } from "@/features/budgets/hooks";
import { useCategories } from "@/features/categories/hooks";
import { BudgetCard } from "@/components/finance/budget-card";
import { ScreenSkeleton } from "@/components/ui/screen-skeleton";
import { BudgetWithRelations } from "@/types";
import Toast from "react-native-toast-message";
import { Storage } from "@/lib/storage";
import { budgetIntelligence, BudgetSuggestion } from "@/services/budget-intelligence.service";
import {
  getSuggestionUiState,
  hideSuggestionItem,
  loadSuggestionsOncePerSession,
  setSuggestionDismissed,
} from "@/features/suggestions/session-cache";
import { ScrollView } from "@/components/ui";
import { useTranslation } from "react-i18next";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { ScreenGuide } from "@/components/ui/screen-guide";

// ---- Helpers ----

type BudgetStatusFilter = "all" | "active" | "exceeded" | "completed";

// ---- Main Screen ----

export default function BudgetsScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { currentAccount } = useAppStore();
  const { setTabBarVisible } = useUIStore();
  const accountId = currentAccount?.id || "";

  // États
  const [statusFilter, setStatusFilter] = useState<BudgetStatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Données
  const { data: budgets, isLoading, refetch } = useBudgetsWithPeriod(accountId);
  const { data: categories } = useCategories(accountId);
  const deleteBudget = useDeleteBudget(accountId);
  const createBudget = useCreateBudget();

  // Suggestions
  const [suggestions, setSuggestions] = useState<BudgetSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [, setIsLoadingSuggestions] = useState(false);

  // Charger les suggestions (une seule fois par session et par compte)
  const loadSuggestions = useCallback(async () => {
    if (!accountId) return;
    const ui = getSuggestionUiState(accountId, "budgets");
    if (ui.dismissed) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setIsLoadingSuggestions(true);
    try {
      const entry = await loadSuggestionsOncePerSession<BudgetSuggestion>(
        accountId,
        "budgets",
        async () => {
          const result = await budgetIntelligence.suggestBudgets(accountId);
          return result.filter((s) => !s.hasExistingBudget);
        }
      );
      const currentUi = getSuggestionUiState(accountId, "budgets");
      const visible = entry.data.filter((s) => !currentUi.hiddenIds.includes(s.categoryId));
      setSuggestions(visible);
      setShowSuggestions(visible.length > 0 && !currentUi.dismissed);
    } catch (error) {
      console.error("Error loading suggestions:", error);
    } finally {
      setIsLoadingSuggestions(false);
    }
  }, [accountId]);

  const dismissSuggestions = useCallback(() => {
    if (accountId) setSuggestionDismissed(accountId, "budgets", true);
    setShowSuggestions(false);
  }, [accountId]);

  // Charger les suggestions au montage
  useEffect(() => {
    loadSuggestions();
  }, [loadSuggestions]);

  // Pull to Refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
      await loadSuggestions();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error("Refresh error:", error);
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("errors.refresh_failed"),
      });
    } finally {
      setRefreshing(false);
    }
  }, [refetch, loadSuggestions, t]);

  // Créer un budget depuis une suggestion
  const handleCreateFromSuggestion = useCallback(
    async (suggestion: BudgetSuggestion) => {
      if (!currentAccount) return;

      const deviceId = (await Storage.getCurrentDeviceId()) || "unknown-device";
      try {
        await createBudget.mutateAsync({
          id: generateUUID(),
          accountId: currentAccount.id,
          categoryId: suggestion.categoryId,
          limit: suggestion.suggestedLimit,
          spent: 0,
          period: suggestion.period,
          ...budgetPeriodRange(suggestion.period),
          status: "active",
          createdAt: getCurrentTimestamp(),
          updatedAt: getCurrentTimestamp(),
          deviceId,
          version: 1,
          syncStatus: "pending",
          metadata: {},
        });

        Toast.show({ type: "success", text1: t("budgets.create_success") });

        hideSuggestionItem(currentAccount.id, "budgets", suggestion.categoryId);
        setSuggestions((prev) => prev.filter((s) => s.categoryId !== suggestion.categoryId));
        if (suggestions.length <= 1) {
          setShowSuggestions(false);
        }

        refetch();
      } catch (error) {
        console.error("Error creating budget from suggestion:", error);
        Toast.show({ type: "error", text1: t("errors.create_failed") });
      }
    },
    [currentAccount, createBudget, refetch, suggestions.length, t]
  );

  // Gestionnaires CRUD
  const handleDelete = useCallback(
    (budgetId: string) => {
      Alert.alert(t("budgets.delete_title"), t("budgets.delete_confirm"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: async () => {
            try {
              await deleteBudget.mutateAsync(budgetId);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              refetch();
            } catch (e) {
              console.error("Delete error", e);
              Alert.alert(t("common.error"), t("errors.delete_failed"));
            }
          },
        },
      ]);
    },
    [deleteBudget, refetch, t]
  );

  const handleDuplicate = useCallback(
    async (budget: BudgetWithRelations) => {
      try {
        const deviceId = (await Storage.getCurrentDeviceId()) || "unknown-device";
        const accountId = budget.accountId || currentAccount?.id;

        if (!accountId) {
          Toast.show({
            type: "error",
            text1: t("common.error"),
            text2: t("errors.account_missing"),
          });
          return;
        }

        const range = nextFreePeriod(budgets ?? [], budget);
        const newBudget = {
          id: generateUUID(),
          accountId: accountId,
          categoryId: budget.categoryId,
          limit: budget.limit,
          spent: 0,
          period: budget.period,
          ...range,
          status: "active" as const,
          createdAt: getCurrentTimestamp(),
          updatedAt: getCurrentTimestamp(),
          deviceId: deviceId,
          version: 1,
          syncStatus: "pending" as const,
          metadata: {},
        };

        await createBudget.mutateAsync(newBudget);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Toast.show({
          type: "success",
          text1: t("budgets.duplicate_success", {
            period: formatPeriod(range.startDate, range.endDate),
          }),
        });
        refetch();
      } catch (e) {
        console.error("Duplication error:", e);
        Toast.show({ type: "error", text1: t("errors.duplicate_failed") });
      }
    },
    [budgets, currentAccount, createBudget, refetch, t]
  );

  // UI - Gestion du scroll
  const lastScrollY = useRef(0);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const currentScrollY = event.nativeEvent.contentOffset.y;
      if (currentScrollY < 0) return;
      if (currentScrollY > lastScrollY.current + 10) {
        setTabBarVisible(false);
      } else if (currentScrollY < lastScrollY.current - 10) {
        setTabBarVisible(true);
      }
      lastScrollY.current = currentScrollY;
    },
    [setTabBarVisible]
  );

  // Mapping des catégories
  const categoryMap = useMemo(() => {
    const map: Record<string, any> = {};
    if (!categories) return map;
    for (const cat of categories) {
      map[cat.id] = cat;
    }
    return map;
  }, [categories]);

  // Calcul des dépenses par budget et tri
  const budgetsWithSpent = useMemo(() => {
    if (!budgets) return [];

    const now = new Date();

    // Current budgets first, then the next ones, then the past ones.
    const rank = (b: { periodStart: Date; isExpired: boolean }) =>
      b.isExpired ? 2 : b.periodStart > now ? 1 : 0;

    return budgets
      .map((budget) => ({ ...budget, category: categoryMap[budget.categoryId] }))
      .sort((a, b) => {
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        const byDate = a.periodStart.getTime() - b.periodStart.getTime();
        return rank(a) === 2 ? -byDate : byDate;
      });
  }, [budgets, categoryMap]);

  // Filtrage et recherche
  const filteredBudgets = useMemo(() => {
    let result = budgetsWithSpent;

    if (statusFilter !== "all") {
      result = result.filter((b) => b.status === statusFilter);
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      result = result.filter((b) => {
        const categoryName = b.category ? resolveCategoryLabel(b.category, t) : t("common.unknown");
        return categoryName.toLowerCase().includes(query) || b.id.toLowerCase().includes(query);
      });
    }

    return result;
  }, [budgetsWithSpent, statusFilter, searchQuery, t]);

  // Groupement par date
  const groupedBudgets = useMemo(() => {
    // Insertion order: the list is already sorted by period.
    const groups = new Map<string, typeof filteredBudgets>();
    for (const budget of filteredBudgets) {
      const title = formatPeriod(budget.periodStart, budget.periodEnd);
      groups.set(title, [...(groups.get(title) ?? []), budget]);
    }
    return Array.from(groups, ([title, data]) => ({ title, data, count: data.length }));
  }, [filteredBudgets]);

  // Statistiques
  const stats = useMemo(() => {
    const total = budgetsWithSpent.length;
    const active = budgetsWithSpent.filter((b) => b.status === "active").length;
    const exceeded = budgetsWithSpent.filter((b) => b.status === "exceeded").length;
    const completed = budgetsWithSpent.filter((b) => b.status === "completed").length;
    const totalLimit = budgetsWithSpent.reduce((sum, b) => sum + Number(b.limit || 0), 0);
    const totalSpent = budgetsWithSpent.reduce((sum, b) => sum + (b.spent || 0), 0);

    return { total, active, exceeded, completed, totalLimit, totalSpent };
  }, [budgetsWithSpent]);

  const statusTabs = [
    {
      label: t("budgets.all"),
      value: "all" as BudgetStatusFilter,
      icon: "apps-outline",
      count: stats.total,
    },
    {
      label: t("budgets.active"),
      value: "active",
      icon: "checkmark-circle-outline",
      count: stats.active,
    },
    {
      label: t("budgets.exceeded"),
      value: "exceeded",
      icon: "alert-circle-outline",
      count: stats.exceeded,
    },
    {
      label: t("budgets.completed"),
      value: "completed",
      icon: "flag-outline",
      count: stats.completed,
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="budgets" />
      <ThemedView style={{ flex: 1 }}>
        {/* Header */}
        <ThemedView
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            paddingHorizontal: theme.spacing.lg,
            paddingVertical: theme.spacing.md,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <ThemedText variant="xl" weight="bold">
            {t("budgets.title")}
          </ThemedText>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity
              accessibilityLabel={t("common.search")}
              accessibilityRole="button"
              onPress={() => setShowSearch(!showSearch)}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: showSearch ? theme.colors.primary + "20" : "transparent",
              }}
            >
              <Ionicons
                name="search-outline"
                size={22}
                color={showSearch ? theme.colors.primary : theme.colors.foreground}
              />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityLabel={t("budgets.create")}
              accessibilityRole="button"
              onPress={() => router.push("/budget-create")}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: theme.colors.primary + "20",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Ionicons name="add" size={24} color={theme.colors.primary} />
            </TouchableOpacity>
          </View>
        </ThemedView>

        {/* Search Bar */}
        {showSearch && (
          <View
            style={{
              paddingHorizontal: theme.spacing.lg,
              paddingVertical: theme.spacing.sm,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: theme.colors.muted,
                borderRadius: theme.borderRadius.md,
                paddingHorizontal: theme.spacing.md,
                paddingVertical: theme.spacing.xs,
              }}
            >
              <Ionicons name="search" size={20} color={theme.colors.mutedForeground} />
              <TextInput
                style={{
                  flex: 1,
                  paddingVertical: theme.spacing.sm,
                  paddingHorizontal: theme.spacing.sm,
                  color: theme.colors.foreground,
                  fontSize: 16,
                }}
                placeholder={t("common.search") + " " + t("budgets.title")}
                placeholderTextColor={theme.colors.mutedForeground}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoFocus={true}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  accessibilityLabel={t("common.clear")}
                  accessibilityRole="button"
                  onPress={() => setSearchQuery("")}
                >
                  <Ionicons name="close-circle" size={20} color={theme.colors.mutedForeground} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Status Filter Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingVertical: theme.spacing.sm,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            maxHeight: 50,
          }}
          contentContainerStyle={{ gap: theme.spacing.sm }}
        >
          {statusTabs.map((tab) => (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: statusFilter === tab.value }}
              key={tab.value}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setStatusFilter(tab.value as BudgetStatusFilter);
              }}
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: theme.spacing.md,
                  paddingVertical: theme.spacing.xs,
                  borderRadius: theme.borderRadius.full,
                  borderWidth: 1,
                  gap: 6,
                },
                statusFilter === tab.value
                  ? {
                      backgroundColor: theme.colors.primary,
                      borderColor: theme.colors.primary,
                    }
                  : {
                      backgroundColor: "transparent",
                      borderColor: theme.colors.border,
                    },
              ]}
            >
              <Ionicons
                name={tab.icon as any}
                size={16}
                color={
                  statusFilter === tab.value
                    ? theme.colors.primaryForeground
                    : theme.colors.mutedForeground
                }
              />
              <ThemedText
                variant="sm"
                style={{
                  color:
                    statusFilter === tab.value
                      ? theme.colors.primaryForeground
                      : theme.colors.mutedForeground,
                  fontWeight: statusFilter === tab.value ? "600" : "400",
                }}
              >
                {tab.label}
              </ThemedText>
              {tab.count > 0 && (
                <View
                  style={{
                    backgroundColor:
                      statusFilter === tab.value ? "rgba(255,255,255,0.2)" : theme.colors.muted,
                    borderRadius: 10,
                    paddingHorizontal: 6,
                    paddingVertical: 1,
                    minWidth: 20,
                    alignItems: "center",
                  }}
                >
                  <ThemedText
                    variant="xs"
                    style={{
                      color:
                        statusFilter === tab.value
                          ? theme.colors.primaryForeground
                          : theme.colors.mutedForeground,
                    }}
                  >
                    {tab.count}
                  </ThemedText>
                </View>
              )}
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Budget Suggestions */}
        {showSuggestions && suggestions.length > 0 && (
          <View
            style={{
              paddingHorizontal: theme.spacing.lg,
              paddingVertical: theme.spacing.sm,
            }}
          >
            <Card
              style={{
                padding: theme.spacing.md,
                backgroundColor: theme.colors.primary + "10",
                borderWidth: 1,
                borderColor: theme.colors.primary + "30",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: theme.spacing.sm,
                }}
              >
                <ThemedText variant="sm" weight="bold" style={{ color: theme.colors.primary }}>
                  💡 {t("budgets.suggestions")}
                </ThemedText>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={dismissSuggestions}
                  accessibilityLabel={t("suggestions.dismiss")}
                >
                  <Ionicons name="close" size={20} color={theme.colors.mutedForeground} />
                </TouchableOpacity>
              </View>

              {suggestions.slice(0, 3).map((suggestion) => (
                <View
                  key={suggestion.categoryId}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingVertical: theme.spacing.xs,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.border + "50",
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <ThemedText variant="sm" weight="semibold">
                      {suggestion.categoryName}
                    </ThemedText>
                    <ThemedText variant="xs" color="mutedForeground">
                      {formatCurrency(suggestion.suggestedLimit)} /{" "}
                      {suggestion.period === "daily"
                        ? t("budgets.daily")
                        : suggestion.period === "weekly"
                          ? t("budgets.weekly")
                          : t("budgets.monthly")}
                      {" · "}
                      {Math.round(suggestion.confidence * 100)}% {t("common.confidence")}
                    </ThemedText>
                    <ThemedText variant="xs" color="mutedForeground">
                      {suggestion.reason}
                    </ThemedText>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => handleCreateFromSuggestion(suggestion)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      backgroundColor: theme.colors.primary,
                      borderRadius: theme.borderRadius.sm,
                    }}
                  >
                    <ThemedText
                      variant="xs"
                      style={{ color: theme.colors.primaryForeground, fontWeight: "600" }}
                    >
                      {t("common.create")}
                    </ThemedText>
                  </TouchableOpacity>
                </View>
              ))}

              {suggestions.length > 3 && (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={dismissSuggestions}
                  style={{ marginTop: theme.spacing.sm }}
                >
                  <ThemedText variant="xs" color="mutedForeground" style={{ textAlign: "center" }}>
                    {t("common.see_all")} ({suggestions.length})
                  </ThemedText>
                </TouchableOpacity>
              )}
            </Card>
          </View>
        )}

        {/* Content */}
        {isLoading ? (
          <ScreenSkeleton type="budgets" />
        ) : groupedBudgets.length === 0 ? (
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              padding: theme.spacing.xl,
            }}
          >
            <View
              style={{
                width: 80,
                height: 80,
                borderRadius: 40,
                backgroundColor: theme.colors.primary + "15",
                justifyContent: "center",
                alignItems: "center",
                marginBottom: theme.spacing.lg,
              }}
            >
              <Ionicons name="pie-chart-outline" size={40} color={theme.colors.primary} />
            </View>
            <ThemedText variant="xl" weight="bold" style={{ marginBottom: 8, textAlign: "center" }}>
              {searchQuery ? t("budgets.no_results") : t("budgets.no_budgets")}
            </ThemedText>
            <ThemedText
              color="mutedForeground"
              style={{ textAlign: "center", lineHeight: 22, marginBottom: 24 }}
            >
              {searchQuery
                ? t("budgets.no_results_description", { query: searchQuery })
                : t("budgets.create_first_description")}
            </ThemedText>
            {!searchQuery && (
              <Button style={{ alignSelf: "center" }} onPress={() => router.push("/budget-create")}>
                <Ionicons name="add" size={20} color={theme.colors.primaryForeground} />
                {t("budgets.create")}
              </Button>
            )}
          </View>
        ) : (
          <SectionList
            sections={groupedBudgets}
            keyExtractor={(item) => item.id}
            renderSectionHeader={({ section: { title, count } }) => (
              <View
                style={{
                  paddingHorizontal: theme.spacing.lg,
                  paddingVertical: theme.spacing.sm,
                  backgroundColor: theme.colors.background,
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <ThemedText variant="sm" weight="bold" color="mutedForeground">
                  {title}
                </ThemedText>
                <ThemedText variant="xs" color="mutedForeground">
                  {count} {t("budgets.budget")}
                  {count > 1 ? "s" : ""}
                </ThemedText>
              </View>
            )}
            renderItem={({ item }) => (
              <View style={{ paddingHorizontal: theme.spacing.lg }}>
                <BudgetCard
                  budget={item}
                  category={item.category}
                  onEdit={(b) => router.push(`/budget-edit?id=${b.id}`)}
                  onDelete={(budget) => handleDelete(budget.id)}
                  onDuplicate={(budget) => handleDuplicate(budget)}
                />
              </View>
            )}
            contentContainerStyle={{ paddingBottom: 120 }}
            showsVerticalScrollIndicator={false}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[theme.colors.primary]}
                tintColor={theme.colors.primary}
              />
            }
          />
        )}
      </ThemedView>
    </SafeAreaView>
  );
}
