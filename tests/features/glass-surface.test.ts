import test from "node:test";
import assert from "node:assert/strict";
import { resolveGlassSurface } from "@/features/ui/glass-surface";

test("light glass surface stays near-opaque with a visible border", () => {
  const tokens = resolveGlassSurface("light");
  assert.ok(tokens.backgroundOpacity >= 0.95, "light surfaces must be near-opaque");
  assert.match(tokens.backgroundColor, /rgba\(255, 255, 255, 0\.97\)/);
  assert.match(tokens.borderColor, /rgba\(15, 23, 42, 0\.14\)/);
  assert.equal(tokens.useNativeGlass, false);
});

test("dark glass surface can be more translucent than light", () => {
  const light = resolveGlassSurface("light");
  const dark = resolveGlassSurface("dark");
  assert.ok(dark.backgroundOpacity < light.backgroundOpacity);
  assert.match(dark.backgroundColor, /rgba\(15, 23, 42,/);
});

test("reduce transparency forces fully opaque surfaces and disables native glass", () => {
  const light = resolveGlassSurface("light", {
    reduceTransparency: true,
    nativeGlassAvailable: true,
  });
  assert.equal(light.backgroundOpacity, 1);
  assert.equal(light.useNativeGlass, false);

  const dark = resolveGlassSurface("dark", {
    reduceTransparency: true,
    nativeGlassAvailable: true,
  });
  assert.equal(dark.backgroundOpacity, 1);
  assert.equal(dark.useNativeGlass, false);
});

test("native glass is only enabled when available and transparency is allowed", () => {
  const enabled = resolveGlassSurface("light", {
    nativeGlassAvailable: true,
    reduceTransparency: false,
  });
  assert.equal(enabled.useNativeGlass, true);
  assert.ok(enabled.tintColor.startsWith("rgba("));

  const unavailable = resolveGlassSurface("dark", { nativeGlassAvailable: false });
  assert.equal(unavailable.useNativeGlass, false);
});

test("surfaces become see-through only when the content behind is blurred", () => {
  assert.ok(resolveGlassSurface("light", { blurAvailable: true }).backgroundOpacity < 0.8);
  assert.equal(
    resolveGlassSurface("light", { blurAvailable: true, reduceTransparency: true })
      .backgroundOpacity,
    1
  );
});
