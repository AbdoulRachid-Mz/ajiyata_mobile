import React from "react";
import { useRouter } from "expo-router";
import { useTheme } from "@/contexts/theme-context";
import { useAdmin } from "@/contexts/admin-context";
import { ActionsGrid, ActionItem } from "@/components/ui/actions-grid";
import { useTranslation } from "react-i18next";

interface QuickActionsProps {
  variant?: "default" | "premium" | "minimal";
  layout?: "carousel" | "grid" | "scroll";
  compact?: boolean;
  customActions?: ActionItem[];
  showAll?: boolean;
}

export const QuickActions: React.FC<QuickActionsProps> = ({
  variant = "premium",
  layout = "grid",
  compact = false,
  customActions,
  showAll = true,
}) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { isAdmin } = useAdmin();

  const defaultActions: ActionItem[] = [
    {
      id: "income",
      label: t("quick_actions.income"),
      icon: "add-circle",
      color: theme.financialColors.income,
      backgroundColor: theme.financialColors.income + "25",
      onPress: () => router.push({ pathname: "/transaction-create", params: { type: "income" } }),
    },
    {
      id: "expense",
      label: t("quick_actions.expense"),
      icon: "remove-circle",
      color: theme.financialColors.expense,
      backgroundColor: theme.financialColors.expense + "25",
      onPress: () => router.push({ pathname: "/transaction-create", params: { type: "expense" } }),
    },
    {
      id: "transfer",
      label: t("transfers.short", "Transfert"),
      icon: "repeat",
      color: theme.financialColors.transfer,
      backgroundColor: theme.financialColors.transfer + "25",
      onPress: () => router.push("/transfer-create" as any),
    },
    {
      id: "budget",
      label: t("quick_actions.budget"),
      icon: "wallet",
      color: theme.financialColors.budget,
      backgroundColor: theme.financialColors.budget + "25",
      onPress: () => router.push("/budget-create"),
    },
    {
      id: "goal",
      label: t("quick_actions.goal"),
      icon: "trending-up",
      color: theme.financialColors.saving,
      backgroundColor: theme.financialColors.saving + "25",
      onPress: () => router.push("/saving-goal-create"),
    },
    {
      id: "calculator",
      label: t("quick_actions.calculator"),
      icon: "calculator",
      color: theme.colors.primary,
      backgroundColor: theme.colors.primary + "25",
      onPress: () => router.push("/calculator"),
    },
    {
      id: "convert",
      label: t("quick_actions.convert"),
      icon: "swap-horizontal",
      color: theme.financialColors.transfer,
      backgroundColor: theme.financialColors.transfer + "25",
      onPress: () => router.push("/currency-converter" as any),
    },
    {
      id: "scan",
      label: t("quick_actions.scan"),
      icon: "scan",
      color: theme.financialColors.transactionsCount,
      backgroundColor: theme.financialColors.transactionsCount + "25",
      onPress: () => router.push("/receipt-scanner" as any),
    },
    {
      id: "export",
      label: t("quick_actions.export"),
      icon: "download",
      color: theme.financialColors.budget,
      backgroundColor: theme.financialColors.budget + "25",
      onPress: () => router.push("/export"),
    },
    {
      id: "categories",
      label: t("quick_actions.categories", "categories"),
      icon: "list",
      color: theme.financialColors.categories,
      backgroundColor: theme.financialColors.categories + "25",
      onPress: () => router.push("/categories"),
    },
    {
      id: "restore-points",
      label: t("app_management.restore_points_short"),
      icon: "archive-outline",
      color: theme.financialColors.info,
      backgroundColor: theme.financialColors.info + "25",
      onPress: () => router.push("/restore-points" as any),
    },
    ...(isAdmin
      ? [
          {
            id: "admin",
            label: t("app_management.admin_title"),
            icon: "shield-checkmark-outline",
            color: theme.financialColors.investment,
            backgroundColor: theme.financialColors.investment + "25",
            onPress: () => router.push("/admin" as any),
          } as ActionItem,
        ]
      : []),
  ];

  const actions = customActions || defaultActions;
  const displayActions = showAll ? actions : actions.slice(0, 4);

  return (
    <ActionsGrid
      actions={displayActions}
      title={t("quick_actions.title")}
      layout={layout}
      columns={4}
      itemsPerView={4}
      variant={variant}
      compact={compact}
      showIndicators={false}
      showArrows={false}
      iconSize={compact ? 20 : 24}
    />
  );
};
