import { Chip } from "@/components/ui/chip";
import { FormModal } from "@/components/ui/form-modal";
import { SegmentedControl } from "@/components/ui/segmented-control";
import Switch from "@/components/ui/switch";
// Category management screen (UI Polish Phase 3).
// SQLite (categoryRepository) stays the single source of truth; this screen
// only composes existing hooks with their invalidation rules.

import React, { useMemo, useState } from "react";
import { ScreenHeader } from "@/components/ui/screen-header";
import { IconButton } from "@/components/ui/icon-button";
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import Toast from "react-native-toast-message";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useAccounts } from "@/features/accounts/hooks";
import { categoryRepository } from "@/features/categories/repositories";
import {
  useCreateCategory,
  useDeleteCategory,
  useSetCategoryActive,
  useUpdateCategory,
  useChangeCategoryScope,
} from "@/features/categories/hooks";
import { categoryScopeOf } from "@/features/categories/category-scope";
import { CategoryForm, type CategoryFormData } from "@/features/categories/components/CategoryForm";
import { useDevice } from "@/hooks/use-device";
import { getLocalizedCategoryName } from "@/lib/i18n/category-name";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";

import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import Button from "@/components/ui/button";
import type { Account, Category } from "@/types";
import { ScreenGuide } from "@/components/ui/screen-guide";

type ScopeFilter = "all" | "system" | "user" | "account";

