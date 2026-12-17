import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { categoryRepository } from "./repositories";
import type { CategoryScope } from "./category-scope";
import { queryKeys } from "@/lib/query-keys";
import { useAppStore } from "@/stores/app-store";
import type { NewCategory, Category } from "@/types";

export const useCategories = (accountId: string) => {
  const userId = useAppStore((s) => s.currentUser?.id ?? null);
  return useQuery({
    queryKey: queryKeys.categories(accountId, userId),
    queryFn: () => categoryRepository.getAllForAccount(accountId, userId),
    enabled: !!accountId,
  });
};

export const useCreateCategory = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newCategory: NewCategory) => {
      return await categoryRepository.create(newCategory);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["categories", variables.accountId],
      });
    },
  });
};

export const useUpdateCategory = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      updates,
      accountId,
    }: {
      id: string;
      updates: Partial<Category>;
      accountId?: string;
    }) => {
      return await categoryRepository.update(id, updates, accountId);
    },
    onSuccess: (updated, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["categories", variables.accountId ?? updated.accountId],
      });
    },
  });
};

export const useDeleteCategory = (accountId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      fallbackCategoryId,
    }: {
      id: string;
      fallbackCategoryId?: string | null;
    }) => {
      return await categoryRepository.remove(id, accountId, fallbackCategoryId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["categories", accountId],
      });
      // Reassignment can move transactions/budgets of this account.
      queryClient.invalidateQueries({ queryKey: ["transactions", accountId] });
      queryClient.invalidateQueries({ queryKey: ["budgets", accountId] });
    },
  });
};

export const useChangeCategoryScope = () => {
  const queryClient = useQueryClient();
  const userId = useAppStore((s) => s.currentUser?.id ?? null);
  return useMutation({
    mutationFn: async ({
      id,
      toScope,
      accountId,
    }: {
      id: string;
      toScope: CategoryScope;
      accountId?: string;
    }) => {
      return await categoryRepository.changeScope(id, toScope, {
        userId,
        scopeAccountId: accountId,
      });
    },
    onSuccess: (updated, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["categories", variables.accountId ?? updated.accountId],
      });
    },
  });
};

export const useSetCategoryActive = (accountId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      return await categoryRepository.setActive(id, isActive, accountId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["categories", accountId],
      });
    },
  });
};
