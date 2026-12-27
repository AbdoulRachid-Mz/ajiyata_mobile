import React, { useMemo } from "react";
import { Platform, StyleProp, View, ViewProps, ViewStyle } from "react-native";
import type { GlassViewProps } from "expo-glass-effect";
import { useTheme } from "@/contexts/theme-context";
import { useReducedTransparency } from "@/hooks/use-reduced-transparency";
import { resolveGlassSurface } from "@/features/ui/glass-surface";

type NativeGlassModule = {
  GlassView: React.ComponentType<GlassViewProps>;
  isLiquidGlassAvailable: () => boolean;
  isGlassEffectAPIAvailable: () => boolean;
};

let cachedNativeGlass: NativeGlassModule | null | undefined;

function getNativeGlassModule(): NativeGlassModule | null {
  if (Platform.OS !== "ios") return null;
  if (cachedNativeGlass !== undefined) return cachedNativeGlass;
  try {
    // Loaded lazily: expo-glass-effect is iOS-only, so Android/web never
    // touch the native module and always use the crisp token fallback.
    const mod = require("expo-glass-effect") as NativeGlassModule;
    // Some iOS 26 builds report the design as available without the API, and
    // rendering a GlassView there crashes: both checks are needed.
    cachedNativeGlass =
      mod.isLiquidGlassAvailable() && mod.isGlassEffectAPIAvailable() ? mod : null;
  } catch {
    cachedNativeGlass = null;
  }
  return cachedNativeGlass;
}

export interface LiquidGlassProps extends ViewProps {
  children?: React.ReactNode;
  /** Native glass style on iOS 26+ (ignored by the fallback surface). */
  glassStyle?: "regular" | "clear";
  /** Adds a soft shadow, for surfaces floating over the content. */
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
}

const WEB_BLUR = { backdropFilter: "blur(20px) saturate(180%)" } as ViewStyle;

/**
 * Glass surface with a legible fallback:
 * - iOS 26+ / Liquid Glass available: native GlassView tinted for the active theme.
 * - Web: translucent surface over a CSS backdrop blur.
 * - Android, older iOS or Reduce Transparency: near-opaque surface, crisp border
 *   and lit top edge, so light mode never looks washed out or blurry.
 *
 * Never animate the opacity of this view or of a parent: iOS drops the effect.
 */
export function LiquidGlass({
  children,
  glassStyle = "regular",
  elevated = false,
  style,
  ...rest
}: LiquidGlassProps) {
  const { theme, isDark } = useTheme();
  const reduceTransparency = useReducedTransparency();
  const nativeGlass = useMemo(() => getNativeGlassModule(), []);

  const tokens = useMemo(
    () =>
      resolveGlassSurface(isDark ? "dark" : "light", {
        reduceTransparency,
        nativeGlassAvailable: !!nativeGlass,
        blurAvailable: Platform.OS === "web",
      }),
    [isDark, reduceTransparency, nativeGlass]
  );

  // boxShadow and not elevation: Android draws elevation behind the whole view,
  // where it shows through a translucent surface.
  const floating = elevated
    ? isDark
      ? "0 8px 24px rgba(0, 0, 0, 0.5)"
      : "0 8px 24px rgba(15, 23, 42, 0.16)"
    : null;
  const fallbackStyle = useMemo<ViewStyle>(
    () => ({
      backgroundColor: tokens.backgroundColor,
      borderWidth: theme.borders.hairline,
      borderColor: tokens.borderColor,
      boxShadow: [`inset 0 1px 0 ${tokens.highlightColor}`, floating].filter(Boolean).join(", "),
      ...(Platform.OS === "web" && !reduceTransparency ? WEB_BLUR : null),
    }),
    [tokens, theme, floating, reduceTransparency]
  );

  const NativeGlassView = tokens.useNativeGlass ? nativeGlass?.GlassView : null;

  if (NativeGlassView) {
    return (
      <NativeGlassView
        glassEffectStyle={glassStyle}
        tintColor={tokens.tintColor}
        colorScheme={isDark ? "dark" : "light"}
        style={style}
        {...rest}
      >
        {children}
      </NativeGlassView>
    );
  }

  return (
    <View style={[fallbackStyle, style]} {...rest}>
      {children}
    </View>
  );
}

export default LiquidGlass;
