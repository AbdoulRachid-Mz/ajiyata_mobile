import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import { useAppStore } from "@/stores/app-store";
import { ActivityIndicator, View } from "react-native";
import { useTheme } from "@/contexts/theme-context";
import { useAuth } from "@/contexts/auth-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ONBOARDING_SLIDES_SEEN_KEY,
  ONBOARDING_STORAGE_KEY,
  resolveEntryRoute,
} from "@/features/onboarding/onboarding-flow";
import { ensureLocalWorkspaceForAuthUser } from "@/features/onboarding/local-workspace";

export default function Index() {
  const { theme } = useTheme();
  const router = useRouter();
  const currentUser = useAppStore((s) => s.currentUser);
  const currentAccount = useAppStore((s) => s.currentAccount);
  const { isInitialized, isAuthenticated, user } = useAuth();
  const routedRef = useRef(false);

  useEffect(() => {
    if (!isInitialized) return;
    let cancelled = false;
    const checkState = async () => {
      if (routedRef.current) return;
      // Authenticated cloud sessions always materialize a local workspace
      // once (offline-first), without wiping existing local data.
      if (isAuthenticated && (!currentUser || !currentAccount)) {
        await ensureLocalWorkspaceForAuthUser(user);
      }
      if (cancelled) return;
      const store = useAppStore.getState();
      const completed = await AsyncStorage.getItem(ONBOARDING_STORAGE_KEY);
      if (cancelled) return;
      const slidesSeen = await AsyncStorage.getItem(ONBOARDING_SLIDES_SEEN_KEY);
      if (cancelled) return;
      const route = resolveEntryRoute({
        isInitialized,
        isAuthenticated,
        hasLocalSession: !!(store.currentUser || store.currentAccount),
        onboardingCompleted: completed === "true",
        onboardingSlidesSeen: slidesSeen === "true",
      });
      if (!route) return;
      routedRef.current = true;
      router.replace(route as any);
    };
    void checkState();
    return () => {
      cancelled = true;
    };
  }, [currentUser, currentAccount, isInitialized, isAuthenticated, user, router]);

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: theme.colors.background,
      }}
    >
      <ActivityIndicator size="large" color={theme.colors.primary} />
    </View>
  );
}
