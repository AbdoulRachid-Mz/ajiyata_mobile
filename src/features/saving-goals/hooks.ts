import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { savingGoalRepository } from "./repositories";
import { invalidateFinancialCaches, queryKeys } from "@/lib/query-keys";
import { refreshCurrentAccountInStore } from "@/features/accounts/hooks";
import { useAppStore } from "@/stores/app-store";
import { ratingRepository } from "@/features/rating/rating.repository";
import type { GetAllGoalsOptions, GetByIdOptions, NewSavingGoal, SavingGoal } from "@/types";

export const useSavingGoals = (accountId: string, options?: GetAllGoalsOptions) => {
  return useQuery({
    queryKey: queryKeys.savingGoals(accountId, options),
    queryFn: () => savingGoalRepository.getPaginatedForAccount(accountId, options),
    enabled: !!accountId,
  });
};

export const useSavingGoalDetails = (goalId: string, options?: GetByIdOptions) => {
  return useQuery({
    queryKey: queryKeys.savingGoalDetail(goalId, options),
    queryFn: () => savingGoalRepository.getById(goalId, options),
    enabled: !!goalId,
  });
};

export const useCreateSavingGoal = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (newGoal: NewSavingGoal) => savingGoalRepository.create(newGoal),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.savingGoals(variables.accountId) });
      void ratingRepository.incrementPositiveAction().catch(() => undefined);
    },
    onError: (error) => {
      console.error("Error creating saving goal:", error);
    },
  });
};

export const useUpdateSavingGoal = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goalId, data }: { goalId: string; data: Partial<SavingGoal> }) =>
      savingGoalRepository.update(goalId, data, data.accountId),
    onSuccess: (updated, variables) => {
      const accountId = updated?.accountId ?? variables.data.accountId;
      if (accountId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.savingGoals(accountId) });
        queryClient.invalidateQueries({
          queryKey: queryKeys.savingGoalDetail(updated.id),
        });
      } else {
        queryClient.invalidateQueries({ queryKey: ["saving-goals"] });
      }
    },
  });
};

export const useDeleteSavingGoal = (accountId?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (goalId: string) => savingGoalRepository.delete(goalId, accountId),
    onSuccess: () => {
      if (accountId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.savingGoals(accountId) });
      } else {
        queryClient.invalidateQueries({ queryKey: ["saving-goals"] });
      }
    },
  });
};

// Savings ledger operations (Phase F): contribute/withdraw/cancel move
// real transactions and recompute the goal amount from entries.
const invalidateLedgerSurfaces = async (
  queryClient: ReturnType<typeof useQueryClient>,
  accountId?: string
) => {
  const userId = useAppStore.getState().currentUser?.id;
  await Promise.all([
    invalidateFinancialCaches(queryClient, accountId, userId),
    refreshCurrentAccountInStore(accountId),
  ]);
};

export const useContributeToSavingGoal = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: {
      goalId: string;
      amount: number;
      idempotencyKey?: string;
      note?: string;
      scopeAccountId?: string;
      deviceId?: string;
    }) => savingGoalRepository.contribute(variables.goalId, variables.amount, variables),
    onSuccess: (result) => invalidateLedgerSurfaces(queryClient, result.goal.accountId),
  });
};

export const useWithdrawFromSavingGoal = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: {
      goalId: string;
      amount: number;
      idempotencyKey?: string;
      note?: string;
      scopeAccountId?: string;
      deviceId?: string;
    }) => savingGoalRepository.withdraw(variables.goalId, variables.amount, variables),
    onSuccess: (result) => invalidateLedgerSurfaces(queryClient, result.goal.accountId),
  });
};

export const useCancelSavingGoalEntry = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: {
      entryId: string;
      idempotencyKey?: string;
      scopeAccountId?: string;
      deviceId?: string;
    }) => savingGoalRepository.cancelEntry(variables.entryId, variables),
    onSuccess: (result) => invalidateLedgerSurfaces(queryClient, result.goal.accountId),
  });
};
