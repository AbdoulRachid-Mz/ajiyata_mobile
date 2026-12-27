import { useEffect } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import i18n from "@/configs/i18n";
import { useAppStore } from "@/stores/app-store";
import {
  clearWidgetSnapshot,
  refreshWidgetSnapshot,
} from "@/features/widgets/widget-snapshot.service";
import {
  WIDGET_SNAPSHOT_DEBOUNCE_MS,
  shouldRefreshWidgetForCacheEvent,
} from "@/features/widgets/widget-sync-policy";

/**
 * Keeps the native widget snapshot in sync with local data changes.
 *
 * Only cache events for query roots the widgets actually derive from
 * (accounts, transactions, transfers, budgets, saving-goals, categories,
 * user) schedule a rebuild; irrelevant cache churn is ignored.
 *
 * Account/selection changes are observed through the app store (instead of
 * re-subscribing the effect on every selection change) so the hook does not
 * remount; the snapshot service itself re-reads the current selection.
 */
export function useWidgetSnapshotSync(): void {
  const queryClient = useQueryClient();
  const userId = useAppStore((state) => state.currentUser?.id ?? null);

  useEffect(() => {
    if (!userId) {
      // No authenticated user: drop any persisted native snapshot so a
      // previous session's data can never leak to the widgets.
      void clearWidgetSnapshot();
      return;
    }

    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!disposed) void refreshWidgetSnapshot();
      }, WIDGET_SNAPSHOT_DEBOUNCE_MS);
    };

    const unsubscribeCache = queryClient.getQueryCache().subscribe((event) => {
      if (shouldRefreshWidgetForCacheEvent(event)) schedule();
    });

    const unsubscribeStore = useAppStore.subscribe((state, prevState) => {
      if (
        (state.currentAccount?.id ?? null) !== (prevState.currentAccount?.id ?? null) ||
        state.selectedAccountId !== prevState.selectedAccountId
      ) {
        schedule();
      }
    });

    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") schedule();
    });

    // Labels and number formats are part of the snapshot.
    i18n.on("languageChanged", schedule);

    // Initial refresh for the current selection.
    schedule();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      unsubscribeCache();
      unsubscribeStore();
      appStateSubscription.remove();
      i18n.off("languageChanged", schedule);
    };
  }, [queryClient, userId]);
}
