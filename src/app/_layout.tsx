import { useState } from "react";
import { Stack } from "expo-router";
import { ThemeProvider } from "@/contexts/theme-context";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/configs/query-client";
import { MigrationLoader } from "@/components/MigrationLoader";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SyncProvider } from "@/contexts/sync-context";
import { NotificationProvider } from "@/contexts/notification-context";
import { AuthProvider } from "@/contexts/auth-context";
import { PermissionProvider } from "@/contexts/permission-context";
import { AdminProvider } from "@/contexts/admin-context";
import { AppConfigProvider } from "@/contexts/app-config-context";
import { UsageProvider } from "@/contexts/usage-context";
import { AppPolicyGate } from "@/components/app-management/AppPolicyGate";
import Toast from "react-native-toast-message";
import { toastConfig } from "@/configs/toast-config";
import { AppLock } from "@/components/auth/app-lock";
import { AnimatedSplashScreen } from "@/components/animations/AnimatedSplashScreen";
import { ConfirmProvider } from "@/components/ui/confirm";
import { RatingPromptHost } from "@/components/rating/RatingPromptHost";
import { useWidgetSnapshotSync } from "@/hooks/use-widget-snapshot-sync";
import { useAutoRestore } from "@/hooks/use-auto-restore";

// ✅ IMPORTANT: Importer la configuration i18n
import "@/configs/i18n";

import "@/global.css";

function WidgetSnapshotSync() {
  useWidgetSnapshotSync();
  return null;
}

function AutoRestoreRunner() {
  useAutoRestore();
  return null;
}

export default function RootLayout() {
  const [isSplashAnimationDone, setIsSplashAnimationDone] = useState(false);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <ConfirmProvider>
              <AuthProvider>
                <AdminProvider>
                  <AppConfigProvider>
                    <UsageProvider>
                      <SyncProvider>
                        <PermissionProvider>
                          <NotificationProvider>
                            {/* Splash screen animé affiché au démarrage */}
                            {!isSplashAnimationDone && (
                              <AnimatedSplashScreen
                                onAnimationComplete={() => setIsSplashAnimationDone(true)}
                              />
                            )}

                            <AppLock />
                            <MigrationLoader>
                              <WidgetSnapshotSync />
                              <AutoRestoreRunner />
                              <AppPolicyGate>
                                <Stack
                                  screenOptions={{
                                    headerShown: false,
                                    animation: "slide_from_right",
                                  }}
                                />
                                <RatingPromptHost />
                              </AppPolicyGate>
                            </MigrationLoader>
                          </NotificationProvider>
                        </PermissionProvider>
                      </SyncProvider>
                    </UsageProvider>
                  </AppConfigProvider>
                </AdminProvider>
              </AuthProvider>
            </ConfirmProvider>
            <Toast config={toastConfig} position="top" topOffset={50} />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
