import { Ionicons } from "@expo/vector-icons";
import { backIconName } from "@/lib/rtl";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Switch, TouchableOpacity, View } from "react-native";
import Toast from "react-native-toast-message";

import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import ThemedView from "@/components/ui/view";
import { useTheme } from "@/contexts/theme-context";
import { useAccounts } from "@/features/accounts/hooks";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { budgetRepository } from "@/features/budgets/repositories";
import { categoryRepository } from "@/features/categories/repositories";
import { savingGoalRepository } from "@/features/saving-goals/repositories";
import { transactionRepository } from "@/features/transactions/repositories";
import {
  ALL_EXPORT_FIELDS,
  filterByPeriod,
  summarizeExportData,
  type ExportField,
  type ExportFormat,
  type ExportPeriod,
  type ExportScope,
} from "@/lib/export/export-core";
import { runExport } from "@/lib/export/export-service";
import { useAppStore } from "@/stores/app-store";
import { useTranslation } from "react-i18next";
import { ScreenGuide } from "@/components/ui/screen-guide";

type ExportType = "all" | "transactions" | "budgets" | "goals";
type PeriodPreset = "all" | "30d" | "90d" | "ytd";

const FORMAT_OPTIONS: { key: ExportFormat; label: string; icon: string }[] = [
  { key: "json", label: "JSON", icon: "code-slash-outline" },
  { key: "csv", label: "CSV", icon: "grid-outline" },
  { key: "xlsx", label: "Excel", icon: "document-text-outline" },
  { key: "pdf", label: "PDF", icon: "document-outline" },
];

function periodRange(preset: PeriodPreset): ExportPeriod | null {
  if (preset === "all") return null;
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (preset === "ytd") {
    return { start: new Date(now.getFullYear(), 0, 1), end };
  }
  const days = preset === "30d" ? 30 : 90;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return { start, end };
}

