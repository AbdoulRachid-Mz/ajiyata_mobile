// @/components/ui/text-input.tsx
import { useTheme } from "@/contexts/theme-context";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ReactNode, forwardRef, useMemo, useState } from "react";
import {
  Platform,
  TextInput as RNTextInput,
  TextInputProps as RNTextInputProps,
  StyleSheet,
  ViewStyle,
  TextStyle,
  View,
  StyleProp,
  type TextInputInstance,
} from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";

import ThemedText from "./text";

interface TextInputProps extends RNTextInputProps {
  className?: string;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  error?: boolean;
  /** Optional localized error message rendered under the field. */
  errorMessage?: string;
  label?: string;
}

const AnimatedTextInput = Animated.createAnimatedComponent(RNTextInput);

const TextInput = forwardRef<TextInputInstance, TextInputProps>(
  (
    {
      style,
      containerStyle,
      leftIcon,
      rightIcon,
      error = false,
      errorMessage,
      onFocus,
      onBlur,
      label,
      accessibilityLabel,
      accessibilityHint,
      ...props
    },
    ref
  ) => {
    const { theme } = useTheme();
    const reducedMotion = useReducedMotion();
    const [focused, setFocused] = useState(false);

    // Derived from the state, so the border also follows a validation error or
    // a theme change that happens without a focus event.
    const targetColor = error
      ? theme.colors.destructive
      : focused
        ? theme.colors.ring
        : theme.colors.input;
    const targetWidth = focused || error ? 2 : 1;
    const duration = reducedMotion ? 0 : 200;

    const handleFocus: NonNullable<TextInputProps["onFocus"]> = (e) => {
      setFocused(true);
      onFocus?.(e);
    };

    const handleBlur: NonNullable<TextInputProps["onBlur"]> = (e) => {
      setFocused(false);
      onBlur?.(e);
    };

    const animatedStyle = useAnimatedStyle(
      () => ({
        borderWidth: withTiming(targetWidth, { duration }),
        borderColor: withTiming(targetColor, { duration }),
      }),
      [targetWidth, targetColor, duration]
    );

    const styles = useMemo(() => {
      return StyleSheet.create({
        wrapper: {
          gap: theme.spacing.xs,
          width: "100%",
        },
        container: {
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: theme.colors.card,
          borderRadius: theme.borderRadius.md,
          paddingHorizontal: theme.spacing.md,
          minHeight: theme.touchTarget.comfortable,
          gap: theme.spacing.sm,
        },
        input: {
          flex: 1,
          color: theme.colors.foreground,
          fontSize: theme.typography.base,
          paddingVertical: theme.spacing.sm,
          ...(Platform.OS === "web" && {
            outlineStyle: "solid",
            outlineWidth: 0,
            borderWidth: 0,
          }),
        },
      });
    }, [theme]);

    return (
      <View style={[styles.wrapper, containerStyle]}>
        {!!label && (
          <ThemedText variant="sm" weight="medium" color={error ? "destructive" : "foreground"}>
            {label}
          </ThemedText>
        )}
        <Animated.View style={[styles.container, animatedStyle]}>
          {leftIcon}
          <AnimatedTextInput
            ref={ref}
            style={[styles.input, style] as StyleProp<TextStyle>} // Les props style passées prennent la priorité
            placeholderTextColor={theme.colors.mutedForeground}
            {...props}
            onFocus={handleFocus}
            onBlur={handleBlur}
            accessibilityLabel={accessibilityLabel ?? label}
            accessibilityHint={error && errorMessage ? errorMessage : accessibilityHint}
          />
          {rightIcon}
        </Animated.View>
        {error && errorMessage ? (
          <ThemedText
            variant="xs"
            color="destructive"
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            {errorMessage}
          </ThemedText>
        ) : null}
      </View>
    );
  }
);

TextInput.displayName = "TextInput";

export default TextInput;
