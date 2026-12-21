// Shared mount/animation lifecycle hook for overlays (modal, drawer, etc.).
// Keeps the overlay mounted through the exit animation so repeated opens and
// closes never snap abruptly, and honors the OS reduce-motion setting.

import { useCallback, useEffect, useRef, useState } from "react";
import { Easing, runOnJS, useSharedValue, withTiming } from "react-native-reanimated";
import { overlayReducer, type OverlayPhase } from "@/features/ui/overlay-lifecycle";
import { useReducedMotion } from "./use-reduced-motion";

const CLOSE_FALLBACK_MARGIN_MS = 150;

export function useOverlayLifecycle(visible: boolean, duration = 260) {
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<OverlayPhase>("CLOSED");
  const progress = useSharedValue(0);
  const prevVisibleRef = useRef(false);
  const closeFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseFallback = useCallback(() => {
    if (closeFallbackRef.current) {
      clearTimeout(closeFallbackRef.current);
      closeFallbackRef.current = null;
    }
  }, []);

  const completeOpen = useCallback(() => {
    setPhase((current) => overlayReducer(current, "OPENED"));
  }, []);

  const completeClose = useCallback(() => {
    setPhase((current) => overlayReducer(current, "CLOSED"));
  }, []);

  useEffect(() => {
    if (visible === prevVisibleRef.current) return;
    prevVisibleRef.current = visible;
    const exitDuration = Math.min(duration, 220);

    if (visible) {
      clearCloseFallback();
      if (reducedMotion) {
        progress.value = 1;
        setPhase("OPEN");
        return;
      }
      setPhase((current) => overlayReducer(current, "SHOW"));
      progress.value = withTiming(1, { duration, easing: Easing.out(Easing.cubic) }, (finished) => {
        // `visible` is a captured primitive (safe in a worklet). Never read a
        // mutable ref here: mutating it on the JS thread triggers the
        // "Tried to modify key `current`..." Worklets warning.
        if (finished && visible) runOnJS(completeOpen)();
      });
      return;
    }

    if (reducedMotion) {
      progress.value = 0;
      setPhase("CLOSED");
      return;
    }
    setPhase((current) => overlayReducer(current, "HIDE"));
    progress.value = withTiming(
      0,
      { duration: exitDuration, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished && !visible) runOnJS(completeClose)();
      }
    );
    // Safety net: a dropped animation callback must never leave a transparent
    // modal mounted over the app (it would block every touch).
    clearCloseFallback();
    closeFallbackRef.current = setTimeout(() => {
      closeFallbackRef.current = null;
      setPhase("CLOSED");
    }, exitDuration + CLOSE_FALLBACK_MARGIN_MS);
  }, [visible, reducedMotion, duration, completeOpen, completeClose, clearCloseFallback]);

  // Clear a pending close fallback on unmount.
  useEffect(() => clearCloseFallback, [clearCloseFallback]);

  // If reduce-motion is toggled, snap cleanly to the final state.
  useEffect(() => {
    if (!reducedMotion) return;
    progress.value = visible ? 1 : 0;
    setPhase(visible ? "OPEN" : "CLOSED");
    if (visible) clearCloseFallback();
  }, [reducedMotion, visible, progress, clearCloseFallback]);

  return {
    phase,
    progress,
    reducedMotion,
    isMounted: phase !== "CLOSED",
  };
}
