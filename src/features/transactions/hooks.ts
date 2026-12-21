import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { transactionRepository } from "./repositories";
import { invalidateFinancialCaches, queryKeys } from "@/lib/query-keys";
import { refreshCurrentAccountInStore } from "@/features/accounts/hooks";
import { useAppStore } from "@/stores/app-store";
import { ratingRepository } from "@/features/rating/rating.repository";
import type {
  GetAllTransactionsOptions,
  GetByIdOptions,
  NewTransaction,
  Transaction,
} from "@/types";

export const useTransactions = (accountId: string, options?: GetAllTransactionsOptions) => {
  return useQuery({
    queryKey: queryKeys.transactions(accountId, options),
    queryFn: () => transactionRepository.getPaginatedForAccount(accountId, options),
    enabled: !!accountId,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
};

export const useTransactionDetails = (transactionId: string, options?: GetByIdOptions) => {
  return useQuery({
    queryKey: queryKeys.transactionDetail(transactionId, options),
    queryFn: () => transactionRepository.getById(transactionId, options),
    enabled: !!transactionId,
    staleTime: 60 * 1000,
  });
};

export const useRecentTransactions = (accountId: string, limit: number = 5) => {
  return useQuery({
    queryKey: queryKeys.recentTransactions(accountId, limit),
    queryFn: () => transactionRepository.getRecentForAccount(accountId, limit),
    enabled: !!accountId,
  });
};

export const useCreateTransaction = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newTransaction: NewTransaction) => {
      return await transactionRepository.create(newTransaction);
    },
    onSuccess: async (_, variables) => {
      const userId = useAppStore.getState().currentUser?.id;
      await Promise.all([
        invalidateFinancialCaches(queryClient, variables.accountId, userId),
        refreshCurrentAccountInStore(variables.accountId),
      ]);
      void ratingRepository.incrementPositiveAction().catch(() => undefined);
    },
  });
};

export const useDeleteTransaction = (accountId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (transactionId: string) => {
      return await transactionRepository.delete(transactionId, accountId);
    },
    onSuccess: async () => {
      const userId = useAppStore.getState().currentUser?.id;
      await Promise.all([
        invalidateFinancialCaches(queryClient, accountId, userId),
        refreshCurrentAccountInStore(accountId),
      ]);
    },
  });
};

export const useUpdateTransaction = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (updatedTransaction: Partial<Transaction> & { id: string }) => {
      return await transactionRepository.update(updatedTransaction, updatedTransaction.accountId);
    },
    onSuccess: async (_, variables) => {
      const userId = useAppStore.getState().currentUser?.id;
      await Promise.all([
        invalidateFinancialCaches(queryClient, variables.accountId, userId),
        queryClient.invalidateQueries({
          queryKey: queryKeys.transactionDetail(variables.id),
        }),
        refreshCurrentAccountInStore(variables.accountId),
      ]);
    },
  });
};
