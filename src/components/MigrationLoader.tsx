import React from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View, useColorScheme } from "react-native";
import { useDatabaseMigrations } from "@/db";

interface MigrationLoaderProps {
  children: React.ReactNode;
}

/** Shown before the theme provider is mounted: follows the system scheme. */
export function MigrationLoader({ children }: MigrationLoaderProps) {
  const { success, error } = useDatabaseMigrations();
  const { t } = useTranslation();
  const dark = useColorScheme() === "dark";

  if (success) return <>{children}</>;

  const text = { color: dark ? "#F5F5F5" : "#1F2937" };
  return (
    <View style={[styles.container, { backgroundColor: dark ? "#0B0F0D" : "#FFFFFF" }]}>
      {error ? (
        <>
          <Text style={[styles.title, text]} accessibilityRole="alert">
            {t("app.database_error")}
          </Text>
          <Text style={[styles.text, text]}>{t("app.database_error_hint")}</Text>
          <Text style={[styles.detail, text]} selectable>
            {error.message}
          </Text>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" />
          <Text style={[styles.text, text]}>{t("app.database_loading")}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 12 },
  title: { fontSize: 18, fontWeight: "600", textAlign: "center" },
  text: { fontSize: 15, textAlign: "center" },
  detail: { fontSize: 12, textAlign: "center", opacity: 0.7 },
});
