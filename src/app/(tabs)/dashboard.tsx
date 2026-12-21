import React from "react";
import { View } from "react-native";
import { useAppStore } from "@/stores/app-store";
import { useTheme } from "@/contexts/theme-context";
import { PersonalDashboard } from "@/components/screens/dashboard/PersonalDashboard";
import { BusinessDashboard } from "@/components/screens/dashboard/BusinessDashboard";
import { FamilyDashboard } from "@/components/screens/dashboard/FamilyDashboard";
import { ScreenGuide } from "@/components/ui/screen-guide";

export default function DashboardScreen() {
  const { theme } = useTheme();
  const currentAccount = useAppStore((s) => s.currentAccount);

  const body =
    currentAccount?.type === "business" ? (
      <BusinessDashboard />
    ) : currentAccount?.type === "family" ? (
      <FamilyDashboard />
    ) : (
      <PersonalDashboard />
    );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScreenGuide screenId="dashboard" />
      {body}
    </View>
  );
}
