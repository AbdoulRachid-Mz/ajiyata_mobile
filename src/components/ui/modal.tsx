// @/components/ui/modal.tsx
import { useTheme } from "@/contexts/theme-context";
import { ReactNode, forwardRef, useMemo } from "react";
import {
  ModalProps,
  Modal as RNModal,
  StyleSheet,
  TouchableWithoutFeedback,
  type ModalInstance,
} from "react-native";
import Animated, { interpolate, useAnimatedStyle } from "react-native-reanimated";
import { useOverlayLifecycle } from "@/hooks/use-overlay-lifecycle";
import { isOverlayInteractive } from "@/features/ui/overlay-lifecycle";

interface ThemedModalProps extends ModalProps {
  children: ReactNode;
  visible: boolean;
  onClose?: () => void;
  className?: string;
  style?: any;
  overlayStyle?: any;
  animationDuration?: number;
  dismissOnOverlayPress?: boolean;
}

const ThemedModal = forwardRef<ModalInstance, ThemedModalProps>(
  (
    {
      children,
      visible,
      onClose,
      animationDuration = 260,
      dismissOnOverlayPress = true,
      overlayStyle,
      style,
      ...props
    },
    ref
  ) => {
    const { theme } = useTheme();
    const { progress, isMounted, phase, reducedMotion } = useOverlayLifecycle(
      visible,
      animationDuration
    );
    const overlayInteractive = isOverlayInteractive(phase);

    const overlayAnimatedStyle = useAnimatedStyle(() => ({
      opacity: reducedMotion ? progress.value : interpolate(progress.value, [0, 1], [0, 1]),
    }));

    const contentAnimatedStyle = useAnimatedStyle(() => {
      if (reducedMotion) {
        return { opacity: progress.value };
      }
      return {
        opacity: interpolate(progress.value, [0, 0.35, 1], [0, 0.9, 1]),
        transform: [
          { scale: interpolate(progress.value, [0, 1], [0.94, 1]) },
          { translateY: interpolate(progress.value, [0, 1], [22, 0]) },
        ],
      };
    });

    const styles = useMemo(
      () =>
        StyleSheet.create({
          overlay: {
            flex: 1,
            backgroundColor: "rgba(2, 6, 23, 0.55)",
            justifyContent: "center",
            alignItems: "center",
            padding: theme.spacing.lg,
          },
          content: {
            backgroundColor: theme.colors.card,
            borderRadius: theme.borderRadius.lg,
            borderWidth: theme.borders.hairline,
            borderColor: theme.colors.border,
            width: "100%",
            maxWidth: 500,
            maxHeight: "90%",
            overflow: "hidden",
          },
        }),
      [theme]
    );

    const contentAccessibility = {
      accessibilityViewIsModal: true,
      importantForAccessibility: "yes" as const,
    };

    return (
      <RNModal
        ref={ref}
        visible={isMounted}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={onClose}
        {...props}
      >
        {overlayInteractive ? (
          <TouchableWithoutFeedback onPress={dismissOnOverlayPress ? onClose : undefined}>
            <Animated.View
              accessible={false}
              style={[styles.overlay, overlayStyle, overlayAnimatedStyle]}
            >
              <TouchableWithoutFeedback>
                <Animated.View
                  {...contentAccessibility}
                  style={[styles.content, style, contentAnimatedStyle]}
                >
                  {children}
                </Animated.View>
              </TouchableWithoutFeedback>
            </Animated.View>
          </TouchableWithoutFeedback>
        ) : (
          <Animated.View
            accessible={false}
            pointerEvents="none"
            style={[styles.overlay, overlayStyle, overlayAnimatedStyle]}
          >
            <Animated.View
              {...contentAccessibility}
              style={[styles.content, style, contentAnimatedStyle]}
            >
              {children}
            </Animated.View>
          </Animated.View>
        )}
      </RNModal>
    );
  }
);

ThemedModal.displayName = "Modal";

export default ThemedModal;
