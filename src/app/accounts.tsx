import { Chip } from "@/components/ui/chip";
import { FormModal } from "@/components/ui/form-modal";
// Dedicated accounts management screen (Final Polish Phase 3).
// All business rules live in the existing repositories/hooks — this screen
// only composes them (switch/delete/create/update).

import React, { useMemo, useState } from "react";
import { ScreenHeader } from "@/components/ui/screen-header";
import { IconButton } from "@/components/ui/icon-button";
import { ActivityIndicator, Alert, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import {
  useAccounts,
  useCreateAccount,
  useDeleteAccount,
  useSwitchAccount,
  useUpdateAccount,
} from "@/features/accounts/hooks";
import {
  ACCOUNT_TYPES,
  AccountCard,
  accountTypeAccent,
  accountTypeIcon,
  accountTypeLabel,
  type AccountType,
} from "@/features/accounts/components/AccountCard";
import { useSavingGoals } from "@/features/saving-goals/hooks";
import { useTransactions } from "@/features/transactions/hooks";
import { useDevice } from "@/hooks/use-device";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";
import { formatCurrency } from "@/lib/formatters/currency";

import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import Button from "@/components/ui/button";
import TextInput from "@/components/ui/text-input";
import Spacer from "@/components/ui/spacer";
import type { Account } from "@/types";
import { ScreenGuide } from "@/components/ui/screen-guide";

const CURRENCIES = ["XOF", "XAF", "EUR", "USD", "NGN", "GHS", "MAD", "DZD"];
const TYPES: AccountType[] = ["personal", "family", "business"];

function LockedSavings({
  accountId,
  children,
}: {
  accountId: string;
  children: (v: number) => React.ReactNode;
}) {
  const { data } = useSavingGoals(accountId);
  const goals = (data as any)?.data ?? (Array.isArray(data) ? data : []);
  const locked = goals.reduce((s: number, g: any) => s + (Number(g.currentAmount) || 0), 0);
  return <>{children(locked)}</>;
}

export default function AccountsScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { deviceId } = useDevice();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);

  const { data, isLoading } = useAccounts(currentUser?.id ?? "");
  const accounts = useMemo(() => (data?.data ?? []) as Account[], [data]);
  // One total per currency, the current account's first: amounts in different
  // currencies cannot be added up.
  const [mainTotal, ...otherTotals] = useMemo(() => {
    const totals = new Map<string, number>([[currentAccount?.currency || "XOF", 0]]);
    for (const account of accounts) {
      const code = account.currency || "XOF";
      totals.set(code, (totals.get(code) ?? 0) + (Number(account.balance) || 0));
    }
    return [...totals].filter(([, total], index) => index === 0 || total !== 0);
  }, [accounts, currentAccount?.currency]);

  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const switchAccount = useSwitchAccount();
  const deleteAccount = useDeleteAccount();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("personal");
  const [currency, setCurrency] = useState("XOF");
  const [initialBalance, setInitialBalance] = useState("");
  const [saving, setSaving] = useState(false);

  // Currency may only change when the account has no transactions yet.
  const editingTx = useTransactions(editing?.id ?? "", { page: 1, limit: 1 });
  const currencyLocked = !!editing && (editingTx.data?.total ?? 0) > 0;

  const openCreate = () => {
    setEditing(null);
    setName("");
    setType("personal");
    setCurrency(currentAccount?.currency ?? "XOF");
    setInitialBalance("");
    setFormOpen(true);
  };
  const openEdit = (a: Account) => {
    setEditing(a);
    setName(a.name);
    setType(a.type);
    setCurrency(a.currency);
    setInitialBalance(String(a.initialBalance ?? 0));
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (!currentUser) return;
    if (!name.trim()) {
      Toast.show({ type: "error", text1: t("common.error"), text2: t("accounts.name") });
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        // NOTE: initialBalance is NEVER sent on update (locked after first use).
        await updateAccount.mutateAsync({
          accountId: editing.id,
          updates: {
            name: name.trim(),
            type,
            ...(currencyLocked ? {} : { currency }),
          },
        });
      } else {
        const parsed = parseFloat(initialBalance.replace(",", ".")) || 0;
        const now = getCurrentTimestamp();
        const created = await createAccount.mutateAsync({
          id: generateUUID(),
          userId: currentUser.id,
          name: name.trim(),
          type,
          currency,
          initialBalance: parsed,
          balance: parsed,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          deviceId: deviceId || "unknown-device",
          version: 1,
          syncStatus: "pending",
          metadata: {},
        } as any);
        // New account becomes the visible/active one immediately.
        if (created?.id) {
          await switchAccount
            .mutateAsync({ accountId: created.id, userId: currentUser.id })
            .catch(() => {});
        }
      }
      setFormOpen(false);
      setEditing(null);
      Toast.show({ type: "success", text1: t("common.success") });
    } catch (e) {
      console.error("Account save failed:", e);
      Toast.show({ type: "error", text1: t("common.error") });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (a: Account) => {
    if (accounts.length <= 1) {
      Toast.show({ type: "error", text1: t("accounts.cannot_delete_last") });
      return;
    }
    Alert.alert(t("accounts.delete"), t("accounts.delete_confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("accounts.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteAccount.mutateAsync({ accountId: a.id, userId: currentUser?.id ?? "" });
            Toast.show({ type: "success", text1: t("common.success") });
          } catch (e) {
            console.error("Account delete failed:", e);
            Toast.show({ type: "error", text1: t("common.error") });
          }
        },
      },
    ]);
  };

  const handleToggleActive = async (a: Account) => {
    try {
      await updateAccount.mutateAsync({ accountId: a.id, updates: { isActive: !a.isActive } });
    } catch (e) {
      console.error("Account update failed:", e);
      Toast.show({ type: "error", text1: t("common.error") });
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="accounts" />
      <ScreenHeader
        title={t("accounts.title")}
        subtitle={t("accounts.subtitle")}
        rightAction={
          <IconButton
            icon="repeat"
            label={t("transfers.title")}
            onPress={() => router.push("/transfer-create" as any)}
            color={theme.financialColors.transfer}
          />
        }
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        {/* Net Worth Summary Card + Quick Actions (adapted from shoot template) */}
        {accounts.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <View
              style={{
                backgroundColor: theme.colors.primary,
                borderRadius: theme.borderRadius["2xl"],
                padding: theme.spacing.lg,
                gap: theme.spacing.sm,
                ...theme.shadows.md,
              }}
            >
              <ThemedText
                variant="xs"
                style={{ color: theme.colors.primaryForeground, opacity: 0.85 }}
              >
                {t("accounts.available")}
              </ThemedText>
              <ThemedText
                variant="2xl"
                weight="bold"
                style={{ color: theme.colors.primaryForeground, fontSize: 28, lineHeight: 34 }}
              >
                {formatCurrency(mainTotal[1], mainTotal[0])}
              </ThemedText>
              {otherTotals.length > 0 ? (
                <ThemedText variant="sm" style={{ color: theme.colors.primaryForeground }}>
                  {otherTotals
                    .map(([code, total]) => `+ ${formatCurrency(total, code)}`)
                    .join("  ")}
                </ThemedText>
              ) : null}
              <View style={{ flexDirection: "row", gap: theme.spacing.lg, marginTop: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: theme.colors.primaryForeground,
                    }}
                  />
                  <ThemedText
                    variant="xs"
                    style={{ color: theme.colors.primaryForeground, opacity: 0.9 }}
                  >
                    {accounts.filter((a) => a.isActive).length} {t("accounts.active", "actifs")}
                  </ThemedText>
                </View>
              </View>
            </View>

            <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => router.push("/transfer-create" as any)}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  height: 46,
                  borderRadius: theme.borderRadius.xl,
                  backgroundColor: theme.colors.card,
                  borderWidth: theme.borders.thin,
                  borderColor: theme.colors.border,
                }}
              >
                <Ionicons name="swap-horizontal" size={18} color={theme.financialColors.transfer} />
                <ThemedText variant="sm" weight="semibold">
                  {t("transfers.short", "Virement")}
                </ThemedText>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => router.push("/transfers" as any)}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  height: 46,
                  borderRadius: theme.borderRadius.xl,
                  backgroundColor: theme.colors.card,
                  borderWidth: theme.borders.thin,
                  borderColor: theme.colors.border,
                }}
              >
                <Ionicons name="time-outline" size={18} color={theme.colors.foreground} />
                <ThemedText variant="sm" weight="semibold">
                  {t("transfers.history_title", "Historique")}
                </ThemedText>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        {isLoading ? (
          <View style={{ alignItems: "center", paddingVertical: theme.spacing.xl }}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : accounts.length === 0 ? (
          <Card style={{ padding: theme.spacing.xl, alignItems: "center", gap: theme.spacing.sm }}>
            <Ionicons name="wallet-outline" size={40} color={theme.colors.mutedForeground} />
            <ThemedText variant="lg" weight="semibold">
              {t("accounts.empty")}
            </ThemedText>
            <ThemedText variant="sm" color="mutedForeground" style={{ textAlign: "center" }}>
              {t("accounts.empty_hint")}
            </ThemedText>
          </Card>
        ) : (
          accounts.map((a) => (
            <LockedSavings key={a.id} accountId={a.id}>
              {(locked) => (
                <AccountCard
                  account={a}
                  isCurrent={currentAccount?.id === a.id}
                  lockedSavings={locked}
                  onSelect={(acc) =>
                    currentUser &&
                    switchAccount.mutate({ accountId: acc.id, userId: currentUser.id })
                  }
                  onEdit={openEdit}
                  onDelete={handleDelete}
                  onToggleActive={handleToggleActive}
                />
              )}
            </LockedSavings>
          ))
        )}

        <Button accessibilityLabel={t("common.add")} size="lg" isFullWidth onPress={openCreate}>
          <Ionicons name="add" size={20} color={theme.colors.primaryForeground} />{" "}
          {t("accounts.create")}
        </Button>

        <Spacer height={theme.spacing.xl} />
      </ScrollView>
      <FormModal
        visible={formOpen}
        title={editing ? t("accounts.edit") : t("accounts.create")}
        onClose={() => setFormOpen(false)}
      >
        <TextInput
          label={t("accounts.name")}
          placeholder={t("accounts.name")}
          value={name}
          onChangeText={setName}
        />

        <View style={{ gap: theme.spacing.xs }}>
          <ThemedText variant="sm" weight="medium">
            {t("accounts.type")}
          </ThemedText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
            {ACCOUNT_TYPES.map((tp) => {
              const selected = type === tp;
              const accent = accountTypeAccent(theme, tp);
              return (
                <TouchableOpacity
                  key={tp}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setType(tp)}
                  style={{
                    width: "31.5%",
                    alignItems: "center",
                    gap: 4,
                    paddingVertical: 10,
                    paddingHorizontal: 4,
                    borderRadius: theme.borderRadius.md,
                    borderWidth: selected ? 2 : 1,
                    borderColor: selected ? accent : theme.colors.border,
                    backgroundColor: selected ? accent + "18" : theme.colors.card,
                  }}
                >
                  <Ionicons
                    name={accountTypeIcon(tp) as any}
                    size={20}
                    color={selected ? accent : theme.colors.mutedForeground}
                  />
                  <ThemedText variant="xs" weight={selected ? "bold" : "medium"} numberOfLines={1}>
                    {accountTypeLabel(tp, t)}
                  </ThemedText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={{ gap: theme.spacing.xs }}>
          <ThemedText variant="sm" weight="medium">
            {t("accounts.currency")}
          </ThemedText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
            {CURRENCIES.map((c) => {
              const selected = currency === c;
              return (
                <Chip
                  key={c}
                  label={c}
                  selected={selected}
                  disabled={currencyLocked}
                  onPress={() => setCurrency(c)}
                />
              );
            })}
          </View>
          {currencyLocked ? (
            <ThemedText variant="xs" color="mutedForeground">
              {t("accounts.initial_balance_locked_hint")}
            </ThemedText>
          ) : null}
        </View>

        {editing ? (
          <View style={{ gap: 2 }}>
            <ThemedText variant="sm" weight="medium">
              {t("accounts.initial_balance")}
            </ThemedText>
            <ThemedText variant="base">{initialBalance}</ThemedText>
            <ThemedText variant="xs" color="mutedForeground">
              {t("accounts.initial_balance_locked_hint")}
            </ThemedText>
          </View>
        ) : (
          <TextInput
            label={t("accounts.initial_balance")}
            placeholder="0"
            keyboardType="decimal-pad"
            value={initialBalance}
            onChangeText={setInitialBalance}
          />
        )}

        <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
          <Button
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => {
              setFormOpen(false);
              setEditing(null);
            }}
          >
            {t("common.cancel")}
          </Button>
          <Button style={{ flex: 2 }} disabled={saving} loading={saving} onPress={handleSave}>
            {t("common.save")}
          </Button>
        </View>
      </FormModal>
    </SafeAreaView>
  );
}
