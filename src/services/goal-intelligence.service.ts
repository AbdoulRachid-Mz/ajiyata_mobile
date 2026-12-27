import { observedMonths, roundUpSuggestion } from "@/lib/finance/observed-period";
// Fichier: src/services/goal-intelligence.service.ts

import { db } from "@/db";
import { formatCurrency } from "@/lib/formatters/currency";
import { useAppStore } from "@/stores/app-store";
import { savingGoals, transactions, categories } from "@/db/schema";
import { eq, and, gte } from "drizzle-orm";
import { addMonths, subMonths } from "date-fns";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import i18n from "@/configs/i18n";

/** Suggestions are computed on the account being viewed. */
const money = (amount: number) =>
  formatCurrency(Math.round(amount), useAppStore.getState().currentAccount?.currency);

export interface GoalSuggestion {
  title: string;
  suggestedTarget: number;
  categoryId?: string;
  categoryName?: string;
  confidence: number;
  reason: string;
  deadline?: Date;
}

export class GoalIntelligenceService {
  private static instance: GoalIntelligenceService;

  static getInstance(): GoalIntelligenceService {
    if (!GoalIntelligenceService.instance) {
      GoalIntelligenceService.instance = new GoalIntelligenceService();
    }
    return GoalIntelligenceService.instance;
  }

  /**
   * Suggérer des objectifs d'épargne basés sur l'historique
   */
  async suggestGoals(accountId: string): Promise<GoalSuggestion[]> {
    try {
      const suggestions: GoalSuggestion[] = [];

      // 1. Récupérer les objectifs existants
      const existingGoals = await db
        .select()
        .from(savingGoals)
        .where(eq(savingGoals.accountId, accountId));

      const existingGoalTitles = new Set(existingGoals.map((g) => g.title.toLowerCase()));

      // 2. Récupérer les transactions des 3 derniers mois
      const threeMonthsAgo = subMonths(new Date(), 3);

      const recentTransactions = await db
        .select()
        .from(transactions)
        .where(and(eq(transactions.accountId, accountId), gte(transactions.date, threeMonthsAgo)));

      const months = observedMonths(
        recentTransactions.map((tx) => tx.date),
        3
      );
      if (months === null) return [];

      // 3. Analyser les dépenses par catégorie
      const categorySpending: Record<string, { total: number; count: number; name: string }> = {};

      // Récupérer les noms des catégories
      const allCategories = await db
        .select()
        .from(categories)
        .where(eq(categories.accountId, accountId));

      const categoryMap = new Map<string, string>();
      for (const cat of allCategories) {
        categoryMap.set(
          cat.id,
          resolveCategoryLabel(cat as any, (k) => i18n.t(k) as string)
        );
      }

      // Calculer les dépenses par catégorie
      for (const tx of recentTransactions) {
        if (!tx.categoryId || tx.type !== "expense") continue;

        if (!categorySpending[tx.categoryId]) {
          categorySpending[tx.categoryId] = {
            total: 0,
            count: 0,
            name: categoryMap.get(tx.categoryId) || i18n.t("stats.no_category"),
          };
        }
        categorySpending[tx.categoryId].total += Number(tx.amount);
        categorySpending[tx.categoryId].count++;
      }

      // 4. Générer des suggestions
      const now = new Date();
      const sixMonthsLater = new Date(now);
      sixMonthsLater.setMonth(sixMonthsLater.getMonth() + 6);

      // Suggestion 1: Épargne d'urgence (3 mois de dépenses)
      const totalMonthlyExpenses = Object.values(categorySpending).reduce(
        (sum, data) => sum + data.total / months,
        0
      );

      if (totalMonthlyExpenses > 0) {
        const emergencyTitle = i18n.t("insights.emergency_title");
        const emergencyFund = roundUpSuggestion(totalMonthlyExpenses * 3);
        if (!existingGoalTitles.has(emergencyTitle.toLowerCase())) {
          suggestions.push({
            title: emergencyTitle,
            suggestedTarget: emergencyFund,
            confidence: 0.9,
            reason: i18n.t("insights.emergency_reason", { amount: money(totalMonthlyExpenses) }),
            deadline: sixMonthsLater,
          });
        }
      }

      // Suggestion 2: Épargne par catégorie
      for (const [categoryId, data] of Object.entries(categorySpending)) {
        if (data.count < 3) continue;

        const avgMonthly = data.total / months;
        const suggestionTitle = i18n.t("insights.category_goal_title", { category: data.name });

        if (!existingGoalTitles.has(suggestionTitle.toLowerCase())) {
          const targetAmount = roundUpSuggestion(avgMonthly * 2);
          suggestions.push({
            title: suggestionTitle,
            suggestedTarget: targetAmount,
            categoryId: categoryId,
            categoryName: data.name,
            confidence: Math.min(data.count / 10, 0.8),
            reason: i18n.t("insights.budget_month_reason", {
              total: data.count,
              amount: money(data.total),
            }),
            deadline: addMonths(now, 3),
          });
        }
      }

      // Suggestion 3: Épargne vacances si assez de dépenses de loisirs
      const leisureCategories = ["divertissement", "voyage", "restaurant", "loisirs"];
      let leisureTotal = 0;
      for (const [categoryId, data] of Object.entries(categorySpending)) {
        const catName = data.name.toLowerCase();
        if (leisureCategories.some((k) => catName.includes(k))) {
          leisureTotal += data.total / months;
        }
      }

      if (
        leisureTotal > 10000 &&
        !existingGoalTitles.has(i18n.t("insights.holiday_title").toLowerCase())
      ) {
        suggestions.push({
          title: i18n.t("insights.holiday_title"),
          suggestedTarget: roundUpSuggestion(leisureTotal * 2),
          confidence: 0.6,
          reason: i18n.t("insights.holiday_reason", { amount: money(leisureTotal) }),
          deadline: addMonths(now, 6),
        });
      }

      // Trier par confiance
      suggestions.sort((a, b) => b.confidence - a.confidence);

      console.log(`📊 ${suggestions.length} suggestions d'objectifs générées`);

      return suggestions;
    } catch (error) {
      console.error("Error in suggestGoals:", error);
      return [];
    }
  }
}

export const goalIntelligence = GoalIntelligenceService.getInstance();
