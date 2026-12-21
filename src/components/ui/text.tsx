// @/components/ui/text.tsx
import {
  StyleSheet,
  StyleProp,
  Text as RNText,
  TextProps as RNTextProps,
  TextStyle,
} from "react-native";
import { useTheme } from "@/contexts/theme-context";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ReactNode, forwardRef, useEffect, useMemo } from "react";
import Animated, {
  useAnimatedStyle,
  withTiming,
  Easing,
  useSharedValue,
} from "react-native-reanimated";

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
  animateColorChange?: boolean;
  animationDuration?: number;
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

const ThemedText = forwardRef<RNText, TextProps>(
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
      animateColorChange = true,
      animationDuration = 200,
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
    const reducedMotion = useReducedMotion();

    const staticStyles = useMemo(
      () =>
        StyleSheet.create({
          base: {
            fontFamily:
              weight === "bold"
                ? "Inter-Bold"
                : weight === "semibold"
                  ? "Inter-SemiBold"
                  : weight === "medium"
                    ? "Inter-Medium"
                    : "Inter-Regular",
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
      [theme.typography, variant, weight]
    );

    const colorValue = useSharedValue(theme.colors[color]);

    useEffect(() => {
      if (reducedMotion || !animateColorChange) {
        colorValue.value = theme.colors[color];
        return;
      }
      colorValue.value = withTiming(theme.colors[color], {
        duration: animationDuration,
        easing: Easing.inOut(Easing.quad),
      });
    }, [theme.colors, color, animationDuration, animateColorChange, reducedMotion]);

    const animatedStyle = useAnimatedStyle(() => {
      return {
        color: colorValue.value,
      };
    });

    const baseStyles = [staticStyles.base, style];

    return (
      <Animated.Text
        ref={ref as any}
        style={[...baseStyles, animatedStyle]}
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
      </Animated.Text>
    );
  }
);

ThemedText.displayName = "Text";

export default ThemedText;
