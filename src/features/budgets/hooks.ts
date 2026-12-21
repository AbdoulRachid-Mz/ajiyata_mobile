import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  isWithinInterval,
} from "date-fns";
import { budgetRepository } from "./repositories";
import { queryKeys } from "@/lib/query-keys";
import { ratingRepository } from "@/features/rating/rating.repository";

import { transactionRepository } from "../transactions/repositories";
import { db } from "@/db";
import { eq } from "drizzle-orm";
import { budgets as budgetsTable } from "@/db/schema";

import type { GetAllBudgetsOptions, NewBudget, Budget } from "@/types";

export const useBudgets = (accountId: string, options?: GetAllBudgetsOptions) => {
  return useQuery({
    queryKey: queryKeys.budgets(accountId, options),
    queryFn: () => budgetRepository.getPaginatedForAccount(accountId, options),
    enabled: !!accountId,
  });
};

// Hook pour les budgets avec calcul par période
export const useBudgetsWithPeriod = (accountId: string, options?: GetAllBudgetsOptions) => {
  const { data: budgetResult, isLoading, refetch } = useBudgets(accountId, options);
  // Full (unpaginated) transactions: spent must cover the whole period,
  // not a single page (Phase F paginated-stat fix).
  const { data: txResult } = useQuery({
    queryKey: ["transactions", accountId, "flat-all"],
    queryFn: () => transactionRepository.getAllForAccountFlat(accountId),
    enabled: !!accountId,
  });
  const transactions = txResult || [];

  const budgetsWithPeriod = useMemo(() => {
    const rawBudgets = budgetResult?.data || (Array.isArray(budgetResult) ? budgetResult : []);
    if (!rawBudgets || !transactions) return [];

    const now = new Date();

    return rawBudgets.map((budget) => {
      // 1. Déterminer la période du budget
      let start: Date;
      let end: Date;

      switch (budget.period) {
        case "daily":
          start = startOfDay(now);
          end = endOfDay(now);
          break;
        case "weekly":
          start = startOfWeek(now, { weekStartsOn: 1 });
          end = endOfWeek(now, { weekStartsOn: 1 });
          break;
        case "monthly":
        default:
          start = startOfMonth(now);
          end = endOfMonth(now);
          break;
      }

      // 2. Vérifier si le budget est expiré
      const isExpired = end < now;

      // 3. Calculer les dépenses pour la période
      let spent = 0;
      for (const tx of transactions) {
        if (tx.categoryId === budget.categoryId && tx.type === "expense") {
          const txDate = new Date(tx.date);
          if (isWithinInterval(txDate, { start, end })) {
            spent += Number(tx.amount);
          }
        }
      }

      // 4. Déterminer le statut
      let status = budget.status;
      if (isExpired && status === "active") {
        status = "completed";
      } else if (status === "active" && spent > budget.limit) {
        status = "exceeded";
      }

      return {
        ...budget,
        spent,
        status,
        periodStart: start,
        periodEnd: end,
        isExpired,
        accountId: budget.accountId || accountId,
      };
    });
  }, [budgetResult, transactions, accountId]);

  return {
    data: budgetsWithPeriod,
    stats: budgetResult?.stats,
    pagination: budgetResult
      ? {
          total: budgetResult.total,
          page: budgetResult.page,
          totalPages: budgetResult.totalPages,
          hasNextPage: budgetResult.hasNextPage,
          hasPrevPage: budgetResult.hasPrevPage,
        }
      : undefined,
    isLoading,
    refetch,
  };
};

export const useExpiredBudgets = (accountId: string) => {
  const queryClient = useQueryClient();
  const { data: budgetResult } = useBudgets(accountId);

  useEffect(() => {
    if (!budgetResult) return;

    const checkExpired = async () => {
      const now = new Date();
      const budgetList = budgetResult.data || (Array.isArray(budgetResult) ? budgetResult : []);
      const expiredBudgets = budgetList.filter((b: any) => {
        if (b.status !== "active") return false;
        const endDate = new Date(b.endDate);
        return endDate < now;
      });

      if (expiredBudgets.length > 0) {
        for (const budget of expiredBudgets) {
          await db
            .update(budgetsTable)
            .set({
              status: "completed",
              updatedAt: new Date(),
              syncStatus: "pending",
            })
            .where(eq(budgetsTable.id, budget.id));
        }

        // Invalider le cache (scopé au compte courant uniquement)
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets(accountId) });

        console.log(`✅ ${expiredBudgets.length} budgets expirés mis à jour`);
      }
    };

    // Vérifier immédiatement
    checkExpired();

    // Vérifier toutes les 5 minutes
    const interval = setInterval(checkExpired, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, [budgetResult, accountId, queryClient]);
};

export const useCreateBudget = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (newBudget: NewBudget) => budgetRepository.create(newBudget),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.budgets(variables.accountId),
      });
      void ratingRepository.incrementPositiveAction().catch(() => undefined);
    },
  });
};

export const useUpdateBudget = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Budget> }) =>
      budgetRepository.update(id, data, data.accountId),
    onSuccess: (updated, variables) => {
      const accountId = updated?.accountId ?? variables.data.accountId;
      if (accountId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets(accountId) });
      } else {
        queryClient.invalidateQueries({ queryKey: ["budgets"] });
      }
    },
  });
};

export const useDeleteBudget = (accountId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => budgetRepository.delete(id, accountId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets(accountId) });
    },
  });
};
