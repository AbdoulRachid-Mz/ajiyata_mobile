import { useEffect } from "react";
import { useRouter } from "expo-router";
import { useAppStore } from "@/stores/app-store";
import { ActivityIndicator, View } from "react-native";
import { useTheme } from "@/contexts/theme-context";
import { useAuth } from "@/contexts/auth-context";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function Index() {
  const { theme } = useTheme();
  const router = useRouter();
  const { currentUser } = useAppStore();
  const { isInitialized, isAuthenticated } = useAuth();

  useEffect(() => {
    const checkState = async () => {
      // Wait until the auth layer has initialized before routing.
      if (!isInitialized) return;
      if (currentUser || isAuthenticated) {
        router.replace("/(tabs)/dashboard");
        return;
      }
      // Vérifier si l'onboarding a déjà été effectué
      const completed = await AsyncStorage.getItem("hasCompletedOnboarding");
      if (completed === "true") {
        // L'utilisateur a déjà fait l'onboarding -> aller directement au login
        router.replace("/auth/login");
      } else {
        router.replace("/onboarding");
      }
    };
    checkState();
  }, [currentUser, isInitialized, isAuthenticated, router]);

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
