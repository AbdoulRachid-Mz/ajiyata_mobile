// @/components/ui/card.tsx
import { createContext, useContext, useEffect, useMemo } from "react";
import {
  View,
  ViewStyle,
  StyleSheet,
  TouchableOpacity,
  TouchableOpacityProps,
  TextStyle,
  type StyleProp,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  interpolate,
  Easing,
} from "react-native-reanimated";
import { useTheme } from "@/contexts/theme-context";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import ThemedText from "@/components/ui/text";

// Hoisted at module scope: recreating animated components on every render
// would remount the subtree (lost state, flicker).
const AnimatedTouchableOpacity = Animated.createAnimatedComponent(TouchableOpacity);
const AnimatedView = Animated.createAnimatedComponent(View);

// Card Context to maintain composition pattern
interface CardContextType {
  theme: ReturnType<typeof useTheme>["theme"];
  isDark: boolean;
}

const CardContext = createContext<CardContextType | undefined>(undefined);

const useCardContext = () => {
  const context = useContext(CardContext);
  if (!context) {
    throw new Error("Card compound components must be used within a Card parent component");
  }
  return context;
};

export type CardVariant = "elevated" | "outlined" | "flat";

// Base Card Props
interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: TouchableOpacityProps["onPress"];
  disabled?: boolean;
  activeOpacity?: number;
  animateEntry?: boolean;
  entryDelay?: number;
  variant?: CardVariant;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

// Main Card Component
const CardRoot = ({
  children,
  style,
  onPress,
  disabled = false,
  activeOpacity = 0.7,
  animateEntry = true,
  entryDelay = 0,
  variant = "elevated",
  accessibilityLabel,
  accessibilityHint,
}: CardProps) => {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();

  const progress = useSharedValue(animateEntry && !reducedMotion ? 0 : 1);
  const scale = useSharedValue(1);

  // Entrance animation runs once on mount (never during render).
  useEffect(() => {
    if (!animateEntry || reducedMotion) {
      progress.value = 1;
      return;
    }
    const timer = setTimeout(() => {
      progress.value = withTiming(1, {
        duration: 400,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      });
    }, entryDelay);
    return () => clearTimeout(timer);
  }, [animateEntry, entryDelay, progress, reducedMotion]);

  const handlePressIn = () => {
    if (!disabled && onPress && !reducedMotion) {
      scale.value = withSpring(0.98, {
        damping: 15,
        stiffness: 300,
      });
    }
  };

  const handlePressOut = () => {
    if (reducedMotion) {
      scale.value = 1;
      return;
    }
    scale.value = withSpring(1, {
      damping: 15,
      stiffness: 300,
    });
  };

  const animatedStyle = useAnimatedStyle(() => {
    const translateY = interpolate(progress.value, [0, 1], [15, 0]);
    const opacity = progress.value;

    return {
      opacity,
      transform: [{ translateY }, { scale: scale.value }],
    };
  });

  const cardStyles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          backgroundColor: theme.colors.card,
          borderRadius: theme.borderRadius.lg,
          padding: theme.spacing.md,
          ...(variant === "elevated"
            ? {
                borderWidth: theme.borders.hairline,
                borderColor: theme.colors.border,
                ...theme.shadows.md,
              }
            : variant === "outlined"
              ? {
                  borderWidth: theme.borders.thin,
                  borderColor: theme.colors.border,
                  shadowOpacity: 0,
                  elevation: 0,
                }
              : {
                  backgroundColor: theme.colors.secondary,
                  borderWidth: 0,
                  shadowOpacity: 0,
                  elevation: 0,
                }),
        },
      }),
    [theme, variant]
  );

  const cardStyle = [cardStyles.container, style, animatedStyle];

  return (
    <CardContext.Provider value={{ theme, isDark }}>
      {onPress ? (
        <AnimatedTouchableOpacity
          onPress={onPress}
          disabled={disabled}
          activeOpacity={activeOpacity}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          style={cardStyle}
        >
          {children}
        </AnimatedTouchableOpacity>
      ) : (
        <AnimatedView style={cardStyle}>{children}</AnimatedView>
      )}
    </CardContext.Provider>
  );
};

// Card Header Component
interface CardHeaderProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

const CardHeader = ({ children, style }: CardHeaderProps) => {
  const { theme } = useCardContext();

  const headerStyles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          marginBottom: theme.spacing.sm,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        },
      }),
    [theme]
  );

  return <View style={[headerStyles.container, style]}>{children}</View>;
};

// Card Title Component
interface CardTitleProps {
  children: React.ReactNode;
  style?: ViewStyle;
  className?: string;
}

const CardTitle = ({ children, style }: CardTitleProps) => {
  const { theme } = useCardContext();

  return (
    <ThemedText
      accessibilityRole="header"
      style={[
        {
          fontSize: theme.typography.xl,
          fontWeight: "600",
          color: theme.colors.cardForeground,
        },
        style as TextStyle,
      ]}
    >
      {children}
    </ThemedText>
  );
};

// Card Description Component
interface CardDescriptionProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

const CardDescription = ({ children, style }: CardDescriptionProps) => {
  const { theme } = useCardContext();

  return (
    <ThemedText
      style={[
        {
          fontSize: theme.typography.sm,
          color: theme.colors.mutedForeground,
          marginTop: theme.spacing.xs,
        },
        style as TextStyle,
      ]}
    >
      {children}
    </ThemedText>
  );
};

// Card Content Component
interface CardContentProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

const CardContent = ({ children, style }: CardContentProps) => {
  const { theme } = useCardContext();

  const contentStyles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          paddingVertical: theme.spacing.sm,
        },
      }),
    [theme]
  );

  return <View style={[contentStyles.container, style]}>{children}</View>;
};

// Card Footer Component
interface CardFooterProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

const CardFooter = ({ children, style }: CardFooterProps) => {
  const { theme } = useCardContext();

  const footerStyles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flexDirection: "row",
          justifyContent: "flex-end",
          alignItems: "center",
          gap: theme.spacing.sm,
          marginTop: theme.spacing.sm,
          paddingTop: theme.spacing.md,
          borderTopWidth: theme.borders.hairline,
          borderTopColor: theme.colors.border,
        },
      }),
    [theme]
  );

  return <View style={[footerStyles.container, style]}>{children}</View>;
};

type CardComponent = typeof CardRoot & {
  Header: typeof CardHeader;
  Title: typeof CardTitle;
  Description: typeof CardDescription;
  Content: typeof CardContent;
  Footer: typeof CardFooter;
};

const Card = CardRoot as CardComponent;

Card.Header = CardHeader;
Card.Title = CardTitle;
Card.Description = CardDescription;
Card.Content = CardContent;
Card.Footer = CardFooter;

export default Card;
