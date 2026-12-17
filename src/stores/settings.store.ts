// src/stores/settings.store.ts

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import i18n, { SupportedLanguage, applyAppLanguage } from "@/configs/i18n";

interface SettingsState {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  isLoading: boolean;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: (i18n.language as SupportedLanguage) || "fr",
      isLoading: true,
      setLanguage: (lang: SupportedLanguage) => {
        // Changer la langue via le point d'entrée unique (i18n + RTL)
        applyAppLanguage(lang);
        set({ language: lang });
      },
    }),
    {
      name: "ajiya-settings-storage",
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => {
        console.log("📱 Settings Store - Rehydrating...");
        return (state) => {
          if (state) {
            console.log("📱 Settings Store - Rehydrated:", state.language);
            // Appliquer la langue sauvegardée (avec RTL au boot)
            if (state.language) {
              applyAppLanguage(state.language);
            }
          }
        };
      },
    }
  )
);
