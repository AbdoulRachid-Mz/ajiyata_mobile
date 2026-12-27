# Rapport intermédiaire — Migration Expo SDK 56 → 57

**Date :** 2026-12-21
**Projet :** Ajiya Ta 2.1.0
**Statut :** Phase B terminée — gate SDK 57 validé, prêt pour SDK 58.

---

## 1. Actions réalisées

| Action | Résultat |
|---|---|
| `bun add expo@^57.0.0` | `expo@57.0.34` installé (≥ `57.0.17`, correction régression démarrage dev ; ≥ `57.0.9`, correction mémoire Hermes V1) |
| `bun expo install --fix` | 35 modules natifs alignés SDK 57 ; React Native `0.86.3` ; Reanimated `4.5.1` ; Worklets `0.10.1` ; Gesture Handler `2.32.0` ; Screens `4.26.2` ; `@expo/ui` `57.0.26` |
| Plugins ajoutés automatiquement par Expo | `expo-font`, `expo-image`, `expo-sqlite`, `expo-status-bar`, `expo-web-browser` dans `app.json` (les plugins des paquets inutilisés seront retirés en phase D) |
| Nettoyage schéma `app.json` | Suppression des clés legacy `ios.splash` et `android.splash` (le plugin `expo-splash-screen` configure déjà le splash des deux plateformes) |
| Version React | `19.2.3` inchangée (SDK 57 utilise React 19.2) |
| React Native Web | `0.21.0` inchangé |

---

## 2. Validation exécutée

| Vérification | Commande | Résultat | Durée |
|---|---|---|---|
| Alignement dépendances Expo | `bunx expo install --check` | PASS — « Dependencies are up to date » | — |
| Typecheck TypeScript 7 (Bun) | `bun check` | PASS — 0 erreur, 263 fichiers | 38,1 s |
| Typecheck TypeScript 6 | `node node_modules/typescript/bin/tsc --noEmit` | PASS — 0 erreur | 55,1 s |
| Tests | `bun test tests --timeout 30000` | PASS — **312 pass / 0 fail**, 40 fichiers | 58,9 s |
| ESLint | `bunx eslint "**/*.{js,jsx,ts,tsx}"` | PASS — 0 erreur, 136 warnings préexistants | 85,3 s |
| Export bundle Android | `bunx expo export --platform android` | PASS — bundle Hermes `entry-*.hbc` 12,85 MB, 50 fichiers, 18,95 MB | 270,6 s |
| `expo-doctor` | `bunx expo-doctor` | **19/21** — 2 échecs résiduels (voir ci-dessous) | — |

### Détail des 2 échecs `expo-doctor` (SDK 57)

1. **Schéma config — dimensions d'icônes** : `ios.icon` et `android.adaptiveIcon.foregroundImage` pointent vers `assets/images/primary.png` (997×1021, non carré). Problème d'actif préexistant, sans rapport avec la migration ; non modifié pour ne pas altérer l'identité visuelle sans validation.
2. **Doublons de modules natifs** :
   - `react-native-screens@4.26.2` (racine) vs `4.31.0` (imbriqué sous `expo-router`). `expo-router@57.0.32` déclare `^4.26.0` ; Bun a résolu `4.31.0` en imbriqué. À dédupliquer via `overrides`/installation propre lors de la phase C/D.
   - `@expo/log-box@56.0.14` et `@expo/dom-webview@56.0.6` résiduels dans `node_modules` imbriqué (absents du lockfile SDK 57, restes d'installation SDK 56). Une installation propre les éliminera.

---

## 3. Points de vigilance conservés pour SDK 58

- Aucun usage détecté de `InteractionManager`, `Touchable` racine, `NativeMethods`, `Modal animated`, `ImageBackground`, `withLayoutContext`, `libSQL`.
- `expo-file-system` : 4 appels `File.write()` repérés (`restore.service.ts` ×3 sans `await`, `export-service.ts` ×1 avec `await`) — à corriger en SDK 58 (`write()` devient asynchrone, ou `writeSync()`).
- `expo-notifications` : handler explicite déjà présent (`shouldShowBanner`, `shouldShowList`, `shouldPlaySound`, `shouldSetBadge`) dans `src/configs/notifications/handler.ts`.
- RTL : `I18nManager.allowRTL/forceRTL` déjà utilisés dans `src/configs/i18n.ts` et `src/hooks/use-language.ts`.
- `expo-router` : pas de `initialRouteName`, `freezeOnBlur`, `initialParams`, `expo-router/head`, `+html.tsx` détectés dans `src/app/` ; `web.output: "static"` déjà en place. Point à vérifier : `navigation.navigate(route.name, route.params)` dans `src/app/(tabs)/_layout.tsx`.
- `@expo/ui` et `expo-symbols` deviennent peers optionnels en SDK 58, ce qui permettra leur suppression (phase D).

---

## 4. Verdict Phase B

**Gate SDK 57 : PASS avec réserves documentées.** La base compile, les 312 tests passent, le bundle Android Hermes est généré, et l'alignement Expo est complet. Les deux alertes `expo-doctor` sont identifiées (actif icône préexistant, déduplication Bun) et seront traitées ou documentées avant le verdict final SDK 58.

Aucune validation sur appareil/émulateur Android ni iOS n'a été effectuée à ce stade ; aucun commit ni push n'a été réalisé.
