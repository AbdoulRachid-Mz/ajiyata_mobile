// src/app/(tabs)/_layout.tsx

import { Tabs, useRouter } from "expo-router";
import { useTheme } from "@/contexts/theme-context";
import { Ionicons } from "@expo/vector-icons";
import { View, TouchableOpacity, StyleSheet, Platform } from "react-native";
import ThemedText from "@/components/ui/text";
import { useDailyReminders } from "@/hooks/use-daily-reminders";
import { useBudgetNotifications, useSavingsNotifications } from "@/hooks/use-budget-notifications";
import { Animated as RNAnimated } from "react-native";
import { useEffect, useRef } from "react";
import { useUIStore } from "@/stores/ui-store";
import { useTranslation } from "react-i18next";

function CustomTabBar({ state, descriptors, navigation }: any) {
  const { theme } = useTheme();
  const { isTabBarVisible } = useUIStore();
  const { t } = useTranslation();
  const router = useRouter();
  const translateY = useRef(new RNAnimated.Value(0)).current;

  useEffect(() => {
    RNAnimated.timing(translateY, {
      toValue: isTabBarVisible ? 0 : 150,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [isTabBarVisible]);

  // Mapping des noms de routes vers les clés de traduction
  const routeToKey: Record<string, string> = {
    dashboard: "tabs.home",
    transactions: "tabs.transactions",
    budgets: "tabs.budgets",
    goals: "tabs.goals",
  };

  // Mapping des noms de routes vers les icônes
  const routeToIcon: Record<string, { focused: string; unfocused: string }> = {
    dashboard: { focused: "home", unfocused: "home-outline" },
    transactions: { focused: "list", unfocused: "list-outline" },
    budgets: { focused: "pie-chart", unfocused: "pie-chart-outline" },
    goals: { focused: "trophy", unfocused: "trophy-outline" },
  };

  return (
    <RNAnimated.View
      style={[
        styles.tabBar,
        {
          backgroundColor: theme.colors.card,
          borderTopColor: theme.colors.border,
          transform: [{ translateY }],
        },
        theme.shadows.md,
      ]}
    >
      {(() => {
        // Explicit whitelist: exactly these 4 routes may ever appear in the
        // bar. Settings/About (and any future hidden route) can never leak
        // in, regardless of their `href` option.
        const VISIBLE_TABS = ["dashboard", "transactions", "budgets", "goals"];
        const visibleRoutes = state.routes.filter((route: any) =>
          VISIBLE_TABS.includes(route.name)
        );
        const activeKey = state.routes[state.index]?.key;

        const items = visibleRoutes.map((route: any, index: number) => {
          const { options } = descriptors[route.key];
          const isFocused = activeKey === route.key;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: "tabLongPress",
              target: route.key,
            });
          };

          const iconData = routeToIcon[route.name] || {
            focused: "ellipse",
            unfocused: "ellipse-outline",
          };
          const iconName = isFocused ? iconData.focused : iconData.unfocused;
          const label = routeToKey[route.name] ? t(routeToKey[route.name]) : route.name;

          const color = isFocused ? theme.colors.primary : theme.colors.mutedForeground;

          return (
            <TouchableOpacity
              key={index}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={(options as any).tabBarTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.tabItem}
            >
              <View
                style={[
                  styles.iconContainer,
                  isFocused && {
                    backgroundColor: theme.colors.primary + "50",
                    borderRadius: 16,
                  },
                ]}
              >
                <Ionicons name={iconName as any} size={24} color={color} />
              </View>
              <ThemedText
                weight={isFocused ? "semibold" : "medium"}
                style={{
                  fontSize: 11,
                  color: color,
                  marginTop: 4,
                }}
              >
                {label}
              </ThemedText>
            </TouchableOpacity>
          );
        });

        // Elevated central create action (Phase J navigation target)
        const centerButton = (
          <TouchableOpacity
            key="center-create"
            accessibilityRole="button"
            accessibilityLabel="+"
            onPress={() => router.push("/transaction-create")}
            style={styles.centerItem}
          >
            <View
              style={[
                styles.centerButton,
                {
                  backgroundColor: theme.colors.primary,
                  borderColor: theme.colors.background,
                },
                theme.shadows.lg,
              ]}
            >
              <Ionicons name="add" size={28} color={theme.colors.primaryForeground} />
            </View>
          </TouchableOpacity>
        );
        items.splice(2, 0, centerButton);
        return items;
      })()}
    </RNAnimated.View>
  );
}

export default function TabsLayout() {
  // Appeler les hooks ici une seule fois
  useDailyReminders();
  useBudgetNotifications();
  useSavingsNotifications();

  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: "tabs.home",
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{
          title: "tabs.transactions",
        }}
      />
      <Tabs.Screen
        name="budgets"
        options={{
          title: "tabs.budgets",
        }}
      />
      <Tabs.Screen
        name="goals"
        options={{
          title: "tabs.goals",
        }}
      />
      {/* Hidden from tab bar; reachable via header/settings navigation */}
      <Tabs.Screen name="settings" options={{ href: null, title: "tabs.settings" }} />
      <Tabs.Screen name="about" options={{ href: null, title: "tabs.about" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    height: Platform.OS === "ios" ? 90 : 85,
    paddingBottom: Platform.OS === "ios" ? 10 : 5,
    borderTopWidth: 0.5,
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  tabItem: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingTop: 8,
    minHeight: 44,
  },
  iconContainer: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 20,
  },
  centerItem: {
    flex: 1,
    alignItems: "center",
  },
  centerButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -22,
  },
});
