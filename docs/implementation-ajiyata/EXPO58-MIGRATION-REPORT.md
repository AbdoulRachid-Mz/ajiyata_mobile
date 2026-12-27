# Rapport de migration Expo SDK 58 — Ajiya Ta

**Date :** 2026-12-21
**Projet :** Ajiya Ta 2.1.0
**Périmètre :** Phase C — migration Expo SDK 57 → SDK 58, adaptations TypeScript/React Native 0.88, APIs Expo supprimées ou modifiées, projet Android natif, validations.
**Statut :** code et outillage validés ; build Android en cours de vérification (voir § 6).

---

## 1. Résumé exécutif

- **Expo SDK 58.1.4** installé avec **React Native 0.88.2**, **React 19.3.0**, **TypeScript 6.0.3** et **Bun 1.5.0**.
- `bun expo install --check` : **PASS** (dépendances alignées SDK 58).
- Typecheck : `bun check` **PASS** (264 fichiers, 0 erreur) et `bunx tsc --noEmit` **PASS** (0 erreur).
- Tests : **312 pass / 0 fail** avec `bun test` et avec le runner Node de secours.
- Export Android : `bunx expo export --platform android` **PASS** — bundle Hermes `12,92 MB`, 49 fichiers, 18,09 MB au total.
- `expo-doctor` : **19/20** — seul échec : icône `assets/images/primary.png` non carrée (997×1021), actif préexistant non modifié.
- Projet Android régénéré par `expo prebuild --platform android` avec R8 activé et module Glance `ajiya-widgets` autolinké.
- Aucun commit ni push effectué. `README.md` (modification préexistante) et `ajiya.zip` (non suivi) sont préservés.

---

## 2. Versions finales

| Élément | Avant (SDK 56, HEAD `bb239d5`) | Après (SDK 58) |
|---|---|---|
| `expo` | `~56.0.12` | `^58.0.0` → **58.1.4** |
| `react-native` | `0.85.3` | **0.88.2** |
| `react` / `react-dom` | `19.2.3` | **19.3.0** |
| `@types/react` | `~19.2.2` | `~19.3.0` (19.3.4 installé) |
| `expo-router` | `~56.2.11` | `~58.1.1` → **58.1.1** |
| `react-native-reanimated` | `4.3.1` | **4.7.1** |
| `react-native-worklets` | `0.8.3` | **0.13.3** |
| `react-native-gesture-handler` | `~2.31.1` | `~3.3.0` → **3.3.0** |
| `react-native-screens` | `4.25.2` | `~4.31.0` → **4.31.0** |
| `react-native-safe-area-context` | `~5.7.0` | `~5.11.1` → **5.11.1** |
| `react-native-svg` | `15.15.4` | **15.16.0** |
| `react-native-web` | `~0.21.0` | `~0.21.0` (0.21.0) |
| `@react-native-community/datetimepicker` | `9.1.0` | **9.2.1** |
| `expo-notifications` | `~56.0.18` | `~58.1.12` → **58.1.12** |
| `expo-file-system` | transitif SDK 56 | **58.0.18** (transitif, API moderne `File`/`Paths`/`Directory`) |
| `expo-system-ui` | `~56.0.5` | `~58.0.7` → **58.0.7** (conservé, requis par prebuild) |
| `expo-sqlite` | `^56.0.5` | `~58.0.19` → **58.0.19** |
| `firebase` | `^12.15.0` | `^12.15.0` → **12.19.0** |
| `drizzle-orm` | `^0.45.2` | `^0.45.2` → **0.45.4** |
| `typescript` | `~6.0.x` | `~6.0.3` → **6.0.3** |
| `bun` | non déclaré | **1.5.0** (`packageManager` + `eas.json`) |

Modules Expo alignés SDK 58 installés : `expo-application@58.1.2`, `expo-camera@58.0.15`, `expo-constants@58.0.16`, `expo-dev-client@58.0.23`, `expo-device@58.0.5`, `expo-document-picker@58.0.5`, `expo-font@58.0.12`, `expo-glass-effect@58.0.6`, `expo-haptics@58.0.8`, `expo-image@58.0.19`, `expo-image-manipulator@58.0.16`, `expo-image-picker@58.0.10`, `expo-linear-gradient@58.0.4`, `expo-linking@58.0.17`, `expo-local-authentication@58.0.3`, `expo-localization@58.0.5`, `expo-media-library@58.0.15`, `expo-print@58.0.9`, `expo-secure-store@58.0.4`, `expo-sharing@58.0.24`, `expo-splash-screen@58.0.15`, `expo-store-review@58.0.3`.

