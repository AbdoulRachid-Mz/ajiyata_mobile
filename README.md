![Ajiya Ta](/assets/images/primary-640x655.png)

# Ajiya Ta

**Ajiya Ta** — application mobile de gestion financière, hors ligne d’abord, multi-comptes et multi-devises, avec synchronisation cloud optionnelle.

Version actuelle : **2.1.0**.

> Avertissement : aucune capture d’écran officielle de l’application Ajiya Ta n’est versionnée dans ce dépôt (`assets/shoot` contient des fichiers appartenant à d’autres projets). Ne pas référencer ces fichiers comme captures de l’application.

## Fonctionnalités principales

- **Authentification** : connexion locale (identifiant/mot de passe), Google Sign-In, mot de passe oublié, sessions locales, verrouillage applicatif biométrique.
- **Onboarding** : première étape de choix de langue (grille des 5 langues, langue du téléphone présélectionnée, changement instantané), puis 4 diapositives (suivi, comptes, insights, confidentialité), puis configuration du premier compte local (nom, compte, devise, solde initial) avec possibilité de continuer sans compte cloud.
- **Comptes multiples** : types `personal`, `business`, `family`, `cash`, `bank`, `card`, `savings`, `mobile_money`, `investment`, `crypto`.
- **Cartes de comptes** : glisser pour révéler les actions (modifier, activer/désactiver, supprimer), une seule carte ouverte à la fois, support RTL, confirmation de suppression.
- **Transactions** : création/édition/suppression, OCR de reçus, catégories, filtres, suggestions intelligentes mises en cache par session et par compte.
- **Transferts** : transferts entre comptes, calcul de taux croisé sans taux inventé.
- **Budgets** : création/édition/suppression, périodes (`daily`, `weekly`, `monthly`), statuts (`active`, `exceeded`, `completed`).
- **Objectifs d’épargne** : création/édition/suppression, entrées de ledger, statut d’atteinte.
- **Stats et insights** : résumé financier, répartition par période/catégorie, progression budgets/objectifs ; les devises ne sont jamais mélangées sans conversion fiable.
- **Dashboard** : vue d’ensemble, actions rapides.
- **Calculatrice et convertisseur de devises**.
- **Export / Import** : CSV, JSON, XLSX, PDF, ZIP ; points de restauration locaux et cloud (chunks immuables), validation d’intégrité.
- **Restauration automatique locale** : fréquences `every_2_days`, `weekly`, `monthly` (désactivée par défaut), idempotence par échéance, verrou TTL, vérification au démarrage, au retour au premier plan et manuelle depuis l’écran des points de restauration. Aucune exécution en arrière-plan garantie par l’OS.
- **Guides de première visite** : 24 écrans couverts, persistance locale par utilisateur ou invité, modal accessible et défilable.
- **Widgets Android** : quatre widgets Glance (résumé, budget, objectif d’épargne, actions rapides), montants masqués par défaut avec opt-in explicite, snapshot local nettoyé à la déconnexion/suppression de compte. Aucun widget iOS implémenté.
- **Notifications** : catégories (rappel quotidien, rappels d’épargne, alertes de budget, objectifs atteints, astuces), politique centralisée (heures calmes, plafonds journaliers/septendiaux, intervalle minimum, activité récente), variantes localisées déterministes.
- **Notation** : dialog 5 étoiles + commentaire optionnel, cooldowns, contrôle d’éligibilité (contextes bloqués : onboarding, auth, transactions, modales), persistance locale + cloud (`users_feedback`), intégration native de la revue du store via `expo-store-review`.
- **Admin & Restore** : rôles d’administration, analytics d’usage agrégé, gestion de versions (semver strict), annonces, mode maintenance, points de restauration, règles Firestore.
- **Paramètres** : barre d’onglets fixe en haut (Profil, Comptes financiers, Affichage, Application, Données et outils, Confidentialité, Informations, Compte utilisateur) synchronisée avec le défilement.
- **About** : informations réelles de l’application (version, build, plateforme, canal), fonctionnalités réelles, support, politique de confidentialité, conditions, historique des versions, licences, copyright, entrée de notation manuelle.

