import { goBackOrHome } from "@/lib/navigation";
import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import KeyboardAvoidingView from "@/components/ui/keyboard-avoiding-view";
import SafeAreaView from "@/components/ui/safe-area-view";
import { ScreenGuide } from "@/components/ui/screen-guide";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import { useTheme } from "@/contexts/theme-context";
import { attachmentRepository } from "@/features/attachments/repositories";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { CategoryPicker } from "@/features/categories/components/category-picker";
import { useCategories } from "@/features/categories/hooks";
import { ReceiptCamera, type ScanMode } from "@/features/receipts/receipt-camera";
import { AmountHero } from "@/features/transactions/components/AmountHero";
import { DateField } from "@/components/ui/date-field";
import { useCreateTransaction } from "@/features/transactions/hooks";
import { useDevice } from "@/hooks/use-device";
import { parseAmountInput } from "@/lib/finance/amount-input";
import { roundMoney } from "@/lib/finance/money";
import { formatCurrency } from "@/lib/formatters/currency";
import { extractReceiptData, type ExtractedReceiptData } from "@/services/ocr/ocr.service";
import type { OCRStage } from "@/services/ocr/providers/ocr-provider.interface";
import { parseQrPayload } from "@/services/ocr/providers/qr-payload";
import { matchReceiptCategory } from "@/services/ocr/providers/receipt-parser";
import { useAppStore } from "@/stores/app-store";
import type { Category } from "@/types";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";

type ScanSource = { kind: "image"; uri: string } | { kind: "qr" };

/** Below this, the reading is presented as something to check. */
const RELIABLE_AMOUNT = 0.7;

