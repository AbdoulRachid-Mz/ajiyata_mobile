// src/app/receipt-scanner.tsx

import React, { useState, useEffect, useRef } from "react";
import { backIconName } from "@/lib/rtl";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import {
  View,
  Image,
  TouchableOpacity,
  ScrollView,
  Modal,
  ActivityIndicator,
  Alert,
} from "react-native";
import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import Card from "@/components/ui/card";
import Button from "@/components/ui/button";
import TextInput from "@/components/ui/text-input";
import { useTheme } from "@/contexts/theme-context";
import { useAppStore } from "@/stores/app-store";
import { useCreateTransaction } from "@/features/transactions/hooks";
import { CategoryPicker } from "@/features/categories/components/category-picker";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { BarcodeScanningResult, CameraView as CameraViewType } from "expo-camera";
import Toast from "react-native-toast-message";

const ExpoCameraModule: typeof import("expo-camera") | null = (() => {
  try {
    if (!requireOptionalNativeModule("ExpoCamera")) return null;
    return require("expo-camera");
  } catch {
    return null;
  }
})();

interface LiveCameraViewfinderProps {
  cameraRef: React.RefObject<CameraViewType | null>;
  torch: boolean;
  scanMode: "receipt" | "qr";
  onBarcodeScanned: (result: BarcodeScanningResult) => void;
  enableCameraLabel: string;
}

