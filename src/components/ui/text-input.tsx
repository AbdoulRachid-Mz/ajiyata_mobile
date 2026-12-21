// @/components/ui/text-input.tsx
import { useTheme } from "@/contexts/theme-context";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ReactNode, forwardRef, useMemo } from "react";
import {
  Platform,
  TextInput as RNTextInput,
  TextInputProps as RNTextInputProps,
  StyleSheet,
  ViewStyle,
  TextStyle,
  View,
  StyleProp,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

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

const TextInput = forwardRef<RNTextInput, TextInputProps>(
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
    const borderWidth = useSharedValue(1);
    const borderColor = useSharedValue(theme.colors.input);

    // Compute the target from the event itself: reading isFocused state
    // synchronously after setState would use the stale previous value.
    const animateBorder = (focused: boolean) => {
      const targetColor = error
        ? theme.colors.destructive
        : focused
          ? theme.colors.ring
          : theme.colors.input;
      const targetWidth = focused || error ? 2 : 1;
      if (reducedMotion) {
        borderColor.value = targetColor;
        borderWidth.value = targetWidth;
        return;
      }
      borderColor.value = withTiming(targetColor, {
        duration: 200,
        easing: Easing.inOut(Easing.quad),
      });
      borderWidth.value = withTiming(targetWidth, {
        duration: 200,
        easing: Easing.inOut(Easing.quad),
      });
    };

    const handleFocus = (e: any) => {
      animateBorder(true);
      onFocus?.(e);
    };

    const handleBlur = (e: any) => {
      animateBorder(false);
      onBlur?.(e);
    };

    const animatedStyle = useAnimatedStyle(() => ({
      borderWidth: borderWidth.value,
      borderColor: borderColor.value,
    }));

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
            outlineStyle: "none",
            outlineWidth: 0,
            borderWidth: 0,
          }),
        },
      });
    }, [theme]);

    return (
      <View style={[styles.wrapper, containerStyle]}>
        {label && (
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
