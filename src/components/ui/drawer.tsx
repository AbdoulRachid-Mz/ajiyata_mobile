import { useTheme } from "@/contexts/theme-context";
import { ReactNode, forwardRef, useMemo } from "react";
import {
  Modal as RNModal,
  StyleSheet,
  TouchableWithoutFeedback,
  View,
  type ModalInstance,
} from "react-native";
import Animated, { interpolate, useAnimatedStyle } from "react-native-reanimated";
import { useOverlayLifecycle } from "@/hooks/use-overlay-lifecycle";
import { isOverlayInteractive } from "@/features/ui/overlay-lifecycle";

interface DrawerProps {
  children: ReactNode;
  visible: boolean;
  onClose?: () => void;
  style?: any;
}

const Drawer = forwardRef<ModalInstance, DrawerProps>(
  ({ children, visible, onClose, style }, ref) => {
    const { theme } = useTheme();
    const { progress, isMounted, phase, reducedMotion } = useOverlayLifecycle(visible, 280);
    const overlayInteractive = isOverlayInteractive(phase);

    const overlayAnimatedStyle = useAnimatedStyle(() => ({
      opacity: reducedMotion ? progress.value : interpolate(progress.value, [0, 1], [0, 1]),
    }));

    const contentAnimatedStyle = useAnimatedStyle(() => ({
      transform: [
        {
          translateY: reducedMotion ? 0 : interpolate(progress.value, [0, 1], [460, 0]),
        },
      ],
    }));

    const styles = useMemo(
      () =>
        StyleSheet.create({
          overlay: {
            flex: 1,
            backgroundColor: "rgba(2, 6, 23, 0.55)",
            justifyContent: "flex-end",
          },
          content: {
            backgroundColor: theme.colors.card,
            borderTopLeftRadius: theme.borderRadius.xl,
            borderTopRightRadius: theme.borderRadius.xl,
            borderTopWidth: theme.borders.thin,
            borderColor: theme.colors.border,
            width: "100%",
            maxHeight: "90%",
            overflow: "hidden",
            paddingBottom: 20,
          },
          handle: {
            width: 40,
            height: 5,
            backgroundColor: theme.colors.border,
            borderRadius: 2.5,
            alignSelf: "center",
            marginTop: 12,
            marginBottom: 8,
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
      >
        {overlayInteractive ? (
          <TouchableWithoutFeedback onPress={onClose}>
            <Animated.View accessible={false} style={[styles.overlay, overlayAnimatedStyle]}>
              <TouchableWithoutFeedback>
                <Animated.View
                  {...contentAccessibility}
                  style={[styles.content, style, contentAnimatedStyle]}
                >
                  <View accessible={false} importantForAccessibility="no" style={styles.handle} />
                  {children}
                </Animated.View>
              </TouchableWithoutFeedback>
            </Animated.View>
          </TouchableWithoutFeedback>
        ) : (
          <Animated.View accessible={false} style={[styles.overlay, overlayAnimatedStyle]}>
            <Animated.View
              {...contentAccessibility}
              style={[styles.content, style, contentAnimatedStyle]}
            >
              <View accessible={false} importantForAccessibility="no" style={styles.handle} />
              {children}
            </Animated.View>
          </Animated.View>
        )}
      </RNModal>
    );
  }
);
Drawer.displayName = "Drawer";
export default Drawer;
