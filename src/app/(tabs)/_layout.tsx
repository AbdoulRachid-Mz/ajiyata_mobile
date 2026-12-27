// src/app/(tabs)/_layout.tsx

import { usePathname, Tabs, useRouter } from "expo-router";
import { useTheme } from "@/contexts/theme-context";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, TouchableOpacity, View } from "react-native";
import ThemedText from "@/components/ui/text";
import LiquidGlass from "@/components/ui/liquid-glass";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBudgetNotifications, useSavingsNotifications } from "@/hooks/use-budget-notifications";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { Animated as RNAnimated } from "react-native";
import { useEffect, useRef, type ComponentProps } from "react";
import { useUIStore } from "@/stores/ui-store";
import { useTranslation } from "react-i18next";

const TAB_BAR_HEIGHT = 66;
const CREATE_BUTTON_SIZE = 50;

// Typed from the navigator itself: with `any`, the props renamed in Expo
// SDK 58 (navigation -> emitter, navigateToTab) only failed at the first press.
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

function CustomTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const { theme } = useTheme();
  const { isTabBarVisible, setTabBarVisible } = useUIStore();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const translateY = useRef(new RNAnimated.Value(0)).current;
  const pathname = usePathname();

  // Scrolling down hides the bar: another screen must start with it.
  useEffect(() => {
    setTabBarVisible(true);
  }, [pathname, setTabBarVisible]);

  useEffect(() => {
    const toValue = isTabBarVisible ? 0 : 150;
    if (reducedMotion) {
      translateY.setValue(toValue);
      return;
    }
    RNAnimated.timing(translateY, {
      toValue,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [isTabBarVisible, reducedMotion, translateY]);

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

  const bottomMargin = Math.max(insets.bottom, 12);

  return (
    <RNAnimated.View
      style={[styles.tabBarWrapper, { paddingBottom: bottomMargin, transform: [{ translateY }] }]}
      pointerEvents={isTabBarVisible ? "box-none" : "none"}
    >
      <LiquidGlass elevated accessibilityRole="tablist" style={styles.tabBar}>
        {(() => {
          // Explicit whitelist: exactly these 4 routes may ever appear in the
          // bar. Settings/About (and any future hidden route) can never leak
          // in, regardless of their `href` option.
          const VISIBLE_TABS = ["dashboard", "transactions", "budgets", "goals"];
          const visibleRoutes = state.routes.filter((route) => VISIBLE_TABS.includes(route.name));
          const activeKey = state.routes[state.index]?.key;

          const items = visibleRoutes.map((route, index) => {
            const { options } = descriptors[route.key];
            const isFocused = activeKey === route.key;

            const onPress = () => {
              const event = emitter.emit({
                type: "tabPress",
                target: route.key,
                canPreventDefault: true,
              });

              if (!isFocused && !event.defaultPrevented) {
                navigateToTab(route.key);
              }
            };

            const onLongPress = () => {
              emitter.emit({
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
                accessibilityRole="tab"
                accessibilityLabel={options.tabBarAccessibilityLabel || label}
                accessibilityState={{ selected: isFocused }}
                testID={(options as any).tabBarTestID}
                onPress={onPress}
                onLongPress={onLongPress}
                style={styles.tabItem}
              >
                <View
                  style={[
                    styles.iconContainer,
                    isFocused && {
                      backgroundColor: theme.colors.primary + "1F",
                    },
                  ]}
                >
                  <Ionicons name={iconName as any} size={22} color={color} accessible={false} />
                </View>
                <ThemedText
                  weight={isFocused ? "semibold" : "medium"}
                  numberOfLines={1}
                  style={{
                    fontSize: 11,
                    color: color,
                    marginTop: 2,
                  }}
                >
                  {label}
                </ThemedText>
              </TouchableOpacity>
            );
          });

          items.splice(
            2,
            0,
            <Pressable
              key="create"
              accessibilityRole="button"
              accessibilityLabel={t("transactions.create")}
              onPress={() => router.push("/transaction-create")}
              hitSlop={6}
              style={({ pressed }) => [
                styles.createButton,
                {
                  backgroundColor: theme.colors.primary,
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                },
              ]}
            >
              <Ionicons
                name="add"
                size={28}
                color={theme.colors.primaryForeground}
                accessible={false}
              />
            </Pressable>
          );
          return items;
        })()}
      </LiquidGlass>
    </RNAnimated.View>
  );
}

export default function TabsLayout() {
  // Appeler les hooks ici une seule fois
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
  tabBarWrapper: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  tabBar: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    maxWidth: 520,
    height: TAB_BAR_HEIGHT,
    paddingHorizontal: 6,
    borderRadius: TAB_BAR_HEIGHT / 2,
  },
  tabItem: {
    flex: 1,
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  iconContainer: {
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: 14,
  },
  createButton: {
    width: CREATE_BUTTON_SIZE,
    height: CREATE_BUTTON_SIZE,
    borderRadius: CREATE_BUTTON_SIZE / 2,
    marginHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
});
