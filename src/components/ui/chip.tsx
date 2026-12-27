import React from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import ThemedText from "@/components/ui/text";
import { useTheme } from "@/contexts/theme-context";

interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Several chips can be on at once: a check mark shows which ones. */
  multiple?: boolean;
}

/** One choice among several, the same on every screen. */
export function Chip({ label, selected, onPress, disabled = false, multiple = false }: ChipProps) {
  const { theme } = useTheme();
  const color = selected ? theme.colors.primaryForeground : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole={multiple ? "checkbox" : "button"}
      accessibilityState={multiple ? { checked: selected, disabled } : { selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({
        minHeight: 40,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingHorizontal: 14,
        borderRadius: theme.borderRadius.full,
        borderWidth: 1,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
        backgroundColor: selected ? theme.colors.primary : theme.colors.card,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      {multiple && selected ? <Ionicons name="checkmark" size={16} color={color} /> : null}
      <ThemedText variant="sm" weight="semibold" numberOfLines={1} style={{ color }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function ChipRow({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  return (
    <View style={[{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm }, style]}>
      {children}
    </View>
  );
}