## Architecture

- **Expo Router** (`expo-router`), Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6, Bun 1.5.0.
- **Base de données** : SQLite via `expo-sqlite` + Drizzle ORM (`drizzle-orm`). Migrations additives `0000` → `0011`.
- **Data layer** : repositories/services, hooks React Query, stores Zustand, contextes React.
- **Offline first** : toutes les opérations principales fonctionnent sans réseau ; synchronisation différée via un outbox, puis cloud optionnel (Firebase Auth/Firestore) avec UID Firebase canonique et liaison d’identité locale/cloud.
- **UI** : NativeWind/Tailwind, Reanimated 4 / Worklets, Gesture Handler, composants thémés, RTL pour l’arabe.
- **i18n** : 5 locales (`fr`, `en`, `ar`, `ha`, `zrm`), `ar` est RTL.
- **Overlay** : cycle de vie `CLOSED → OPENING → OPEN → CLOSING → CLOSED`, réduction de mouvement respectée.
- **Widgets** : module natif local Android `modules/ajiya-widgets` (Jetpack Glance), snapshot JSON compact et borné partagé avec le JS.
- **Backend** : `firestore.rules`, `functions/src/index.ts` (source uniquement), `firebase.json` pour les émulateurs.

## Structure du projet

```
.
├── app.json / eas.json / firebase.json / firestore.rules
├── babel.config.js / metro.config.js / postcss.config.mjs
├── drizzle/                 # migrations (0000-0010) + meta/_journal.json
├── functions/               # Cloud Function source (aggregateUsageEvents)
├── modules/ajiya-widgets/   # module natif Android Glance (Kotlin)
├── plugins/                 # plugin Expo CMake chemins longs Windows
├── scripts/                 # alias loader, wrapper Gradle, test émulateur Firestore
├── src/
│   ├── app/                 # routes (expo-router) et écrans racines
│   ├── components/          # UI générique, rating, settings, app-management, guides
│   ├── configs/             # i18n, query client, notifications handler
│   ├── contexts/            # providers (auth, sync, notification, admin, app config, usage)
│   ├── db/                  # schema Drizzle + index
│   ├── features/            # fonctionnalités (accounts, budgets, transactions, onboarding, widgets, ...)
│   ├── hooks/               # hooks partagés (overlay lifecycle, auto-restore, widget sync, guides, ...)
│   ├── lib/                 # utilitaires (formatters, query keys, RTL, storage)
│   ├── locales/             # fr, en, ar, ha, zrm
│   ├── services/            # scheduler de notifications, services métiers
│   ├── stores/              # Zustand stores
│   └── types/               # types partagés
├── tests/                   # tests Node (node:test)
└── docs/EVOLUTION.md        # synthèse de l’évolution de l’application
```

## Installation

Prérequis : **Bun 1.5.0** (gestionnaire de paquets et outillage de référence, `packageManager`), Node.js. Pour Android : JDK 17 et Android SDK (plateforme 37.0 requise par Expo SDK 58).

```bash
# 1. Installer les dépendances
bun install

# 2. Copier la configuration d’environnement (à personnaliser)
cp .env.example .env

# 3. Lancer l’app
bun run start
```

Les variables Firebase et Google sont optionnelles pour le mode hors ligne ; copiez `.env.example` et renseignez uniquement les valeurs réelles. Ne jamais commiter `.env`, `google-services.json` ni les fichiers de service.

## Base de données et migrations

- SQLite via `expo-sqlite`, Drizzle ORM.
- Migrations `0000_broken_dragon_man` … `0010_usage_sync_batches`, enregistrées dans `drizzle/meta/_journal.json` et `drizzle/migrations.js`.
- Les migrations `0009_admin_restore_usage` et `0010_usage_sync_batches` sont additives et préservent les données existantes (tests : `tests/db/migrations-apply.test.ts`).
- Commandes : `bun run db:generate`, `bun run db:migrate`, `bun run db:push`, `bun run db:studio`.

