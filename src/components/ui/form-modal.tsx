import React from "react";
import { ScrollView } from "react-native";
import KeyboardAvoidingView from "@/components/ui/keyboard-avoiding-view";
import Modal from "@/components/ui/modal";
import ThemedText from "@/components/ui/text";
import { useTheme } from "@/contexts/theme-context";

/** A form or a confirmation over the screen, which scrolls when it is long. */
export function FormModal({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();
  return (
    // A tap beside the form must not lose what was typed.
    <Modal visible={visible} onClose={onClose} dismissOnOverlayPress={false}>
      <KeyboardAvoidingView style={{ flexShrink: 1 }}>
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <ThemedText variant="lg" weight="bold" accessibilityRole="header">
            {title}
          </ThemedText>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
