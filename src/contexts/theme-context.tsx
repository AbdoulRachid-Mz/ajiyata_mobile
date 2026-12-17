// @/contexts/theme-context.tsx

import { darkTheme, lightTheme, Theme, ThemeMode } from "@/constants/theme";
import { createContext, ReactNode, useContext, useMemo, useState, useEffect } from "react";
import { Appearance } from "react-native";
import { useLocalStorage } from "@/hooks/use-local-storage";

interface ThemeContextType {
  mode: ThemeMode;
  theme: Theme;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  themeLoading: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const getSystemTheme = (): "light" | "dark" => {
  return Appearance.getColorScheme() === "dark" ? "dark" : "light";
};

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const {
    storedValue: mode,
    setValue: setMode,
    loading: themeLoading,
  } = useLocalStorage<ThemeMode>("app-theme-mode", "system");

  // Track the OS scheme in state so resolution is reactive without
  // writing storage on every OS change (previous setMode("system") hack
  // could thrash re-renders and lose the resolved theme on switch).
  const [systemScheme, setSystemScheme] = useState<"light" | "dark">(getSystemTheme);

  useEffect(() => {
    const subscription = Appearance.addChangeListener(({ colorScheme }) => {
      setSystemScheme(colorScheme === "dark" ? "dark" : "light");
    });
    return () => subscription.remove();
  }, []);

  const resolvedTheme = useMemo(() => {
    const activeMode = mode === "system" ? systemScheme : mode;
    return activeMode === "dark" ? darkTheme : lightTheme;
  }, [mode, systemScheme]);

  const isDark = resolvedTheme === darkTheme;

  const toggleTheme = () => {
    setMode(isDark ? "light" : "dark");
  };

  const value: ThemeContextType = {
    mode,
    theme: resolvedTheme,
    isDark,
    setMode,
    toggleTheme,
    themeLoading,
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
