// @/components/ui/confirm.tsx
import React, { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, Platform } from "react-native";
import { useTheme } from "@/contexts/theme-context";
import ThemedModal from "./modal";

export type ConfirmType = "dialog" | "drawer" | "alert";

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  type?: ConfirmType;
  isDestructive?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

interface ConfirmContextType {
  showConfirm: (options: ConfirmOptions) => void;
  hideConfirm: () => void;
}

const ConfirmContext = createContext<ConfirmContextType | undefined>(undefined);

export const useConfirm = () => {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error("useConfirm must be used within a ConfirmProvider");
  }
  return context;
};

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export const ConfirmProvider = ({ children }: { children: ReactNode }) => {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(false);
  const [options, setOptions] = useState<ConfirmOptions | null>(null);

  const showConfirm = useCallback((newOptions: ConfirmOptions) => {
    setOptions({
      ...newOptions,
      type: newOptions.type || "dialog",
      confirmText: newOptions.confirmText || "Confirm",
      cancelText: newOptions.cancelText || "Cancel",
    });
    setVisible(true);
  }, []);

  const hideConfirm = useCallback(() => {
    setVisible(false);
  }, []);

  const handleConfirm = useCallback(() => {
    options?.onConfirm?.();
    setVisible(false);
  }, [options]);

  const handleCancel = useCallback(() => {
    options?.onCancel?.();
    setVisible(false);
  }, [options]);

  const renderAlert = (opts: ConfirmOptions) => (
    <View style={[styles.alertContainer, { backgroundColor: theme.colors.card }]}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: theme.colors.foreground }]}
      >
        {opts.title}
      </Text>
      {opts.message ? (
        <Text style={[styles.message, { color: theme.colors.mutedForeground }]}>
          {opts.message}
        </Text>
      ) : null}
      <View style={styles.alertButtons}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.button, { borderColor: theme.colors.border }]}
          onPress={handleCancel}
        >
          <Text style={[styles.buttonText, { color: theme.colors.foreground }]}>
            {opts.cancelText}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          style={[
            styles.button,
            styles.confirmButton,
            {
              backgroundColor: opts.isDestructive ? theme.colors.destructive : theme.colors.primary,
            },
          ]}
          onPress={handleConfirm}
        >
          <Text
            style={[
              styles.buttonText,
              {
                color: opts.isDestructive
                  ? theme.colors.destructiveForeground
                  : theme.colors.primaryForeground,
              },
            ]}
          >
            {opts.confirmText}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderDialog = (opts: ConfirmOptions) => (
    <View style={[styles.dialogContainer, { backgroundColor: theme.colors.card }]}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: theme.colors.foreground }]}
      >
        {opts.title}
      </Text>
      {opts.message ? (
        <Text style={[styles.message, { color: theme.colors.mutedForeground }]}>
          {opts.message}
        </Text>
      ) : null}
      <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
      <View style={styles.dialogButtons}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.dialogButton, { borderRightColor: theme.colors.border }]}
          onPress={handleCancel}
        >
          <Text style={[styles.dialogButtonText, { color: theme.colors.foreground }]}>
            {opts.cancelText}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.dialogButton, { borderRightWidth: 0 }]}
          onPress={handleConfirm}
        >
          <Text
            style={[
              styles.dialogButtonText,
              { color: opts.isDestructive ? theme.colors.destructive : theme.colors.primary },
            ]}
          >
            {opts.confirmText}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderDrawer = (opts: ConfirmOptions) => (
    <View
      style={[
        styles.drawerContainer,
        { backgroundColor: theme.colors.card, borderRadius: theme.borderRadius.xl },
      ]}
    >
      <View
        accessible={false}
        importantForAccessibility="no"
        style={[styles.drawerHandle, { backgroundColor: theme.colors.border }]}
      />
      <Text
        accessibilityRole="header"
        style={[styles.drawerTitle, { color: theme.colors.foreground }]}
      >
        {opts.title}
      </Text>
      {opts.message ? (
        <Text style={[styles.drawerMessage, { color: theme.colors.mutedForeground }]}>
          {opts.message}
        </Text>
      ) : null}
      <TouchableOpacity
        accessibilityRole="button"
        style={[
          styles.drawerAction,
          {
            backgroundColor: opts.isDestructive ? theme.colors.destructive : theme.colors.primary,
          },
        ]}
        onPress={handleConfirm}
      >
        <Text
          style={[
            styles.drawerActionText,
            {
              color: opts.isDestructive
                ? theme.colors.destructiveForeground
                : theme.colors.primaryForeground,
            },
          ]}
        >
          {opts.confirmText}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        style={[styles.drawerAction, { backgroundColor: theme.colors.secondary }]}
        onPress={handleCancel}
      >
        <Text style={[styles.drawerActionText, { color: theme.colors.secondaryForeground }]}>
          {opts.cancelText}
        </Text>
      </TouchableOpacity>
    </View>
  );

  const type = options?.type ?? "dialog";

  return (
    <ConfirmContext.Provider value={{ showConfirm, hideConfirm }}>
      {children}
      <ThemedModal
        visible={visible && !!options}
        onClose={handleCancel}
        dismissOnOverlayPress
        overlayStyle={type === "drawer" ? styles.drawerOverlay : undefined}
        style={type === "drawer" ? styles.drawerModal : undefined}
      >
        {options
          ? type === "alert"
            ? renderAlert(options)
            : type === "drawer"
              ? renderDrawer(options)
              : renderDialog(options)
          : null}
      </ThemedModal>
    </ConfirmContext.Provider>
  );
};

const styles = StyleSheet.create({
  drawerOverlay: {
    justifyContent: "flex-end",
    alignItems: "stretch",
    padding: 0,
  },
  drawerModal: {
    maxWidth: "100%",
    backgroundColor: "transparent",
  },
  alertContainer: {
    width: Math.min(SCREEN_WIDTH - 48, 320),
    borderRadius: 14,
    padding: 22,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
      },
      android: { elevation: 5 },
    }),
  },
  dialogContainer: {
    width: Math.min(SCREEN_WIDTH - 48, 340),
    borderRadius: 16,
    padding: 20,
    overflow: "hidden",
  },
  drawerContainer: {
    width: "100%",
    padding: 24,
    paddingBottom: Platform.OS === "ios" ? 40 : 24,
  },
  drawerHandle: {
    width: 36,
    height: 5,
    borderRadius: 3,
    alignSelf: "center",
    marginBottom: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 8,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 20,
  },
  drawerTitle: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "center",
  },
  drawerMessage: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 24,
  },
  divider: {
    height: 1,
    marginVertical: 16,
    marginHorizontal: -20,
  },
  alertButtons: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  button: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmButton: {
    borderWidth: 0,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "500",
  },
  dialogButtons: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
  dialogButton: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
  },
  dialogButtonText: {
    fontSize: 17,
    fontWeight: "500",
  },
  drawerAction: {
    width: "100%",
    minHeight: 48,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  drawerActionText: {
    fontSize: 17,
    fontWeight: "600",
  },
});