function LiveCameraViewfinder({
  cameraRef,
  torch,
  scanMode,
  onBarcodeScanned,
  enableCameraLabel,
}: LiveCameraViewfinderProps) {
  const CameraView = ExpoCameraModule!.CameraView;
  const [permission, requestPermission] = ExpoCameraModule!.useCameraPermissions();

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  if (permission?.granted) {
    return (
      <CameraView
        ref={cameraRef}
        style={{ width: "100%", height: "100%" }}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={scanMode === "qr" ? { barcodeTypes: ["qr"] } : undefined}
        onBarcodeScanned={scanMode === "qr" ? onBarcodeScanned : undefined}
      />
    );
  }

  return (
    <TouchableOpacity
      onPress={() => void requestPermission()}
      style={{ alignItems: "center", gap: 8, padding: 16 }}
    >
      <Ionicons name="camera-outline" size={44} color="#FFFFFF" />
      <ThemedText variant="xs" style={{ color: "#FFFFFF", textAlign: "center" }}>
        {enableCameraLabel}
      </ThemedText>
    </TouchableOpacity>
  );
}
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";
import { attachmentRepository } from "@/features/attachments/repositories";
import { ExtractedReceiptData, ocrService } from "@/services/ocr/ocr.service";
import { useDevice } from "@/hooks/use-device";
import { OCRProgress } from "@/services/ocr/providers/ocr-provider.interface";
import { useTranslation } from "react-i18next";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function ReceiptScanner() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { currentAccount } = useAppStore();
  const createTransaction = useCreateTransaction();
  const { deviceId } = useDevice();

  // State
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [scanMode, setScanMode] = useState<"receipt" | "qr">("receipt");
  const [torch, setTorch] = useState(false);
  const [qrScanned, setQrScanned] = useState(false);
  const [isImageFullscreen, setIsImageFullscreen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OCRProgress | null>(null);
  const cameraRef = useRef<CameraViewType | null>(null);

  // Animated laser line for scanner viewfinder
  const laserY = useSharedValue(0);
  useEffect(() => {
    laserY.value = withRepeat(
      withTiming(200, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [laserY]);

  const laserStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: laserY.value }],
  }));

  // Form State
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"expense" | "income">("expense");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [extractedData, setExtractedData] = useState<ExtractedReceiptData | null>(null);

  // Initialiser l'OCR
  useEffect(() => {
    ocrService.initialize().catch(console.error);
  }, []);

  const captureFromCameraView = async () => {
    if (!cameraRef.current) {
      await pickImage(true);
      return;
    }
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        setImageUri(photo.uri);
        await processReceipt(photo.uri);
      }
    } catch {
      await pickImage(true);
    }
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (scanMode !== "qr" || qrScanned || !result?.data) return;
    setQrScanned(true);
    const raw = String(result.data).trim();
    try {
      const parsed = JSON.parse(raw);
      if (parsed.title) setTitle(String(parsed.title));
      if (parsed.amount) setAmount(String(parsed.amount));
      if (parsed.note) setNote(String(parsed.note));
    } catch {
      setTitle(raw.slice(0, 60));
      setNote(raw);
      const amountMatch = raw.match(/(\d+(?:[.,]\d{1,2})?)/);
      if (amountMatch) setAmount(amountMatch[1].replace(",", "."));
    }
    setImageUri("qr://scanned");
    Toast.show({
      type: "success",
      text1: t("receipt_scanner.qr_detected", "QR Code détecté"),
      text2: raw.slice(0, 50),
    });
  };

  const pickImage = async (useCamera: boolean) => {
    try {
      let result;
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.8,
      };

      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== "granted") {
          Toast.show({
            type: "error",
            text1: t("common.error"),
            text2: t("receipt_scanner.camera_permission_denied"),
          });
          return;
        }
        result = await ImagePicker.launchCameraAsync(options);
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== "granted") {
          Toast.show({
            type: "error",
            text1: t("common.error"),
            text2: t("receipt_scanner.gallery_permission_denied"),
          });
          return;
        }
        result = await ImagePicker.launchImageLibraryAsync(options);
      }

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uri = result.assets[0].uri;
        setImageUri(uri);
        await processReceipt(uri);
      }
    } catch (error) {
      console.error("Error picking image:", error);
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("receipt_scanner.image_selection_error"),
      });
    }
  };

  const processReceipt = async (uri: string) => {
    setIsProcessing(true);
    setOcrProgress({ status: "loading", message: t("receipt_scanner.preparing_image") });

    try {
      const result = await ocrService.extractReceiptData(uri, (progress) => {
        setOcrProgress(progress);
      });

      if (result.confidence > 0.2) {
        setExtractedData(result);

        if (result.title) setTitle(result.title);
        if (result.amount && result.amount > 0) {
          setAmount(result.amount.toString());
        }
        if (result.date) setDate(result.date);

        if (result.category) {
          Toast.show({
            type: "success",
            text1: t("receipt_scanner.data_extracted"),
            text2: t("receipt_scanner.category_suggested", { category: result.category }),
          });
        } else {
          Toast.show({
            type: "success",
            text1: t("receipt_scanner.data_extracted"),
            text2: t("receipt_scanner.verify_information"),
          });
        }
      } else {
        Toast.show({
          type: "info",
          text1: t("receipt_scanner.no_data_extracted"),
          text2: t("receipt_scanner.manual_entry_hint"),
        });
      }
    } catch (error) {
      console.error("Error processing receipt:", error);
      Toast.show({
        type: "info",
        text1: t("receipt_scanner.analysis_error"),
        text2: t("receipt_scanner.manual_entry_hint"),
      });
    } finally {
      setIsProcessing(false);
      setOcrProgress(null);
    }
  };

  const handleCreate = async () => {
    if (!currentAccount) {
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("receipt_scanner.account_not_found"),
      });
      return;
    }

    if (!title.trim() || !amount.trim()) {
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("receipt_scanner.title_amount_required"),
      });
      return;
    }

    const numAmount = parseFloat(amount.replace(",", "."));
    if (isNaN(numAmount) || numAmount <= 0) {
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("receipt_scanner.invalid_amount"),
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const selectedDate = new Date(date);
      if (isNaN(selectedDate.getTime())) {
        throw new Error("Date invalide");
      }

      const txId = generateUUID();
      await createTransaction.mutateAsync({
        id: txId,
        accountId: currentAccount.id,
        title: title.trim(),
        amount: numAmount,
        type: type,
        categoryId: categoryId,
        note: note.trim() || null,
        date: selectedDate,
        currency: currentAccount.currency,
        createdAt: getCurrentTimestamp(),
        updatedAt: getCurrentTimestamp(),
        deviceId,
        version: 1,
        syncStatus: "pending",
        metadata: {},
        isSynced: false,
      });

      if (imageUri && imageUri !== "qr://scanned") {
        await attachmentRepository.create({
          id: generateUUID(),
          accountId: currentAccount.id,
          transactionId: txId,
          type: "image",
          localUri: imageUri,
          uploadUrl: null,
          uploadId: null,
          size: 0,
          isSynced: false,
          createdAt: getCurrentTimestamp(),
          updatedAt: getCurrentTimestamp(),
          deviceId,
          version: 1,
          syncStatus: "pending",
          metadata: { fileName: "receipt_scan.jpg" },
        });
      }

      Toast.show({
        type: "success",
        text1: t("common.success"),
        text2: t("receipt_scanner.transaction_created"),
      });
      router.back();
    } catch (error) {
      console.error("Error creating transaction:", error);
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2: t("receipt_scanner.transaction_creation_error"),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Phase 1: Scanner (Caméra auto + Mode Reçu / QR Code + Laser animé + Galerie)
  if (!imageUri) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="receipt_scanner" />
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
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name={backIconName()} size={24} color={theme.colors.foreground} />
          </TouchableOpacity>
          <ThemedText variant="lg" weight="bold">
            {scanMode === "qr"
              ? t("receipt_scanner.qr_title", "Scanner QR Code")
              : t("receipt_scanner.title")}
          </ThemedText>
          <View style={{ width: 44 }} />
        </View>

        {/* Mode Selector: Receipt OCR | QR Code */}
        <View style={{ paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md }}>
          <View
            style={{
              flexDirection: "row",
              backgroundColor: theme.colors.secondary,
              borderRadius: theme.borderRadius.full,
              padding: 4,
            }}
          >
            {(
              [
                { key: "receipt", label: t("receipt_scanner.mode_receipt", "Reçu OCR") },
                { key: "qr", label: t("receipt_scanner.mode_qr", "QR Code") },
              ] as const
            ).map((m) => {
              const active = scanMode === m.key;
              return (
                <TouchableOpacity
                  key={m.key}
                  onPress={() => setScanMode(m.key)}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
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
                    {m.label}
                  </ThemedText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View
          style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
            padding: theme.spacing.xl,
            gap: theme.spacing.lg,
          }}
        >
          {/* Live Camera Viewfinder with Animated Laser */}
          <View
            style={{
              width: 268,
              height: 268,
              borderRadius: theme.borderRadius["2xl"],
              backgroundColor: "#000000",
              borderWidth: 2,
              borderColor: theme.colors.primary,
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
              ...theme.shadows.md,
            }}
          >
            {ExpoCameraModule ? (
              <LiveCameraViewfinder
                cameraRef={cameraRef}
                torch={torch}
                scanMode={scanMode}
                onBarcodeScanned={handleBarcodeScanned}
                enableCameraLabel={t("receipt_scanner.enable_camera", "Autoriser la caméra")}
              />
            ) : (
              <TouchableOpacity
                onPress={() => void pickImage(true)}
                style={{ alignItems: "center", gap: 8, padding: 16 }}
              >
                <Ionicons name="camera-outline" size={44} color="#FFFFFF" />
                <ThemedText variant="xs" style={{ color: "#FFFFFF", textAlign: "center" }}>
                  {t(
                    "receipt_scanner.native_camera_fallback",
                    "Appuyez pour ouvrir la caméra (rebuild natif requis pour le viseur live)"
                  )}
                </ThemedText>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => setTorch((v) => !v)}
              style={{
                position: "absolute",
                top: 10,
                right: 10,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: "rgba(0,0,0,0.5)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons
                name={torch ? "flash" : "flash-off-outline"}
                size={18}
                color="#FFFFFF"
              />
            </TouchableOpacity>

            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  top: 16,
                  left: 14,
                  right: 14,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: theme.colors.primary,
                  shadowColor: theme.colors.primary,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.9,
                  shadowRadius: 8,
                  elevation: 6,
                },
                laserStyle,
              ]}
            />
          </View>

          <ThemedText
            variant="sm"
            color="mutedForeground"
            style={{ textAlign: "center", paddingHorizontal: theme.spacing.md }}
          >
            {scanMode === "qr"
              ? t("receipt_scanner.qr_hint", "Placez le QR code dans le cadre pour le scanner.")
              : t("receipt_scanner.description")}
          </ThemedText>
        </View>

        {/* Bottom Camera + Gallery Picker Bar */}
        <View
          style={{
            flexDirection: "row",
            gap: theme.spacing.sm,
            padding: theme.spacing.lg,
          }}
        >
          <Button onPress={() => void captureFromCameraView()} style={{ flex: 1 }}>
            {t("receipt_scanner.take_photo")}
          </Button>
          <Button variant="outline" onPress={() => pickImage(false)} style={{ flex: 1 }}>
            {t("receipt_scanner.choose_gallery")}
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  // Phase 2: Formulaire de complétion
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="receipt_scanner" />
      <ScrollView style={{ flex: 1 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: theme.spacing.lg,
            justifyContent: "space-between",
          }}
        >
          <TouchableOpacity onPress={() => setImageUri(null)}>
            <Ionicons name="close" size={28} color={theme.colors.foreground} />
          </TouchableOpacity>
          <ThemedText variant="lg" weight="bold">
            {t("receipt_scanner.complete_info")}
          </ThemedText>
          <View style={{ width: 28 }} />
        </View>

        <View style={{ padding: theme.spacing.md }}>
          {/* Image du reçu ou badge QR */}
          {imageUri === "qr://scanned" ? (
            <View
              style={{
                borderRadius: theme.borderRadius.lg,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.card,
                padding: theme.spacing.lg,
                marginBottom: theme.spacing.lg,
                flexDirection: "row",
                alignItems: "center",
                gap: theme.spacing.md,
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: theme.borderRadius.md,
                  backgroundColor: `${theme.colors.primary}18`,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="qr-code-outline" size={26} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText variant="base" weight="semibold" color="foreground">
                  {t("receipt_scanner.qr_detected_title", "QR Code détecté")}
                </ThemedText>
                <ThemedText variant="xs" color="mutedForeground">
                  {t("receipt_scanner.verify_information")}
                </ThemedText>
              </View>
            </View>
          ) : (
          <TouchableOpacity
            onPress={() => setIsImageFullscreen(true)}
            activeOpacity={0.8}
            style={{
              height: 200,
              width: "100%",
              borderRadius: theme.borderRadius.lg,
              overflow: "hidden",
              marginBottom: theme.spacing.lg,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.1,
              shadowRadius: 4,
              elevation: 3,
            }}
          >
            <Image
              source={{ uri: imageUri }}
              style={{ width: "100%", height: "100%" }}
              resizeMode="cover"
            />

            {isProcessing && ocrProgress && (
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: "rgba(0,0,0,0.7)",
                  justifyContent: "center",
                  alignItems: "center",
                  padding: 20,
                }}
              >
                <ActivityIndicator size="large" color="#fff" />
                <ThemedText style={{ color: "#fff", marginTop: 12, textAlign: "center" }}>
                  {ocrProgress.message || t("receipt_scanner.processing")}
                </ThemedText>
                {ocrProgress.progress !== undefined && (
                  <View
                    style={{
                      width: "80%",
                      height: 4,
                      backgroundColor: "rgba(255,255,255,0.3)",
                      borderRadius: 2,
                      marginTop: 12,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        width: `${ocrProgress.progress * 100}%`,
                        height: "100%",
                        backgroundColor: theme.colors.primary,
                        borderRadius: 2,
                      }}
                    />
                  </View>
                )}
              </View>
            )}

            <View
              style={{
                position: "absolute",
                bottom: 8,
                right: 8,
                backgroundColor: "rgba(0,0,0,0.6)",
                padding: 6,
                borderRadius: 20,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Ionicons name="expand" size={16} color="#fff" />
              <ThemedText style={{ color: "#fff", fontSize: 12, marginLeft: 4 }}>
                {t("common.expand")}
              </ThemedText>
            </View>
          </TouchableOpacity>
          )}

          {/* Données extraites */}
          {extractedData && extractedData.confidence > 0.2 && (
            <Card
              style={{
                padding: theme.spacing.md,
                marginBottom: theme.spacing.lg,
                backgroundColor:
                  extractedData.confidence > 0.7
                    ? theme.financialColors.income + "15"
                    : theme.financialColors.budget + "15",
                borderColor:
                  extractedData.confidence > 0.7
                    ? theme.financialColors.income
                    : theme.financialColors.budget,
                borderWidth: 1,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
                <Ionicons
                  name={extractedData.confidence > 0.7 ? "checkmark-circle" : "information-circle"}
                  size={20}
                  color={
                    extractedData.confidence > 0.7
                      ? theme.financialColors.income
                      : theme.financialColors.budget
                  }
                />
                <ThemedText variant="sm" weight="semibold" style={{ marginLeft: 8 }}>
                  {extractedData.confidence > 0.7
                    ? t("receipt_scanner.extracted_data")
                    : t("receipt_scanner.partial_data")}
                </ThemedText>
              </View>
              {extractedData.merchant && (
                <ThemedText variant="sm" color="mutedForeground">
                  🏪 {extractedData.merchant}
                </ThemedText>
              )}
              {extractedData.category && (
                <ThemedText variant="sm" color="mutedForeground">
                  📂 {t("receipt_scanner.category_suggested_label")}: {extractedData.category}
                </ThemedText>
              )}
              <ThemedText variant="xs" color="mutedForeground">
                {t("receipt_scanner.confidence_label")}:{" "}
                {Math.round(extractedData.confidence * 100)}%
              </ThemedText>
            </Card>
          )}

          {/* Formulaire */}
          <Card style={{ padding: theme.spacing.lg }}>
            {/* Type de transaction */}
            <View
              style={{
                flexDirection: "row",
                backgroundColor: theme.colors.muted,
                borderRadius: theme.borderRadius.md,
                padding: 4,
                marginBottom: theme.spacing.lg,
              }}
            >
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  alignItems: "center",
                  backgroundColor: type === "expense" ? theme.colors.card : "transparent",
                  borderRadius: theme.borderRadius.sm,
                  shadowColor: type === "expense" ? "#000" : "transparent",
                  shadowOpacity: 0.1,
                  shadowRadius: 2,
                  elevation: type === "expense" ? 2 : 0,
                }}
                onPress={() => setType("expense")}
              >
                <ThemedText
                  weight={type === "expense" ? "bold" : "normal"}
                  style={{
                    color:
                      type === "expense" ? theme.financialColors.expense : theme.colors.foreground,
                  }}
                >
                  {t("finance.expense")}
                </ThemedText>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  alignItems: "center",
                  backgroundColor: type === "income" ? theme.colors.card : "transparent",
                  borderRadius: theme.borderRadius.sm,
                  shadowColor: type === "income" ? "#000" : "transparent",
                  shadowOpacity: 0.1,
                  shadowRadius: 2,
                  elevation: type === "income" ? 2 : 0,
                }}
                onPress={() => setType("income")}
              >
                <ThemedText
                  weight={type === "income" ? "bold" : "normal"}
                  style={{
                    color:
                      type === "income" ? theme.financialColors.income : theme.colors.foreground,
                  }}
                >
                  {t("finance.income")}
                </ThemedText>
              </TouchableOpacity>
            </View>

            {/* Champs du formulaire */}
            <View style={{ gap: theme.spacing.md }}>
              <View>
                <ThemedText style={{ marginBottom: theme.spacing.xs, fontSize: 14 }}>
                  {t("common.title")} *
                </ThemedText>
                <TextInput
                  placeholder={t("receipt_scanner.title_placeholder")}
                  value={title}
                  onChangeText={setTitle}
                  style={{ backgroundColor: theme.colors.muted }}
                />
              </View>

              <View>
                <ThemedText style={{ marginBottom: theme.spacing.xs, fontSize: 14 }}>
                  {t("finance.amount")} *
                </ThemedText>
                <TextInput
                  placeholder={t("common.amount_placeholder")}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="numeric"
                  style={{ backgroundColor: theme.colors.muted, fontSize: 18, fontWeight: "bold" }}
                />

                {/* Quick amount selection pills */}
                {extractedData?.suggestedAmounts && extractedData.suggestedAmounts.length > 1 && (
                  <View style={{ marginTop: theme.spacing.sm }}>
                    <ThemedText
                      variant="xs"
                      color="mutedForeground"
                      style={{ marginBottom: theme.spacing.xs }}
                    >
                      Autres montants détectés :
                    </ThemedText>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {extractedData.suggestedAmounts.map((suggestedAmt, index) => {
                        const isSelected = parseFloat(amount.replace(",", ".")) === suggestedAmt;
                        return (
                          <TouchableOpacity
                            key={index}
                            onPress={() => setAmount(suggestedAmt.toString())}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              backgroundColor: isSelected
                                ? theme.colors.primary
                                : theme.colors.card,
                              borderWidth: 1,
                              borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                              borderRadius: 14,
                            }}
                          >
                            <ThemedText
                              variant="xs"
                              weight={isSelected ? "bold" : "normal"}
                              style={{ color: isSelected ? "#fff" : theme.colors.foreground }}
                            >
                              {suggestedAmt.toString()}
                            </ThemedText>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
              </View>

              <View>
                <ThemedText style={{ marginBottom: theme.spacing.xs, fontSize: 14 }}>
                  {t("finance.date")} (YYYY-MM-DD)
                </ThemedText>
                <TextInput
                  value={date}
                  onChangeText={setDate}
                  style={{ backgroundColor: theme.colors.muted }}
                  placeholder={new Date().toISOString().split("T")[0]}
                />
              </View>

              <View>
                <ThemedText style={{ marginBottom: theme.spacing.xs, fontSize: 14 }}>
                  {t("finance.category")}
                </ThemedText>
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius.md,
                    overflow: "hidden",
                  }}
                >
                  <CategoryPicker
                    accountId={currentAccount?.id || ""}
                    type={type}
                    selectedId={categoryId}
                    onSelect={(category) => setCategoryId(category.id)}
                  />
                </View>
              </View>

              <View>
                <ThemedText style={{ marginBottom: theme.spacing.xs, fontSize: 14 }}>
                  {t("finance.note")} ({t("common.optional")})
                </ThemedText>
                <TextInput
                  placeholder={t("receipt_scanner.note_placeholder")}
                  value={note}
                  onChangeText={setNote}
                  multiline
                  numberOfLines={2}
                  style={{ backgroundColor: theme.colors.muted, height: 60 }}
                />
              </View>
            </View>
          </Card>
        </View>
      </ScrollView>

      {/* Bouton de création */}
      <View
        style={{
          padding: theme.spacing.lg,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
          backgroundColor: theme.colors.card,
        }}
      >
        <Button
          isFullWidth
          onPress={handleCreate}
          disabled={isSubmitting || isProcessing}
          style={{ paddingVertical: theme.spacing.md }}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons name="checkmark-circle" size={20} color="#fff" />
              <ThemedText style={{ color: "#fff", fontWeight: "bold", marginLeft: 8 }}>
                {t("receipt_scanner.create_transaction")}
              </ThemedText>
            </View>
          )}
        </Button>
      </View>

      {/* Modal plein écran */}
      <Modal visible={isImageFullscreen} transparent={false} animationType="fade">
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          <SafeAreaView style={{ flex: 1 }}>
            <TouchableOpacity
              onPress={() => setIsImageFullscreen(false)}
              style={{
                position: "absolute",
                top: 50,
                right: 20,
                zIndex: 10,
                backgroundColor: "rgba(255,255,255,0.2)",
                borderRadius: 20,
                padding: 8,
              }}
            >
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
            <Image source={{ uri: imageUri }} style={{ flex: 1 }} resizeMode="contain" />
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