export default function CategoriesScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { deviceId } = useDevice();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);

  const [selectedAccountId, setSelectedAccountId] = useState<string>(currentAccount?.id ?? "");
  const [typeFilter, setTypeFilter] = useState<"expense" | "income">("expense");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [deleteRefs, setDeleteRefs] = useState<{ transactions: number; budgets: number } | null>(
    null
  );
  const [saving, setSaving] = useState(false);

  const { data: accountsResult } = useAccounts(currentUser?.id ?? "");
  const accounts = useMemo(() => (accountsResult?.data ?? []) as Account[], [accountsResult]);
  const activeAccountId = selectedAccountId || currentAccount?.id || accounts[0]?.id || "";

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ["categories", activeAccountId, currentUser?.id ?? null, "manage"],
    enabled: !!activeAccountId,
    queryFn: () =>
      categoryRepository.getAllIncludingInactive(activeAccountId, currentUser?.id ?? null),
  });

  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory(activeAccountId);
  const setActive = useSetCategoryActive(activeAccountId);
  const changeScope = useChangeCategoryScope();

  const filtered = useMemo(
    () =>
      categories.filter(
        (c) =>
          c.type === typeFilter && (scopeFilter === "all" || categoryScopeOf(c) === scopeFilter)
      ),
    [categories, typeFilter, scopeFilter]
  );

  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <Chip key={label} label={label} selected={selected} onPress={onPress} />
  );

  const scopeLabel = (c: Category) => {
    const scope = categoryScopeOf(c);
    if (scope === "system") return t("categories_manage.system");
    return scope === "user"
      ? t("categories_manage.user_shared")
      : t("categories_manage.account_local");
  };

  const openForm = (category: Category | null) => {
    setEditing(category);
    setFormOpen(true);
  };
  const closeForm = () => setFormOpen(false);
  const closeDelete = () => {
    setDeleting(null);
    setDeleteRefs(null);
  };

  const handleSubmit = async (data: CategoryFormData) => {
    if (!currentUser) return;
    setSaving(true);
    try {
      const now = getCurrentTimestamp();
      if (editing) {
        await updateCategory.mutateAsync({
          id: editing.id,
          accountId: activeAccountId,
          updates: { name: data.name, icon: data.icon, color: data.color },
        });
        if (data.scope !== categoryScopeOf(editing)) {
          await changeScope.mutateAsync({
            id: editing.id,
            toScope: data.scope,
            accountId: activeAccountId,
          });
        }
      } else {
        await createCategory.mutateAsync({
          id: generateUUID(),
          accountId: data.accountId || activeAccountId,
          userId: data.scope === "user" ? currentUser.id : null,
          scope: data.scope,
          stableKey: null,
          name: data.name,
          type: data.type,
          color: data.color,
          icon: data.icon,
          isDefault: false,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          deviceId: deviceId || "unknown-device",
          version: 1,
          syncStatus: "pending",
          metadata: {},
        } as any);
      }
      setFormOpen(false);
      setEditing(null);
      Toast.show({ type: "success", text1: t("common.success") });
    } catch (e: any) {
      console.error("Category save failed:", e);
      Toast.show({ type: "error", text1: t("common.error"), text2: String(e?.message ?? "") });
    } finally {
      setSaving(false);
    }
  };

  const askDelete = async (c: Category) => {
    const refs = await categoryRepository
      .countReferences(c.id)
      .catch(() => ({ transactions: 0, budgets: 0 }));
    setDeleting(c);
    setDeleteRefs(refs);
  };

  const doDelete = async (fallbackCategoryId?: string | null) => {
    if (!deleting) return;
    try {
      const result = await deleteCategory.mutateAsync({
        id: deleting.id,
        fallbackCategoryId: fallbackCategoryId ?? null,
      });
      Toast.show({
        type: "success",
        text1: result?.mode === "disabled" ? t("categories_manage.inactive") : t("common.success"),
      });
    } catch (e) {
      console.error("Category delete failed:", e);
      Toast.show({ type: "error", text1: t("common.error") });
    } finally {
      setDeleting(null);
      setDeleteRefs(null);
    }
  };

  const fallbacks = useMemo(
    () =>
      deleting
        ? categories.filter(
            (c) => c.id !== deleting.id && c.type === deleting.type && c.isActive !== false
          )
        : [],
    [deleting, categories]
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="categories" />
      <ScreenHeader
        title={t("categories_manage.title")}
        subtitle={t("categories_manage.subtitle")}
        rightAction={
          <IconButton
            icon="add"
            label={t("categories_manage.create")}
            onPress={() => openForm(null)}
            color={theme.colors.primary}
          />
        }
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: theme.spacing.lg,
          gap: theme.spacing.md,
          paddingBottom: 120,
        }}
        showsVerticalScrollIndicator={false}
      >
        {accounts.length > 1 ? (
          <View style={{ gap: theme.spacing.xs }}>
            <ThemedText variant="sm" weight="medium">
              {t("categories_manage.account_filter")}
            </ThemedText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
              {accounts.map((a) =>
                chip(a.name, activeAccountId === a.id, () => setSelectedAccountId(a.id))
              )}
            </View>
          </View>
        ) : null}

        <SegmentedControl
          options={[
            { value: "expense", label: t("categories_manage.expense") },
            { value: "income", label: t("categories_manage.income") },
          ]}
          value={typeFilter}
          onChange={setTypeFilter}
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
          {chip(t("categories_manage.all"), scopeFilter === "all", () => setScopeFilter("all"))}
          {chip(t("categories_manage.system"), scopeFilter === "system", () =>
            setScopeFilter("system")
          )}
          {chip(t("categories_manage.user_shared"), scopeFilter === "user", () =>
            setScopeFilter("user")
          )}
          {chip(t("categories_manage.account_local"), scopeFilter === "account", () =>
            setScopeFilter("account")
          )}
        </View>

        {isLoading ? (
          <View style={{ alignItems: "center", paddingVertical: theme.spacing.xl }}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : filtered.length === 0 ? (
          <Card style={{ padding: theme.spacing.xl, alignItems: "center", gap: theme.spacing.sm }}>
            <Ionicons name="pricetag-outline" size={40} color={theme.colors.mutedForeground} />
            <ThemedText variant="sm" color="mutedForeground">
              {t("categories_manage.empty")}
            </ThemedText>
          </Card>
        ) : (
          <Card style={{ paddingHorizontal: theme.spacing.md, paddingVertical: 0 }}>
            {filtered.map((c, index) => {
              const name = getLocalizedCategoryName(t, c);
              const active = c.isActive !== false;
              return (
                <View
                  key={c.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: theme.spacing.sm,
                    paddingVertical: theme.spacing.sm,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: theme.colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: (c.color || theme.colors.primary) + "22",
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: active ? 1 : 0.5,
                    }}
                  >
                    <Ionicons
                      name={(c.icon || "cash-outline") as any}
                      size={20}
                      color={c.color || theme.colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText
                      weight="semibold"
                      numberOfLines={1}
                      color={active ? "foreground" : "mutedForeground"}
                    >
                      {name}
                    </ThemedText>
                    <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
                      {active
                        ? scopeLabel(c)
                        : `${scopeLabel(c)} · ${t("categories_manage.inactive")}`}
                    </ThemedText>
                  </View>
                  {categoryScopeOf(c) !== "system" ? (
                    <>
                      <IconButton
                        icon="pencil-outline"
                        label={`${t("common.edit")} ${name}`}
                        onPress={() => openForm(c)}
                      />
                      <IconButton
                        icon="trash-outline"
                        label={`${t("categories_manage.delete")} ${name}`}
                        onPress={() => void askDelete(c)}
                        color={theme.colors.destructive}
                      />
                    </>
                  ) : null}
                  <Switch
                    accessibilityLabel={name}
                    value={active}
                    onValueChange={(isActive) => setActive.mutate({ id: c.id, isActive })}
                  />
                </View>
              );
            })}
          </Card>
        )}

        <Button size="lg" isFullWidth onPress={() => openForm(null)}>
          {t("categories_manage.create")}
        </Button>
      </ScrollView>

      <FormModal
        visible={!!deleting}
        title={t("categories_manage.delete_confirm")}
        onClose={closeDelete}
      >
        {deleting ? (
          <>
            <ThemedText variant="sm">{getLocalizedCategoryName(t, deleting)}</ThemedText>
            {deleteRefs && (deleteRefs.transactions > 0 || deleteRefs.budgets > 0) ? (
              <ThemedText variant="sm" color="mutedForeground">
                {t("categories_manage.delete_reassign_hint")}
              </ThemedText>
            ) : null}
            {fallbacks.length > 0 ? (
              <View style={{ gap: theme.spacing.xs }}>
                <ThemedText variant="sm" weight="medium">
                  {t("categories_manage.reassign_to")}
                </ThemedText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
                  {fallbacks.slice(0, 8).map((f) => (
                    <TouchableOpacity
                      key={f.id}
                      accessibilityRole="button"
                      onPress={() => doDelete(f.id)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: theme.borderRadius.full,
                        borderWidth: 1,
                        borderColor: theme.colors.primary,
                      }}
                    >
                      <ThemedText variant="sm" weight="semibold">
                        {getLocalizedCategoryName(t, f)}
                      </ThemedText>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}
            <Button variant="outline" onPress={() => doDelete(null)}>
              {t("categories_manage.keep_history_disable")}
            </Button>
            <Button
              variant="destructive"
              onPress={() => doDelete(null)}
              disabled={!!deleteRefs && (deleteRefs.transactions > 0 || deleteRefs.budgets > 0)}
            >
              {t("categories_manage.delete")}
            </Button>
            <Button variant="ghost" onPress={closeDelete}>
              {t("common.cancel")}
            </Button>
          </>
        ) : null}
      </FormModal>
      <FormModal
        visible={formOpen}
        title={editing ? t("categories_manage.edit") : t("categories_manage.create")}
        onClose={closeForm}
      >
        <CategoryForm
          key={editing?.id ?? "new"}
          initial={editing}
          accounts={accounts}
          defaultAccountId={activeAccountId}
          saving={saving}
          onCancel={closeForm}
          onSubmit={handleSubmit}
        />
      </FormModal>
    </SafeAreaView>
  );
}