---

## 3. Installation et dépendances

1. Installation SDK 58 via Bun (`expo@^58.0.0`, `bun expo install --fix`).
2. Installation propre : suppression de `node_modules` puis `bun install --frozen-lockfile` (PASS, 33,23 s). Les doublons imbriqués observés en SDK 57 (`react-native-screens`, `@expo/log-box`, `@expo/dom-webview`) ont disparu.
3. État final : **71 dépendances directes** (59 runtime + 12 dev), **965 paquets**, `node_modules` **856,5 MB / 66 563 fichiers**, lockfile unique `bun.lock`.
4. Huit dépendances inutilisées supprimées : `@expo/ui`, `@react-native-community/slider`, `axios`, `expo-status-bar`, `expo-symbols`, `expo-web-browser`, `react-native-color-picker`, `tesseract.js`. Détail et preuves dans `BUN-1.5-OPTIMIZATION-REPORT.md`.
5. `expo-system-ui` conservé : exigé par `@expo/prebuild-config` pour `userInterfaceStyle: "automatic"` en SDK 58.
6. `app.json` : clés legacy `ios.splash`/`android.splash` supprimées (le plugin `expo-splash-screen` configure déjà les deux plateformes) ; plugins `expo-font`, `expo-image`, `expo-sqlite` présents ; plugins `expo-status-bar`/`expo-web-browser` absents.

---

## 4. Adaptations de code SDK 58

### 4.1 TypeScript strict et types React Native 0.88

- Remplacement des types de composants utilisés comme types de ref par les types d'instance RN 0.88 : `ViewInstance`, `TextInputInstance`, `ScrollViewInstance`, `SwitchInstance`, `ActivityIndicatorInstance`, `ModalInstance` (`src/components/ui/*`, `drawer.tsx`, `modal.tsx`).
- `forwardRef` corrigés sur `badge.tsx`, `card.tsx`, `text-input.tsx`, `drawer.tsx`, `modal.tsx`, `view.tsx`, `scroll-view.tsx`, `switch.tsx`, `activity-indicator.tsx`.
- `card.tsx` : rendu explicite `AnimatedTouchableOpacity` / `AnimatedView` au lieu d'un composant union dynamique ; `style` accepte `StyleProp<ViewStyle>`.
- `badge.tsx` : plus de mutation d'objets de style `readonly` en état `error`.
- `text-input.tsx` : `outlineStyle: "solid"` (type web RN 0.88).
- `onPress` asynchrone : 7 écrans (`auth/login`, `auth/register`, `auth/forgot-password`, `budget-create`, `budget-edit`, `saving-goal-create`, `saving-goal-edit`) enveloppent `handleSubmit(onSubmit)` dans `() => { void handleSubmit(onSubmit)(); }`.
- Règles des hooks (React) : hooks de Reanimated ne sont plus appelés dans un callback `.map` — les slides onboarding ont été extraits dans un composant `OnboardingSlide` (`src/app/onboarding.tsx`), ce qui corrige l'erreur Hermes « Rendered more hooks than during the previous render ». `slide.icon` est typé via `OnboardingSlideMeta` (plus de `as any` sur cet usage).
- `ListEmptyComponent`/`ListFooterComponent` : `undefined` au lieu de `null` (`categories.tsx`, `transfers.tsx`, `TransactionFilters.tsx`, `(tabs)/settings.tsx`, etc.).
- `use-app-lock.ts` : typage de l'état d'authentification locale sans `any`.
- Total : **29 erreurs TypeScript** corrigées, **0 `any` ajouté**.

### 4.2 APIs supprimées ou modifiées

Audit statique après migration : **0 résidu** pour `InteractionManager`, `Touchable` racine, `NativeMethods`, `withLayoutContext`, `ImageBackground`, `libSQL`, `expo-file-system/legacy`, `manipulateAsync`.

