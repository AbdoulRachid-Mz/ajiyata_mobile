// Swipeable account card pure helpers (testable without gesture runtime).

export const SWIPE_ACTION_WIDTH = 228;
export const SWIPE_OPEN_THRESHOLD = 54;
export const SWIPE_VELOCITY_THRESHOLD = 450;

export interface SwipeReleaseInput {
  translationX: number;
  velocityX: number;
  isRTL: boolean;
}

/**
 * Swipe right-to-left to open (like Swipeable renderRightActions on the
 * finance cards): in LTR the card follows a leftward drag and the actions
 * tray sits on the right; RTL mirrors both sides.
 */
export function resolveAccountSwipeOpen(input: SwipeReleaseInput): boolean {
  const towardActions = input.isRTL ? input.translationX : -input.translationX;
  const velocityTowardActions = input.isRTL ? input.velocityX : -input.velocityX;
  return towardActions > SWIPE_OPEN_THRESHOLD || velocityTowardActions > SWIPE_VELOCITY_THRESHOLD;
}

/** Clamp translation in the allowed direction (never reveal beyond width). */
export function clampAccountSwipeTranslation(translationX: number, isRTL: boolean): number {
  const toward = isRTL ? translationX : -translationX;
  const clamped = Math.min(SWIPE_ACTION_WIDTH, Math.max(0, toward));
  const result = isRTL ? clamped : -clamped;
  return result === 0 ? 0 : result;
}

/** Tracks one open card at a time through a tiny module store. */
type Listener = (openId: string | null) => void;
let openCardId: string | null = null;
const listeners = new Set<Listener>();

export function getOpenAccountCardId(): string | null {
  return openCardId;
}

export function setOpenAccountCardId(id: string | null): void {
  if (openCardId === id) return;
  openCardId = id;
  for (const listener of listeners) listener(openCardId);
}

export function subscribeOpenAccountCard(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function __resetOpenAccountCardForTests(): void {
  openCardId = null;
  listeners.clear();
}
