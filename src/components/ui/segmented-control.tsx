import React from "react";
import { Pressable, StyleProp, View, ViewStyle } from "react-native";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "./text";

interface SegmentedControlProps<T extends string> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Pill switch between a few exclusive choices. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  style,
}: SegmentedControlProps<T>) {
  const { theme } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          flexDirection: "row",
          backgroundColor: theme.colors.secondary,
          borderRadius: theme.borderRadius.full,
          padding: 4,
        },
        style,
      ]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 38,
              paddingHorizontal: theme.spacing.sm,
              borderRadius: theme.borderRadius.full,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: active ? theme.colors.primary : "transparent",
              opacity: pressed && !active ? 0.6 : 1,
            })}
          >
            <ThemedText
              variant="sm"
              weight="semibold"
              numberOfLines={1}
              style={{
                color: active ? theme.colors.primaryForeground : theme.colors.mutedForeground,
              }}
            >
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
