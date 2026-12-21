import React, { useMemo, useState } from "react";
import { Alert, Modal, Platform, ScrollView, TouchableOpacity, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";

import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useCreateTransaction } from "@/features/transactions/hooks";
import { useCategories } from "@/features/categories/hooks";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { CategoryPickerModal } from "@/features/categories/components/CategoryPickerModal";
import { AttachmentPicker } from "@/features/attachments/components/AttachmentPicker";
import { attachmentRepository } from "@/features/attachments/repositories";
import { NumericKeypad, evaluateKeypadExpression } from "@/components/finance/NumericKeypad";
import { useDevice } from "@/hooks/use-device";
import { roundMoney } from "@/lib/finance/money";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";
import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import TextInput from "@/components/ui/text-input";
import Button from "@/components/ui/button";
import type { Attachment, Category } from "@/types";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function TransactionCreate() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { type: initialType } = useLocalSearchParams<{
    type?: "income" | "expense" | "transfer";
  }>();
  const { currentUser, currentAccount } = useAppStore();
  const createTransaction = useCreateTransaction();
  const { deviceId } = useDevice();

  const { data: categories = [] } = useCategories(currentAccount?.id || "");

  const [txType, setTxType] = useState<"expense" | "income">(
    initialType === "income" ? "income" : "expense"
  );
  const [expression, setExpression] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [date, setDate] = useState<Date>(() => new Date());
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);

  const filteredCategories = useMemo(
    () => (categories as Category[]).filter((c) => c.type === txType && c.isActive !== false),
    [categories, txType]
  );

  const activeCategory = useMemo(() => {
    if (selectedCategory && selectedCategory.type === txType) return selectedCategory;
    return filteredCategories[0] ?? null;
  }, [selectedCategory, filteredCategories, txType]);

  const evaluatedAmount = useMemo(() => {
    const val = evaluateKeypadExpression(expression);
    if (val == null || val <= 0) return null;
    return roundMoney(val, currentAccount?.currency);
  }, [expression, currentAccount?.currency]);

  const hasOperator = /[+\-×÷]/.test(expression);

  const isToday = useMemo(() => {
    const now = new Date();
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }, [date]);

  const categoryLabel = activeCategory
    ? resolveCategoryLabel(activeCategory, (k) => t(k) as string)
    : t("finance.category");

  const handleAttachmentAdded = async (attachment: Attachment) => {
    setAttachments((prev) => [...prev, attachment]);
  };

  const handleAttachmentRemoved = async (attachmentId: string) => {
    await attachmentRepository.delete(attachmentId);
    setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
  };

  const handleSave = async () => {
    if (createTransaction.isPending) return;
    if (!currentAccount) {
      Alert.alert(t("common.error"), t("errors.account_missing"));
      return;
    }
    if (!evaluatedAmount || evaluatedAmount <= 0) {
      Toast.show({ type: "error", text1: t("common.error"), text2: t("transactions.amount") });
      return;
    }

    const finalTitle = title.trim() || categoryLabel || t(`transactions.${txType}`);

    try {
      const created = await createTransaction.mutateAsync({
        id: generateUUID(),
        accountId: currentAccount.id,
        title: finalTitle,
        amount: evaluatedAmount,
        type: txType,
        categoryId: activeCategory?.id || null,
        note: note.trim() || null,
        date,
        currency: currentAccount.currency,
        createdAt: getCurrentTimestamp(),
        updatedAt: getCurrentTimestamp(),
        deviceId,
        version: 1,
        syncStatus: "pending",
        metadata: {},
        isSynced: false,
      });

      for (const attachment of attachments) {
        try {
          await attachmentRepository.create({
            ...attachment,
            transactionId: created.id,
            accountId: currentAccount.id,
            deviceId,
            syncStatus: "pending",
          } as any);
        } catch (attachmentError) {
          console.warn("Failed to persist transaction attachment:", attachmentError);
        }
      }

      Toast.show({ type: "success", text1: t("transactions.create_success") });
      router.back();
    } catch (error) {
      console.error("Failed to create transaction:", error);
      Alert.alert(t("common.error"), t("errors.create_failed"));
    }
  };

  const detailsCount = (title.trim() ? 1 : 0) + (note.trim() ? 1 : 0) + attachments.length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="transaction_create" />
      {/* Fixed Header */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
        }}
      >
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => router.back()}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="close" size={24} color={theme.colors.foreground} />
        </TouchableOpacity>
        <ThemedText variant="lg" weight="bold">
          {t("transactions.create")}
        </ThemedText>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => router.push("/receipt-scanner")}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="scan-outline" size={22} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Segmented Type Pill */}
      <View style={{ paddingHorizontal: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
        <View
          style={{
            flexDirection: "row",
            backgroundColor: theme.colors.secondary,
            borderRadius: theme.borderRadius.full,
            padding: 4,
          }}
        >
          {(["expense", "income", "transfer"] as const).map((tab) => {
            const active = tab === txType;
            return (
              <TouchableOpacity
                key={tab}
                activeOpacity={0.8}
                onPress={() => {
                  if (tab === "transfer") {
                    router.replace("/transfer-create" as any);
                    return;
                  }
                  setTxType(tab);
                  setSelectedCategory(null);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: theme.borderRadius.full,
                  backgroundColor: active ? theme.colors.primary : "transparent",
                  alignItems: "center",
                }}
              >
                <ThemedText
                  variant="sm"
                  weight="semibold"
                  style={{
                    color: active ? theme.colors.primaryForeground : theme.colors.mutedForeground,
                  }}
                >
                  {tab === "expense"
                    ? t("transactions.expense")
                    : tab === "income"
                      ? t("transactions.income")
                      : t("transfers.short", "Virement")}
                </ThemedText>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Hero Amount + Category Pill */}
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <ThemedText
          variant="xs"
          weight="semibold"
          color="mutedForeground"
          style={{ letterSpacing: 1.5, textTransform: "uppercase" }}
        >
          {t("transactions.amount")}
        </ThemedText>

        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <ThemedText variant="xl" weight="bold" color="mutedForeground">
            {currentAccount?.currency || "XOF"}
          </ThemedText>
          <ThemedText
            style={{
              fontSize: 44,
              lineHeight: 52,
              fontWeight: "800",
              color: theme.colors.foreground,
            }}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {expression || "0"}
          </ThemedText>
        </View>

        {hasOperator && evaluatedAmount != null ? (
          <ThemedText variant="sm" weight="semibold" style={{ color: theme.colors.primary }}>
            = {evaluatedAmount} {currentAccount?.currency || ""}
          </ThemedText>
        ) : null}

        {/* Category Dialog Trigger Pill */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setCategoryModalOpen(true)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: theme.borderRadius.full,
            backgroundColor: (activeCategory?.color || theme.colors.primary) + "1A",
            borderWidth: 1,
            borderColor: (activeCategory?.color || theme.colors.primary) + "33",
          }}
        >
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: theme.colors.card,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={(activeCategory?.icon as any) || "pricetag-outline"}
              size={16}
              color={activeCategory?.color || theme.colors.primary}
            />
          </View>
          <ThemedText
            variant="sm"
            weight="bold"
            style={{ color: activeCategory?.color || theme.colors.primary }}
          >
            {categoryLabel}
          </ThemedText>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={activeCategory?.color || theme.colors.primary}
          />
        </TouchableOpacity>
      </View>

      {/* Bottom Action Pills + Numeric Keypad + Submit */}
      <View
        style={{ paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.md, gap: 10 }}
      >
        <View style={{ flexDirection: "row", gap: 8 }}>
          {/* Account badge */}
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingHorizontal: 10,
              height: 40,
              borderRadius: theme.borderRadius.lg,
              backgroundColor: theme.colors.card,
              borderWidth: theme.borders.thin,
              borderColor: theme.colors.border,
            }}
          >
            <Ionicons name="wallet-outline" size={15} color={theme.colors.mutedForeground} />
            <ThemedText variant="xs" weight="semibold" numberOfLines={1}>
              {currentAccount?.name || "Compte"}
            </ThemedText>
          </View>

          {/* Date Dialog Button (defaults to today) */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setDatePickerOpen(true)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingHorizontal: 10,
              height: 40,
              borderRadius: theme.borderRadius.lg,
              backgroundColor: theme.colors.card,
              borderWidth: theme.borders.thin,
              borderColor: theme.colors.border,
            }}
          >
            <Ionicons name="calendar-outline" size={15} color={theme.colors.primary} />
            <ThemedText variant="xs" weight="semibold" numberOfLines={1}>
              {isToday ? t("common.today", "Aujourd'hui") : date.toLocaleDateString()}
            </ThemedText>
          </TouchableOpacity>

          {/* Note & Title & Attachments Dialog Button */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setDetailsModalOpen(true)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingHorizontal: 10,
              height: 40,
              borderRadius: theme.borderRadius.lg,
              backgroundColor: detailsCount > 0 ? theme.colors.primary + "14" : theme.colors.card,
              borderWidth: theme.borders.thin,
              borderColor: detailsCount > 0 ? theme.colors.primary : theme.colors.border,
            }}
          >
            <Ionicons name="document-text-outline" size={15} color={theme.colors.foreground} />
            <ThemedText variant="xs" weight="semibold" numberOfLines={1}>
              {detailsCount > 0
                ? `${t("transactions.note", "Note")} (${detailsCount})`
                : t("transactions.note", "Note & plus")}
            </ThemedText>
          </TouchableOpacity>
        </View>

        <NumericKeypad expression={expression} onChangeExpression={setExpression} />

        <Button
          isFullWidth
          size="lg"
          disabled={!evaluatedAmount || evaluatedAmount <= 0}
          loading={createTransaction.isPending}
          onPress={handleSave}
        >
          {txType === "expense"
            ? t("transactions.save_expense", "Enregistrer la dépense")
            : t("transactions.save_income", "Enregistrer le revenu")}
        </Button>
      </View>

      {/* Date Picker Dialog */}
      {datePickerOpen ? (
        <DateTimePicker
          value={date}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_event, selected) => {
            setDatePickerOpen(false);
            if (selected) setDate(selected);
          }}
        />
      ) : null}

      {/* Categories Dialog */}
      <CategoryPickerModal
        visible={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        categories={filteredCategories}
        selectedId={activeCategory?.id}
        onSelect={(cat) => setSelectedCategory(cat)}
      />

      {/* Note, Title & Attachments Modal */}
      <Modal
        visible={detailsModalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setDetailsModalOpen(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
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
              onPress={() => setDetailsModalOpen(false)}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={24} color={theme.colors.foreground} />
            </TouchableOpacity>
            <ThemedText variant="lg" weight="bold">
              {t("transactions.details", "Détails")}
            </ThemedText>
            <TouchableOpacity
              onPress={() => setDetailsModalOpen(false)}
              style={{ paddingHorizontal: 12, height: 44, justifyContent: "center" }}
            >
              <ThemedText weight="bold" style={{ color: theme.colors.primary }}>
                {t("common.done", "OK")}
              </ThemedText>
            </TouchableOpacity>
          </View>
          <ScrollView
            contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
            keyboardShouldPersistTaps="handled"
          >
            <ThemedText variant="sm" weight="semibold">
              {t("transactions.title_label", "Titre")}
            </ThemedText>
            <TextInput value={title} onChangeText={setTitle} placeholder={categoryLabel} />
            <ThemedText variant="sm" weight="semibold">
              {t("transactions.note", "Note")}
            </ThemedText>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t("transactions.note_placeholder", "Note facultative")}
              multiline
              numberOfLines={3}
              style={{ minHeight: 88, textAlignVertical: "top" }}
            />
            <ThemedText variant="sm" weight="semibold">
              {t("attachments.title", "Pièces jointes")}
            </ThemedText>
            <AttachmentPicker
              existingAttachments={attachments}
              onAttachmentAdded={handleAttachmentAdded}
              onAttachmentRemoved={handleAttachmentRemoved}
              maxAttachments={5}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
