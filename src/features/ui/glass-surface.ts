// Pure token resolver for glass-like surfaces.
// Kept UI-free so it can be unit tested: light mode must stay crisp and
// readable (near-opaque surface + visible border) instead of hazy/blurred.

export type GlassMode = "light" | "dark";

export interface GlassSurfaceTokens {
  /** Surface fill. Light mode is near-opaque to keep text crisp. */
  backgroundColor: string;
  /** Hairline border that separates the surface from the page. */
  borderColor: string;
  /** Tint passed to native glass (iOS 26+) so light/dark stays legible. */
  tintColor: string;
  /** Minimum opacity of the background fill in this mode. */
  backgroundOpacity: number;
  /** Light caught by the top edge, which reads as glass without any blur. */
  highlightColor: string;
  /** Whether the native liquid-glass effect can be used. */
  useNativeGlass: boolean;
}

export interface GlassSurfaceOptions {
  reduceTransparency?: boolean;
  nativeGlassAvailable?: boolean;
  /** The platform blurs what is behind the surface, so it can be see-through. */
  blurAvailable?: boolean;
}

export function resolveGlassSurface(
  mode: GlassMode,
  options: GlassSurfaceOptions = {}
): GlassSurfaceTokens {
  const {
    reduceTransparency = false,
    nativeGlassAvailable = false,
    blurAvailable = false,
  } = options;
  const isLight = mode === "light";

  // Light mode needs a much more opaque surface: white cards over a light
  // page otherwise wash out and look blurry. Dark mode can be more translucent.
  const backgroundOpacity = reduceTransparency
    ? 1
    : blurAvailable
      ? isLight
        ? 0.72
        : 0.62
      : isLight
        ? 0.97
        : 0.9;
  const backgroundColor = isLight
    ? `rgba(255, 255, 255, ${backgroundOpacity})`
    : `rgba(15, 23, 42, ${backgroundOpacity})`;

  const borderColor = isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(248, 250, 252, 0.16)";
  const tintColor = isLight ? "rgba(255, 255, 255, 0.65)" : "rgba(15, 23, 42, 0.55)";

  return {
    backgroundColor,
    borderColor,
    tintColor,
    highlightColor: isLight ? "rgba(255, 255, 255, 0.9)" : "rgba(248, 250, 252, 0.14)",
    backgroundOpacity,
    useNativeGlass: nativeGlassAvailable && !reduceTransparency,
  };
}
