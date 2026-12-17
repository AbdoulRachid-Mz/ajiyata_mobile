# 08 — I18N & ACCESSIBILITY REPORT (Phase 9)

## 1. Parité des 5 Langues (`fr`, `en`, `ar`, `ha`, `zrm`)
- Ajout des 25 nouvelles clés `transfers.*` dans les 5 fichiers `src/locales/<lang>/translation.json`.
- Vérification automatisée par `tests/i18n/locale-parity.test.ts` (parité des clés, valeurs non vides, variables d'interpolation) : **PASS**.

## 2. RTL & Accessibilité
- Les nouveaux composants (`ScreenHeader`, `SectionHeader`, `transfer-create.tsx`, `transfers.tsx`) utilisent `backIconName()` / `forwardIconName()` (`src/lib/rtl.ts`), des cibles tactiles minimales de `44px` (`theme.touchTarget.comfortable`) et `accessibilityRole`.
- **Non vérifié sur appareil :** rendu visuel RTL en arabe et tailles de police système sur Android/iOS.
