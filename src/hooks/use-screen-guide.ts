import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/stores/app-store";
import type { ScreenGuideId } from "@/features/screen-guides/screen-guides";
import {
  hasSeenScreenGuide,
  markScreenGuideSeen,
} from "@/features/screen-guides/screen-guide.storage";

export function useScreenGuide(screenId: ScreenGuideId) {
  const userId = useAppStore((s) => s.currentUser?.id ?? null);
  const [visible, setVisible] = useState(false);
  const checkedRef = useRef(false);
  const dismissedRef = useRef(false);

  useEffect(() => {
    // Reset check when identity changes so a different local account gets its own state.
    checkedRef.current = false;
    dismissedRef.current = false;
    setVisible(false);
  }, [userId, screenId]);

  useEffect(() => {
    if (checkedRef.current || dismissedRef.current) return;
    let cancelled = false;
    checkedRef.current = true;

    void (async () => {
      try {
        const seen = await hasSeenScreenGuide(screenId, userId);
        if (!cancelled && !seen) {
          setVisible(true);
        }
      } catch {
        // Never block the screen on guide storage failures.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [screenId, userId]);

  const dismiss = useCallback(async () => {
    dismissedRef.current = true;
    setVisible(false);
    try {
      await markScreenGuideSeen(screenId, userId);
    } catch {
      // Keep UI responsive; next visit may retry if persistence failed.
    }
  }, [screenId, userId]);

  return { visible, dismiss, screenId };
}
