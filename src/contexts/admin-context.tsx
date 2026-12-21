import { useAuth } from "@/contexts/auth-context";
import {
  clearCachedAdmin,
  verifyAdminAuthorization,
  type VerifyAdminResult,
} from "@/features/app-management/admin.service";
import { hasAdminPermission, type AdminPermission } from "@/features/app-management/admin-core";
import type { AdminAuthorization, AdminRole } from "@/features/app-management/types";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

interface AdminContextType {
  isAdmin: boolean;
  role: AdminRole | null;
  record: AdminAuthorization | null;
  loading: boolean;
  source: VerifyAdminResult["source"] | null;
  can: (permission: AdminPermission) => boolean;
  refresh: () => Promise<void>;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

export function useAdmin(): AdminContextType {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdmin must be used within an AdminProvider");
  return ctx;
}

export function AdminProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isInitialized } = useAuth();
  const [result, setResult] = useState<VerifyAdminResult | null>(null);
  const [loading, setLoading] = useState(false);

  const verify = useCallback(async () => {
    if (!isAuthenticated || !user || !user.uid || user.uid === "local") {
      setResult({
        isAdmin: false,
        role: null,
        reason: "guest",
        record: null,
        source: "denied",
      });
      return;
    }
    setLoading(true);
    try {
      const verified = await verifyAdminAuthorization({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        // emailVerified: user.emailVerified,
      });
      setResult(verified);
    } catch (error) {
      setResult({
        isAdmin: false,
        role: null,
        reason: "no_record",
        record: null,
        source: "denied",
        networkError: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, user?.uid, user?.email, user?.emailVerified]);

  useEffect(() => {
    if (!isInitialized) return;
    if (!isAuthenticated) {
      setResult({
        isAdmin: false,
        role: null,
        reason: "guest",
        record: null,
        source: "denied",
      });
      void clearCachedAdmin();
      return;
    }
    void verify();
  }, [isInitialized, isAuthenticated, user?.uid, user?.email, user?.emailVerified, verify]);

  const value = useMemo<AdminContextType>(
    () => ({
      isAdmin: result?.isAdmin === true,
      role: result?.isAdmin ? (result.role as AdminRole) : null,
      record: result?.isAdmin ? result.record : null,
      loading,
      source: result?.source ?? null,
      can: (permission) => (result?.isAdmin ? hasAdminPermission(result.role, permission) : false),
      refresh: verify,
    }),
    [result, loading, verify]
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}
