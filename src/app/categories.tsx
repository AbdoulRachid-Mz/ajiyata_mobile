// Category management screen (UI Polish Phase 3).
// SQLite (categoryRepository) stays the single source of truth; this screen
// only composes existing hooks with their invalidation rules.

import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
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
import { backIconName } from "@/lib/rtl";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";

import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedView from "@/components/ui/view";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import Button from "@/components/ui/button";
import type { Account, Category } from "@/types";
import { ScreenGuide } from "@/components/ui/screen-guide";

type ScopeFilter = "all" | "system" | "user" | "account";

export default function CategoriesScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { deviceId } = useDevice();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);

  const scrollRef = useRef<ScrollView>(null);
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
    <TouchableOpacity
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: theme.borderRadius.full,
        borderWidth: 1,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
        backgroundColor: selected ? theme.colors.primary : theme.colors.card,
      }}
    >
      <ThemedText
        variant="sm"
        weight="semibold"
        style={{ color: selected ? "#fff" : theme.colors.foreground }}
      >
        {label}
      </ThemedText>
    </TouchableOpacity>
  );

  const scopeBadge = (c: Category) => {
    const scope = categoryScopeOf(c);
    const label =
      scope === "system"
        ? t("categories_manage.system")
        : scope === "user"
          ? t("categories_manage.user_shared")
          : t("categories_manage.account_local");
    return (
      <View
        style={{
          backgroundColor: theme.colors.muted,
          borderRadius: theme.borderRadius.full,
          paddingHorizontal: 8,
          paddingVertical: 3,
        }}
      >
        <ThemedText variant="xs" weight="semibold" color="mutedForeground">
          {label}
        </ThemedText>
      </View>
    );
  };

  const openFormAndScroll = (cat: Category | null) => {
    setEditing(cat);
    setFormOpen(true);
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 100);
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
      {/* Fixed Header */}
      <ThemedView
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          borderBottomWidth: theme.borders.hairline,
          borderBottomColor: theme.colors.border,
        }}
      >
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => router.back()}
          hitSlop={8}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name={backIconName()} size={24} color={theme.colors.foreground} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <ThemedText variant="lg" weight="bold" numberOfLines={1}>
            {t("categories_manage.title")}
          </ThemedText>
          <ThemedText variant="xs" color="mutedForeground" numberOfLines={1}>
            {t("categories_manage.subtitle")}
          </ThemedText>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("categories_manage.create")}
          onPress={() => openFormAndScroll(null)}
          hitSlop={8}
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: theme.colors.primary,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="add" size={22} color={theme.colors.primaryForeground} />
        </TouchableOpacity>
      </ThemedView>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: theme.spacing.lg,
          gap: theme.spacing.md,
          paddingBottom: 120,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Card style={{ padding: theme.spacing.md }}>
          <ThemedText variant="sm" color="mutedForeground">
            {filtered.length} · {t("categories_manage.total")}
          </ThemedText>
        </Card>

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

        <View style={{ flexDirection: "row", gap: theme.spacing.xs }}>
          {chip(t("categories_manage.expense"), typeFilter === "expense", () =>
            setTypeFilter("expense")
          )}
          {chip(t("categories_manage.income"), typeFilter === "income", () =>
            setTypeFilter("income")
          )}
        </View>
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
          filtered.map((c) => {
            const scope = categoryScopeOf(c);
            const isSystem = scope === "system";
            return (
              <Card
                key={c.id}
                style={{ padding: theme.spacing.md, opacity: c.isActive === false ? 0.6 : 1 }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: (c.color || theme.colors.primary) + "22",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons
                      name={(c.icon || "cash-outline") as any}
                      size={22}
                      color={c.color || theme.colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <ThemedText variant="base" weight="semibold" numberOfLines={1}>
                      {getLocalizedCategoryName(t, c)}
                    </ThemedText>
                    <View
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        gap: theme.spacing.xs,
                        alignItems: "center",
                      }}
                    >
                      {scopeBadge(c)}
                      {c.isActive === false ? (
                        <View
                          style={{
                            backgroundColor: theme.colors.destructive + "18",
                            borderRadius: theme.borderRadius.full,
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                          }}
                        >
                          <ThemedText
                            variant="xs"
                            weight="semibold"
                            style={{ color: theme.colors.destructive }}
                          >
                            {t("categories_manage.inactive")}
                          </ThemedText>
                        </View>
                      ) : null}
                      {isSystem ? (
                        <ThemedText variant="xs" color="mutedForeground">
                          {t("categories_manage.system_protected")}
                        </ThemedText>
                      ) : null}
                    </View>
                  </View>
                </View>
                <View
                  style={{
                    flexDirection: "row",
                    gap: theme.spacing.sm,
                    marginTop: theme.spacing.sm,
                    flexWrap: "wrap",
                  }}
                >
                  {!isSystem ? (
                    <>
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => openFormAndScroll(c)}
                        style={{
                          paddingVertical: 8,
                          paddingHorizontal: 12,
                          borderRadius: theme.borderRadius.md,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        }}
                      >
                        <ThemedText variant="sm" weight="semibold">
                          {t("common.edit")}
                        </ThemedText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => askDelete(c)}
                        style={{
                          paddingVertical: 8,
                          paddingHorizontal: 12,
                          borderRadius: theme.borderRadius.md,
                        }}
                      >
                        <ThemedText
                          variant="sm"
                          weight="semibold"
                          style={{ color: theme.colors.destructive }}
                        >
                          {t("categories_manage.delete")}
                        </ThemedText>
                      </TouchableOpacity>
                    </>
                  ) : null}
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => setActive.mutate({ id: c.id, isActive: c.isActive === false })}
                    style={{
                      paddingVertical: 8,
                      paddingHorizontal: 12,
                      borderRadius: theme.borderRadius.md,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                    }}
                  >
                    <ThemedText variant="sm" weight="semibold">
                      {c.isActive === false
                        ? t("categories_manage.activate")
                        : t("categories_manage.disable")}
                    </ThemedText>
                  </TouchableOpacity>
                </View>
              </Card>
            );
          })
        )}

        {deleting ? (
          <Card
            style={{
              padding: theme.spacing.lg,
              gap: theme.spacing.sm,
              borderColor: theme.colors.destructive,
              borderWidth: 1,
            }}
          >
            <ThemedText variant="base" weight="bold">
              {t("categories_manage.delete_confirm")}
            </ThemedText>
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
            <Button
              variant="ghost"
              onPress={() => {
                setDeleting(null);
                setDeleteRefs(null);
              }}
            >
              {t("common.cancel")}
            </Button>
          </Card>
        ) : null}

        {formOpen ? (
          <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
            <ThemedText variant="lg" weight="bold">
              {editing ? t("categories_manage.edit") : t("categories_manage.create")}
            </ThemedText>
            <CategoryForm
              initial={editing}
              accounts={accounts}
              defaultAccountId={activeAccountId}
              saving={saving}
              onCancel={() => {
                setFormOpen(false);
                setEditing(null);
              }}
              onSubmit={handleSubmit}
            />
          </Card>
        ) : (
          <Button
            size="lg"
            isFullWidth
            onPress={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Ionicons name="add" size={20} color={theme.colors.primaryForeground} />{" "}
            {t("categories_manage.create")}
          </Button>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
