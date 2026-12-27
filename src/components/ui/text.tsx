// @/components/ui/text.tsx
import {
  StyleSheet,
  StyleProp,
  Text as RNText,
  TextProps as RNTextProps,
  TextStyle,
} from "react-native";
import { useTheme } from "@/contexts/theme-context";
import { ComponentRef, ReactNode, forwardRef, useMemo } from "react";

type TextVariant = "xs" | "sm" | "base" | "lg" | "xl" | "2xl" | "3xl" | "4xl";

type TextColor =
  | "foreground"
  | "mutedForeground"
  | "primary"
  | "primaryForeground"
  | "secondaryForeground"
  | "accentForeground"
  | "destructive"
  | "destructiveForeground";

type TextWeight = "normal" | "medium" | "semibold" | "bold";

/**
 * The system font covers every app language (Arabic, Hausa hooked letters).
 * Naming a font family that is not bundled makes Android drop the weight.
 */
const FONT_WEIGHTS = {
  normal: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const satisfies Record<TextWeight, TextStyle["fontWeight"]>;

interface TextProps {
  children: ReactNode;
  variant?: TextVariant;
  color?: TextColor;
  weight?: TextWeight;
  className?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  selectable?: boolean;
  onPress?: () => void;
  adjustsFontSizeToFit?: boolean;
  accessibilityRole?: RNTextProps["accessibilityRole"];
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityLiveRegion?: RNTextProps["accessibilityLiveRegion"];
  accessibilityState?: RNTextProps["accessibilityState"];
  importantForAccessibility?: RNTextProps["importantForAccessibility"];
  accessibilityElementsHidden?: boolean;
  accessible?: boolean;
  testID?: string;
}

const ThemedText = forwardRef<ComponentRef<typeof RNText>, TextProps>(
  (
    {
      children,
      variant = "base",
      color = "foreground",
      weight = "normal",
      style,
      numberOfLines,
      selectable = false,
      onPress,
      adjustsFontSizeToFit,
      accessibilityRole,
      accessibilityLabel,
      accessibilityHint,
      accessibilityLiveRegion,
      accessibilityState,
      importantForAccessibility,
      accessibilityElementsHidden,
      accessible,
      testID,
    },
    ref
  ) => {
    const { theme } = useTheme();

    const staticStyles = useMemo(
      () =>
        StyleSheet.create({
          base: {
            color: theme.colors[color],
            fontWeight: FONT_WEIGHTS[weight],
            fontSize: theme.typography[variant],
            // Tighter leading for display sizes, comfortable for body text
            lineHeight: Math.round(
              theme.typography[variant] *
                (variant === "4xl" || variant === "3xl"
                  ? 1.15
                  : variant === "2xl" || variant === "xl"
                    ? 1.25
                    : variant === "lg"
                      ? 1.35
                      : 1.45)
            ),
          },
        }),
      [theme, color, variant, weight]
    );

    return (
      <RNText
        ref={ref}
        style={[staticStyles.base, style]}
        numberOfLines={numberOfLines}
        selectable={selectable}
        onPress={onPress}
        adjustsFontSizeToFit={adjustsFontSizeToFit}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityLiveRegion={accessibilityLiveRegion}
        accessibilityState={accessibilityState}
        importantForAccessibility={importantForAccessibility}
        accessibilityElementsHidden={accessibilityElementsHidden}
        accessible={accessible}
        testID={testID}
      >
        {children}
      </RNText>
    );
  }
);

ThemedText.displayName = "Text";

export default ThemedText;
