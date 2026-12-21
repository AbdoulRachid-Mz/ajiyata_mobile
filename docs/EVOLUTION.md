# Ajiya Ta — Évolution de l'application

**Date :** 2026-12-21
**Version documentée :** 2.1.0
**Périmètre :** synthèse consolidée de l'historique et de l'état vérifié du dépôt. Ce document remplace les anciens rapports d'audit et d'implémentation supprimés lors du ménage documentaire.

---

## 1. Vue d'ensemble

Ajiya Ta est une application mobile de gestion financière **hors ligne d'abord**, multi-comptes, multi-devises et multilingue (français, anglais, arabe, haoussa, zarma). Les données financières vivent dans SQLite sur l'appareil ; Firebase (Auth, Firestore, Cloud Functions) reste optionnel et synchronisé via un outbox local.

Le dépôt a évolué en trois grandes phases :

1. **Fondations (juin–juillet 2026)** — socle financier, authentification, OCR, notifications, i18n.
2. **v2.0.0 (17 décembre 2026)** — consolidation financière, transferts, design system et préparation production.
3. **v2.1.0 (21 décembre 2026)** — produits et finitions : onboarding refondu, widgets Android, points de restauration automatiques, guides de première visite, administration/usage, durcissement Firestore et corrections d'overlays.

---

## 2. Historique chronologique

### 2.1 Fondations — juin à juillet 2026

- **Socle financier** : comptes multiples (`personal`, `business`, `family`, `cash`, `bank`, `card`, `savings`, `mobile_money`, `investment`, `crypto`), transactions, budgets (`daily`, `weekly`, `monthly`), objectifs d'épargne avec entrées de ledger, statistiques et tableau de bord.
- **Persistance locale** : SQLite via `expo-sqlite` et Drizzle ORM, avec migrations additives `0000` → `0008`.
- **Authentification** : connexion locale, Google Sign-In, mot de passe oublié, verrouillage applicatif biométrique.
- **Outils** : OCR de reçus (ML Kit / parseur pur testé), calculatrice, convertisseur de devises, export/import CSV/JSON/XLSX/PDF/ZIP.
- **Notifications** : rappels quotidiens, épargne, budgets, objectifs atteints, astuces.
- **i18n** : 5 locales (`fr`, `en`, `ar`, `ha`, `zrm`) avec support RTL arabe.
- **Design system** : composants thémés, NativeWind, Reanimated, Gesture Handler, apparition des tokens et primitives partagées.

### 2.2 v2.0.0 — 17 décembre 2026

Commit `5fb9587` : `chore(release): v2.0.0 financial consolidation, transfers, design system, and production prep`.

- Consolidation des calculs financiers (montants, devises, arrondis) et des transferts entre comptes.
- Stabilisation du design system et des écrans principaux.
- Préparation production : configuration Expo/EAS, assets, scripts de build, nettoyage de la configuration.

### 2.3 v2.1.0 — 21 décembre 2026

Changements livrés après v2.0.0, non encore validés sur appareil physique (voir section 6) :

#### Onboarding et première expérience

- **Étape langue en premier** dans `src/app/onboarding.tsx` : grille 2 colonnes des 5 langues avec drapeau et nom, langue du téléphone présélectionnée via `getDeviceLanguage()`, changement **immédiat** de la langue de l'application au clic (`useLanguage().changeLanguage`), persistance dans le settings store.
- Badge « Langue du téléphone », état sélectionné accessible (`accessibilityRole`, `accessibilityState`), bouton « Continuer » vers les slides, bouton « Passer » conservé.
- **4 slides** existantes conservées (suivi, comptes, insights, confidentialité).
- **Première configuration du compte local** (`src/app/onboarding-setup.tsx`, `local-workspace.ts`) : nom, premier compte, type, devise, solde initial optionnel ; possibilité de continuer sans compte cloud (espace invité local) ou d'aller vers l'authentification.
- **Routing d'entrée** sécurisé : attente de l'initialisation avant toute redirection, pas de boucle entre index/onboarding/auth.

#### Widgets Android (Glance)

