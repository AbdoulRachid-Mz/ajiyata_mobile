# Rapport final — Migration Expo SDK 58 et outillage Bun 1.5.0

**Date :** 2026-12-21
**Projet :** Ajiya Ta 2.1.0
**Périmètre :** synthèse des phases A–D (plan, SDK 57 intermédiaire, SDK 58, optimisation Bun).
**Statut :** à compléter après les résultats des builds Android natifs (debug/release/AAB) et de l'inspection du manifeste fusionné et des règles R8.

---

## 1. Vue d'ensemble

| Mesure | Valeur |
|---|---:|
| Expo SDK | 58.1.4 (min 58.0.17 pour la phase 57) |
| React Native | 0.88.2 |
| React / React DOM | 19.3.0 |
| TypeScript | 6.0.3 (typecheck principal : Bun, TS intégré 7.1.2) |
| Gestionnaire de paquets | Bun 1.5.0 (`packageManager: "bun@1.5.0"`) |
| Dépendances directes | 71 (59 runtime + 12 dev), contre 79 réelles dans le HEAD |
| Paquets installés | 965 (baseline : 1 002) |
| Taille `node_modules` | 856,5 MB (baseline : 9 279,2 MB) |
| Fichiers `node_modules` | 66 563 (baseline : 117 633) |
| Tests | 312 pass / 0 fail (`bun test tests --timeout 30000` et `test:node`) |
| ESLint | 0 erreur / 137 warnings préexistants |
| `expo-doctor` | 19/20 (échec unique : icône non carrée préexistant) |
| Export Android Hermes | PASS — HBC 12,92 MB ; total 18,09 MB (49 fichiers) |
| Bundles natifs Android | à compléter |

Détails par phase : `docs/implementation-ajiyata/EXPO58-BUN-MIGRATION-PLAN.md`, `EXPO57-INTERMEDIATE-REPORT.md`, `EXPO58-MIGRATION-REPORT.md`, `BUN-1.5-OPTIMIZATION-REPORT.md`.

---

## 2. Verifications de code et de qualité

| Vérification | Résultat |
|---|---|
| `bun install --frozen-lockfile` | PASS |
| `bunx expo install --check` | PASS |
| `bun check` | PASS — 0 erreur (264 fichiers) |
| `bunx tsc --noEmit` | PASS — 0 erreur |
| `bun test tests --timeout 30000` | PASS — 312/0 |
| `bun run test:node` | PASS — 312/0 |
| `bunx eslint "**/*.{js,jsx,ts,tsx}"` | PASS — 0 erreur / 137 warnings préexistants |
| `bunx prettier -c` (fichiers modifiés/ajoutés) | PASS |
| `bun lint --no-script` | 0 erreur / 42 groupes de warnings (24 règles natives, 0 règle JS) |
| `bun fmt --check` | Échec préexistant (88 fichiers) — non adopté |
| Audit APIs supprimées (`InteractionManager`, `Touchable`, `NativeMethods`, `withLayoutContext`, `ImageBackground`, `libSQL`, `expo-file-system/legacy`, `manipulateAsync`) | 0 résidu |

---

## 3. Build Android natif (à compléter)

| Commande | Objectif | Résultat | Durée | Sortie |
|---|---|---|---|---|
| `node scripts/gradle.mjs assembleDebug` | APK debug | à compléter | à compléter | à compléter |
| `node scripts/gradle.mjs assembleRelease` | APK release | à compléter | à compléter | à compléter |
| `node scripts/gradle.mjs bundleRelease` | AAB | à compléter | à compléter | à compléter |

Manifeste fusionné et règles R8 à inspecter après les builds (receivers des widgets Glance, permissions, minification).

---

## 4. Limites

- iOS/macOS non compilable dans cet environnement (Windows) ; UIScene, pods et RTL iOS non testés.
- Aucun appareil/émulateur connecté ; widgets Glance, OCR, notifications, biométrie, restauration et onboarding non testés à l'exécution.
- Icône `assets/images/primary.png` non carrée (997×1021) : échec `expo-doctor` préexistant, non modifiée sans validation.
- `expo-image-manipulator` utilise désormais l'API contextuelle (`manipulate`/`renderAsync`/`saveAsync`).
- Aucun commit ni push ; `README.md` (modification préexistante) et `ajiya.zip` (non suivi) préservés.

---

## 5. Verdict

**PASS technique avec limites documentées**, sous réserve de la complétion des builds Android natifs et de leur inspection.
