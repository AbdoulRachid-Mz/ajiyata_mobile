import test from "node:test";
import assert from "node:assert/strict";
import {
  isOverlayInteractive,
  isOverlayMounted,
  overlayReducer,
  type OverlayPhase,
} from "../../src/features/ui/overlay-lifecycle.ts";

test("overlay lifecycle follows CLOSED -> OPENING -> OPEN -> CLOSING -> CLOSED", () => {
  let phase: OverlayPhase = "CLOSED";
  assert.equal(isOverlayMounted(phase), false);
  phase = overlayReducer(phase, "SHOW");
  assert.equal(phase, "OPENING");
  assert.equal(isOverlayMounted(phase), true);
  assert.equal(isOverlayInteractive(phase), true);
  phase = overlayReducer(phase, "OPENED");
  assert.equal(phase, "OPEN");
  phase = overlayReducer(phase, "HIDE");
  assert.equal(phase, "CLOSING");
  assert.equal(isOverlayMounted(phase), true);
  assert.equal(isOverlayInteractive(phase), false);
  phase = overlayReducer(phase, "CLOSED");
  assert.equal(phase, "CLOSED");
  assert.equal(isOverlayMounted(phase), false);
});

test("interrupted transitions settle predictably and repeat opens stay clean", () => {
  let phase: OverlayPhase = "OPENING";
  phase = overlayReducer(phase, "HIDE");
  assert.equal(phase, "CLOSING");
  phase = overlayReducer(phase, "SHOW");
  assert.equal(phase, "OPEN");
  phase = overlayReducer(phase, "HIDE");
  assert.equal(phase, "CLOSING");
  // Repeated close event does not reset the exit.
  assert.equal(overlayReducer(phase, "HIDE"), "CLOSING");
  phase = overlayReducer(phase, "CLOSED");
  assert.equal(phase, "CLOSED");
  // Repeated show during opening is idempotent.
  assert.equal(overlayReducer("OPENING", "SHOW"), "OPENING");
  assert.equal(overlayReducer("OPEN", "SHOW"), "OPEN");
  assert.equal(overlayReducer("CLOSED", "HIDE"), "CLOSED");
});

test("reduced-motion snap events skip intermediate phases", () => {
  assert.equal(overlayReducer("CLOSED", "SNAP_SHOW"), "OPEN");
  assert.equal(overlayReducer("OPEN", "SNAP_HIDE"), "CLOSED");
  assert.equal(overlayReducer("OPENING", "SNAP_HIDE"), "CLOSING");
  assert.equal(overlayReducer("CLOSING", "SNAP_SHOW"), "OPEN");
});
