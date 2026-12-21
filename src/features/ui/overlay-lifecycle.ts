// Shared overlay animation lifecycle: CLOSED -> OPENING -> OPEN -> CLOSING -> CLOSED.
// Pure reducer is unit-testable; the hook drives Reanimated timing and keeps
// overlays mounted until the exit animation finishes (no abrupt unmount).

export type OverlayPhase = "CLOSED" | "OPENING" | "OPEN" | "CLOSING";

export type OverlayEvent = "SHOW" | "OPENED" | "HIDE" | "CLOSED" | "SNAP_SHOW" | "SNAP_HIDE";

export function overlayReducer(phase: OverlayPhase, event: OverlayEvent): OverlayPhase {
  switch (phase) {
    case "CLOSED":
      if (event === "SHOW") return "OPENING";
      if (event === "SNAP_SHOW") return "OPEN";
      return "CLOSED";
    case "OPENING":
      if (event === "OPENED") return "OPEN";
      if (event === "HIDE" || event === "SNAP_HIDE") return "CLOSING";
      if (event === "SNAP_SHOW") return "OPEN";
      return "OPENING";
    case "OPEN":
      if (event === "HIDE") return "CLOSING";
      if (event === "SNAP_HIDE") return "CLOSED";
      return "OPEN";
    case "CLOSING":
      if (event === "CLOSED" || event === "SNAP_HIDE") return "CLOSED";
      if (event === "SHOW" || event === "SNAP_SHOW") return "OPEN";
      return "CLOSING";
  }
}

/** Whether overlay content should be mounted for this phase. */
export function isOverlayMounted(phase: OverlayPhase): boolean {
  return phase !== "CLOSED";
}

/** Whether pointer events should be active (not during exit). */
export function isOverlayInteractive(phase: OverlayPhase): boolean {
  return phase === "OPEN" || phase === "OPENING";
}

export function overlayProgress(phase: OverlayPhase): number {
  switch (phase) {
    case "OPEN":
      return 1;
    case "CLOSING":
      return 0;
    case "OPENING":
      return 0;
    case "CLOSED":
      return 0;
  }
}