## Firebase / Cloud Functions / Firestore

- Client Firebase : Auth, Firestore (collections `admins`, `app_settings`, `app_versions`, `app_announcements`, `users_usages`, `users_feedback`, `usage_processed`, `app_statistics`, et collections métier `users/{uid}`, `accounts/{id}`, `transactions/{id}`, `categories/{id}`, `budgets/{id}`, `saving_goals/{id}`, `saving_goal_entries/{id}`, `transfers/{id}`, `attachments/{id}`, `settings/{id}`).
- `firestore.rules` : deny-by-default, accès owner-scoped, admin par `admins/{uid}` (l’e-mail client n’est jamais une autorité sauf bootstrap initial vérifié), chunks de restauration immuables, feedback de notation owner-scoped et non supprimable par le client.
- `functions/src/index.ts` : Cloud Function source `aggregateUsageEvents` (idempotente, transactionnelle, déclenchée par les écritures `users_usages/{uid}`).
- `firebase.json` : configuration des émulateurs Auth/Firestore ; `scripts/firestore-emulator-test.mjs` fournit un test local des règles.
- Déploiement des règles / functions / Firestore : action de l’administrateur propriétaire (non exécuté dans ce dépôt).

## Widgets Android

- Module natif `modules/ajiya-widgets` : `AjiyaSummaryWidget`, `AjiyaBudgetWidget`, `AjiyaGoalWidget` et `AjiyaQuickActionsWidget` (Jetpack Glance).
- Snapshot JSON borné (< 4 Ko), sans UID Firebase, e-mail, token ni liste de transactions.
- **Montants masqués par défaut** ; activation explicite dans les réglages. Le total multi-devises est `null` si les devises ne peuvent pas être converties de façon fiable.
- Rafraîchissement sur les caches React Query pertinents (debounce 500 ms) et nettoyage du snapshot natif à la déconnexion, à la suppression de compte et lors des changements d’identité.
- iOS : aucun widget WidgetKit implémenté.

## Restauration et sauvegardes automatiques

- Points de restauration locaux et cloud (chunks immuables), export/import, détection de candidats de récupération, validation d’intégrité.
- Politique de restauration automatique pure (`src/features/restore-points/auto-restore-policy.ts`) : `every_2_days`, `weekly`, `monthly` ; désactivée par défaut.
- Idempotence par échéance, verrou avec TTL, un échec n’avance pas `nextDueAt`, garde contre les restaurations concurrentes.
- Hook `useAutoRestore` monté dans `src/app/_layout.tsx` : vérification au démarrage, au retour au premier plan et via « Vérifier maintenant ».

## Guides de première visite

- Registre pur de 24 écrans (`src/features/screen-guides/screen-guides.ts`).
- Persistance AsyncStorage par utilisateur ou invité (`ajiya_screen_guide_seen_v1:<userId|guest>`).
- UI `src/components/ui/screen-guide-modal.tsx` / `screen-guide.tsx` : contenu défilable, en-tête/pied fixes, bouton « Compris » centré, support RTL, fermeture non bloquante.

## Notifications

- Catégories : `DAILY_REMINDER`, `SAVINGS_REMINDER`, `BUDGET_REMINDER`, `BUDGET_ALERT`, `GOAL_ACHIEVED`, `TIPS`.
- Variantes localisées déterministes (hash), bornées.
- Politique centrale (persistance locale) : heures calmes (avec support de plages de nuit), plafond journalier/septendial, intervalle minimum, activité récente, préférences par catégorie.
- Configuration UI : `src/components/settings/NotificationPolicyCard.tsx` (monté dans Paramètres).

## Rating