export default function ExportScreen() {
  const { t } = useTranslation();
  const { theme, isDark } = useTheme();
  const router = useRouter();
  const currentAccount = useAppStore((s) => s.currentAccount);
  const currentUser = useAppStore((s) => s.currentUser);

  const { data: accountsResult } = useAccounts(currentUser?.id || "");
  const userAccounts = useMemo(() => accountsResult?.data || [], [accountsResult]);

  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const accountId = selectedAccountId || currentAccount?.id || userAccounts[0]?.id || "";
  const selectedAccount =
    userAccounts.find((a) => a.id === accountId) || currentAccount || userAccounts[0];

  const { data: dataset } = useQuery({
    queryKey: ["export-data", accountId],
    enabled: !!accountId && !!selectedAccount,
    queryFn: async () => {
      const [transactions, budgets, goals, categories] = await Promise.all([
        transactionRepository.getAllForAccountFlat(accountId),
        budgetRepository.getAllForAccount(accountId),
        savingGoalRepository.getAllForAccount(accountId),
        categoryRepository.getAllForAccount(accountId, selectedAccount?.userId),
      ]);
      return {
        transactions,
        budgets: budgets.map((b: any) => ({
          ...b,
          categoryLabel: b.category ? resolveCategoryLabel(b.category, t) : undefined,
        })),
        goals,
        categories: categories.map((c) => ({
          id: c.id,
          label: resolveCategoryLabel(c, t),
          name: c.name,
          type: c.type,
          isDefault: c.isDefault,
        })),
      };
    },
  });

  const [exportType, setExportType] = useState<ExportType>("all");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("json");
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>("all");
  const [selectedFields, setSelectedFields] = useState<ExportField[]>([...ALL_EXPORT_FIELDS]);
  const [includeSummary, setIncludeSummary] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const period = useMemo(() => periodRange(periodPreset), [periodPreset]);

  const preview = useMemo(() => {
    if (!dataset) return null;
    const filtered = filterByPeriod(dataset as any, period);
    return { filtered, summary: summarizeExportData(filtered) };
  }, [dataset, period]);

  const counts = useMemo(
    () => ({
      transactions: preview?.filtered.transactions.length || 0,
      budgets: preview?.filtered.budgets.length || 0,
      goals: preview?.filtered.goals.length || 0,
      categories: preview?.filtered.categories.length || 0,
    }),
    [preview]
  );

  const scope: ExportScope = exportType === "all" ? "all" : (exportType as ExportScope);

  const getSelectedCount = () => {
    switch (exportType) {
      case "all":
        return counts.transactions + counts.budgets + counts.goals;
      case "transactions":
        return counts.transactions;
      case "budgets":
        return counts.budgets;
      case "goals":
        return counts.goals;
      default:
        return 0;
    }
  };

  const [destination, setDestination] = useState<"save" | "share">("save");

  const toggleField = (field: ExportField) => {
    setSelectedFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
    );
  };

  const handleExport = async () => {
    if (!accountId) {
      Alert.alert(t("common.error"), t("errors.account_missing"));
      return;
    }
    if (getSelectedCount() === 0) {
      Alert.alert(t("common.error"), t("export.no_data_message"));
      return;
    }

    setIsExporting(true);
    try {
      const result = await runExport({
        format: exportFormat,
        scope,
        accountId,
        period,
        fields: selectedFields.length > 0 ? selectedFields : undefined,
        includeSummary,
        theme: isDark ? "dark" : "light",
        destination,
      });
      Toast.show({
        type: "success",
        text1: result.savedToFolder
          ? t("export.saved_success", "Fichier enregistré dans le dossier choisi")
          : t("export.success"),
        text2: result.packaged ? `${result.fileCount} fichiers (ZIP)` : undefined,
      });
    } catch (error: any) {
      console.error("Export failed:", error);
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: error?.message || t("export.share_error"),
      });
    } finally {
      setIsExporting(false);
    }
  };

  const typeOptions: Array<{ key: ExportType; label: string; icon: string; desc: string }> = [
    {
      key: "all",
      label: t("export.type_all"),
      icon: "folder-outline",
      desc: t("export.type_all_desc"),
    },
    {
      key: "transactions",
      label: t("export.type_transactions"),
      icon: "list-outline",
      desc: t("export.type_transactions_desc"),
    },
    {
      key: "budgets",
      label: t("export.type_budgets"),
      icon: "wallet-outline",
      desc: t("export.type_budgets_desc"),
    },
    {
      key: "goals",
      label: t("export.type_goals"),
      icon: "trophy-outline",
      desc: t("export.type_goals_desc"),
    },
  ];

  const periodOptions: Array<{ key: PeriodPreset; labelKey: string }> = [
    { key: "all", labelKey: "export.period_all" },
    { key: "30d", labelKey: "export.period_30d" },
    { key: "90d", labelKey: "export.period_90d" },
    { key: "ytd", labelKey: "export.period_ytd" },
  ];

  const fieldLabels: Record<ExportField, string> = {
    date: t("export.header_date"),
    title: t("export.header_title"),
    type: t("export.header_type"),
    category: t("export.header_category"),
    amount: t("export.header_amount"),
    note: t("export.header_note"),
    currency: t("export.header_currency"),
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="export_data" />
      {/* Fixed Header */}
      <ThemedView
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          gap: theme.spacing.sm,
          borderBottomWidth: theme.borders.hairline,
          borderBottomColor: theme.colors.border,
        }}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: theme.colors.primary + "1A",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Ionicons name={backIconName()} size={22} color={theme.colors.primary} />
        </TouchableOpacity>
        <ThemedText variant="lg" weight="bold" numberOfLines={1} style={{ flex: 1 }}>
          {t("export.title")}
        </ThemedText>
      </ThemedView>

      <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: 40 }}>
        {userAccounts.length > 1 && (
          <>
            <ThemedText variant="sm" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
              {t("export.account_label")}
            </ThemedText>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: theme.spacing.sm,
                marginBottom: theme.spacing.lg,
              }}
            >
              {userAccounts.map((account) => (
                <TouchableOpacity
                  key={account.id}
                  onPress={() => setSelectedAccountId(account.id)}
                  style={{
                    paddingHorizontal: theme.spacing.md,
                    paddingVertical: theme.spacing.sm,
                    borderRadius: 999,
                    borderWidth: accountId === account.id ? 2 : 1,
                    borderColor:
                      accountId === account.id ? theme.colors.primary : theme.colors.border,
                    backgroundColor:
                      accountId === account.id ? theme.colors.primary + "15" : theme.colors.card,
                  }}
                >
                  <ThemedText variant="sm" weight={accountId === account.id ? "bold" : "normal"}>
                    {account.name}
                  </ThemedText>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        <ThemedText variant="sm" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
          {t("export.what_to_export")}
        </ThemedText>
        <View style={{ gap: theme.spacing.sm, marginBottom: theme.spacing.lg }}>
          {typeOptions.map((opt) => {
            const count =
              opt.key === "all"
                ? counts.transactions + counts.budgets + counts.goals
                : opt.key === "transactions"
                  ? counts.transactions
                  : opt.key === "budgets"
                    ? counts.budgets
                    : counts.goals;
            return (
              <TouchableOpacity
                key={opt.key}
                onPress={() => setExportType(opt.key)}
                activeOpacity={0.7}
                disabled={count === 0 && opt.key !== "all"}
              >
                <Card
                  style={{
                    padding: theme.spacing.md,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: theme.spacing.md,
                    borderWidth: exportType === opt.key ? 2 : 1,
                    borderColor:
                      exportType === opt.key ? theme.colors.primary : theme.colors.border,
                    backgroundColor:
                      exportType === opt.key ? theme.colors.primary + "08" : theme.colors.card,
                    opacity: count === 0 && opt.key !== "all" ? 0.5 : 1,
                  }}
                >
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      backgroundColor:
                        exportType === opt.key ? theme.colors.primary + "20" : theme.colors.muted,
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    <Ionicons
                      name={opt.icon as any}
                      size={22}
                      color={
                        exportType === opt.key ? theme.colors.primary : theme.colors.mutedForeground
                      }
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText variant="base" weight="semibold">
                      {opt.label}
                    </ThemedText>
                    <ThemedText variant="xs" color="mutedForeground">
                      {opt.desc} ({count} {t("export.item")}
                      {count > 1 ? t("export.items_plural_suffix") : ""})
                    </ThemedText>
                  </View>
                  {exportType === opt.key && (
                    <Ionicons name="checkmark-circle" size={24} color={theme.colors.primary} />
                  )}
                </Card>
              </TouchableOpacity>
            );
          })}
        </View>

        <ThemedText variant="sm" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
          {t("export.period")}
        </ThemedText>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: theme.spacing.sm,
            marginBottom: theme.spacing.lg,
          }}
        >
          {periodOptions.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              onPress={() => setPeriodPreset(opt.key)}
              style={{
                paddingHorizontal: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
                borderRadius: 999,
                borderWidth: periodPreset === opt.key ? 2 : 1,
                borderColor: periodPreset === opt.key ? theme.colors.primary : theme.colors.border,
                backgroundColor:
                  periodPreset === opt.key ? theme.colors.primary + "15" : theme.colors.card,
              }}
            >
              <ThemedText variant="sm" weight={periodPreset === opt.key ? "bold" : "normal"}>
                {t(opt.labelKey)}
              </ThemedText>
            </TouchableOpacity>
          ))}
        </View>

        {(exportType === "all" || exportType === "transactions") && (
          <>
            <ThemedText variant="sm" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
              {t("export.fields")}
            </ThemedText>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: theme.spacing.sm,
                marginBottom: theme.spacing.lg,
              }}
            >
              {ALL_EXPORT_FIELDS.map((field) => {
                const active = selectedFields.includes(field);
                return (
                  <TouchableOpacity
                    key={field}
                    onPress={() => toggleField(field)}
                    style={{
                      paddingHorizontal: theme.spacing.md,
                      paddingVertical: theme.spacing.sm,
                      borderRadius: 999,
                      borderWidth: active ? 2 : 1,
                      borderColor: active ? theme.colors.primary : theme.colors.border,
                      backgroundColor: active ? theme.colors.primary + "15" : theme.colors.card,
                    }}
                  >
                    <ThemedText variant="sm" weight={active ? "bold" : "normal"}>
                      {active ? "✓ " : ""}
                      {fieldLabels[field]}
                    </ThemedText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: theme.spacing.lg,
          }}
        >
          <ThemedText>{t("export.include_summary")}</ThemedText>
          <Switch value={includeSummary} onValueChange={setIncludeSummary} />
        </View>

        <ThemedText variant="sm" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
          {t("export.format")}
        </ThemedText>
        <View style={{ gap: theme.spacing.sm, marginBottom: theme.spacing.lg }}>
          {FORMAT_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              onPress={() => setExportFormat(opt.key)}
              activeOpacity={0.7}
            >
              <Card
                style={{
                  padding: theme.spacing.md,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.spacing.md,
                  borderWidth: exportFormat === opt.key ? 2 : 1,
                  borderColor:
                    exportFormat === opt.key ? theme.colors.primary : theme.colors.border,
                  backgroundColor:
                    exportFormat === opt.key ? theme.colors.primary + "08" : theme.colors.card,
                }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    backgroundColor:
                      exportFormat === opt.key ? theme.colors.primary + "20" : theme.colors.muted,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Ionicons
                    name={opt.icon as any}
                    size={22}
                    color={
                      exportFormat === opt.key ? theme.colors.primary : theme.colors.mutedForeground
                    }
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <ThemedText variant="base" weight="semibold">
                    {opt.label}
                  </ThemedText>
                </View>
                {exportFormat === opt.key && (
                  <Ionicons name="checkmark-circle" size={24} color={theme.colors.primary} />
                )}
              </Card>
            </TouchableOpacity>
          ))}
        </View>

        <Card style={{ padding: theme.spacing.md, marginBottom: theme.spacing.lg }}>
          <ThemedText variant="sm" weight="semibold" style={{ marginBottom: theme.spacing.sm }}>
            {t("export.summary_title")}
          </ThemedText>
          {[
            { label: t("export.type_transactions"), value: counts.transactions },
            { label: t("export.type_budgets"), value: counts.budgets },
            { label: t("export.savings_goals"), value: counts.goals },
            { label: t("export.categories_label"), value: counts.categories },
          ].map((row, index) => (
            <View
              key={row.label}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                marginBottom: index < 3 ? theme.spacing.xs : 0,
              }}
            >
              <ThemedText variant="xs" color="mutedForeground">
                {row.label}
              </ThemedText>
              <ThemedText variant="xs" weight="bold">
                {row.value}
              </ThemedText>
            </View>
          ))}
          {preview && includeSummary && (
            <View style={{ marginTop: theme.spacing.sm }}>
              <ThemedText variant="xs" color="mutedForeground">
                {t("export.total_income")}: {preview.summary.totalIncome}{" "}
                {selectedAccount?.currency || "XOF"} · {t("export.total_expense")}:{" "}
                {preview.summary.totalExpense} · {t("export.balance_label")}:{" "}
                {preview.summary.balance}
              </ThemedText>
            </View>
          )}
        </Card>

        <View style={{ marginTop: theme.spacing.lg, gap: theme.spacing.xs }}>
          <ThemedText variant="sm" weight="semibold">
            {t("export.destination", "Destination")}
          </ThemedText>
          <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
            {(
              [
                { key: "save", icon: "folder-open-outline", label: t("export.save_folder", "Dossier (Download / Ajiyata)") },
                { key: "share", icon: "share-outline", label: t("export.share_action", "Partager") },
              ] as const
            ).map((opt) => {
              const active = destination === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => setDestination(opt.key)}
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    paddingVertical: 10,
                    paddingHorizontal: 10,
                    borderRadius: theme.borderRadius.lg,
                    borderWidth: active ? 2 : 1,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                    backgroundColor: active ? theme.colors.primary + "14" : theme.colors.card,
                  }}
                >
                  <Ionicons
                    name={opt.icon}
                    size={16}
                    color={active ? theme.colors.primary : theme.colors.mutedForeground}
                  />
                  <ThemedText
                    variant="xs"
                    weight={active ? "bold" : "medium"}
                    numberOfLines={1}
                    style={{ color: active ? theme.colors.primary : theme.colors.foreground }}
                  >
                    {opt.label}
                  </ThemedText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <ThemedView
        style={{
          padding: theme.spacing.lg,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
          gap: theme.spacing.sm,
        }}
      >
        <Button
          size="lg"
          isFullWidth
          disabled={isExporting || getSelectedCount() === 0}
          onPress={handleExport}
        >
          {isExporting ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ActivityIndicator size="small" color="#fff" />
              <ThemedText style={{ color: "#fff", fontWeight: "600" }}>
                {t("export.exporting")}
              </ThemedText>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="download-outline" size={20} color="#fff" />
              <ThemedText style={{ color: "#fff", fontWeight: "600" }}>
                {t("export.export_button")} ({getSelectedCount()} {t("export.item")}
                {getSelectedCount() > 1 ? t("export.items_plural_suffix") : ""})
              </ThemedText>
            </View>
          )}
        </Button>
      </ThemedView>
    </SafeAreaView>
  );
}
