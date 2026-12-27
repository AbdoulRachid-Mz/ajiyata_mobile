import { computeBudgetSpent, deriveBudgetStatus } from "@/lib/finance/budget-calc";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { budgetRepository } from "./repositories";
import { queryKeys } from "@/lib/query-keys";
import { ratingRepository } from "@/features/rating/rating.repository";

import { transactionRepository } from "../transactions/repositories";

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

    // Each budget is measured over its own dates, like the stored amounts, the
    // widgets and the notifications.
    return rawBudgets.map((budget) => {
      const periodStart = new Date(budget.startDate);
      const periodEnd = new Date(budget.endDate);
      const spent = computeBudgetSpent(transactions, budget, budget.account?.currency);
      return {
        ...budget,
        spent,
        status: deriveBudgetStatus(spent, budget, now),
        periodStart,
        periodEnd,
        isExpired: periodEnd < now,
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
