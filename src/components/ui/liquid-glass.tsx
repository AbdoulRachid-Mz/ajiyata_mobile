import React, { useMemo } from "react";
import { Platform, StyleProp, StyleSheet, View, ViewProps, ViewStyle } from "react-native";
import type { GlassViewProps } from "expo-glass-effect";
import { useTheme } from "@/contexts/theme-context";
import { useReducedTransparency } from "@/hooks/use-reduced-transparency";
import { resolveGlassSurface } from "@/features/ui/glass-surface";

type NativeGlassModule = {
  GlassView: React.ComponentType<GlassViewProps>;
  isLiquidGlassAvailable: () => boolean;
};

let cachedNativeGlass: NativeGlassModule | null | undefined;

function getNativeGlassModule(): NativeGlassModule | null {
  if (Platform.OS !== "ios") return null;
  if (cachedNativeGlass !== undefined) return cachedNativeGlass;
  try {
    // Loaded lazily: expo-glass-effect is iOS-only, so Android/web never
    // touch the native module and always use the crisp token fallback.
    const mod = require("expo-glass-effect") as NativeGlassModule;
    cachedNativeGlass = mod?.isLiquidGlassAvailable?.() ? mod : null;
  } catch {
    cachedNativeGlass = null;
  }
  return cachedNativeGlass;
}

export interface LiquidGlassProps extends ViewProps {
  children?: React.ReactNode;
  /** Native glass style on iOS 26+ (ignored by the fallback surface). */
  glassStyle?: "regular" | "clear";
  /** Adds the theme's small elevation shadow. */
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Glass surface with a legible fallback:
 * - iOS 26+ / Liquid Glass available: native GlassView tinted for the active theme.
 * - Android/web or Reduce Transparency: near-opaque token surface + crisp border,
 *   so light mode never looks washed out or blurry.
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
      }),
    [isDark, reduceTransparency, nativeGlass]
  );

  const elevationStyle = useMemo<ViewStyle>(
    () => (elevated ? theme.shadows.md : {}),
    [elevated, theme]
  );
  const fallbackStyle = useMemo<ViewStyle>(
    () => ({
      backgroundColor: tokens.backgroundColor,
      borderWidth: theme.borders.hairline,
      borderColor: tokens.borderColor,
      overflow: "hidden",
      ...elevationStyle,
    }),
    [tokens, theme, elevationStyle]
  );
  const nativeStyle = useMemo<ViewStyle>(
    () => ({
      overflow: "hidden",
      ...elevationStyle,
    }),
    [elevationStyle]
  );

  const NativeGlassView = tokens.useNativeGlass ? nativeGlass?.GlassView : null;

  if (NativeGlassView) {
    return (
      <NativeGlassView
        glassEffectStyle={glassStyle}
        tintColor={tokens.tintColor}
        colorScheme={isDark ? "dark" : "light"}
        style={[nativeStyle, style]}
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

export const liquidGlassStyles = StyleSheet.create({
  pill: {
    borderRadius: 9999,
  },
});

export default LiquidGlass;
