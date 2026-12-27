# Migration Expo SDK 56 → 58 et outillage Bun 1.5.0 — Plan d'audit et de migration

**Date :** 2026-12-21
**Projet :** Ajiya Ta 2.1.0
**Cible :** Expo SDK 58 stable + Bun 1.5.0
**Mode :** migration incrémentale (SDK 56 → 57 → 58), sans commit ni push, sans réécriture de l'architecture métier.

---

## 1. État initial mesuré (baseline avant toute modification)

### 1.1 Environnement

| Élément | Valeur |
|---|---|
| Système | Windows (PowerShell), dépôt `main` à `bb239d5` |
| Bun | `1.5.0` (moteur TypeScript intégré `7.1.2`) |
| Node.js | `v26.2.0` |
| Java | OpenJDK 17.0.19 (Temurin), `JAVA_HOME` configuré |
| Android SDK / ADB | ADB fonctionnel, aucun appareil/émulateur connecté |
| iOS | Non disponible (Windows) |
| État Git initial | `README.md` modifié (ajout d'une image en tête) et `ajiya.zip` non suivi — préservés tels quels |

### 1.2 Versions applicatives avant migration

| Composant | Version installée | Version déclarée |
|---|---|---|
| Expo | `56.0.24` | `~56.0.12` |
| React Native | `0.85.3` | `0.85.3` |
| React | `19.2.3` | `19.2.3` |
| React Native Web | `0.21.0` | `~0.21.0` |
| Reanimated / Worklets | `4.3.1` / `0.8.3` | idem |
| Gesture Handler | `2.31.x` | `~2.31.1` |
| React Native Screens | `4.25.2` | `4.25.2` |
| NativeWind | `5.0.0-preview.4` | idem |
| react-native-css | `3.0.7` | `^3.0.7` |
| TypeScript | `6.0.3` | `~6.0.3` |
| Expo Router | `56.2.22` | `~56.2.11` |

### 1.3 Métriques de référence

| Mesure | Valeur initiale |
|---|---|
| Dépendances directes (dependencies + devDependencies) | 86 (71 + 15) |
| Paquets installés dans `node_modules` | 1 002 |
| Taille `node_modules` | 9 279,2 MB (117 633 fichiers) |
| `tsc --noEmit` | PASS — 245,8 s |
| `bun check` | PASS — 263 fichiers, 40,0 s (TS 7.1.2) |
| Tests Node (`node:test` + loader) | 312 pass / 0 fail — 80,7 s (durée runner 66,6 s) |
| Tests Bun (`bun test tests --timeout 30000`) | 312 pass / 0 fail — 14,6 s (sans `--timeout`, 1 test de migration dépasse 5 s) |
| ESLint | 0 erreur / 136 warnings — 22,1 s |
| `bun lint --no-script` | 314 fichiers, 0 erreur, warnings équivalents — 5,1 s |
| Prettier (script `lint`) | ÉCHEC préexistant : 24–26 fichiers non formatés |
| `bun fmt --check` | ÉCHEC préexistant : 92 fichiers (périmètre plus large que Prettier) — 1,6 s |
| `bunx expo install --check` | ÉCHEC : `react-native-screens@4.25.2` attendu `~4.26.0` |
| `bunx expo-doctor` | 18/22 — échecs : schéma réseau, doublon `react-native-screens` (`expo-router` embarque `4.31.0`), régression Hermes V1 d'Expo 56, version `react-native-screens` |
| Bundle JS | Non mesuré au départ (pas de build d'export de référence) |
| APK / AAB | Aucun artefact présent dans `android/app/build/outputs` |
| `ajiya.zip` | 17,74 MB (archive non suivie, préservée) |

### 1.4 Audit des dépendances candidates

Recherche dans `src/`, `scripts/`, `tests/`, `modules/`, `plugins/`, `app.json`, `babel.config.js`, `metro.config.js` :

| Package | Imports directs | Dépendance inverse / pair | Conclusion |
|---|---:|---|---|
| `axios` | 0 | aucune | Supprimable |
| `react-native-color-picker` | 0 | aucune | Supprimable |
| `@react-native-community/slider` | 0 | aucune | Supprimable |
| `tesseract.js` | 0 | aucune | Supprimable (OCR = ML Kit) |
| `expo-web-browser` | 0 | aucune | Supprimable |
| `expo-status-bar` | 0 | aucune | Supprimable |
| `expo-system-ui` | 0 | aucune | Supprimable après vérification SDK 58 |
| `@expo/ui` | 0 | dépendance d'`expo-router` en 56, **peer optionnelle** en 58 | Supprimable après SDK 58 |
| `expo-symbols` | 0 | dépendance d'`expo-router` en 56, **peer optionnelle** en 58 | Supprimable après SDK 58 |
| `expo-font` | 0 | dépendance d'`expo` + peer de `@expo/vector-icons` | **À conserver** (nécessaire aux icônes et déjà transitif) |
| `expo-linking` | 0 | peer d'`expo-router` | **À conserver** |

Note : `bun pm untrusted` signale des scripts `postinstall` bloqués pour `tesseract.js` (supprimé), `@firebase/util` et `protobufjs`. `tesseract.js` ne sera plus là ; les scripts restants seront audités avant toute ajout à `trustedDependencies`.

---

## 2. Risques et incompatibilités identifiés

### 2.1 SDK 57

- **Régression Hermes V1** (mémoire avec Reanimated/Worklets, démarrage en dev) : utiliser `expo@57.0.34` (≥ `57.0.17`), React Native `0.86.3`.
- **React 19.2.3** inchangé ; `react-native-web` `0.21.0` inchangé.
- **Reanimated 4.5 / Worklets 0.10 / Gesture Handler 2.32** : aligner via `expo install --fix`, ne pas figer les versions manuellement.
- **`expo prebuild` nettoie désormais par défaut** : ne pas passer `--clean` inutilement ; le dossier `android/` existant est généré et ignoré par Git.
- **Doublon `react-native-screens`** : à résoudre via l'alignement SDK (expo-router 57/58 attend une version cohérente).
- **NativeWind 5 preview / react-native-css** : risque de compatibilité avec RN 0.86/0.88 ; à vérifier par compilation Metro et TypeScript, pas seulement par installation.
- **`expo-sqlite`, `expo-file-system`, `expo-notifications`** : vérifier les API après montée de version.

### 2.2 SDK 58

- **React Native 0.88 + Strict TypeScript API par défaut** : imports profonds `react-native/Libraries/*` interdits, types de refs changés (`ViewInstance`, `TextInputInstance`). Le code actuel n'a pas d'import profond détecté, mais `tsc`/`bun check` révéleront les refs à adapter. Ne pas désactiver le mode strict globalement.
- **API supprimées** : `InteractionManager` (→ `requestIdleCallback`), export racine `Touchable`, `NativeMethods`, prop `animated` de `Modal`, props `StatusBar` dépréciées (`backgroundColor`, `translucent`, `networkActivityIndicatorVisible`). Recherche initiale : aucun usage de ces éléments ; seul `<StatusBar hidden />` est utilisé.
- **`ImageBackground`** déprécié : aucun usage détecté.
- **`expo-file-system`** : `File.write()` devient asynchrone (utiliser `await` ou `writeSync`). Usages détectés : `restore.service.ts` (3 appels, dont certains sans `await` à vérifier) et `export-service.ts` (1 appel déjà `await`). À corriger avec `await` et vérification de compilation.
- **`expo-notifications`** : les notifications premier plan sont affichées par défaut. Le handler actuel définit déjà explicitement `shouldShowBanner`, `shouldShowList`, `shouldPlaySound`, `shouldSetBadge` à `true` ; conserver ce comportement explicite et vérifier que fréquence, déduplication, heures calmes et identifiants stables ne changent pas.
- **`expo-router` 58** :
  - `@expo/ui` et `expo-symbols` deviennent des peers optionnelles → permet de les retirer.
  - `initialRouteName` de navigateur supprimé → `unstable_settings.anchor` ; `redirect`/`initialParams` de `Screen` supprimés ; `freezeOnBlur` sans effet ; `navigationKey` supprimé ; routes d'onglets à déclarer ; navigation par hrefs complets.
  - `web.output: "static"` à préserver ; métadonnées statiques via `generateMetadata()` si `Head` est utilisé ; `+html.tsx` à vérifier.
  - À auditer dans `src/app/` avant/après installation (recherche `initialRouteName`, `freezeOnBlur`, `initialParams`, `expo-router/head`, `+html`, `useNavigation`, `navigate(` avec `screen`).
- **`expo-localization`** : sur iOS, le RTL n'est plus forcé par `supportsRTL` et suit `I18nManager`. Le code utilise déjà `I18nManager.allowRTL/forceRTL` dans `src/configs/i18n.ts` et `use-language.ts` ; à préserver et tester sur appareil.
- **Android R8 activé par défaut en release** (`android.enableMinifyInReleaseBuilds=true`). Les receivers Glance sont déclarés dans le manifeste du module ; vérifier le manifeste fusionné et le build release. N'ajouter des règles `keep` que si nécessaire ; ne pas désactiver R8.
- **iOS 27 / UIScene** : projet CNG sans dossier `ios/`, pas de personnalisation `AppDelegate` détectée ; vérification réelle impossible sur Windows (à documenter).
- **`NODE_ENV` imposé par Expo CLI** : les scripts Gradle existants forcent `NODE_ENV=production` pour éviter les avertissements de config ; vérifier que cela reste compatible.
- **R8 / AGP 9 / Compose 1.12.1** : vérifier le module `ajiya-widgets` (Kotlin, Glance 1.2.0, coroutines) lors du prebuild et de la compilation.

### 2.3 Outillage Bun 1.5

- **`bun check`** : lit le même `tsconfig.json`, utilise TypeScript 7.1.2 intégré (projet en TS 6.0.3). Diagnostic identique (0 erreur) et 6× plus rapide. Garder `typescript` pour l'IDE, Drizzle Kit et les outils tiers ; comparer après SDK 58.
- **`bun lint`** : lit `eslint.config.mjs`, 24 règles natives, 0 règle JS. Les packages ESLint sont encore nécessaires tant que la config ESLint existe. Pour les retirer, migrer vers `bunfig.toml` (`[lint]`, `[lint.rules]`) et comparer les diagnostics avant suppression.
- **`bun fmt`** : lit `.prettierrc` / `.prettierignore`, formatage natif. Le périmètre par défaut couvre plus d'extensions que le script Prettier actuel ; comparer fichier par fichier avant de remplacer, et ne pas formater globalement les fichiers non concernés.
- **`bun test`** : 312/312 avec `--timeout 30000` (le test de migration SQLite prend ~6 s > timeout Bun par défaut de 5 s). Les imports `node:test` fonctionnent dans Bun 1.5. Conserver Node comme runner de secours tant que la stabilité n'est pas confirmée par plusieurs passes ; ne pas réécrire les tests.
- **`bun install --frozen-lockfile`** : lockfile unique `bun.lock` (pas de `package-lock.json`/`yarn.lock`/`pnpm-lock.yaml`). `.npmrc` contient `shamefully-hoist=true` (hérité de pnpm) : à vérifier/supprimer si inutile sous Bun.
- **EAS** : ajouter `"bun": "1.5.0"` dans les profils de build `eas.json` pour aligner la version avec le poste local.
- **Node reste requis** pour Expo (`prebuild`, `npm pack`), le runtime Cloud Functions (`node: 20`) et les outils de déploiement.

---

## 3. Plan de migration par phases

### Phase A — Audit et baseline (ce document)

- Baseline enregistrée ci-dessus.
- Aucun changement fonctionnel.

### Phase B — SDK 56 → SDK 57

1. `bun add expo@^57.0.0` (résolution vers `57.0.34`, ≥ `57.0.17`).
2. `bun expo install --fix` pour aligner tous les modules Expo, React Native `0.86.3`, React `19.2.3`, Reanimated `4.5`, Worklets `0.10`, Gesture Handler `2.32`, Screens `~4.26.0`.
3. Vérifier les peer dependencies des libs tierces (NativeWind, react-native-css, Firebase, Google Sign-In, ML Kit, Gifted Charts, Toast, SVG, Drizzle).
4. `bun expo install --check`, `bunx expo-doctor`, `bun check`, `tsc --noEmit`, tests (Node + Bun), `bunx expo config`.
5. Vérifier la configuration Metro (`bunx expo export --platform android` ou équivalent) et la compilation du module `ajiya-widgets` si l'environnement le permet.
6. Rédiger `EXPO57-INTERMEDIATE-REPORT.md`.

### Phase C — SDK 57 → SDK 58

1. `bun add expo@^58.0.0` (résolution vers `58.1.4`), `bun expo install --fix`.
2. Vérifier React Native `0.88.x`, React `19.3.0`, React Native Web `0.21.0`.
3. Corriger les erreurs Strict TypeScript API (sans `any`, sans désactivation globale).
4. Auditer et adapter les API supprimées/dépréciées réellement utilisées (`File.write`, routeur, notifications, RTL, `StatusBar`).
5. Auditer les usages Expo Router 58 (`initialRouteName`, `initialParams`, `redirect`, `freezeOnBlur`, `Head`, `+html.tsx`, onglets, navigation imbriquée).
6. Auditer le module `ajiya-widgets` pour R8 et la compatibilité Compose/AGP ; conserver Glance (pas de migration vers `expo-widgets`).
7. Vérifier `web.output: "static"` et la configuration des plugins.
8. Rédiger `EXPO58-MIGRATION-REPORT.md`.

### Phase D — Optimisation Bun 1.5 et dépendances

1. Ajouter `packageManager: "bun@1.5.0"` ; auditer `trustedDependencies` (uniquement scripts nécessaires : `@firebase/util`, `protobufjs` à évaluer).
2. Nettoyer `.npmrc` si `shamefully-hoist` n'est pas requis.
3. Ajouter `"bun": "1.5.0"` dans `eas.json` (profils `development`, `preview`, `production`).
4. Retirer les dépendances inutilisées confirmées (liste section 1.4) avec `bun remove`.
5. Tester/migrer les outils :
   - `typecheck` : `bun check` (conserver `tsc --noEmit` en script secondaire) ;
   - `lint` : `bun lint` + configuration `bunfig.toml`, retrait d'ESLint si parité prouvée ;
   - `format` : `bun fmt` + `.prettierrc`/`.prettierignore`, retrait de Prettier si parité prouvée ;
   - `test` : évaluer `bun test --timeout 30000` comme runner principal avec script Node de secours.
6. Simplifier les scripts sans casser `scripts/gradle.mjs` (Windows/CMake longs chemins) ni le loader Node.
7. Mesurer les gains (dépendances, taille `node_modules`, temps installation/tests/typecheck/lint, bundle, APK/AAB).
8. Rédiger `BUN-1.5-OPTIMIZATION-REPORT.md`.

### Phase E — Validation globale

1. `bun expo install --check`, `bunx expo-doctor`, `bun check`, `tsc --noEmit`, `bun lint`, `bun fmt --check`, tests (Bun + Node).
2. Vérifier les domaines métier via la suite existante (comptes, transactions, budgets, catégories, objectifs, transferts, devises, sync, auth, profil, notifications, sauvegardes, restauration, widgets, admin/restore, i18n, accessibilité).
3. Android : `expo prebuild --platform android`, compilation `ajiya-widgets`, `assembleDebug`, `assembleRelease`, `bundleRelease` si l'environnement le permet ; inspection du manifeste fusionné et de R8.
4. iOS : uniquement vérifications statiques ; documenter les validations macOS/Xcode manquantes.
5. Mettre à jour `AGENTS.md` (docs SDK 58 + Bun 1.5), `README.md` et `docs/EVOLUTION.md` après validation.
6. Rédiger `EXPO58-BUN-FINAL-REPORT.md` avec verdict honnête.

---

## 4. Contraintes de préservation

- SQLite source de vérité locale, migrations et données inchangées.
- SyncEngine/outbox, Firebase Auth/Firestore/Functions, UID canoniques inchangés.
- Widgets Glance conservés ; snapshots et confidentialité inchangés.
- 5 langues et RTL arabe préservés.
- Aucun commit/push, aucune commande Git destructive, aucun déploiement Firebase/store.
- Aucune affirmation de validation sans exécution réelle.
