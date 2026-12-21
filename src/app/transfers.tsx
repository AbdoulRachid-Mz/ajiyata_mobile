import React, { useMemo } from "react";
import { Alert, FlatList, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useAccounts } from "@/features/accounts/hooks";
import { useCancelTransfer, useTransfers } from "@/features/transfers/hooks";
import { formatCurrency } from "@/lib/formatters/currency";
import { backIconName } from "@/lib/rtl";
import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import Button from "@/components/ui/button";
import Badge from "@/components/ui/badge";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function TransfersHistoryScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { currentUser } = useAppStore();

  const { data: accountsData } = useAccounts(currentUser?.id ?? "", { includeStats: false });
  const accountMap = useMemo(() => {
    const list = (accountsData as any)?.data ?? (Array.isArray(accountsData) ? accountsData : []);
    return new Map<string, any>(list.map((a: any) => [a.id, a]));
  }, [accountsData]);

  const { data: transfers = [], isLoading } = useTransfers(currentUser?.id);
  const cancelTransfer = useCancelTransfer();

  const handleCancel = (transferId: string) => {
    if (!currentUser?.id) return;
    Alert.alert(
      t("transfers.cancel_title", "Annuler ce transfert ?"),
      t(
        "transfers.cancel_desc",
        "Une opération compensatoire restaurera les soldes des deux comptes."
      ),
      [
        { text: t("common.cancel", "Annuler"), style: "cancel" },
        {
          text: t("common.confirm", "Confirmer"),
          style: "destructive",
          onPress: () => {
            cancelTransfer.mutate(
              { transferId, userId: currentUser.id },
              {
                onError: (err: any) =>
                  Alert.alert(t("common.error"), err?.message || t("common.error")),
              }
            );
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="transfers" />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          borderBottomWidth: theme.borders.hairline,
          borderBottomColor: theme.colors.border,
        }}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={{ padding: 8, minWidth: 44, minHeight: 44, justifyContent: "center" }}
        >
          <Ionicons name={backIconName()} size={24} color={theme.colors.foreground} />
        </TouchableOpacity>
        <ThemedText variant="lg" weight="bold">
          {t("transfers.history_title", "Historique des transferts")}
        </ThemedText>
        <TouchableOpacity
          onPress={() => router.push("/transfer-create" as any)}
          style={{
            padding: 8,
            minWidth: 44,
            minHeight: 44,
            justifyContent: "center",
            alignItems: "flex-end",
          }}
        >
          <Ionicons name="add-circle-outline" size={24} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={transfers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          padding: theme.spacing.md,
          gap: theme.spacing.sm,
          paddingBottom: 40,
        }}
        ListEmptyComponent={
          !isLoading ? (
            <Card
              style={{ padding: theme.spacing.xl, alignItems: "center", gap: theme.spacing.md }}
            >
              <Ionicons
                name="swap-horizontal-outline"
                size={40}
                color={theme.colors.mutedForeground}
              />
              <ThemedText color="mutedForeground" style={{ textAlign: "center" }}>
                {t("transfers.empty", "Aucun transfert enregistré")}
              </ThemedText>
              <Button onPress={() => router.push("/transfer-create" as any)}>
                {t("transfers.new", "Nouveau transfert")}
              </Button>
            </Card>
          ) : null
        }
        renderItem={({ item }) => {
          const srcName = accountMap.get(item.sourceAccountId)?.name ?? item.sourceAccountId;
          const dstName =
            accountMap.get(item.destinationAccountId)?.name ?? item.destinationAccountId;
          const isCancelled = item.status === "cancelled";

          return (
            <Card style={{ padding: theme.spacing.md, gap: 8 }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <ThemedText weight="bold" style={{ flex: 1 }} numberOfLines={1}>
                  {srcName} → {dstName}
                </ThemedText>
                <Badge variant={isCancelled ? "destructive" : "default"}>
                  {isCancelled
                    ? t("transfers.status_cancelled", "Annulé")
                    : t("transfers.status_completed", "Effectué")}
                </Badge>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <ThemedText variant="sm" color="mutedForeground">
                  -{formatCurrency(item.totalSourceDebit, item.sourceCurrency)}
                </ThemedText>
                <ThemedText
                  variant="sm"
                  weight="bold"
                  style={{ color: theme.financialColors.transfer }}
                >
                  +{formatCurrency(item.destinationAmount, item.destinationCurrency)}
                </ThemedText>
              </View>
              {item.note ? (
                <ThemedText variant="xs" color="mutedForeground">
                  {item.note}
                </ThemedText>
              ) : null}
              {!isCancelled && (
                <TouchableOpacity
                  onPress={() => handleCancel(item.id)}
                  style={{ alignSelf: "flex-end", paddingTop: 4 }}
                >
                  <ThemedText variant="xs" style={{ color: theme.colors.destructive }}>
                    {t("transfers.cancel_action", "Annuler le transfert")}
                  </ThemedText>
                </TouchableOpacity>
              )}
            </Card>
          );
        }}
      />
    </SafeAreaView>
  );
}
