// src/app/(tabs)/_layout.tsx

import { Tabs, useRouter } from "expo-router";
import { useTheme } from "@/contexts/theme-context";
import { Ionicons } from "@expo/vector-icons";
import { View, TouchableOpacity, StyleSheet, Platform } from "react-native";
import ThemedText from "@/components/ui/text";
import LiquidGlass from "@/components/ui/liquid-glass";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDailyReminders } from "@/hooks/use-daily-reminders";
import { useBudgetNotifications, useSavingsNotifications } from "@/hooks/use-budget-notifications";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { Animated as RNAnimated } from "react-native";
import { useEffect, useRef } from "react";
import { useUIStore } from "@/stores/ui-store";
import { useTranslation } from "react-i18next";

const TAB_BAR_CONTENT_HEIGHT = 62;
const CENTER_BUTTON_SIZE = 56;
// Headroom kept inside the bar wrapper so the raised create button renders
// and receives touches above the glass surface without being clipped.
const CENTER_BUTTON_OVERHANG = 22;

function CustomTabBar({ state, descriptors, navigation }: any) {
  const { theme } = useTheme();
  const { isTabBarVisible } = useUIStore();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const translateY = useRef(new RNAnimated.Value(0)).current;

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

  const bottomPadding = Math.max(insets.bottom, Platform.OS === "ios" ? 10 : 8);

  return (
    <RNAnimated.View
      style={[
        styles.tabBarWrapper,
        { paddingTop: CENTER_BUTTON_OVERHANG, transform: [{ translateY }] },
      ]}
      pointerEvents={isTabBarVisible ? "box-none" : "none"}
    >
      <LiquidGlass
        elevated
        accessibilityRole="tablist"
        style={[
          styles.tabBar,
          {
            height: TAB_BAR_CONTENT_HEIGHT + bottomPadding,
            paddingBottom: bottomPadding,
            borderColor: theme.colors.border,
          },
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
                      backgroundColor: theme.colors.primary + "50",
                      borderRadius: 16,
                    },
                  ]}
                >
                  <Ionicons name={iconName as any} size={24} color={color} />
                </View>
                <ThemedText
                  weight={isFocused ? "semibold" : "medium"}
                  numberOfLines={1}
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

          // Reserve the central slot between Transactions and Budgets; the
          // raised create button is rendered by the wrapper above the glass.
          items.splice(2, 0, <View key="center-slot" style={styles.centerSlot} />);
          return items;
        })()}
      </LiquidGlass>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t("transactions.create")}
        onPress={() => router.push("/transaction-create")}
        activeOpacity={0.85}
        hitSlop={4}
        style={styles.centerButtonTouchable}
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
  tabBarWrapper: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  tabBar: {
    flexDirection: "row",
    width: "100%",
    borderWidth: 0,
    borderTopWidth: 0.5,
    borderBottomWidth: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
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
  centerSlot: {
    flex: 1,
  },
  centerButtonTouchable: {
    position: "absolute",
    top: 0,
    left: "50%",
    marginLeft: -(CENTER_BUTTON_SIZE / 2),
    width: CENTER_BUTTON_SIZE,
    height: CENTER_BUTTON_SIZE,
    borderRadius: CENTER_BUTTON_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  centerButton: {
    width: CENTER_BUTTON_SIZE,
    height: CENTER_BUTTON_SIZE,
    borderRadius: CENTER_BUTTON_SIZE / 2,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
});
