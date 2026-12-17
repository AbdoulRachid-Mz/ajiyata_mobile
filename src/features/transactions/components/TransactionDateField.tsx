import React, { useState } from "react";
import { Platform, TouchableOpacity, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "@/components/ui/text";

const LOCALES: Record<string, string> = {
  fr: "fr-FR",
  en: "en-US",
  ar: "ar-EG",
  ha: "ha-NG",
  zrm: "fr-FR",
};

/** Localized date field with native picker (Phase 6). */
export function TransactionDateField({
  value,
  onChange,
}: {
  value: Date;
  onChange: (d: Date) => void;
}) {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const [show, setShow] = useState(false);
  const locale = LOCALES[i18n.language?.slice(0, 2) ?? "fr"] ?? "fr-FR";
  const display = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(value);

  return (
    <View style={{ marginBottom: theme.spacing.lg, gap: theme.spacing.xs }}>
      <ThemedText variant="sm" weight="medium">
        {t("finance.date")}
      </ThemedText>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => setShow(true)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: theme.spacing.sm,
          backgroundColor: theme.colors.card,
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: theme.borderRadius.md,
          paddingHorizontal: theme.spacing.md,
          minHeight: theme.touchTarget.comfortable,
        }}
      >
        <Ionicons name="calendar-outline" size={20} color={theme.colors.mutedForeground} />
        <ThemedText variant="base" style={{ flex: 1 }}>
          {display}
        </ThemedText>
        <Ionicons name="chevron-down" size={18} color={theme.colors.mutedForeground} />
      </TouchableOpacity>
      {show ? (
        <DateTimePicker
          value={value}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_e, d) => {
            setShow(Platform.OS === "ios");
            if (d) onChange(d);
          }}
        />
      ) : null}
    </View>
  );
}