- Module natif local `modules/ajiya-widgets` (Kotlin/Glance) exposant deux widgets en **lecture seule** : `AjiyaSummaryWidget` et `AjiyaBudgetWidget`.
- Snapshot JSON compact et borné (< 4 Ko) sans UID Firebase, e-mail, token ni liste de transactions.
- **Montants masqués par défaut** ; opt-in explicite « Afficher les montants dans les widgets ». Le total multi-devises vaut `null` si les devises ne peuvent pas être converties de manière fiable (aucun taux inventé, aucune API externe ajoutée).
- Nettoyage du snapshot natif (`WidgetSnapshotStore.clear()`) à la déconnexion, suppression de compte et changement d'identité ; gardes d'identité et de tâche obsolète.
- Rafraîchissement déclenché par les caches React Query pertinents (comptes, transactions, transferts, budgets, objectifs, catégories, utilisateur), avec debounce de 500 ms.
- Après restauration : invalidation des caches puis reconstruction du snapshot.
- **iOS** : aucun widget WidgetKit n'est implémenté ni validé dans cette version.

#### Points de restauration et sauvegardes automatiques

- Points de restauration locaux et cloud (chunks immuables), export/import, détection de candidats de récupération, validation d'intégrité.
- **Restauration automatique locale** :
  - politique pure testable (`auto-restore-policy.ts`) : fréquences `every_2_days`, `weekly`, `monthly` (désactivée par défaut) ;
  - idempotence par période/échéance, verrou avec TTL, garde contre les restaurations concurrentes ;
  - un échec n'avance pas `nextDueAt` ;
  - points créés avec `isAutomatic: true`, stockage AsyncStorage par scope ;
  - hook `useAutoRestore` monté dans `_layout.tsx` (vérification au démarrage, au retour au premier plan et via « Vérifier maintenant » dans l'écran des points de restauration).
  - Aucune exécution en arrière-plan garantie par l'OS : la vérification dépend de l'ouverture de l'application.

#### Guides de première visite

- Registre pur de **24 écrans** (`src/features/screen-guides/screen-guides.ts`) : tableau de bord, transactions, transferts, budgets, objectifs, comptes, catégories, stats, paramètres, restauration, convertisseur, calculatrice, scanner, export, à propos, profil.
- Persistance AsyncStorage par utilisateur ou invité (`ajiya_screen_guide_seen_v1:<userId|guest>`).
- Modal de guide non fermable par clic sur l'overlay, contenu défilable, en-tête/pied fixes, support RTL, bouton « Compris » centré (`alignSelf: "center"`), et correction du blocage de l'application après fermeture.

#### Paramètres, navigation et overlays

- **Barre d'onglets fixe** en haut de `settings.tsx`, hors du ScrollView vertical : Profil, Comptes financiers, Affichage, Application, Données et outils, Confidentialité, Informations, Compte utilisateur. Synchronisation onglet actif / scroll, accessibilité `tab`/`selected`.
- **Cycle de vie des overlays** (`use-overlay-lifecycle.ts`, `modal.tsx`) : correction du problème « application incliquable » lié aux Worklets/Reanimated et aux callbacks capturant un état mutable ; fallback de fermeture, overlay non interactif pendant la fermeture.
- Écran **À propos** alimenté par les informations réelles de l'application (version, build, plateforme, canal), fonctionnalités, support, politique de confidentialité, conditions, historique des versions, licences, entrée de notation.
- **Notation** : dialog 5 étoiles + commentaire optionnel, cooldowns, éligibilité bornée (bloquée en onboarding/auth/transactions/modales), persistance locale et cloud (`users_feedback`), intégration `expo-store-review`.
- **Suggestions intelligentes** : chargement une fois par session et par compte, mises à jour et éléments masqués mis en cache pour la session.

#### Notifications

- Politique centrale persistée : heures calmes (y compris plages de nuit), plafonds journaliers/septendiaux, intervalle minimum, activité récente, préférences par catégorie.
- Variantes localisées déterministes et bornées.
- Écran de réglage des notifications monté dans les paramètres.

#### Administration, configuration et usage

- **Migrations additives `0009_admin_restore_usage` et `0010_usage_sync_batches`** : paramètres d'application, versions, annonces, dismissals, usage agrégé, lots de synchronisation d'usage, points de restauration, opérations de restauration, autorisations admin.
- **Rôles d'administration** (`super_admin`, `app_manager`, `support_admin`, `analytics_viewer`) avec autorisations granulaires et cache hors ligne ; écran admin (`src/app/admin/index.tsx`).
- **Gestion de versions** : parsing semver strict, canaux de release, décision de mise à jour (obligatoire/optionnelle), validation des releases.
- **Mode maintenance et annonces** appliqués via `AppPolicyGate`.
- **Analytics d'usage** : agrégat par utilisateur `users_usages/{uid}` appliqué par lots scellés et séquence monotone ; Cloud Function source `aggregateUsageEvents` (`functions/src/index.ts`) qui replie les deltas dans `app_statistics/global` de manière idempotente (source uniquement, non déployée).
- **Règles Firestore** (`firestore.rules`) : deny-by-default, accès owner-scoped, autorisation admin par `admins/{uid}` (l'e-mail client n'est jamais une autorité sauf bootstrap initial vérifié), feedback de notation owner-scoped et non supprimable par le client, chunks de restauration immuables. Tests statiques `tests/security/firestore-rules.test.ts` et script d'émulateur `scripts/firestore-emulator-test.mjs`.

#### Identité, synchronisation et données

- **SQLite source locale**, outbox et `SyncEngine` conservés ; pas de refonte d'architecture.
- **UID Firebase canonique** : liaison d'identité locale/cloud (`identity.service.ts`), résolution/création de profil (`profile.service.ts`), espace de travail local ou invité initialisé pour tous les parcours d'authentification.
- **Transferts** : création, liste, calcul de taux croisé sans taux inventé.
- **Total multi-devises** : `null` si aucune conversion fiable n'est disponible.
- **Export** : format conservé, y compris les métadonnées de version.

#### Outillage et qualité

- Plugin Expo `plugins/with-cmake-long-paths.js` pour les chemins longs Windows (CMake 4.1.2 / Ninja 1.12.1).
- Script `scripts/gradle.mjs` (wrapper multiplateforme, `NODE_ENV=production`, `CMAKE_VERSION=4.1.2`).
- Configuration Firebase locale `firebase.json` (émulateurs Auth/Firestore) et scripts npm Gradle (`apk:debug`, `apk:release`, `aab:release`, etc.).
- Suite de tests portée à **312 tests** (0 échec) couvrant finances, migrations, sync, sécurité, admin, restauration, widgets, guides, onboarding, notifications, rating, profil, i18n et overlays.

---

## 3. Architecture actuelle

| Domaine | Choix technique |
| --- | --- |
| Framework | Expo SDK 56, React Native 0.85, React 19.2, TypeScript 6, Expo Router |
| État / données | SQLite (`expo-sqlite`) + Drizzle ORM (migrations `0000` → `0010`), Zustand, TanStack Query, contextes React |
| Hors ligne / sync | SQLite source locale, outbox, `SyncEngine`, Firebase Auth/Firestore optionnels |
| UI | NativeWind 5 preview, Reanimated 4 / Worklets, Gesture Handler, composants thémés, RTL arabe |
| i18n | `i18next` + `react-i18next`, locales `fr`, `en`, `ar`, `ha`, `zrm` |
| Widgets | Module natif local Android `modules/ajiya-widgets` (Jetpack Glance), snapshot JSON partagé |
| Backend | `firestore.rules`, `functions/src/index.ts` (source), `firebase.json` (émulateurs) |
| Overlays | Cycle `CLOSED → OPENING → OPEN → CLOSING → CLOSED`, réduction de mouvement |
| Build | EAS + scripts Gradle locaux, plugin CMake chemins longs Windows |

### Arborescence clé

```
.
├── app.json / eas.json / firebase.json / firestore.rules
├── drizzle/                 # migrations 0000 → 0010 + journal
├── functions/               # Cloud Function source aggregateUsageEvents
├── modules/ajiya-widgets/   # widgets Android Glance (Kotlin)
├── plugins/                 # plugin Expo CMake chemins longs
├── scripts/                 # alias loader, gradle, test émulateur Firestore
├── src/
│   ├── app/                 # routes Expo Router (dont admin/, onboarding*, restore-points)
│   ├── components/          # UI, rating, settings, app-management, guides
│   ├── configs/             # i18n, query client, notifications
│   ├── contexts/            # auth, sync, notifications, admin, config, usage, permissions
│   ├── db/                  # schéma Drizzle
│   ├── features/            # accounts, budgets, transactions, onboarding, widgets, restore-points, ...
│   ├── hooks/               # overlay lifecycle, auto-restore, widget sync, guides, reduced motion
│   ├── locales/             # fr, en, ar, ha, zrm
│   ├── services/            # services métiers, auth, notifications
│   ├── stores/              # stores Zustand
│   └── types/
├── tests/                   # tests Node (node:test)
└── docs/EVOLUTION.md        # ce document
```

---

## 4. Sécurité et confidentialité

- **Deny-by-default** sur Firestore ; règles owner-scoped pour les collections métier ; autorisations admin lues dans `admins/{uid}`.
- **Aucun secret versionné** : `.env`, `google-services.json`, fichiers de service et keystores sont ignorés par Git.
- **Widgets** : aucune donnée identifiante, montants masqués par défaut, opt-in explicite, snapshot nettoyé à la déconnexion/suppression de compte.
- **Restauration** : validation d'intégrité avant restauration, points automatiques limités aux données locales, pas de suppression automatique de documents utilisateur Firestore.
- **Administration** : rôles et permissions vérifiés côté client et côté règles ; les règles et Functions ne sont pas déployées automatiquement.
- **Pas de taux de change inventé** ni d'API externe ajoutée : conversion uniquement lorsque les données nécessaires existent.

---

## 5. État de validation

Vérifications exécutées dans cet environnement :

- `tsc --noEmit` : **PASS** (0 erreur).
- Suite de tests complète (`tests/**/*.test.ts`) : **312 PASS / 0 échec**.
- ESLint ciblé sur les fichiers modifiés/ajoutés : **PASS** (0 erreur, 0 warning).
- Prettier ciblé : appliqué.
- Tests de migrations SQLite (`0000` → `0010`, base neuve et mise à niveau) : **PASS**.
- Tests statiques des règles Firestore : **PASS**.

Non validé (à faire avec un environnement dédié) :

- Build et exécution réels sur **appareil/émulateur Android** : les widgets Glance, le rendu RTL, TalkBack, les guides, la restauration automatique et l'onboarding restent à vérifier visuellement. Un précédent `:app:assembleDebug` a expiré sans APK confirmé ; le build release n'a pas été relancé.
- **iOS** : non compilable/validable sur Windows ; aucun widget iOS implémenté.
- **Firebase** : aucune règle, Function ou donnée de production déployée/modifiée ; l'émulateur et le manifeste fusionné Android restent à inspecter.
- **Stores** : aucune soumission ni validation Play Store / App Store.
- Le miroir RTL complet peut nécessiter un redémarrage natif après changement de langue, même si les textes changent instantanément.

---

## 6. Points de vigilance et prochaines étapes

1. Valider sur un appareil Android réel : widgets, guides de première visite, onboarding (grille langue, petit écran, mode sombre), paramètres à onglets fixes, restauration automatique, accessibilité.
2. Produire un APK/AAB release signé et vérifier le manifeste fusionné (permissions, receivers des widgets).
3. Compiler et valider iOS sur macOS ; prévoir une implémentation WidgetKit séparée si souhaitée.
4. Déployer règles Firestore et Function `aggregateUsageEvents` depuis un compte propriétaire, après test sur l'émulateur.
5. Conserver la politique de confidentialité des widgets et l'absence de suppression automatique des données utilisateur distantes.

---

## 7. Documentation

Ce document est l'unique synthèse conservée dans `docs/`. Le `README.md` racine décrit l'installation, les fonctionnalités, l'architecture, les commandes et l'état des tests. Les anciens rapports d'audit et d'implémentation (`docs/audit-ajiyata`, `docs/implementation-ajiyata`, `md/`) ainsi que les notes de travail racine ont été supprimés.
