import React from "react";
import { TextInput as RNTextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/contexts/theme-context";

interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
}

export function SearchField({ value, onChangeText, placeholder }: SearchFieldProps) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: theme.colors.card,
        borderWidth: theme.borders.thin,
        borderColor: theme.colors.border,
        borderRadius: theme.borderRadius.lg,
        paddingHorizontal: theme.spacing.sm,
        minHeight: theme.touchTarget.comfortable,
        gap: theme.spacing.xs,
      }}
    >
      <Ionicons name="search-outline" size={18} color={theme.colors.mutedForeground} />
      <RNTextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.mutedForeground}
        style={{
          flex: 1,
          color: theme.colors.foreground,
          fontSize: theme.typography.sm,
          paddingVertical: 8,
        }}
      />
      {value.length > 0 ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onChangeText("")}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Ionicons name="close-circle" size={18} color={theme.colors.mutedForeground} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
