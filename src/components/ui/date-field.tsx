import React, { useState } from "react";
import { Platform, TouchableOpacity, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import { formatDate } from "@/lib/formatters/date";
import ThemedText from "./text";

interface DateFieldProps {
  label: string;
  value: Date | null;
  onChange: (date: Date) => void;
  /** Makes the field optional: shows a button that empties it. */
  onClear?: () => void;
  placeholder?: string;
  minimumDate?: Date;
}

/** Date field with the native picker, with the same look as TextInput. */
export function DateField({
  label,
  value,
  onChange,
  onClear,
  placeholder,
  minimumDate,
}: DateFieldProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [show, setShow] = useState(false);
  const display = value ? formatDate(value, "long") : (placeholder ?? "");
  const canClear = !!onClear && !!value;

  return (
    <View style={{ gap: theme.spacing.xs }}>
      <ThemedText variant="sm" weight="medium">
        {label}
      </ThemedText>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: theme.colors.card,
          borderWidth: 1,
          borderColor: theme.colors.input,
          borderRadius: theme.borderRadius.md,
        }}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${display}`}
          onPress={() => setShow(true)}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: theme.spacing.sm,
            paddingHorizontal: theme.spacing.md,
            minHeight: theme.touchTarget.comfortable,
          }}
        >
          <Ionicons name="calendar-outline" size={20} color={theme.colors.mutedForeground} />
          <ThemedText color={value ? "foreground" : "mutedForeground"} style={{ flex: 1 }}>
            {display}
          </ThemedText>
          {canClear ? null : (
            <Ionicons name="chevron-down" size={18} color={theme.colors.mutedForeground} />
          )}
        </TouchableOpacity>
        {canClear ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`${t("common.clear")}: ${label}`}
            onPress={() => {
              setShow(false);
              onClear();
            }}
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
      {show ? (
        <DateTimePicker
          value={value ?? minimumDate ?? new Date()}
          mode="date"
          minimumDate={minimumDate}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(event, date) => {
            setShow(Platform.OS === "ios");
            if (date && event.type !== "dismissed") onChange(date);
          }}
        />
      ) : null}
    </View>
  );
}
