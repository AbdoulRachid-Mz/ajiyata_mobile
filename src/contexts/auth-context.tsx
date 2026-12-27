// @/contexts/auth-context.tsx

import { AuthCredentials, AuthRegisterData, AuthResponse, AuthUser } from "@/features/auth/types";
import { authService } from "@/services/auth/AuthService";
import { auth } from "@/configs/firebase/config";
import { onAuthStateChanged } from "firebase/auth";
import { queryClient } from "@/configs/query-client";
import {
  linkFirebaseIdentity,
  userRepository as userRepositoryIdentity,
} from "@/features/users/identity.service";
import { accountRepository } from "@/features/accounts/repositories";
import { pickSelectedAccount } from "@/features/accounts/account-scope";
import { useAppStore } from "@/stores/app-store";
import { clearWidgetSnapshot } from "@/features/widgets/widget-snapshot.service";
import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { db } from "@/db";
import { users } from "@/db/schema";
import { isNull } from "drizzle-orm";

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isInitialized: boolean;
  isLocal: boolean;
  login: (credentials: AuthCredentials) => Promise<AuthResponse>;
  register: (data: AuthRegisterData) => Promise<AuthResponse>;
  logout: () => Promise<AuthResponse>;
  resetPassword: (email: string) => Promise<AuthResponse>;
  loginWithGoogle: () => Promise<AuthResponse>;
  loginWithBiometric: () => Promise<AuthResponse>;
  enableBiometric: () => Promise<boolean>;
  disableBiometric: () => Promise<void>;
  isBiometricEnabled: boolean;
  isBiometricAvailable: () => Promise<{
    available: boolean;
    types: string[];
    enrolled: boolean;
  }>;
  updateProfile: (data: {
    displayName?: string;
    photoURL?: string;
    phoneNumber?: string;
  }) => Promise<AuthResponse>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthResponse>;
  deleteAccount: () => Promise<AuthResponse>;
  hasRecentLogin: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const { setCurrentUser, setCurrentAccount } = useAppStore();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isInitialized, setIsInitialized] = useState(false);
  const [isBiometricEnabled, setIsBiometricEnabled] = useState(false);

  // Hydrate the app store from the linked local user (if any).
  // Never wipe existing local user/account/data when connecting to a cloud account!
  const applyHydratedState = async (authUser: AuthUser): Promise<void> => {
    let existingLocalId = useAppStore.getState().currentUser?.id ?? null;
    if (!existingLocalId) {
      try {
        const [unlinked] = (await db
          .select({ id: users.id })
          .from(users)
          .where(isNull(users.firebaseUid))
          .limit(1)) as Array<{ id: string }>;
        if (unlinked?.id) existingLocalId = unlinked.id;
      } catch {
        // best-effort fallback
      }
    }

    try {
      await linkFirebaseIdentity(
        {
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
          phoneNumber: authUser.phoneNumber,
          photoURL: authUser.photoURL,
        },
        { localUserId: existingLocalId }
      );
    } catch (e) {
      console.warn("Failed to link local profile to Firebase identity", e);
    }

    try {
      const localUser =
        (await userRepositoryIdentity.findByFirebaseUid(authUser.uid)) ??
        useAppStore.getState().currentUser;
      if (localUser) {
        setCurrentUser(localUser);
        try {
          const accounts = await accountRepository.getAllForUser(localUser.id);
          const selectedId = useAppStore.getState().selectedAccountId;
          const active = pickSelectedAccount(accounts, selectedId);
          if (active) setCurrentAccount(active);
        } catch {
          // account loading is best-effort
        }
      }
    } catch (e) {
      console.warn("Failed to hydrate app store from auth identity", e);
    }
  };

  useEffect(() => {
    const init = async () => {
      try {
        const { hasSession } = await authService.initialize();

        if (hasSession) {
          const currentUser = authService.getCurrentUser();
          if (currentUser && currentUser.uid !== "local") {
            await applyHydratedState(currentUser);
            setUser(currentUser);
          } else {
            setUser({
              uid: "local",
              email: t("auth.local_user"),
              displayName: t("auth.offline_mode"),
              photoURL: null,
              phoneNumber: null,
              emailVerified: false,
              isAnonymous: true,
            });
          }

          const bioEnabled = await authService.isBiometricEnabled();
          setIsBiometricEnabled(bioEnabled);
        }
      } catch (error) {
        console.error("Error initializing auth:", error);
      } finally {
        setIsLoading(false);
        setIsInitialized(true);
      }
    };

    init();

    // Keep React auth state in sync when Firebase resolves persisted auth
    // asynchronously after initial mount (prevents startup "local" race).
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        const mapped: AuthUser = {
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          photoURL: fbUser.photoURL,
          phoneNumber: fbUser.phoneNumber,
          emailVerified: fbUser.emailVerified,
          isAnonymous: fbUser.isAnonymous,
        };
        await applyHydratedState(mapped);
        setUser(mapped);
      }
    });

    return () => {
      unsubscribe();
      authService.cleanup();
    };
  }, [t]);

  const login = async (credentials: AuthCredentials): Promise<AuthResponse> => {
    setIsLoading(true);
    try {
      const response = await authService.login(credentials);
      if (!response.success && !useAppStore.getState().currentUser) {
        // A failed login must not leave a previous session's widget snapshot.
        void clearWidgetSnapshot();
      }
      if (response.success && response.data) {
        setUser(response.data as AuthUser);
        await applyHydratedState(response.data as AuthUser);
        const bioEnabled = await authService.isBiometricEnabled();
        setIsBiometricEnabled(bioEnabled);
      }
      return response;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: AuthRegisterData): Promise<AuthResponse> => {
    setIsLoading(true);
    try {
      const response = await authService.register(data);
      if (!response.success && !useAppStore.getState().currentUser) {
        // A failed registration must not leave a previous session's widget snapshot.
        void clearWidgetSnapshot();
      }
      if (response.success && response.data) {
        setUser(response.data as AuthUser);
        await applyHydratedState(response.data as AuthUser);
        const bioEnabled = await authService.isBiometricEnabled();
        setIsBiometricEnabled(bioEnabled);
      }
      return response;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<AuthResponse> => {
    setIsLoading(true);
    try {
      const response = await authService.logout();
      if (response.success) {
        setUser({
          uid: "local",
          email: t("auth.local_user"),
          displayName: t("auth.offline_mode"),
          photoURL: null,
          phoneNumber: null,
          emailVerified: false,
          isAnonymous: true,
        });
        // Logout clears app-store user/account caches and TanStack Query cache.
        setCurrentUser(null);
        setCurrentAccount(null);
        setIsBiometricEnabled(false);
        queryClient?.clear?.();
        // Logout must drop the persisted native widget snapshot.
        void clearWidgetSnapshot();
      }
      return response;
    } finally {
      setIsLoading(false);
    }
  };

  const resetPassword = async (email: string): Promise<AuthResponse> => {
    return await authService.resetPassword(email);
  };

  const loginWithGoogle = async (): Promise<AuthResponse> => {
    setIsLoading(true);
    try {
      const response = await authService.loginWithGoogle();
      if (!response.success && !useAppStore.getState().currentUser) {
        // A failed Google sign-in must not leave a previous session's widget snapshot.
        void clearWidgetSnapshot();
      }
      if (response.success && response.data) {
        setUser(response.data as AuthUser);
        await applyHydratedState(response.data as AuthUser);
      }
      return response;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithBiometric = async (): Promise<AuthResponse> => {
    const success = await authService.authenticateBiometric();
    if (success) {
      const currentUser = authService.getCurrentUser();
      if (currentUser) {
        setUser(currentUser);
      } else {
        setUser({
          uid: "local",
          email: t("auth.local_user"),
          displayName: t("auth.offline_mode"),
          photoURL: null,
          phoneNumber: null,
          emailVerified: false,
          isAnonymous: true,
        });
      }
      return { success: true };
    }
    return { success: false, error: t("auth.biometric_failed") };
  };

  const enableBiometric = async (): Promise<boolean> => {
    const success = await authService.enableBiometric();
    if (success) {
      setIsBiometricEnabled(true);
    }
    return success;
  };

  const disableBiometric = async (): Promise<void> => {
    await authService.disableBiometric();
    setIsBiometricEnabled(false);
  };

  const isBiometricAvailable = async () => {
    return await authService.isBiometricAvailable();
  };

  const updateProfile = async (data: {
    displayName?: string;
    photoURL?: string;
    phoneNumber?: string;
  }) => {
    const response = await authService.updateUserProfile(data);
    if (response.success && response.data) {
      setUser(response.data as AuthUser);
    }
    return response;
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    return await authService.changePassword(currentPassword, newPassword);
  };

  const deleteAccount = async () => {
    const response = await authService.deleteAccount();
    if (response.success) {
      setUser({
        uid: "local",
        email: t("auth.local_user"),
        displayName: t("auth.offline_mode"),
        photoURL: null,
        phoneNumber: null,
        emailVerified: false,
        isAnonymous: true,
      });
      // Account deletion must not leak the previous user's selection.
      setCurrentUser(null);
      setCurrentAccount(null);
      setIsBiometricEnabled(false);
      queryClient?.clear?.();
      // Account deletion must also drop the persisted native widget snapshot.
      void clearWidgetSnapshot();
    }
    return response;
  };

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user && user.uid !== "local",
    isInitialized,
    isLocal: !user || user.uid === "local",
    login,
    register,
    logout,
    resetPassword,
    loginWithGoogle,
    loginWithBiometric,
    enableBiometric,
    disableBiometric,
    isBiometricEnabled,
    isBiometricAvailable,
    updateProfile,
    changePassword,
    deleteAccount,
    hasRecentLogin: () => authService.hasRecentLogin(),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
