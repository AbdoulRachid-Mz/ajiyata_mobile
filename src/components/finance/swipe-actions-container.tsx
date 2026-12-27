import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";

interface SwipeActionsContainerProps {
  progress: SharedValue<number>;
  translateFrom: number;
  translateTo: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * Wrapper for ReanimatedSwipeable action panels.
 * ReanimatedSwipeable exposes a SharedValue progress (0 closed, 1 open),
 * so the translation is driven on the UI thread instead of RN Animated.
 */
export function SwipeActionsContainer({
  progress,
  translateFrom,
  translateTo,
  style,
  children,
}: SwipeActionsContainerProps) {
  const animatedStyle = useAnimatedStyle(() => ({
    // Hidden while closed: the actions sit under the card and would show
    // through its rounded corners.
    opacity: progress.value > 0 ? 1 : 0,
    transform: [
      {
        translateX: interpolate(progress.value, [0, 1], [translateFrom, translateTo]),
      },
    ],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}
