import React from "react";
import type { ScreenGuideId } from "@/features/screen-guides/screen-guides";
import { useScreenGuide } from "@/hooks/use-screen-guide";
import { ScreenGuideModal } from "./screen-guide-modal";

export function ScreenGuide({ screenId }: { screenId: ScreenGuideId }) {
  const { visible, dismiss } = useScreenGuide(screenId);
  return <ScreenGuideModal screenId={screenId} visible={visible} onDismiss={dismiss} />;
}
