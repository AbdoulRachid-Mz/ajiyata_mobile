import { observedMonths, roundUpSuggestion } from "@/lib/finance/observed-period";
// Fichier: src/services/budget-intelligence.service.ts

import { db } from "@/db";
import { formatCurrency } from "@/lib/formatters/currency";
import { useAppStore } from "@/stores/app-store";
import { budgets, categories } from "@/db/schema";
import { eq } from "drizzle-orm";
import { subMonths } from "date-fns";
import { Category, Transaction } from "@/types";
import { transactionRepository } from "@/features/transactions/repositories";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import i18n from "@/configs/i18n";

/** Suggestions are computed on the account being viewed. */
const money = (amount: number) =>
  formatCurrency(Math.round(amount), useAppStore.getState().currentAccount?.currency);

export interface BudgetSuggestion {
  categoryId: string;
  categoryName: string;
  suggestedLimit: number;
  period: "daily" | "weekly" | "monthly";
  confidence: number;
  reason: string;
  hasExistingBudget: boolean;
}

export class BudgetIntelligenceService {
  private static instance: BudgetIntelligenceService;

  static getInstance(): BudgetIntelligenceService {
    if (!BudgetIntelligenceService.instance) {
      BudgetIntelligenceService.instance = new BudgetIntelligenceService();
    }
    return BudgetIntelligenceService.instance;
  }

  /**
   * Suggérer des budgets basés sur l'historique des transactions
   */
  async suggestBudgets(accountId: string): Promise<BudgetSuggestion[]> {
    try {
      // 1. Récupérer les budgets existants
      const existingBudgets = await db
        .select()
        .from(budgets)
        .where(eq(budgets.accountId, accountId));

      const existingCategoryIds = new Set(existingBudgets.map((b) => b.categoryId));

      // 2. Récupérer et filtrer les transactions récentes
      const threeMonthsAgo = subMonths(new Date(), 3);
      const allTransactions = await transactionRepository.getAllForAccountFlat(accountId);

      const recentTransactions = allTransactions.filter((tx) => {
        if (tx.type !== "expense") return false;

        // 💡 Correction : convertir tx.date en objet Date pour la comparaison
        const txDate = typeof tx.date === "string" ? new Date(tx.date) : tx.date;
        return txDate >= threeMonthsAgo;
      });

      const months = observedMonths(
        recentTransactions.map((tx) => tx.date),
        3
      );
      if (months === null) return [];

      // 3. Map des catégories
      const allCategories = await db
        .select()
        .from(categories)
        .where(eq(categories.accountId, accountId));
      const categoryMap = new Map<string, Category>();
      for (const cat of allCategories) {
        categoryMap.set(cat.id, {
          ...cat,
          name: resolveCategoryLabel(cat as any, (k) => i18n.t(k) as string),
        } as Category);
      }

      // 4. Analyser les dépenses par catégorie
      const categorySpending: Record<
        string,
        {
          total: number;
          count: number;
          transactions: Transaction[];
        }
      > = {};

      for (const tx of recentTransactions) {
        const categoryId = tx.categoryId;
        if (!categoryId || !categoryMap.has(categoryId)) continue;

        if (!categorySpending[categoryId]) {
          categorySpending[categoryId] = {
            total: 0,
            count: 0,
            transactions: [],
          };
        }
        categorySpending[categoryId].total += Number(tx.amount);
        categorySpending[categoryId].count++;
        categorySpending[categoryId].transactions.push(tx);
      }

      // 5. Générer des suggestions
      const suggestions: BudgetSuggestion[] = [];

      for (const [categoryId, data] of Object.entries(categorySpending)) {
        // A single expense is not a habit.
        if (data.count < 2) continue;

        const category = categoryMap.get(categoryId);
        if (!category) continue;

        const hasExistingBudget = existingCategoryIds.has(categoryId);

        // Calculer les moyennes
        const avgMonthly = data.total / months;
        const avgWeekly = avgMonthly / 4.33;

        // Confiance ajustable selon le nombre de transactions
        const confidence = Math.min((data.count / 5) * 0.6 + 0.2, 1);

        if (!hasExistingBudget) {
          suggestions.push({
            categoryId,
            categoryName: category.name,
            suggestedLimit: roundUpSuggestion(avgMonthly * 1.1),
            period: "monthly",
            confidence,
            reason: i18n.t("insights.budget_month_reason", {
              total: data.count,
              amount: money(data.total),
            }),
            hasExistingBudget: false,
          });
        }

        if (data.count >= 5 && !hasExistingBudget) {
          suggestions.push({
            categoryId,
            categoryName: category.name,
            suggestedLimit: roundUpSuggestion(avgWeekly * 1.1),
            period: "weekly",
            confidence: confidence * 0.8,
            reason: i18n.t("insights.budget_week_reason", {
              total: data.count,
              amount: money(avgWeekly),
            }),
            hasExistingBudget: false,
          });
        }
      }

      suggestions.sort((a, b) => b.confidence - a.confidence);

      console.log(`📊 ${suggestions.length} suggestions générées`);
      return suggestions;
    } catch (error) {
      console.error("Error in suggestBudgets:", error);
      return [];
    }
  }
}

export const budgetIntelligence = BudgetIntelligenceService.getInstance();
