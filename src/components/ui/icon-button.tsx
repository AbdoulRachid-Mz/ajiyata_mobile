import React from "react";
import { Pressable, StyleProp, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/contexts/theme-context";

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  /** Required: an icon alone says nothing to a screen reader. */
  label: string;
  onPress: () => void;
  color?: string;
  backgroundColor?: string;
  size?: number;
  disabled?: boolean;
  /** Set for on/off buttons. */
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Round 44 pt icon button. */
export function IconButton({
  icon,
  label,
  onPress,
  color,
  backgroundColor = "transparent",
  size = 24,
  disabled = false,
  selected,
  style,
}: IconButtonProps) {
  const { theme } = useTheme();
  const side = theme.touchTarget.comfortable;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      style={({ pressed }) => [
        {
          width: side,
          height: side,
          borderRadius: side / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor,
          opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color ?? theme.colors.foreground} />
    </Pressable>
  );
}
