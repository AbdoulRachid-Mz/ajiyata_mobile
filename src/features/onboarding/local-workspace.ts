// Local/guest workspace initialization. Keeps the local-first guarantee:
// every authentication path (guest, login, register, Google) ends with a
// local user + account ready for offline use, linked to Firebase when present.

import { initializeAccount } from "@/features/accounts/services";
import { accountRepository } from "@/features/accounts/repositories";
import { pickSelectedAccount } from "@/features/accounts/account-scope";
import { linkFirebaseIdentity } from "@/features/users/identity.service";
import { userRepository as identityUserRepository } from "@/features/users/identity.service";
import { resolveOrCreateUserProfile } from "@/features/users/profile.service";
import { Storage } from "@/lib/storage";
import { useAppStore } from "@/stores/app-store";
import type { Account, User } from "@/types";

export interface AuthLikeUser {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  phoneNumber?: string | null;
  photoURL?: string | null;
  emailVerified?: boolean;
}

export interface WorkspaceResult {
  user: User;
  account: Account;
  created: boolean;
}

let inFlight: Promise<WorkspaceResult | null> | null = null;

async function resolveDeviceId(): Promise<string> {
  try {
    return (await Storage.getCurrentDeviceId()) || "unknown-device";
  } catch {
    return "unknown-device";
  }
}

async function ensureWorkspace(
  labels: {
    userName: string;
    accountName: string;
    accountType?: Account["type"];
    currency?: string;
    initialBalance?: number;
  },
  authUser?: AuthLikeUser | null
): Promise<WorkspaceResult | null> {
  const store = useAppStore.getState();
  let user: User | null = store.currentUser ?? null;

  if (!user && authUser?.uid && authUser.uid !== "local") {
    try {
      user = await identityUserRepository.findByFirebaseUid(authUser.uid);
    } catch {
      user = null;
    }
  }

  if (user) {
    let account: Account | null = store.currentAccount;
    if (!account) {
      try {
        const accounts = await accountRepository.getAllForUser(user.id);
        account = pickSelectedAccount(accounts, store.selectedAccountId);
      } catch {
        account = null;
      }
    }
    if (account) {
      store.setCurrentUser(user);
      store.setCurrentAccount(account);
      return { user, account, created: false };
    }
  }

  try {
    const deviceId = await resolveDeviceId();
    const initialBalance =
      typeof labels.initialBalance === "number" &&
      Number.isFinite(labels.initialBalance) &&
      labels.initialBalance > 0
        ? labels.initialBalance
        : 0;
    const created = await initializeAccount(
      labels.userName.trim() || "Local User",
      labels.accountName.trim() || "Main Wallet",
      authUser?.phoneNumber?.trim() || "",
      labels.accountType || "personal",
      labels.currency || "XOF",
      initialBalance,
      deviceId
    );
    useAppStore.getState().setCurrentUser(created.user);
    useAppStore.getState().setCurrentAccount(created.account);

    if (authUser?.uid && authUser.uid !== "local") {
      try {
        await linkFirebaseIdentity(
          {
            uid: authUser.uid,
            email: authUser.email ?? null,
            displayName: authUser.displayName ?? null,
            phoneNumber: authUser.phoneNumber ?? null,
            photoURL: authUser.photoURL ?? null,
          },
          { localUserId: created.user.id }
        );
        // Materialize/merge the single canonical remote profile
        // (users/{firebaseUid}) transactionally. Best-effort: the local
        // workspace stays usable offline and the adapter now targets the
        // same canonical id on sync, so ordering cannot create duplicates.
        await resolveOrCreateUserProfile({
          uid: authUser.uid,
          email: authUser.email ?? null,
          displayName: authUser.displayName ?? null,
          phoneNumber: authUser.phoneNumber ?? null,
          photoURL: authUser.photoURL ?? null,
          emailVerified: authUser.emailVerified ?? false,
        });
      } catch {
        // Best-effort identity link; local workspace remains usable offline.
      }
    }
    return { user: created.user, account: created.account, created: true };
  } catch (error) {
    console.error("Failed to initialize local workspace:", error);
    return null;
  }
}

/**
 * Guarantees a local user + account after login/register/Google or cold start
 * of an authenticated session. Existing local data is always preserved.
 */
export function ensureLocalWorkspaceForAuthUser(
  authUser: AuthLikeUser | null | undefined,
  labels?: Partial<{
    userName: string;
    accountName: string;
    accountType: Account["type"];
    currency: string;
    initialBalance: number;
  }>
): Promise<WorkspaceResult | null> {
  const fallbackName = authUser?.displayName || authUser?.email?.split("@")[0] || "Local User";
  const run = () =>
    ensureWorkspace(
      {
        userName: labels?.userName || fallbackName,
        accountName: labels?.accountName || "Main Wallet",
        accountType: labels?.accountType,
        currency: labels?.currency || "XOF",
        initialBalance: labels?.initialBalance,
      },
      authUser
    );
  if (inFlight) return inFlight.then(() => run());
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/**
 * Explicit guest mode: creates (or reuses) a purely local workspace without
 * requiring any cloud account. Marks onboarding complete by caller.
 */
export function ensureGuestLocalWorkspace(labels: {
  userName: string;
  accountName: string;
  accountType?: Account["type"];
  currency?: string;
  initialBalance?: number;
}): Promise<WorkspaceResult | null> {
  if (inFlight) return inFlight.then(() => ensureWorkspace(labels, null));
  inFlight = ensureWorkspace(labels, null).finally(() => {
    inFlight = null;
  });
  return inFlight;
}
