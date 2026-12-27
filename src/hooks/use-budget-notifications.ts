import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useBudgets } from "@/features/budgets/hooks";
import { useAppStore } from "@/stores/app-store";
import { formatCurrency } from "@/lib/formatters/currency";
import { useSavingGoals } from "@/features/saving-goals/hooks";
import { useNotifications } from "@/contexts/notification-context";
import { notificationScheduler } from "@/services/notification-scheduler.service";
import { resolveCategoryLabel } from "@/features/categories/category-scope";

/**
 * Budget alerts (Phase G): emits warning/exceeded notifications through
 * the scheduler, deduplicated per budget+level+period via persisted
 * fired keys — re-renders and restarts never re-alert.
 */
export const useBudgetNotifications = () => {
  const { t } = useTranslation();
  const { isReady } = useNotifications();
  const currentAccount = useAppStore((s) => s.currentAccount);
  const { data: budgetResult } = useBudgets(currentAccount?.id || "");
  const budgets = budgetResult?.data || (Array.isArray(budgetResult) ? budgetResult : []);

  useEffect(() => {
    if (!isReady || !budgets || budgets.length === 0) return;

    void notificationScheduler
      .emitBudgetAlerts(
        budgets.map((budget: any) => ({
          id: budget.id,
          categoryName: budget.category
            ? resolveCategoryLabel(budget.category, t)
            : budget.categoryId,
          spent: Number(budget.spent) || 0,
          limit: Number(budget.limit) || 0,
          periodStart: budget.startDate,
        }))
      )
      .catch((error) => console.error("Budget alerts failed:", error));
  }, [budgets, isReady, t]);
};

/** Goal-achieved alerts, emitted once per goal and target (persisted dedupe). */
export const useSavingsNotifications = () => {
  const { isReady } = useNotifications();
  const currentAccount = useAppStore((s) => s.currentAccount);
  const { data: goalsResult } = useSavingGoals(currentAccount?.id || "");
  const goals = goalsResult?.data || (Array.isArray(goalsResult) ? goalsResult : []);

  useEffect(() => {
    if (!isReady || !goals) return;
    for (const goal of goals as any[]) {
      if (goal.status !== "completed") continue;
      void notificationScheduler
        .emitGoalAchieved({
          id: goal.id,
          title: goal.title,
          targetAmount: Number(goal.targetAmount) || 0,
          amountLabel: formatCurrency(
            Number(goal.currentAmount) || 0,
            goal.account?.currency || currentAccount?.currency || "XOF"
          ),
        })
        .catch((error) => console.error("Goal achieved alert failed:", error));
    }
  }, [goals, isReady, currentAccount?.currency]);
};