- `src/components/rating/RatingDialog.tsx` : 5 étoiles + commentaire optionnel ; jamais de note forcée positive.
- `src/components/rating/RatingPromptHost.tsx` : invitation automatique une fois par session, éligibilité bornée (engagement + cooldowns), bloquée en onboarding/auth/transactions/modales ; déclencheur manuel depuis About.
- `src/features/rating/*` : règles d’éligibilité, cooldowns, persistance locale, flush cloud via `users_feedback`, `expo-store-review` avec repli web.
- Données de notation : `users_feedback/{feedbackId}` (owner-scoped, non supprimable par le client).

## About

- `src/app/(tabs)/about.tsx` : informations réelles via `getInstalledAppInfo()`, fonctionnalités réelles, support (email/téléphone), partage, politique de confidentialité, conditions, historique des versions publiées, licences, copyright, entrée de notation manuelle.

## Exemples de commandes

```bash
bun run start          # lancer l’app
bun run android        # lancer sur Android
bun run ios            # lancer sur iOS
bun run web            # lancer sur web
bun run typecheck      # bun check (typecheck:tsc pour tsc --noEmit)
bun run lint           # eslint + prettier (repo complet)
bun run format         # formater tout
bun run test           # bun test tests --timeout 30000
bun run test:node      # runner Node de secours
bun run db:migrate    # appliquer les migrations
bun run doctor        # expo-doctor
bun run aes:build:android  # build EAS Android (préview)
bun run aes:build:ios      # build EAS iOS (préview)
bun run apk:debug          # build Gradle debug local
bun run apk:release        # build Gradle release local
bun run aab:release        # bundle Gradle release local (AAB)
```

Build Android local : JDK 17 requis ; le wrapper `scripts/gradle.mjs` force `NODE_ENV=production` et `CMAKE_VERSION=4.1.2` (plugin CMake chemins longs Windows). Éviter `expo prebuild --clean` sans sauvegarde des modules natifs locaux.

## Tests

Commandes principales :

```bash
bun run test        # bun test tests --timeout 30000 (runner principal)
bun run test:node   # node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"
```

Résultats constatés dans cet environnement (Expo SDK 58 / Bun 1.5.0) :

- `bun check` et `bunx tsc --noEmit` : **PASS** (0 erreur).
- Suite de tests : **364/364 PASS**, 0 échec (Bun et runner Node).
- ESLint : **PASS** (0 erreur, 61 warnings).
- Prettier ciblé sur les fichiers modifiés/ajoutés : **PASS**.
- Export Hermes Android (`bunx expo export --platform android`) : **PASS**.
- Tests de migrations SQLite (`0000` → `0010`) : **PASS**.
- Tests statiques des règles Firestore : **PASS**.

État actuel, limites et actions à mener : `docs/ETAT-DU-PROJET.md`. Historique : `docs/EVOLUTION.md` et les rapports dans `docs/implementation-ajiyata/`.

## i18n et RTL

- Locales : `fr`, `en`, `ar`, `ha`, `zrm`.
- `ar` est RTL (persistance de la préférence). Le changement de langue dans l’onboarding met immédiatement à jour les textes ; le miroir RTL natif complet peut nécessiter un redémarrage de l’application.
- Parité de clés vérifiée par `tests/i18n/locale-parity.test.ts`.

## Sécurité et confidentialité

- Données locales d’abord ; aucune donnée sensible n’est écrite dans le dépôt.
- Firestore rules : deny-by-default, owner-scoped, admin par rôles, chunks de restauration immuables.
- Widgets : montants masqués par défaut, aucune donnée identifiante, snapshot nettoyé à la déconnexion/suppression de compte.
- `.env.example` fourni ; secrets exclus du dépôt.
- Aucun identifiant utilisateur, email ou token n’est stocké dans le code.

## Licence

Le fichier `LICENSE` (MIT) est conservé tel quel.

## Documentation

- `docs/EVOLUTION.md` : synthèse consolidée de l’évolution de l’application, de l’architecture, de la validation et des limites connues.
