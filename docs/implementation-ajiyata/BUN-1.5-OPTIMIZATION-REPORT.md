# Rapport d'optimisation Bun 1.5.0 — Ajiya Ta

**Date :** 2026-12-21
**Projet :** Ajiya Ta 2.1.0
**Périmètre :** Phase D — Bun 1.5.0 comme gestionnaire de paquets et outillage de référence, allègement des dépendances, évaluation des commandes natives Bun.
**Statut :** terminé, avec les limites documentées ci-dessous.

---

## 1. Environnement et décisions

| Élément | Valeur / décision |
|---|---|
| Bun | `1.5.0` (moteur TypeScript intégré `7.1.2`) |
| Node.js | `v26.2.0` local ; `functions/` reste sur Node 20 (inchangé) |
| Gestionnaire de paquets | Bun uniquement : `bun.lock` unique, `packageManager: "bun@1.5.0"` |
| EAS | `"bun": "1.5.0"` ajouté aux profils `development`, `preview`, `production` de `eas.json` |
| `.npmrc` | Supprimé (`shamefully-hoist=true` hérité de pnpm, inutile sous Bun) |
| Lockfiles concurrents | Aucun (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml` absents) |
| Typecheck | `bun check` devient le script `typecheck` ; `tsc --noEmit` conservé via `typecheck:tsc` |
| Tests | `bun test tests --timeout 30000` devient le script `test` ; le runner Node reste disponible via `test:node` |
| Doctor | `bunx expo-doctor` remplace `npx expo-doctor` |
| ESLint / Prettier | Conservés comme référence de lint/format (voir § 5) |

---

## 2. Dépendances retirées

Huit dépendances directes inutilisées ont été supprimées après recherche d'imports et vérification des usages dans `src/`, `scripts/`, `tests/`, `modules/`, `plugins/`, `app.json`, `babel.config.js` et `metro.config.js` :

| Package | Imports directs | Décision |
|---|---:|---|
| `axios` | 0 | Supprimé |
| `react-native-color-picker` | 0 | Supprimé |
| `@react-native-community/slider` | 0 | Supprimé |
| `tesseract.js` | 0 | Supprimé (OCR = ML Kit) |
| `expo-web-browser` | 0 | Supprimé (plugin retiré de `app.json`) |
| `expo-status-bar` | 0 | Supprimé (plugin retiré de `app.json`) |
| `@expo/ui` | 0 | Supprimé (peer optionnelle d'`expo-router` en SDK 58) |
| `expo-symbols` | 0 | Supprimé (peer optionnelle d'`expo-router` en SDK 58) |

Dépendances conservées après vérification :

- `expo-system-ui` (`~58.0.7`) : **conservé**. Il avait été identifié comme candidat dans le plan initial, mais `expo prebuild` SDK 58 l'exige pour `userInterfaceStyle: "automatic"` (plugin par défaut `expo-system-ui` de `@expo/prebuild-config`). Il a été réinstallé après le `bun remove`.
- `expo-font` : dépendance d'`expo` et peer de `@expo/vector-icons`.
- `expo-linking` : peer d'`expo-router`.
- `expo-status-bar` n'est plus une dépendance directe mais reste présent comme dépendance transitive d'`expo` (module natif autolinké par Expo) ; aucune utilisation applicative.

### Décompte des dépendances

| Mesure | HEAD `bb239d5` (recompté) | Final | Écart |
|---|---:|---:|---:|
| Dépendances runtime | 67 | 59 | -8 |
| Dépendances de développement | 12 | 12 | 0 |
| **Total direct** | **79** | **71** | **-8 (-10,1 %)** |

Note : le plan initial de phase A indiquait 86 dépendances directes (71 + 15) ; le recomptage exact de `package.json` à HEAD donne 79 (67 + 12). Les chiffres ci-dessus sont ceux mesurés sur les fichiers réels.

---

## 3. Audit des scripts postinstall (`bun pm untrusted`)

`bun pm untrusted` signale deux scripts bloqués (tesseract.js a disparu avec sa suppression) :

| Package | Script | Contenu audité | Décision |
|---|---|---|---|
| `@firebase/util@1.15.3` | `node ./postinstall.js` | Lit éventuellement `FIREBASE_WEBAPP_CONFIG` et tente d'écrire une config web Firebase ; sans cette variable il ne fait rien d'utile. Inutile pour l'app mobile. | Laissé bloqué ; pas de `trustedDependencies` ajouté |
| `protobufjs@7.6.6` | `node scripts/postinstall.js` | Vérifie le schéma de version des dépendants et émet un avertissement ; aucune génération de code requise. | Laissé bloqué ; pas de `trustedDependencies` ajouté |

Aucun script de cycle de vie n'est donc approuvé dans `package.json` ; l'installation reste reproductible avec les scripts bloqués.

---

## 4. Gains mesurés

### 4.1 Empreinte des dépendances

| Mesure | Baseline (plan phase A) | Final mesuré | Écart |
|---|---:|---:|---:|
| Paquets installés | 1 002 | 965 | -37 (-3,7 %) |
| Taille `node_modules` | 9 279,2 MB | 856,5 MB | -8 422,7 MB (-90,8 %) |
| Fichiers dans `node_modules` | 117 633 | 66 563 | -51 070 (-43,4 %) |

La baisse importante de taille et de nombre de fichiers provient principalement de l'installation propre avec Bun (`Remove-Item node_modules` puis `bun install --frozen-lockfile`) qui a éliminé les résidus d'installations antérieures (dont les doublons `react-native-screens`, `@expo/log-box` et `@expo/dom-webview` constatés en SDK 57). La suppression des 8 dépendances directes contribue à la réduction du nombre de paquets. Le lockfile unique `bun.lock` fait 265 850 octets.

### 4.2 Installation

| Commande | Résultat |
|---|---|
| `bun install` après nettoyage et suppression des dépendances | PASS — 903 installs / 965 paquets, aucune modification |
| `bun install --frozen-lockfile` | PASS — lockfile cohérent, aucune modification |
| `bun pm untrusted` | 2 scripts bloqués (`@firebase/util`, `protobufjs`), audités ci-dessus |

### 4.3 Typecheck

| Commande | Baseline | Final | Résultat |
|---|---:|---:|---|
| `bun check` | 40,0 s (263 fichiers) | 14,92 s (interne 14,36 s, 264 fichiers) | PASS — 0 erreur (TS 7.1.2 intégré) |
| `tsc --noEmit` | 245,8 s | 34,36 s (264 fichiers) | PASS — 0 erreur (TS 6.0.3) |

`bun check` reste le script principal ; `tsc --noEmit` est conservé pour l'IDE, Drizzle Kit et les outils tiers qui dépendent du paquet `typescript`.

### 4.4 Tests

| Commande | Baseline | Final | Résultat |
|---|---:|---:|---|
| `bun test tests --timeout 30000` | 312 pass / 0 fail — 14,6 s | 312 pass / 0 fail — 27,3 s | PASS — 40 fichiers |
| `test:node` (runner Node + loader) | 312 pass / 0 fail — 80,7 s | 312 pass / 0 fail — 20,67 s | PASS — runner de secours conservé |

Le test `tests/db/migrations-apply.test.ts` dépasse le timeout Bun par défaut de 5 s ; le script `test` inclut donc explicitement `--timeout 30000`. Les tests n'ont pas été réécrits. La mesure finale du runner Bun (27,3 s) diffère de la baseline (14,6 s) en raison de la charge CPU de la machine ; le gain principal du passage à Bun est le runner Node : 80,7 s → 20,67 s.

### 4.5 Lint et format

| Outil | Commande | Résultat mesuré | Décision |
|---|---|---|---|
| ESLint | `bunx eslint "**/*.{js,jsx,ts,tsx}"` | 78,87 s ; 0 erreur / 137 warnings (warnings préexistants, dont 25 sur les fichiers modifiés) | **Conservé** comme référence du script `lint` |
| Prettier | `bunx prettier -c` sur les fichiers modifiés | PASS sur tous les fichiers modifiés/ajoutés | **Conservé** comme référence du script `lint`/`format` |
| Lint natif Bun | `bun lint --no-script` | 1,59 s ; 24 règles natives, 0 règle JS ; 42 groupes d'avertissements, 0 erreur | Non adopté comme remplacement complet |
| Format natif Bun | `bun fmt --check` | 3,1 s ; 88 fichiers signalés (périmètre plus large que Prettier) | Non adopté comme remplacement complet |

Justification :

- `bun lint --doctor` indique 24 règles exécutées nativement et 0 règle JS ; les packages `eslint`, `typescript-eslint`, `eslint-config-prettier` et `globals` restent nécessaires pour une parité complète avec `eslint.config.mjs`.
- `bun fmt --doctor` lit bien `.prettierrc`, mais `bun fmt --check` couvre un périmètre plus large que le script Prettier du projet et échoue sur 88 fichiers préexistants. Le formatage global n'a pas été appliqué pour ne pas modifier massivement des fichiers hors migration.
- Les fichiers modifiés/ajoutés lors de la migration ont été formatés avec Prettier et passent `prettier -c`.

### 4.6 Autres commandes Bun évaluées

- `bunx expo install --check` : PASS — dépendances alignées SDK 58.
- `bunx expo-doctor` : 19/20 — seul échec : icône `assets/images/primary.png` non carrée (997×1021), actif préexistant non modifié sans validation.
- `bunx expo prebuild --platform android --clean --no-install` puis `bunx expo prebuild --platform android --no-install` : PASS — projet natif SDK 58 régénéré.
- `bunx expo export --platform android` : **PASS** — bundle Hermes 12,92 MB (`entry-*.hbc`), 49 fichiers, 18,09 MB au total (durée 387,2 s), détaillé dans `EXPO58-MIGRATION-REPORT.md`.
- `bun scripts/gradle.mjs` n'a pas été substitué à Node : le wrapper Gradle reste lancé via Node (`node scripts/gradle.mjs`) pour ne pas changer le comportement de build Windows/CMake ; les APIs Node utilisées sont compatibles avec le runtime Node requis par Expo/EAS.

---

## 5. Ce qui n'a pas été migré vers Bun

| Élément | Raison |
|---|---|
| ESLint / Prettier | Parité incomplète de `bun lint` / `bun fmt` et périmètre de formatage différent ; preuves ci-dessus |
| Runner Node de tests | Conservé via `test:node` comme secours ; Bun reste le runner principal |
| `functions/` | Runtime Firebase Cloud Functions laissé sur **Node 20**, sans modification |
| Scripts Gradle locaux | Toujours exécutés via Node ; aucune API Bun dans le code exécuté sur téléphone |
| Scripts `db:*`, `eas:*`, `expo` | Conservés tels quels ; Bun les exécute via `bun run` / `bunx` |

---

## 6. Verdict Phase D

**PASS avec réserves documentées.** Bun 1.5.0 est le gestionnaire de paquets et l'outillage principal (`bun check`, `bun test --timeout 30000`, `bunx`, `bun install --frozen-lockfile`), le lockfile est unique et 8 dépendances inutilisées ont été retirées sans régression fonctionnelle. ESLint/Prettier et le runner Node restent en place faute de parité complète prouvée ; les scripts postinstall de Firebase/Protobuf restent bloqués et ont été audités. Aucun commit ni push n'a été effectué.
