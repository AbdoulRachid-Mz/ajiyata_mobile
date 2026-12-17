import { useCallback, useRef } from "react";
import { BackHandler, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import Toast from "react-native-toast-message";
import { shouldExitOnBackPress } from "@/lib/back-press";

/**
 * Android double-back-to-exit for root screens (Phase L): first press
 * shows a hint toast, second press within 2s exits. No-op on iOS.
 * Replaces the triplicated inline logic in the three dashboards.
 */
export function useDoubleBackToExit(message: string) {
  const lastBackPressTime = useRef(0);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;

      const onBackPress = () => {
        const currentTime = Date.now();
        if (shouldExitOnBackPress(lastBackPressTime.current, currentTime)) {
          lastBackPressTime.current = 0;
          Toast.hide();
          BackHandler.exitApp();
          return true;
        }
        lastBackPressTime.current = currentTime;
        Toast.show({
          type: "success",
          text1: message,
          position: "bottom",
          bottomOffset: 80,
        });
        return true;
      };

      const subscription = BackHandler.addEventListener("hardwareBackPress", onBackPress);
      return () => subscription.remove();
    }, [message])
  );
}