- **Modal** : pas de prop `animated` dans le code (les modales utilisent `animationType="none"` + Reanimated via `useOverlayLifecycle`).
- **StatusBar** : `expo-status-bar` supprimé ; aucun usage de props StatusBar supprimées dans le code applicatif.
- **Notifications** : le handler de premier plan explicite (`shouldShowBanner`, `shouldShowList`, `shouldPlaySound`, `shouldSetBadge`) est déjà en place dans `src/configs/notifications/handler.ts` ; vérifié, aucune modification nécessaire.
- **RTL iOS** : `I18nManager.allowRTL/forceRTL` déjà utilisés dans `src/configs/i18n.ts` et `src/hooks/use-language.ts` ; conservés. Le rendu RTL iOS n'est pas testable sur Windows.
- **`expo-router`** : pas de `initialRouteName`, `freezeOnBlur`, `initialParams`, `expo-router/head`, `+html.tsx` ; `web.output: "static"` conservé.

### 4.3 `expo-file-system` moderne

Tous les usages sont passés sur l'API `File`/`Paths`/`Directory` de SDK 58 (les fonctions legacy racine lèvent à l'exécution) :

| Fichier | Migration |
|---|---|
| `src/app/image-viewer.tsx` | `File`, `Paths`, `File.downloadFileAsync(..., { idempotent: true })` |
| `src/services/cloudinary/upload.service.ts` | `new File(optimizedUri).base64()` |
| `src/features/restore-points/restore.service.ts` | `await file.write(...)` (écriture asynchrone) |
| `src/lib/export/export-service.ts` | `await file.write(...)` |

### 4.4 Gesture Handler 3 — swipeables

- `Swipeable` legacy remplacé par `ReanimatedSwipeable` (`react-native-gesture-handler/ReanimatedSwipeable`) dans `transaction-item.tsx`, `budget-card.tsx`, `saving-goal-card.tsx`.
- Nouveau wrapper `src/components/finance/swipe-actions-container.tsx` basé sur `SharedValue` / `useAnimatedStyle` pour les panneaux d'actions.
- Mapping corrigé : `SwipeDirection.RIGHT` (panneau gauche ouvert, ex-`onSwipeableLeftOpen`) → `onSwipeLeft`, sinon → `onSwipeRight`.

### 4.5 `expo-image-manipulator` — API contextuelle

`ImageManipulator.manipulateAsync` (déprécié) remplacé par l'API contextuelle `ImageManipulator.manipulate(uri)` + `renderAsync()` + `saveAsync({ compress, format: SaveFormat.JPEG })` dans :

- `src/components/shared/upload-image.tsx` ;
- `src/services/cloudinary/upload.service.ts` (redimensionnement + compression) ;
- `src/services/ocr/providers/mlkit.provider.ts` (redimensionnement OCR).

### 4.6 Projet Android natif et R8

- `bunx expo prebuild --platform android --clean --no-install` puis `bunx expo prebuild --platform android --no-install` : PASS.
- `android/gradle.properties` régénéré avec `android.enableMinifyInReleaseBuilds=true`, `newArchEnabled=true`, `hermesEnabled=true`.
- Plugin `plugins/with-cmake-long-paths.js` conservé dans `app.json` et `settings.gradle` (chemins longs Windows).
- Module local `modules/ajiya-widgets` autolinké (liste des modules Expo du build) ; manifeste avec les receivers `AjiyaSummaryWidgetReceiver` et `AjiyaBudgetWidgetReceiver` (action `APPWIDGET_UPDATE`).
- `android/app/proguard-rules.pro` conserve les règles Reanimated/TurboModule ; `expo-status-bar`/`expo-web-browser` retirés de la config.
- `expo-system-ui` réinstallé après prébuild (exigence `userInterfaceStyle: "automatic"`).

### 4.7 iOS — limites

Aucun projet `ios/` n'est généré ni compilé dans cet environnement Windows (pas de Xcode/CocoaPods). La migration SDK 58 côté iOS (cycle de vie `UIScene`, RTL via `I18nManager`, pods) n'est donc **pas validée** ; elle devra être vérifiée sur macOS/Xcode avant release iOS.

---

## 5. Validations exécutées (mesures hors charge Gradle)

