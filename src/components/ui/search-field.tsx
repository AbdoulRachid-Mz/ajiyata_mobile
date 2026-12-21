import React from "react";
import { TextInput as RNTextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";

interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
}

export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
}: SearchFieldProps) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const label = accessibilityLabel ?? placeholder ?? t("common.search");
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
      <Ionicons
        name="search-outline"
        size={18}
        color={theme.colors.mutedForeground}
        accessible={false}
        importantForAccessibility="no"
      />
      <RNTextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.mutedForeground}
        accessibilityLabel={label}
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="never"
        style={{
          flex: 1,
          color: theme.colors.foreground,
          fontSize: theme.typography.base,
          paddingVertical: 8,
          minHeight: theme.touchTarget.comfortable,
        }}
      />
      {value.length > 0 ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.clear")}
          onPress={() => onChangeText("")}
          hitSlop={8}
          style={{
            width: theme.touchTarget.comfortable,
            height: theme.touchTarget.comfortable,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="close-circle" size={20} color={theme.colors.mutedForeground} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
