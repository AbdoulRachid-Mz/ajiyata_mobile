/**
 * Pure back-press timing decision (Phase L): on Android, the first back
 * press on a root screen shows a hint; a second press within the window
 * exits the app.
 */
export const DOUBLE_BACK_WINDOW_MS = 2000;

export function shouldExitOnBackPress(
  lastPressTime: number,
  now: number,
  windowMs: number = DOUBLE_BACK_WINDOW_MS
): boolean {
  if (!lastPressTime) return false;
  return now - lastPressTime < windowMs;
}
