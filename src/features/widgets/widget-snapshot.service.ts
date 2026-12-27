import { eq } from "drizzle-orm";
import { I18nManager } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { db } from "@/db";
import {
  accounts as accountsTable,
  budgets as budgetsTable,
  categories as categoriesTable,
  savingGoals as savingGoalsTable,
} from "@/db/schema";
import i18n from "@/configs/i18n";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { useAppStore } from "@/stores/app-store";
import { getWidgetAmountsVisible, setWidgetAmountsVisible } from "./widget-settings.repository";
import {
  buildWidgetSnapshot,
  serializeWidgetSnapshot,
  type WidgetSnapshotBudgetInput,
  type WidgetSnapshotGoalInput,
} from "./widget-snapshot";
import { isOwnerCurrent } from "./widget-sync-policy";

interface NativeWidgetModule {
  updateSnapshot(json: string): void | Promise<void>;
  /** Native `clearSnapshot` returns the delete result (best-effort surface). */
  clearSnapshot(): void | Promise<void> | boolean;
}

let cachedNativeModule: NativeWidgetModule | null | undefined;

function getNativeWidgetModule(): NativeWidgetModule | null {
  if (cachedNativeModule !== undefined) return cachedNativeModule;
  try {
    cachedNativeModule = requireOptionalNativeModule<NativeWidgetModule>("AjiyaWidgets") ?? null;
  } catch {
    cachedNativeModule = null;
  }
  return cachedNativeModule;
}

/**
 * Serializes refreshes and clears so an older identity can never overwrite a
 * newer one. Only the most recently requested task runs; a queued task that
 * gets superseded is skipped.
 */
let widgetTaskQueue: Promise<void> = Promise.resolve();
let latestWidgetTaskId = 0;

function enqueueWidgetTask(task: (isStale: () => boolean) => Promise<void>): Promise<void> {
  const taskId = ++latestWidgetTaskId;
  widgetTaskQueue = widgetTaskQueue
    .then(async () => {
      if (taskId !== latestWidgetTaskId) return;
      await task(() => taskId !== latestWidgetTaskId);
    })
    .catch(() => undefined);
  return widgetTaskQueue;
}

async function clearNativeSnapshot(): Promise<void> {
  const nativeModule = getNativeWidgetModule();
  if (!nativeModule?.clearSnapshot) return;
  try {
    await Promise.resolve(nativeModule.clearSnapshot());
  } catch (error) {
    if (__DEV__) {
      console.warn("Widget snapshot clear failed", error);
    }
  }
}

/** Identity currently persisted by the native layer (null = cleared/unknown). */
let lastNativeOwnerId: string | null = null;

/**
 * Removes the persisted native snapshot and asks widgets to redraw their empty
 * state. Best-effort by contract and safe to call from any auth transition.
 */
export function clearWidgetSnapshot(): Promise<void> {
  return enqueueWidgetTask(async () => {
    lastNativeOwnerId = null;
    await clearNativeSnapshot();
  });
}

/**
 * Rebuilds the compact widget snapshot from SQLite and hands it to the native
 * widget layer. Best-effort by contract: a failure here must never block a
 * user mutation or navigation.
 *
 * Privacy invariants:
 * - Without a current user the native snapshot is actively cleared (never
 *   left on disk from a previous session).
 * - When the owner changes, the previous snapshot is cleared *before* the new
 *   one is built, so a failed/offline rebuild can only leave widgets empty.
 */