export default function ReceiptScanner() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<ScanMode>("receipt");
  const [source, setSource] = useState<ScanSource | null>(null);
  const [stage, setStage] = useState<OCRStage | null>(null);
  const [receipt, setReceipt] = useState<ExtractedReceiptData | null>(null);
  const [initial, setInitial] = useState<ReceiptFormValues>(EMPTY_FORM);
  const { theme } = useTheme();
  /** Identifies the current scan, so a cancelled one cannot fill the next form. */
  const scanId = useRef(0);

  const showError = (message: string) =>
    Toast.show({ type: "error", text1: t("common.error"), text2: message });

  const reset = () => {
    scanId.current++;
    setSource(null);
    setStage(null);
    setReceipt(null);
    setInitial(EMPTY_FORM);
  };

  const readImage = async (uri: string) => {
    const id = ++scanId.current;
    setSource({ kind: "image", uri });
    setStage("preparing");
    try {
      const result = await extractReceiptData(uri, (next) => {
        if (scanId.current === id) setStage(next);
      });
      if (scanId.current !== id) return;
      if (!result || (!result.amount && !result.merchant && !result.date)) {
        Toast.show({
          type: "info",
          text1: t("receipt_scanner.no_data_extracted"),
          text2: t("receipt_scanner.manual_entry_hint"),
        });
        return;
      }
      setReceipt(result);
      setInitial({
        title: result.title,
        amount: result.amount ? String(result.amount) : "",
        currency: result.currency,
        date: result.date ? new Date(`${result.date}T12:00:00`) : new Date(),
        note: "",
        categoryKey: result.categoryKey,
      });
    } catch (error) {
      if (scanId.current !== id) return;
      console.warn("Receipt reading failed:", error);
      Toast.show({
        type: "info",
        text1: t("receipt_scanner.analysis_error"),
        text2: t("receipt_scanner.manual_entry_hint"),
      });
    } finally {
      if (scanId.current === id) setStage(null);
    }
  };

  const pickImage = async (from: "camera" | "gallery") => {
    try {
      if (from === "camera") {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) return showError(t("receipt_scanner.camera_permission_denied"));
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.9 };
      const result =
        from === "camera"
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const uri = result.canceled ? null : result.assets?.[0]?.uri;
      if (uri) await readImage(uri);
    } catch (error) {
      console.warn("Image selection failed:", error);
      showError(t("receipt_scanner.image_selection_error"));
    }
  };

  const readQrCode = (data: string) => {
    if (source) return;
    const payload = parseQrPayload(data);
    scanId.current++;
    setInitial({
      ...EMPTY_FORM,
      title: payload.title ?? "",
      amount: payload.amount ? String(payload.amount) : "",
      currency: payload.currency ?? "",
      note: payload.note ?? "",
      date: new Date(),
    });
    setSource({ kind: "qr" });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="receipt_scanner" />
      {source ? (
        <>
          <ScreenHeader
            title={t("receipt_scanner.complete_info")}
            backIcon="close"
            backAccessibilityLabel={t("receipt_scanner.scan_again")}
            onBack={reset}
          />
          <ReceiptForm
            // A finished reading fills a fresh form.
            key={`${scanId.current}:${receipt ? "read" : "empty"}`}
            source={source}
            stage={stage}
            receipt={receipt}
            initial={initial}
          />
        </>
      ) : (
        <>
          <ScreenHeader
            title={t(mode === "qr" ? "receipt_scanner.qr_title" : "receipt_scanner.title")}
          />
          <View style={{ flex: 1, padding: theme.spacing.md, gap: theme.spacing.md }}>
            <SegmentedControl
              options={[
                { value: "receipt", label: t("receipt_scanner.mode_receipt") },
                { value: "qr", label: t("receipt_scanner.mode_qr") },
              ]}
              value={mode}
              onChange={setMode}
            />
            <ReceiptCamera
              mode={mode}
              onPhoto={(uri) => void readImage(uri)}
              onQrCode={readQrCode}
              onPickFromGallery={() => void pickImage("gallery")}
              onSystemCamera={() => void pickImage("camera")}
            />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

interface ReceiptFormValues {
  title: string;
  amount: string;
  currency: string;
  date: Date;
  note: string;
  categoryKey: string;
}

const EMPTY_FORM: ReceiptFormValues = {
  title: "",
  amount: "",
  currency: "",
  date: new Date(),
  note: "",
  categoryKey: "",
};

function ReceiptForm({
  source,
  stage,
  receipt,
  initial,
}: {
  source: ScanSource;
  stage: OCRStage | null;
  receipt: ExtractedReceiptData | null;
  initial: ReceiptFormValues;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { deviceId } = useDevice();
  const currentAccount = useAppStore((s) => s.currentAccount);
  const createTransaction = useCreateTransaction();
  const { data: categories } = useCategories(currentAccount?.id ?? "");
  const currency = currentAccount?.currency ?? "XOF";

  const [type, setType] = useState<"expense" | "income">("expense");
  const [title, setTitle] = useState(initial.title);
  const [amount, setAmount] = useState(initial.amount);
  const [date, setDate] = useState(initial.date);
  const [note, setNote] = useState(initial.note);
  const [pickedCategory, setPickedCategory] = useState<Category | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);

  const suggestedCategory = useMemo(
    () =>
      matchReceiptCategory(
        ((categories ?? []) as Category[]).filter((c) => c.type === "expense"),
        initial.categoryKey
      ),
    [categories, initial.categoryKey]
  );
  const category =
    pickedCategory?.type === type ? pickedCategory : type === "expense" ? suggestedCategory : null;

  const value = parseAmountInput(amount);
  const amountError = !value || value <= 0 ? t("receipt_scanner.invalid_amount") : undefined;
  const otherAmounts = (receipt?.suggestedAmounts ?? []).filter((a) => a !== value);
  const currencyMismatch = !!initial.currency && initial.currency !== currency;

  const save = async () => {
    setShowErrors(true);
    if (saving || amountError || !value) return;
    if (!currentAccount) {
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("receipt_scanner.account_not_found"),
      });
      return;
    }
    setSaving(true);
    const now = getCurrentTimestamp();
    const base = {
      accountId: currentAccount.id,
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: "pending" as const,
      isSynced: false,
    };
    try {
      const transactionId = generateUUID();
      await createTransaction.mutateAsync({
        ...base,
        id: transactionId,
        title:
          title.trim() ||
          (category ? resolveCategoryLabel(category as any, (k) => t(k)) : t(`finance.${type}`)),
        amount: roundMoney(value, currency),
        type,
        categoryId: category?.id ?? null,
        note: note.trim() || null,
        date,
        currency,
        metadata: {},
      });
      if (source.kind === "image") {
        // The transaction exists at this point: a failing image must not
        // report an error, or the user would record it twice.
        await attachmentRepository
          .create({
            ...base,
            id: generateUUID(),
            transactionId,
            type: "image",
            localUri: source.uri,
            uploadUrl: null,
            uploadId: null,
            size: 0,
            metadata: { fileName: "receipt_scan.jpg" },
          })
          .catch((error) => {
            console.warn("Receipt image not saved:", error);
            Toast.show({ type: "info", text1: t("receipt_scanner.image_not_saved") });
          });
      }
      Toast.show({
        type: "success",
        text1: t("common.success"),
        text2: t("receipt_scanner.transaction_created"),
      });
      goBackOrHome();
    } catch (error) {
      console.error("Error creating transaction:", error);
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("receipt_scanner.transaction_creation_error"),
      });
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: theme.spacing.md, gap: theme.spacing.md }}
        keyboardShouldPersistTaps="handled"
      >
        <SourcePreview source={source} stage={stage} />

        {receipt ? <ReadingNotice receipt={receipt} /> : null}
        {currencyMismatch ? (
          <Notice
            icon="swap-horizontal-outline"
            color={theme.financialColors.budget}
            text={t("receipt_scanner.currency_mismatch", {
              receiptCurrency: initial.currency,
              accountCurrency: currency,
            })}
          />
        ) : null}

        <SegmentedControl
          options={[
            { value: "expense", label: t("finance.expense") },
            { value: "income", label: t("finance.income") },
          ]}
          value={type}
          onChange={setType}
        />

        <View>
          <AmountHero
            value={amount}
            onChangeText={setAmount}
            type={type}
            currency={currency}
            errorMessage={showErrors ? amountError : undefined}
          />
          {otherAmounts.length > 0 ? (
            <View style={{ gap: theme.spacing.sm, marginTop: -theme.spacing.sm }}>
              <ThemedText variant="xs" color="mutedForeground">
                {t("receipt_scanner.other_amounts")}
              </ThemedText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm }}>
                {otherAmounts.map((other) => (
                  <Pressable
                    key={other}
                    onPress={() => setAmount(String(other))}
                    accessibilityRole="button"
                    hitSlop={4}
                    style={({ pressed }) => ({
                      minHeight: 36,
                      justifyContent: "center",
                      paddingHorizontal: 14,
                      borderRadius: theme.borderRadius.full,
                      borderWidth: theme.borders.thin,
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.card,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <ThemedText variant="sm" weight="medium">
                      {formatCurrency(other, currency)}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </View>

        <Card style={{ padding: theme.spacing.md, gap: theme.spacing.md }}>
          <TextInput
            label={t("common.title")}
            placeholder={t("receipt_scanner.title_placeholder")}
            value={title}
            onChangeText={setTitle}
          />
          <View style={{ gap: theme.spacing.xs }}>
            <ThemedText variant="sm" weight="medium">
              {t("finance.category")}
            </ThemedText>
            <CategoryPicker
              accountId={currentAccount?.id ?? ""}
              type={type}
              selectedId={category?.id}
              onSelect={(next) => setPickedCategory(next as Category)}
            />
          </View>
          <DateField label={t("finance.date")} value={date} onChange={setDate} />
          <TextInput
            label={`${t("finance.note")} (${t("common.optional")})`}
            placeholder={t("receipt_scanner.note_placeholder")}
            value={note}
            onChangeText={setNote}
            multiline
          />
        </Card>
      </ScrollView>

      <View
        style={{
          padding: theme.spacing.md,
          borderTopWidth: theme.borders.thin,
          borderTopColor: theme.colors.border,
          backgroundColor: theme.colors.card,
        }}
      >
        <Button
          isFullWidth
          size="lg"
          onPress={() => void save()}
          loading={saving}
          disabled={!!stage}
        >
          {t("receipt_scanner.create_transaction")}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}

function SourcePreview({ source, stage }: { source: ScanSource; stage: OCRStage | null }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [fullscreen, setFullscreen] = useState(false);

  if (source.kind === "qr") {
    return (
      <Notice
        icon="qr-code-outline"
        color={theme.colors.primary}
        title={t("receipt_scanner.qr_detected_title")}
        text={t("receipt_scanner.verify_information")}
      />
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setFullscreen(true)}
        disabled={!!stage}
        accessibilityRole="imagebutton"
        accessibilityLabel={t("receipt_scanner.receipt_image")}
        accessibilityHint={t("common.expand")}
        style={{
          height: 180,
          borderRadius: theme.borderRadius.xl,
          overflow: "hidden",
          backgroundColor: theme.colors.muted,
        }}
      >
        <Image source={{ uri: source.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
        {stage ? (
          <View style={styles.overlay} accessibilityLiveRegion="polite">
            <ActivityIndicator size="large" color={ON_IMAGE} />
            <ThemedText weight="medium" style={{ color: ON_IMAGE }}>
              {t(
                stage === "preparing"
                  ? "receipt_scanner.preparing_image"
                  : "receipt_scanner.processing"
              )}
            </ThemedText>
          </View>
        ) : (
          <View style={styles.expand}>
            <Ionicons name="expand" size={16} color={ON_IMAGE} accessible={false} />
          </View>
        )}
      </Pressable>
      <Modal
        visible={fullscreen}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setFullscreen(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "#000000" }}>
          <IconButton
            icon="close"
            label={t("common.close")}
            onPress={() => setFullscreen(false)}
            color={ON_IMAGE}
            style={{ alignSelf: "flex-end", margin: theme.spacing.sm }}
          />
          <Image source={{ uri: source.uri }} style={{ flex: 1 }} contentFit="contain" />
        </SafeAreaView>
      </Modal>
    </>
  );
}

function ReadingNotice({ receipt }: { receipt: ExtractedReceiptData }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const reliable = receipt.fieldConfidences.amount >= RELIABLE_AMOUNT;
  return (
    <Notice
      icon={reliable ? "checkmark-circle-outline" : "alert-circle-outline"}
      color={reliable ? theme.financialColors.income : theme.financialColors.budget}
      title={t(reliable ? "receipt_scanner.extracted_data" : "receipt_scanner.partial_data")}
      text={t("receipt_scanner.verify_information")}
    />
  );
}

function Notice({
  icon,
  color,
  title,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  title?: string;
  text: string;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing.sm + 4,
        padding: theme.spacing.md,
        borderRadius: theme.borderRadius.lg,
        backgroundColor: `${color}14`,
      }}
    >
      <Ionicons name={icon} size={24} color={color} accessible={false} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? (
          <ThemedText variant="sm" weight="semibold">
            {title}
          </ThemedText>
        ) : null}
        <ThemedText variant="xs" color="mutedForeground">
          {text}
        </ThemedText>
      </View>
    </View>
  );
}

const ON_IMAGE = "#FFFFFF";

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  expand: {
    position: "absolute",
    right: 10,
    bottom: 10,
    padding: 8,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
});
