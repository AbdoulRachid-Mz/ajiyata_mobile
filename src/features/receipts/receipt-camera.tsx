import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { CameraView as CameraViewType } from "expo-camera";
import { useTranslation } from "react-i18next";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Button from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import ThemedText from "@/components/ui/text";
import { useTheme } from "@/contexts/theme-context";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

const cameraModule: typeof import("expo-camera") | null = (() => {
  try {
    return requireOptionalNativeModule("ExpoCamera") ? require("expo-camera") : null;
  } catch {
    return null;
  }
})();

/** Drawn over the live picture, whatever the app theme. */
const ON_CAMERA = "#FFFFFF";
const CAMERA_SCRIM = "rgba(0,0,0,0.55)";

export type ScanMode = "receipt" | "qr";

interface ReceiptCameraProps {
  mode: ScanMode;
  onPhoto: (uri: string) => void;
  onQrCode: (data: string) => void;
  onPickFromGallery: () => void;
  /** Opens the phone's own camera app. */
  onSystemCamera: () => void;
}

export function ReceiptCamera(props: ReceiptCameraProps) {
  return cameraModule ? <LiveCamera {...props} /> : <CameraFallback {...props} />;
}

function CameraFallback({ onPickFromGallery, onSystemCamera }: ReceiptCameraProps) {
  const { t } = useTranslation();
  return (
    <CameraMessage
      text={t("receipt_scanner.description")}
      action={t("receipt_scanner.take_photo")}
      onAction={onSystemCamera}
      onPickFromGallery={onPickFromGallery}
    />
  );
}

function LiveCamera(props: ReceiptCameraProps) {
  const { mode, onPhoto, onQrCode, onPickFromGallery, onSystemCamera } = props;
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [permission, requestPermission] = cameraModule!.useCameraPermissions();
  const cameraRef = useRef<CameraViewType | null>(null);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current || !permission || permission.granted || !permission.canAskAgain) return;
    asked.current = true;
    void requestPermission();
  }, [permission, requestPermission]);

  if (!permission) return <View style={{ flex: 1 }} />;
  if (!permission.granted) {
    return (
      <CameraMessage
        text={t("receipt_scanner.camera_permission_denied")}
        action={permission.canAskAgain ? t("receipt_scanner.enable_camera") : undefined}
        onAction={() => void requestPermission()}
        onPickFromGallery={onPickFromGallery}
      />
    );
  }

  const capture = async () => {
    if (capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.9 });
      if (photo?.uri) onPhoto(photo.uri);
      else onSystemCamera();
    } catch {
      onSystemCamera();
    } finally {
      setCapturing(false);
    }
  };

  const CameraView = cameraModule!.CameraView;
  return (
    <View style={{ flex: 1, gap: theme.spacing.md }}>
      <View
        style={{
          flex: 1,
          borderRadius: theme.borderRadius["2xl"],
          overflow: "hidden",
          backgroundColor: "#000000",
        }}
      >
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          onCameraReady={() => setReady(true)}
          barcodeScannerSettings={mode === "qr" ? { barcodeTypes: ["qr"] } : undefined}
          onBarcodeScanned={mode === "qr" ? ({ data }) => data && onQrCode(data) : undefined}
        />
        <Viewfinder square={mode === "qr"} />
        <View style={styles.hint}>
          <ThemedText variant="sm" style={{ color: ON_CAMERA, textAlign: "center" }}>
            {t(mode === "qr" ? "receipt_scanner.qr_hint" : "receipt_scanner.frame_hint")}
          </ThemedText>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-around" }}>
        <IconButton
          icon="images-outline"
          label={t("receipt_scanner.choose_gallery")}
          onPress={onPickFromGallery}
          backgroundColor={theme.colors.secondary}
        />
        {mode === "receipt" ? (
          <Pressable
            onPress={() => void capture()}
            disabled={!ready || capturing}
            accessibilityRole="button"
            accessibilityLabel={t("receipt_scanner.take_photo")}
            accessibilityState={{ disabled: !ready || capturing, busy: capturing }}
            style={({ pressed }) => ({
              width: 76,
              height: 76,
              borderRadius: 38,
              borderWidth: 4,
              borderColor: theme.colors.primary,
              padding: 5,
              opacity: !ready || capturing ? 0.4 : pressed ? 0.7 : 1,
            })}
          >
            <View style={{ flex: 1, borderRadius: 34, backgroundColor: theme.colors.primary }} />
          </Pressable>
        ) : (
          <View style={{ width: 76, height: 76 }} />
        )}
        <IconButton
          icon={torch ? "flash" : "flash-off-outline"}
          label={t("receipt_scanner.torch")}
          selected={torch}
          onPress={() => setTorch((on) => !on)}
          color={torch ? theme.colors.primaryForeground : undefined}
          backgroundColor={torch ? theme.colors.primary : theme.colors.secondary}
        />
      </View>
    </View>
  );
}

function Viewfinder({ square }: { square: boolean }) {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const [height, setHeight] = useState(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = reducedMotion
      ? 0.5
      : withRepeat(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [progress, reducedMotion]);

  const lineStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: progress.value * height }],
  }));

  return (
    <View pointerEvents="none" style={styles.viewfinder}>
      <View
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        style={square ? styles.squareFrame : styles.receiptFrame}
      >
        {CORNERS.map((corner, index) => (
          <View key={index} style={[styles.corner, corner]} />
        ))}
        <Animated.View
          style={[styles.line, { backgroundColor: theme.colors.primary }, lineStyle]}
        />
      </View>
    </View>
  );
}

function CameraMessage({
  text,
  action,
  onAction,
  onPickFromGallery,
}: {
  text: string;
  action?: string;
  onAction: () => void;
  onPickFromGallery: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: theme.spacing.md,
        padding: theme.spacing.lg,
        borderRadius: theme.borderRadius["2xl"],
        borderWidth: theme.borders.thin,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.card,
      }}
    >
      <View
        style={{
          width: 88,
          height: 88,
          borderRadius: 44,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors.accent,
        }}
      >
        <Ionicons
          name="receipt-outline"
          size={40}
          color={theme.colors.accentForeground}
          accessible={false}
        />
      </View>
      <ThemedText color="mutedForeground" style={{ textAlign: "center", maxWidth: 320 }}>
        {text}
      </ThemedText>
      <View style={{ width: "100%", maxWidth: 360, gap: theme.spacing.sm }}>
        {action ? (
          <Button isFullWidth size="lg" onPress={onAction}>
            {action}
          </Button>
        ) : null}
        <Button isFullWidth size="lg" variant="outline" onPress={onPickFromGallery}>
          {t("receipt_scanner.choose_gallery")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: CAMERA_SCRIM,
  },
  viewfinder: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 24,
    paddingBottom: 72,
  },
  receiptFrame: { width: "78%", height: "100%" },
  squareFrame: { width: "68%", aspectRatio: 1 },
  corner: { position: "absolute", width: 30, height: 30, borderColor: ON_CAMERA },
  line: { position: "absolute", top: 0, left: 10, right: 10, height: 2, borderRadius: 1 },
});

const CORNERS = [
  { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 14 },
  { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 14 },
  { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 14 },
  { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 14 },
];
