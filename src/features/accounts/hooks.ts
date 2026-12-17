import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { accountRepository } from "./repositories";
import { isAccountOwnedBy, pickSelectedAccount } from "./account-scope";
import { ACCOUNT_SCOPED_ROOTS, queryKeys } from "@/lib/query-keys";
import type { GetAllAccountsOptions, NewAccount, Account } from "@/types";
import { useAppStore } from "@/stores/app-store";

export async function refreshCurrentAccountInStore(accountId?: string | null): Promise<void> {
  const { currentAccount, setCurrentAccount } = useAppStore.getState();
  const targetId = accountId ?? currentAccount?.id;
  if (!targetId) return;
  try {
    const fresh = await accountRepository.getById(targetId);
    if (fresh && useAppStore.getState().currentAccount?.id === fresh.id) {
      setCurrentAccount(fresh);
    }
  } catch {
    // Best-effort store sync; React Query caches remain invalidated.
  }
}

export const useAccounts = (userId: string, options?: GetAllAccountsOptions) => {
  return useQuery({
    queryKey: queryKeys.accounts(userId, options),
    queryFn: () => accountRepository.getPaginatedForUser(userId, options),
    enabled: !!userId,
    // Keep last loaded accounts visible during refetches: a transient
    // empty/pending result must never blank out loaded wallets (Phase 2).
    placeholderData: keepPreviousData,
  });
};

export const useCreateAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newAccount: NewAccount) => {
      return await accountRepository.create(newAccount);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.accounts(variables.userId),
      });
    },
  });
};

export const useUpdateAccount = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      accountId,
      updates,
    }: {
      accountId: string;
      updates: Partial<Account>;
    }) => {
      return accountRepository.update(accountId, updates);
    },
    onSuccess: (updatedAccount) => {
      if (updatedAccount) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.accounts(updatedAccount.userId),
        });
        // Only refresh the in-memory current account when the edited
        // account IS the selected one (editing another account must not
        // silently switch the user's current account).
        const { currentAccount, setCurrentAccount } = useAppStore.getState();
        if (currentAccount?.id === updatedAccount.id) {
          setCurrentAccount(updatedAccount);
        }
      }
    },
  });
};

/**
 * Switches the current account after verifying ownership and loading the
 * fresh row, then invalidates every account-scoped query root so screens
 * refetch data of the newly selected account only.
 */
export const useSwitchAccount = () => {
  const queryClient = useQueryClient();
  const { setCurrentAccount } = useAppStore();

  return useMutation({
    mutationFn: async ({
      accountId,
      userId,
    }: {
      accountId: string;
      userId: string;
    }): Promise<Account> => {
      const fresh = await accountRepository.getById(accountId);
      if (!isAccountOwnedBy(fresh, userId)) {
        throw new Error("ACCOUNT_NOT_OWNED");
      }
      return fresh as Account;
    },
    onSuccess: (fresh) => {
      setCurrentAccount(fresh);
      for (const root of ACCOUNT_SCOPED_ROOTS) {
        queryClient.invalidateQueries({ queryKey: [...root] });
      }
    },
  });
};

/**
 * Deletes one of the user's accounts (scoped, see repository). If the
 * deleted account was current, the next account of the user becomes
 * current (or none when it was the last one).
 */
export const useDeleteAccount = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      accountId,
      userId,
    }: {
      accountId: string;
      userId: string;
    }): Promise<Account> => {
      return accountRepository.deleteScoped(accountId, userId);
    },
    onSuccess: async (deleted, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.accounts(variables.userId),
      });
      for (const root of ACCOUNT_SCOPED_ROOTS) {
        queryClient.invalidateQueries({ queryKey: [...root] });
      }
      const { currentAccount, setCurrentAccount, selectedAccountId } = useAppStore.getState();
      if (currentAccount?.id === deleted.id || selectedAccountId === deleted.id) {
        const remaining = await accountRepository.getAllForUser(variables.userId);
        setCurrentAccount(pickSelectedAccount(remaining, null));
      }
    },
  });
};
