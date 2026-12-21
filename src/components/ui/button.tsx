// @/components/ui/button.tsx
import { useTheme } from "@/contexts/theme-context";
import { ReactNode, forwardRef, useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  StyleProp,
  View,
  ViewStyle,
  TextStyle,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import ThemedText from "./text";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type ButtonVariant = "default" | "secondary" | "outline" | "ghost" | "destructive";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends Omit<PressableProps, "style"> {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  loading?: boolean;
  isFullWidth?: boolean;
  rightIcon?: ReactNode;
}

const Button = forwardRef<any, ButtonProps>(
  (
    {
      children,
      variant = "default",
      size = "md",
      disabled = false,
      loading = false,
      isFullWidth = false,
      rightIcon,
      style,
      onPressIn,
      onPressOut,
      ...props
    },
    ref
  ) => {
    const { theme } = useTheme();
    const reducedMotion = useReducedMotion();
    const scale = useSharedValue(1);

    const colors = useMemo(() => {
      switch (variant) {
        case "default":
          return {
            backgroundColor: theme.colors.primary,
            textColor: theme.colors.primaryForeground,
            borderColor: "transparent",
          };
        case "secondary":
          return {
            backgroundColor: theme.colors.secondary,
            textColor: theme.colors.secondaryForeground,
            borderColor: "transparent",
          };
        case "outline":
          return {
            backgroundColor: "transparent",
            textColor: theme.colors.foreground,
            borderColor: theme.colors.border,
          };
        case "ghost":
          return {
            backgroundColor: "transparent",
            textColor: theme.colors.foreground,
            borderColor: "transparent",
          };
        case "destructive":
          return {
            backgroundColor: theme.colors.destructive,
            textColor: theme.colors.destructiveForeground,
            borderColor: "transparent",
          };
        default:
          return {
            backgroundColor: theme.colors.primary,
            textColor: theme.colors.primaryForeground,
            borderColor: "transparent",
          };
      }
    }, [variant, theme]);

    const sizeStyles = useMemo(() => {
      switch (size) {
        case "sm":
          return {
            paddingVertical: theme.spacing.xs,
            paddingHorizontal: theme.spacing.md,
            borderRadius: theme.borderRadius.md,
            minHeight: theme.touchTarget.comfortable,
          };
        case "md":
          return {
            paddingVertical: theme.spacing.sm,
            paddingHorizontal: theme.spacing.lg,
            borderRadius: theme.borderRadius.md,
            minHeight: theme.touchTarget.comfortable,
          };
        case "lg":
          return {
            paddingVertical: theme.spacing.md,
            paddingHorizontal: theme.spacing.xl,
            borderRadius: theme.borderRadius.lg,
            minHeight: theme.touchTarget.large,
          };
        default:
          return {
            paddingVertical: theme.spacing.sm,
            paddingHorizontal: theme.spacing.lg,
            borderRadius: theme.borderRadius.md,
            minHeight: theme.touchTarget.comfortable,
          };
      }
    }, [size, theme]);

    const isDisabled = disabled || loading;

    const handlePressIn = (e: any) => {
      if (!isDisabled && !reducedMotion) {
        scale.value = withSpring(0.97, { damping: 15, stiffness: 300 });
      }
      onPressIn?.(e);
    };

    const handlePressOut = (e: any) => {
      if (!isDisabled) {
        if (reducedMotion) scale.value = 1;
        else scale.value = withSpring(1, { damping: 15, stiffness: 300 });
      }
      onPressOut?.(e);
    };

    const animatedStyle = useAnimatedStyle(() => ({
      transform: [{ scale: scale.value }],
      opacity: isDisabled ? 0.5 : 1,
    }));

    const baseContainerStyle: ViewStyle = useMemo(
      () => ({
        backgroundColor: colors.backgroundColor,
        borderWidth: variant === "outline" ? 1 : 0,
        borderColor: colors.borderColor,
        ...sizeStyles,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: theme.spacing.sm,
        width: isFullWidth ? "100%" : undefined,
        alignSelf: isFullWidth ? "stretch" : "flex-start",
      }),
      [colors, variant, sizeStyles, isFullWidth, theme]
    );

    const renderChild = (child: ReactNode, index?: number) => {
      if (typeof child === "string" || typeof child === "number") {
        return (
          <ThemedText
            key={index}
            style={{
              color: colors.textColor,
              fontWeight: "600",
              fontSize:
                size === "sm"
                  ? theme.typography.sm
                  : size === "lg"
                    ? theme.typography.lg
                    : theme.typography.base,
              opacity: 1, // Garantit que le texte reste à 100% d'opacité
            }}
          >
            {child}
          </ThemedText>
        );
      }
      return child;
    };

    return (
      <AnimatedPressable
        ref={ref}
        {...props}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityState={{
          disabled: isDisabled,
          busy: loading,
          ...(props.accessibilityState ?? {}),
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[baseContainerStyle, animatedStyle, style]}
      >
        {loading && (
          <ActivityIndicator
            size="small"
            color={colors.textColor}
            style={{ marginRight: theme.spacing.sm }}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        )}
        {Array.isArray(children)
          ? children.map((child, index) => renderChild(child, index))
          : renderChild(children)}
        {rightIcon ? <View style={{ marginLeft: theme.spacing.sm }}>{rightIcon}</View> : null}
      </AnimatedPressable>
    );
  }
);

Button.displayName = "Button";

export default Button;
