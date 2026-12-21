import { useAuth } from "@/contexts/auth-context";
import { recordAppSessionIfNeeded } from "@/features/app-management/usage.service";
import { useAppStore } from "@/stores/app-store";
import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { AppState, AppStateStatus } from "react-native";

interface UsageContextType {
  lastRecordedSessionAt: string | null;
  pendingUsageCount: number;
}

const UsageContext = createContext<UsageContextType | undefined>(undefined);

export function useUsage(): UsageContextType {
  const ctx = useContext(UsageContext);
  if (!ctx) throw new Error("useUsage must be used within a UsageProvider");
  return ctx;
}

/**
 * Tracks app openings locally without any financial data. Session events are
 * queued in SQLite and uploaded as aggregated, sequenced batches to the
 * single per-user document by SyncProvider.syncNow (never per open).
 */
export function UsageProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isInitialized } = useAuth();
  const currentUser = useAppStore((s) => s.currentUser);
  const [lastRecordedSessionAt, setLastRecordedSessionAt] = useState<string | null>(null);
  const [pendingUsageCount] = useState(0);

  useEffect(() => {
    if (!isInitialized) return;
    const firebaseUid = isAuthenticated && user?.uid && user.uid !== "local" ? user.uid : null;
    void recordAppSessionIfNeeded({
      userId: currentUser?.id ?? null,
      firebaseUid,
    }).then((event) => {
      if (event) setLastRecordedSessionAt(event.openedAt.toISOString());
    });
  }, [isInitialized, isAuthenticated, user?.uid, currentUser?.id]);

  useEffect(() => {
    let backgroundedAt: number | null = null;
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (next === "background" || next === "inactive") {
        backgroundedAt = Date.now();
        return;
      }
      if (next === "active" && backgroundedAt != null) {
        const gap = Date.now() - backgroundedAt;
        backgroundedAt = null;
        const firebaseUid = isAuthenticated && user?.uid && user.uid !== "local" ? user.uid : null;
        void recordAppSessionIfNeeded({
          userId: currentUser?.id ?? null,
          firebaseUid,
          backgroundedForMs: gap,
        }).then((event) => {
          if (event) setLastRecordedSessionAt(event.openedAt.toISOString());
        });
      }
    });
    return () => sub.remove();
  }, [isAuthenticated, user?.uid, currentUser?.id]);

  return (
    <UsageContext.Provider value={{ lastRecordedSessionAt, pendingUsageCount }}>
      {children}
    </UsageContext.Provider>
  );
}
