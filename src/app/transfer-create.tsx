import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useAccounts } from "@/features/accounts/hooks";
import { useCreateTransfer } from "@/features/transfers/hooks";
import { computeTransferPreview, type TransferFeeMode } from "@/features/transfers/transfer-math";
import { exchangeRateService } from "@/services/exchange-rate.service";
import { parseAmountInput, sanitizeAmountInput } from "@/lib/finance/amount-input";
import { formatCurrency } from "@/lib/formatters/currency";
import { backIconName, forwardIconName } from "@/lib/rtl";
import { generateUUID } from "@/utils/uuid";
import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function TransferCreateScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ sourceId?: string }>();
  const { currentUser, currentAccount } = useAppStore();

  const { data: accountsData } = useAccounts(currentUser?.id ?? "", { includeStats: false });
  const accounts = useMemo(
    () =>
      ((accountsData as any)?.data ?? (Array.isArray(accountsData) ? accountsData : [])).filter(
        (a: any) => a.isActive
      ),
    [accountsData]
  );

  const [sourceId, setSourceId] = useState<string>(params.sourceId || currentAccount?.id || "");
  const [destId, setDestId] = useState<string>("");
  const [amountStr, setAmountStr] = useState("");
  const [rateStr, setRateStr] = useState("");
  const [rateSource, setRateSource] = useState<"auto" | "cache" | "manual" | "unavailable">("auto");
  const [loadingRate, setLoadingRate] = useState(false);
  const [feeStr, setFeeStr] = useState("");
  const [feeMode, setFeeMode] = useState<TransferFeeMode>("none");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<"form" | "confirm" | "done">("form");
  const [idempotencyKey] = useState(() => generateUUID());
  const [completedTransfer, setCompletedTransfer] = useState<any>(null);

  const createTransfer = useCreateTransfer();

  useEffect(() => {
    if (!sourceId && accounts.length > 0) setSourceId(accounts[0].id);
    if (!destId && accounts.length > 1) {
      const other = accounts.find((a: any) => a.id !== (sourceId || accounts[0]?.id));
      if (other) setDestId(other.id);
    }
  }, [accounts, sourceId, destId]);

  const sourceAcc = accounts.find((a: any) => a.id === sourceId);
  const destAcc = accounts.find((a: any) => a.id === destId);
  const isMultiCurrency = !!sourceAcc && !!destAcc && sourceAcc.currency !== destAcc.currency;

  useEffect(() => {
    let active = true;
    if (!sourceAcc || !destAcc || sourceAcc.currency === destAcc.currency) {
      setRateStr("1");
      setRateSource("auto");
      return;
    }
    setLoadingRate(true);
    exchangeRateService
      .getRatesWithStatus(sourceAcc.currency)
      .then((res) => {
        if (!active) return;
        const rate = res.rates?.[destAcc.currency];
        if (rate && Number.isFinite(rate) && rate > 0) {
          setRateStr(String(rate));
          setRateSource(res.source === "cache" ? "cache" : "auto");
        } else {
          setRateStr("");
          setRateSource("unavailable");
        }
      })
      .catch(() => {
        if (!active) return;
        setRateStr("");
        setRateSource("unavailable");
      })
      .finally(() => {
        if (active) setLoadingRate(false);
      });
    return () => {
      active = false;
    };
  }, [sourceAcc?.currency, destAcc?.currency]);

  const parsedAmount = parseAmountInput(amountStr) ?? 0;
  const parsedRate = parseAmountInput(rateStr);
  const parsedFee = parseAmountInput(feeStr) ?? 0;

  const previewResult = useMemo(() => {
    if (!sourceAcc || !destAcc) return null;
    return computeTransferPreview({
      sourceAmount: parsedAmount,
      sourceCurrency: sourceAcc.currency,
      destinationCurrency: destAcc.currency,
      exchangeRate: isMultiCurrency ? parsedRate : 1,
      feeAmount: parsedFee,
      feeMode,
    });
  }, [sourceAcc, destAcc, parsedAmount, isMultiCurrency, parsedRate, parsedFee, feeMode]);

  const handleConfirm = async () => {
    if (!currentUser?.id || !sourceAcc || !destAcc || !previewResult?.ok) return;
    try {
      const res = await createTransfer.mutateAsync({
        userId: currentUser.id,
        sourceAccountId: sourceAcc.id,
        destinationAccountId: destAcc.id,
        sourceAmount: previewResult.preview.sourceAmount,
        exchangeRate: previewResult.preview.exchangeRate,
        feeAmount: previewResult.preview.feeAmount,
        feeMode: previewResult.preview.feeMode,
        note: note.trim() || null,
        idempotencyKey,
        deviceId: currentUser.deviceId,
      });
      setCompletedTransfer(res.transfer);
      setStep("done");
    } catch (err: any) {
      Alert.alert(t("common.error"), err?.message || t("common.error"));
    }
  };

  if (step === "done" && completedTransfer) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="transfer_create" />
        <View
          style={{
            flex: 1,
            padding: theme.spacing.lg,
            justifyContent: "center",
            gap: theme.spacing.lg,
          }}
        >
          <View style={{ alignItems: "center", gap: theme.spacing.sm }}>
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 36,
                backgroundColor: theme.financialColors.completed + "20",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="checkmark-circle" size={44} color={theme.financialColors.completed} />
            </View>
            <ThemedText variant="2xl" weight="bold">
              {t("transfers.success_title", "Transfert effectué")}
            </ThemedText>
            <ThemedText color="mutedForeground" style={{ textAlign: "center" }}>
              {formatCurrency(completedTransfer.sourceAmount, completedTransfer.sourceCurrency)} →{" "}
              {formatCurrency(
                completedTransfer.destinationAmount,
                completedTransfer.destinationCurrency
              )}
            </ThemedText>
          </View>
          <Button isFullWidth onPress={() => router.replace("/transfers" as any)}>
            {t("transfers.view_history", "Voir l'historique")}
          </Button>
          <Button variant="outline" isFullWidth onPress={() => router.back()}>
            {t("common.done", "Terminer")}
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="transfer_create" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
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
            onPress={() => (step === "confirm" ? setStep("form") : router.back())}
            style={{ padding: 8, minWidth: 44, minHeight: 44, justifyContent: "center" }}
          >
            <Ionicons name={backIconName()} size={24} color={theme.colors.foreground} />
          </TouchableOpacity>
          <ThemedText variant="lg" weight="bold">
            {t("transfers.title", "Transfert entre comptes")}
          </ThemedText>
          <TouchableOpacity
            onPress={() => router.push("/transfers" as any)}
            style={{
              padding: 8,
              minWidth: 44,
              minHeight: 44,
              justifyContent: "center",
              alignItems: "flex-end",
            }}
          >
            <Ionicons name="time-outline" size={22} color={theme.colors.foreground} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={{
            padding: theme.spacing.md,
            gap: theme.spacing.md,
            paddingBottom: 40,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {accounts.length < 2 ? (
            <Card
              style={{ padding: theme.spacing.lg, alignItems: "center", gap: theme.spacing.sm }}
            >
              <Ionicons
                name="swap-horizontal-outline"
                size={36}
                color={theme.colors.mutedForeground}
              />
              <ThemedText weight="semibold" style={{ textAlign: "center" }}>
                {t(
                  "transfers.need_two_accounts",
                  "Créez au moins deux comptes actifs pour effectuer un transfert."
                )}
              </ThemedText>
              <Button onPress={() => router.push("/accounts" as any)}>
                {t("accounts.manage", "Gérer les comptes")}
              </Button>
            </Card>
          ) : step === "form" ? (
            <>
              <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
                <ThemedText variant="sm" weight="semibold" color="mutedForeground">
                  {t("transfers.source_account", "Compte source")}
                </ThemedText>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {accounts.map((acc: any) => {
                    const selected = acc.id === sourceId;
                    return (
                      <TouchableOpacity
                        key={acc.id}
                        onPress={() => {
                          setSourceId(acc.id);
                          if (acc.id === destId) {
                            const other = accounts.find((a: any) => a.id !== acc.id);
                            if (other) setDestId(other.id);
                          }
                        }}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          borderRadius: theme.borderRadius.lg,
                          borderWidth: selected ? 2 : 1,
                          borderColor: selected ? theme.colors.primary : theme.colors.border,
                          backgroundColor: selected
                            ? theme.colors.primary + "14"
                            : theme.colors.card,
                        }}
                      >
                        <ThemedText weight="semibold">{acc.name}</ThemedText>
                        <ThemedText variant="xs" color="mutedForeground">
                          {formatCurrency(Number(acc.balance) || 0, acc.currency)}
                        </ThemedText>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <ThemedText
                  variant="sm"
                  weight="semibold"
                  color="mutedForeground"
                  style={{ marginTop: 8 }}
                >
                  {t("transfers.dest_account", "Compte destinataire")}
                </ThemedText>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {accounts
                    .filter((a: any) => a.id !== sourceId)
                    .map((acc: any) => {
                      const selected = acc.id === destId;
                      return (
                        <TouchableOpacity
                          key={acc.id}
                          onPress={() => setDestId(acc.id)}
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: theme.borderRadius.lg,
                            borderWidth: selected ? 2 : 1,
                            borderColor: selected
                              ? theme.financialColors.transfer
                              : theme.colors.border,
                            backgroundColor: selected
                              ? theme.financialColors.transfer + "14"
                              : theme.colors.card,
                          }}
                        >
                          <ThemedText weight="semibold">{acc.name}</ThemedText>
                          <ThemedText variant="xs" color="mutedForeground">
                            {formatCurrency(Number(acc.balance) || 0, acc.currency)}
                          </ThemedText>
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>
              </Card>

              <Card style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
                <ThemedText variant="sm" weight="semibold" color="mutedForeground">
                  {t("transfers.amount", "Montant à transférer")} ({sourceAcc?.currency})
                </ThemedText>
                <TextInput
                  value={amountStr}
                  onChangeText={(txt) => setAmountStr(sanitizeAmountInput(txt))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  style={{ fontSize: 28, fontWeight: "700" }}
                />

                {isMultiCurrency && (
                  <View style={{ gap: 6, marginTop: 6 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <ThemedText variant="sm" weight="semibold">
                        {t("transfers.exchange_rate", "Taux de change")} (1 {sourceAcc?.currency} →{" "}
                        {destAcc?.currency})
                      </ThemedText>
                      {loadingRate ? <ActivityIndicator size="small" /> : null}
                    </View>
                    <TextInput
                      value={rateStr}
                      onChangeText={(txt) => {
                        setRateStr(sanitizeAmountInput(txt));
                        setRateSource("manual");
                      }}
                      keyboardType="decimal-pad"
                      placeholder={t("transfers.enter_rate", "Saisir le taux")}
                    />
                    {rateSource === "unavailable" && !parsedRate ? (
                      <ThemedText variant="xs" style={{ color: theme.colors.destructive }}>
                        {t(
                          "transfers.rate_unavailable",
                          "Taux indisponible hors ligne : saisissez un taux manuel pour continuer."
                        )}
                      </ThemedText>
                    ) : rateSource === "cache" ? (
                      <ThemedText variant="xs" style={{ color: theme.financialColors.warning }}>
                        {t("transfers.rate_cached", "Taux issu du cache hors ligne.")}
                      </ThemedText>
                    ) : null}
                  </View>
                )}

                <View style={{ gap: 6, marginTop: 8 }}>
                  <ThemedText variant="sm" weight="semibold" color="mutedForeground">
                    {t("transfers.fee_mode", "Frais de transfert")}
                  </ThemedText>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {(["none", "source", "destination"] as TransferFeeMode[]).map((m) => (
                      <TouchableOpacity
                        key={m}
                        onPress={() => setFeeMode(m)}
                        style={{
                          flex: 1,
                          paddingVertical: 8,
                          borderRadius: theme.borderRadius.md,
                          borderWidth: 1,
                          borderColor: feeMode === m ? theme.colors.primary : theme.colors.border,
                          backgroundColor:
                            feeMode === m ? theme.colors.primary + "14" : "transparent",
                          alignItems: "center",
                        }}
                      >
                        <ThemedText variant="xs" weight="semibold">
                          {m === "none"
                            ? t("transfers.fee_none", "Aucun")
                            : m === "source"
                              ? `${sourceAcc?.currency}`
                              : `${destAcc?.currency}`}
                        </ThemedText>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {feeMode !== "none" && (
                    <TextInput
                      value={feeStr}
                      onChangeText={(txt) => setFeeStr(sanitizeAmountInput(txt))}
                      keyboardType="decimal-pad"
                      placeholder={t("transfers.fee_amount", "Montant des frais")}
                    />
                  )}
                </View>

                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder={t("transfers.note_placeholder", "Note facultative")}
                />
              </Card>

              {previewResult?.ok && (
                <Card style={{ padding: theme.spacing.md, gap: 6 }}>
                  <ThemedText variant="sm" weight="bold">
                    {t("transfers.preview", "Récapitulatif")}
                  </ThemedText>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <ThemedText color="mutedForeground">
                      {t("transfers.total_debit", "Total débité")}
                    </ThemedText>
                    <ThemedText weight="bold">
                      {formatCurrency(
                        previewResult.preview.totalSourceDebit,
                        previewResult.preview.sourceCurrency
                      )}
                    </ThemedText>
                  </View>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <ThemedText color="mutedForeground">
                      {t("transfers.net_received", "Montant reçu")}
                    </ThemedText>
                    <ThemedText weight="bold" style={{ color: theme.financialColors.completed }}>
                      {formatCurrency(
                        previewResult.preview.destinationAmount,
                        previewResult.preview.destinationCurrency
                      )}
                    </ThemedText>
                  </View>
                </Card>
              )}

              <Button
                isFullWidth
                disabled={!previewResult?.ok}
                onPress={() => setStep("confirm")}
                rightIcon={
                  <Ionicons
                    name={forwardIconName()}
                    size={18}
                    color={theme.colors.primaryForeground}
                  />
                }
              >
                {t("transfers.review", "Vérifier et confirmer")}
              </Button>
            </>
          ) : (
            previewResult?.ok && (
              <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
                <ThemedText variant="xl" weight="bold">
                  {t("transfers.confirm_title", "Confirmer le transfert")}
                </ThemedText>
                <View style={{ gap: 8 }}>
                  <ThemedText color="mutedForeground">
                    {sourceAcc?.name} → {destAcc?.name}
                  </ThemedText>
                  <ThemedText variant="lg" weight="bold">
                    -
                    {formatCurrency(
                      previewResult.preview.totalSourceDebit,
                      previewResult.preview.sourceCurrency
                    )}
                  </ThemedText>
                  <ThemedText
                    variant="lg"
                    weight="bold"
                    style={{ color: theme.financialColors.completed }}
                  >
                    +
                    {formatCurrency(
                      previewResult.preview.destinationAmount,
                      previewResult.preview.destinationCurrency
                    )}
                  </ThemedText>
                  {previewResult.preview.isMultiCurrency && (
                    <ThemedText variant="xs" color="mutedForeground">
                      1 {previewResult.preview.sourceCurrency} ={" "}
                      {previewResult.preview.exchangeRate}{" "}
                      {previewResult.preview.destinationCurrency}
                    </ThemedText>
                  )}
                  {previewResult.preview.feeAmount > 0 && (
                    <ThemedText variant="xs" color="mutedForeground">
                      {t("transfers.fee_amount", "Frais")}:{" "}
                      {formatCurrency(
                        previewResult.preview.feeAmount,
                        previewResult.preview.feeCurrency || ""
                      )}
                    </ThemedText>
                  )}
                </View>
                <Button isFullWidth loading={createTransfer.isPending} onPress={handleConfirm}>
                  {t("transfers.confirm_btn", "Confirmer le transfert")}
                </Button>
              </Card>
            )
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
