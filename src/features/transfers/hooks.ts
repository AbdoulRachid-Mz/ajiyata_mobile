import { invalidateFinancialCaches } from "@/lib/query-keys";
import { refreshCurrentAccountInStore } from "@/features/accounts/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { transferRepository, type CreateTransferInput } from "./repositories";

export function useTransfers(userId?: string | null, accountId?: string | null) {
  return useQuery({
    queryKey: ["transfers", accountId ?? "all", userId ?? null],
    queryFn: () => {
      if (!userId) return [];
      return transferRepository.getAllForUser(userId, accountId);
    },
    enabled: !!userId,
  });
}

export function useTransferDetail(transferId?: string | null, userId?: string | null) {
  return useQuery({
    queryKey: ["transfers", "detail", transferId ?? null],
    queryFn: () => {
      if (!transferId) return null;
      return transferRepository.getById(transferId, userId ?? undefined);
    },
    enabled: !!transferId,
  });
}

export function useCreateTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTransferInput) => transferRepository.create(input),
    onSuccess: async (_res, vars) => {
      await Promise.all([
        invalidateFinancialCaches(queryClient, vars.sourceAccountId, vars.userId),
        invalidateFinancialCaches(queryClient, vars.destinationAccountId, vars.userId),
        refreshCurrentAccountInStore(),
      ]);
    },
  });
}

export function useCancelTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      transferId,
      userId,
      reason,
    }: {
      transferId: string;
      userId: string;
      reason?: string | null;
    }) => transferRepository.cancel(transferId, userId, reason),
    onSuccess: async (res, vars) => {
      await Promise.all([
        invalidateFinancialCaches(queryClient, res.transfer.sourceAccountId, vars.userId),
        invalidateFinancialCaches(queryClient, res.transfer.destinationAccountId, vars.userId),
        queryClient.invalidateQueries({ queryKey: ["transfers"] }),
        refreshCurrentAccountInStore(),
      ]);
    },
  });
}