export function refreshWidgetSnapshot(): Promise<void> {
  return enqueueWidgetTask(async (isStale) => {
    if (isStale()) return;

    const { currentUser, currentAccount, selectedAccountId } = useAppStore.getState();
    const ownerId = currentUser?.id ?? null;
    if (!ownerId) {
      lastNativeOwnerId = null;
      await clearNativeSnapshot();
      return;
    }

    if (lastNativeOwnerId !== ownerId) {
      lastNativeOwnerId = null;
      await clearNativeSnapshot();
      if (isStale()) return;
      if (!isOwnerCurrent(ownerId, useAppStore.getState().currentUser?.id ?? null)) {
        await clearNativeSnapshot();
        return;
      }
    }

    try {
      const accountRows = (await db
        .select()
        .from(accountsTable)
        .where(eq(accountsTable.userId, ownerId))) as any[];

      if (isStale()) return;
      if (!isOwnerCurrent(ownerId, useAppStore.getState().currentUser?.id ?? null)) {
        lastNativeOwnerId = null;
        await clearNativeSnapshot();
        return;
      }

      const targetId = selectedAccountId ?? currentAccount?.id ?? null;
      const selected =
        accountRows.find((account) => account.id === targetId && account.isActive !== false) ??
        accountRows.find((account) => account.isActive !== false) ??
        accountRows.find((account) => account.id === targetId) ??
        accountRows[0] ??
        null;

      let budgetInputs: WidgetSnapshotBudgetInput[] = [];
      let goalInputs: WidgetSnapshotGoalInput[] = [];
      if (selected?.id) {
        const t = (key: string) => String(i18n.t(key));
        const budgetRows = (await db
          .select({ budget: budgetsTable, category: categoriesTable })
          .from(budgetsTable)
          .leftJoin(categoriesTable, eq(budgetsTable.categoryId, categoriesTable.id))
          .where(eq(budgetsTable.accountId, selected.id))) as any[];
        budgetInputs = budgetRows.map((row) => ({
          id: row.budget.id,
          accountId: row.budget.accountId,
          categoryName: row.category ? resolveCategoryLabel(row.category, t) : null,
          currency: selected.currency ?? null,
          spent: row.budget.spent,
          limit: row.budget.limit,
          status: row.budget.status,
          startDate: row.budget.startDate,
          endDate: row.budget.endDate,
        }));

        const goalRows = (await db
          .select()
          .from(savingGoalsTable)
          .where(eq(savingGoalsTable.accountId, selected.id))) as any[];
        goalInputs = goalRows.map((goal) => ({
          id: goal.id,
          accountId: goal.accountId,
          title: goal.title,
          currentAmount: goal.currentAmount,
          targetAmount: goal.targetAmount,
          status: goal.status,
        }));
      }

      const amountsVisible = await getWidgetAmountsVisible();

      if (isStale()) return;
      if (!isOwnerCurrent(ownerId, useAppStore.getState().currentUser?.id ?? null)) {
        lastNativeOwnerId = null;
        await clearNativeSnapshot();
        return;
      }

      const snapshot = buildWidgetSnapshot({
        accounts: accountRows.map((account) => ({
          id: account.id,
          name: account.name,
          currency: account.currency,
          balance: account.balance,
          isActive: account.isActive,
        })),
        selectedAccountId: targetId,
        budgets: budgetInputs,
        savingGoals: goalInputs,
        amountsVisible,
        locale: i18n.language || "fr",
        isRTL: I18nManager.isRTL,
      });

      const nativeModule = getNativeWidgetModule();
      if (!nativeModule) return;
      await Promise.resolve(nativeModule.updateSnapshot(serializeWidgetSnapshot(snapshot)));
      lastNativeOwnerId = ownerId;

      // If the session changed while the native write was in flight, erase it.
      if (!isOwnerCurrent(ownerId, useAppStore.getState().currentUser?.id ?? null)) {
        lastNativeOwnerId = null;
        await clearNativeSnapshot();
      }
    } catch (error) {
      // Widgets are a derived, best-effort surface; never surface this failure.
      if (__DEV__) {
        console.warn("Widget snapshot refresh failed", error);
      }
    }
  });
}

/** Called when the privacy opt-in changes so widgets immediately mask/reveal. */
export async function syncWidgetAmountsPreference(visible: boolean): Promise<void> {
  await setWidgetAmountsVisible(visible);
  await refreshWidgetSnapshot();
}