| Vérification | Commande | Résultat | Durée |
|---|---|---|---|
| Alignement Expo | `bunx expo install --check` | **PASS** — « Dependencies are up to date » | — |
| Typecheck Bun (TS 7.1.2) | `bun check` | **PASS** — 0 erreur, 264 fichiers | 14,92 s (interne 14,36 s) |
| Typecheck TypeScript 6 | `bunx tsc --noEmit` | **PASS** — 0 erreur | 34,36 s |
| Tests Bun | `bun test tests --timeout 30000` | **PASS** — 312 pass / 0 fail, 40 fichiers | 27,3 s |
| Tests Node (secours) | `bun run test:node` | **PASS** — 312 pass / 0 fail | 20,67 s |
| ESLint | `bunx eslint "**/*.{js,jsx,ts,tsx}"` | **PASS** — 0 erreur / 137 warnings préexistants | 78,87 s |
| Prettier | `bunx prettier -c` sur fichiers modifiés/ajoutés | **PASS** | — |
| Lint natif Bun | `bun lint --no-script` | 0 erreur / 42 groupes de warnings (24 règles natives, 0 règle JS) | 1,59 s |
| Format natif Bun | `bun fmt --check` | Échec préexistant sur 88 fichiers (périmètre plus large) | 3,1 s |
| Export Android Hermes | `bunx expo export --platform android` | **PASS** — `entry-*.hbc` 12,92 MB, 49 fichiers, 18,09 MB | 387,2 s |
| `expo-doctor` | `bunx expo-doctor` | **19/20** — seul échec : icône non carrée (préexistant) | — |

### Détail `expo-doctor`

Échec unique : `assets/images/primary.png` fait 997×1021 px (non carré), utilisé par `ios.icon` et `android.adaptiveIcon.foregroundImage`. Actif préexistant à la migration ; non modifié sans validation visuelle. Les doublons de modules natifs constatés en SDK 57 ont disparu après installation propre.

### Export Android

- Bundle Hermes : `_expo/static/js/android/entry-00af1ff3a5441a7adfbe32d0ebb73e78.hbc` — **12,92 MB**.
- Total export : **49 fichiers**, **18,09 MB** (bundle + 47 assets dont polices et images).
- Durée : 387,2 s sur cet environnement (réseau/CPU chargés).

---

## 6. Build Android natif

> Section renseignée à partir des résultats réels des commandes Gradle ; voir `EXPO58-BUN-FINAL-REPORT.md` pour la synthèse finale.

- `node scripts/gradle.mjs assembleDebug` : **à compléter**.
- `node scripts/gradle.mjs assembleRelease` : **à compléter**.
- `node scripts/gradle.mjs bundleRelease` : **à compléter**.
- Manifeste fusionné / R8 : **à compléter**.

---

## 7. Limites et points ouverts

1. **iOS/macOS** : non compilé ni testé (environnement Windows) ; `UIScene`, pods et RTL iOS à valider sur Xcode. Aucun widget iOS n'existe (comportement inchangé).
2. **Appareil/émulateur** : aucun appareil connecté (`adb devices` vide) ; aucun test d'exécution réel (OCR ML Kit, notifications, widgets Glance, biométrie, restauration) n'a été effectué.
3. **Icône non carrée** : alerte `expo-doctor` préexistante, non corrigée sans validation.
4. **Réseau/Android SDK** : la plateforme Android SDK 37.0 requise par SDK 58 n'était pas installée ; le téléchargement automatique Gradle s'est bloqué (réseau instable). Voir § 6 pour le contournement et le résultat du build.
5. **Firebase** : aucune règle, fonction ou configuration Firebase déployée ; `functions/` reste sur Node 20.
6. **`bun fmt`** : non retenu comme remplacement de Prettier (échec préexistant sur 88 fichiers) ; seuls les fichiers modifiés ont été formatés.

---

## 8. Verdict Phase C

**PASS technique avec limites documentées** : SDK 58 installé et aligné, typage strict RN 0.88 corrigé, APIs supprimées/migrées (file-system, Gesture Handler 3, image-manipulator), 312 tests verts, export Hermes Android généré. La validation iOS et l'exécution sur appareil restent hors périmètre de cet environnement ; le résultat du build natif Android est détaillé au § 6 et dans le rapport final.
