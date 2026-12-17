# AJIYA — Rapport d'Audit Global (Phase 0)

**Date :** 2026-12-15  
**Périmètre :** Audit complet du dépôt réel (`c:\Users\user\Desktop\abdoul\react-projets\mobile\ajiya`) sans modification destructrice de l'état Git.  
**État Git initial :** Branche `main` (1 commit ahead of `origin/main`). Arbre de travail sale préexistant préservé (`.env` et `google-services.json` supprimés du tracking, `.claude/skills/*` supprimés, nombreux fichiers `src/*` modifiés, `docs/audit-ajiyata/*`, `docs/implementation-ajiyata/*`, `drizzle/0003..0007` ajoutés).

---

## 1. Architecture Observée

### Stack Technique Vérifiée (`package.json`)
- **Framework :** Expo SDK `~56.0.12`, React Native `0.85.3`, React `19.2.3`, Expo Router `~56.2.11`, TypeScript `~6.0.3`
- **Base locale :** `expo-sqlite` `^56.0.5`, `drizzle-orm` `^0.45.2`, `drizzle-kit` `^0.31.10`, migrations `0000` → `0007` (`drizzle/migrations.js`)
- **État & Cache :** `zustand` `^5.0.14` (`src/stores/app-store.ts`, `settings.store.ts`, `ui-store.ts`), `@tanstack/react-query` `^5.101.1` (`src/lib/query-keys.ts`)
- **Cloud & Auth :** `firebase` `^12.15.0`, `@react-native-google-signin/google-signin` `^16.1.2`, `firestore.rules`
- **UI & Animations :** `nativewind` `5.0.0-preview.4`, `react-native-reanimated` `4.3.1`, `react-native-gesture-handler` `~2.31.1`, `react-native-gifted-charts` `^1.4.77`
- **i18n :** `i18next` `^26.3.6`, `react-i18next` `^17.0.11` (FR, EN, AR, HA, ZRM)
- **Utilitaires :** `expo-notifications`, `expo-print`, `expo-sharing`, `xlsx`, `@infinitered/react-native-mlkit-text-recognition`

### Routes (`src/app/`)
- **Tabs (`(tabs)/_layout.tsx`) :** `dashboard`, `transactions`, `budgets`, `goals` + bouton central `+` (`/transaction-create`). `settings` et `about` sont `href: null` (cachés de la barre, routables).
- **Écrans secondaires :** `accounts`, `categories`, `stats`, `transaction-create`, `transaction-edit`, `transaction-details`, `budget-create`, `budget-edit`, `saving-goal-create`, `saving-goal-edit`, `currency-converter`, `receipt-scanner`, `export`, `calculator`, `image-viewer`, `onboarding`, `onboarding-config`, `privacy`, `terms`, `auth/{login,register,forgot-password}`.

### Tests Existants & Outillage (Exécutés)
- `npm run typecheck` (`tsc --noEmit`) : **PASS (0 erreur)**
- `npm test` (`node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"`) : **156 / 156 PASS** (9 suites)
- `npm run lint` : **ESLint 0 erreur, 175 warnings** ; **Prettier : 2 fichiers non formatés** (`src/app/_layout.tsx`, `src/configs/notifications/notifications.native.ts`)

---

## 2. Vérification des Fonctionnalités Déjà Livrées

1. **Wallet Cards (`src/components/screens/dashboard/DashboardHeader.tsx`, `src/features/accounts/wallet-state.ts`) :**
   - État pur `resolveWalletUiState` empêche la disparition des cartes lors des refetch transitoires (`data` prioritaire sur `isPending` dès qu'un snapshot existe).
   - Stack verticale animée avec `GestureDetector` + Reanimated (`swipe up/down`), persistance de `selectedAccountId` dans `app-store.ts`.
   - Limite : seule la carte frontale est manipulable ; pas de haptique au switch.
2. **Paramètres (`src/app/(tabs)/settings.tsx`) :**
   - Les 7 sections sont dans l'ordre attendu (Profil, Comptes financiers, Affichage, Application, Données et outils, Informations, Compte utilisateur).
   - Le bouton de test de notification a bien été retiré de `settings.tsx` (mais un composant mort `src/components/finance/NotificationSettings.tsx` le contient encore).
3. **Catégories (`src/features/categories/repositories.ts`, `category-scope.ts`) :**
   - Modèle hybride `system` / `user` / `account` présent avec `stableKey` et `resolveCategoryLabel`.
   - **Anomalies détectées** lors de la réaffectation et de la suppression de compte (voir P0/P1 ci-dessous).
4. **Montants (`src/lib/finance/amount-input.ts`, `src/features/transactions/components/AmountHero.tsx`) :**
   - Normalisation `,` → `.` sans reformatage destructeur pendant la saisie (curseur préservé).

---

## 3. Anomalies Critiques (P0 / P1 / P2)

### P0 — Bloquants Financiers, Épargne & Synchronisation
1. **Épargne pollue les revenus et dépenses (`src/features/saving-goals/repositories.ts:437-456, 550-571`) :**
   - `applyEntry` et `cancelEntry` créent des `transactions` de type `"expense"` (contribution) et `"income"` (retrait). Cela fausse les totaux de dépenses, de revenus et les statistiques, en contradiction directe avec le modèle métier (l'épargne est un mouvement interne).
   - De plus, `applyEntry` ne vérifie pas si le solde disponible du compte source est suffisant avant une contribution.
2. **Absence de moteur de transferts multi-comptes / multidevises :**
   - Actuellement seul existe `type: "transfer"` dans `transactions` sans table dédiée, sans paire atomique débit/crédit, sans taux de change historisé, sans gestion explicite des frais (devise source vs destination), sans clé d'idempotence ni annulation compensatoire.
3. **`savingGoalEntries` non synchronisés (`src/features/sync/types.ts`, `firestore.adapter.ts`, `firestore.rules`) :**
   - Le ledger d'épargne (`saving_goal_entries`) n'est ni enqueued dans `sync_outbox`, ni géré dans `firestore.adapter.ts`, ni autorisé dans `firestore.rules`. L'historique d'épargne est perdu en multi-appareils.
4. **`pullAndMerge` supprime `deviceId` et casse toutes les insertions distantes (`src/features/sync/firestore.adapter.ts:205, 223`) :**
   - `delete remoteData.deviceId;` suivi de `db.insert(table).values(...)` échoue systématiquement sur `NOT NULL constraint failed: <table>.device_id` (et est avalé silencieusement en `catch`).
5. **Pièces jointes Cloudinary incompatibles avec le schéma SQLite (`src/features/sync/firestore.adapter.ts:88-100`, `src/services/cloudinary/upload.service.ts:51`) :**
   - `cloudUrl` vs `uploadUrl`, `localUri: undefined` alors que `local_uri` est `NOT NULL`, et `CLOUDINARY_UPLOAD_PRESET` sans préfixe `EXPO_PUBLIC_`.
6. **Condition de course au démarrage Auth (`src/services/auth/AuthService.ts:54-81`, `src/contexts/auth-context.tsx:103-133`) :**
   - `AuthProvider` lit `authService.getCurrentUser()` avant que `onAuthStateChanged` ne résolve et ne s'y abonne pas, basculant en `{ uid: "local" }`.

### P1 — Intégrité Métier, Isolation & Performance
1. **Suppression de compte supprime les catégories `USER` partagées et oublie `savingGoalEntries` (`src/features/accounts/repositories.ts:145-171`) :**
   - `deleteScoped` supprime toutes les catégories où `accountId == deletedAccountId`, y compris celles de portée `scope = "user"` créées sur ce compte, et ne supprime pas `savingGoalEntries`.
2. **Réaffectation de catégorie boguée (`src/features/categories/repositories.ts:246-271`) :**
   - Sélectionne toutes les transactions de `fallbackCategoryId` après mise à jour au lieu des seules transactions déplacées ; n'enqueue pas les `budgets` réaffectés ; ne recalcule pas `spent` des budgets ; non transactionnel.
3. **Précision monétaire figée à 2 décimales (`src/lib/finance/money.ts:10`) :**
   - `MINOR_PER_MAJOR = 100` pour toutes les devises (alors que XOF/JPY/GNF ont 0 décimale et KWD/BHD/TND en ont 3).
4. **Mutations métier + Outbox non atomiques (`src/features/sync/enqueue.ts`, repositories) :**
   - Aucune transaction SQLite `db.transaction(...)` ; l'échec d'enqueue est avalé et la réconciliation périodique promise en commentaire n'existe pas.
5. **Pagination JS au lieu de SQL (`src/features/transactions/repositories.ts:108-179`) :**
   - `getPaginatedForAccount` charge toutes les transactions du compte en mémoire puis fait `.slice()`.
6. **Pull Firestore en scan complet sans curseur (`src/features/sync/firestore.adapter.ts:189-190`) + Tombstones ignorés si `updatedAt`/`version` non incrémentés lors du `delete`.**
7. **Logout ne purge pas SQLite / outbox / AsyncStorage / TanStack Query cache**, et `AuthService` écrit `uid` au lieu de `userId` sur `users/{uid}` (rejeté par `firestore.rules`).

### P2 — Qualité, UX/UI & Nettoyage
1. **Refonte visuelle incomplète :** Les écrans `auth/*`, `onboarding*`, `transactions`, `budgets`, `goals`, `budget-create/edit`, `saving-goal-create/edit`, `categories`, `currency-converter`, `receipt-scanner`, `export`, `calculator` utilisent encore un mélange d'anciens styles et n'exploitent pas pleinement le design system unifié.
2. **Code mort résiduel :** `src/components/finance/NotificationSettings.tsx`, `src/services/auth/{auth-manager,session,local-auth}.service.ts`, `src/services/firebase/auth.service.ts`, `src/features/auth/hooks/use-session.ts`.
3. **Prettier :** 2 fichiers non formatés.

---

## 4. Risques Identifiés
- **Risques de migration :** Les migrations `0003`–`0007` existent dans le repo mais doivent rester strictement additives pour toute nouvelle table (`transfers`) ou colonne (`saving_goal_entries` sync, `transactions.transfer_id` / `kind`).
- **Risques financiers :** Double comptabilisation potentielle lors de la transition épargne (`expense`/`income` -> mouvement interne `saving_in`/`saving_out` ou exclusion explicite), arrondis multidevises.
- **Risques de synchronisation :** Perte de données si `pullAndMerge` reste cassé sur `deviceId` ou si le logout ne nettoie pas les caches entre utilisateurs.

---

## 5. Plan de Correction (Phases 1 → 11)
1. **Phase 1 — Socle financier :** Précision par devise dans `money.ts`, protection `USER` categories + `savingGoalEntries` dans `accountRepository.deleteScoped`, correction `categoryRepository.remove`, politique de cache centralisée.
2. **Phase 2 — Refonte Épargne :** Mouvements internes (ne plus créer `expense`/`income` classiques), vérification du solde disponible du compte source, sync `savingGoalEntries`.
3. **Phase 3 — Moteur de Transferts :** Table `transfers` + écritures liées atomiques, même devise & multidevise (taux figé, frais source/destination, idempotence, annulation compensatoire), UI dédiée premium, tests complets.
4. **Phase 4 — Sync & Offline :** Atomicité SQLite (`db.transaction`), fix `deviceId` et `attachments` dans `pullAndMerge`, curseurs incrémentaux, tombstones fiables, fix race condition `AuthProvider`, purge propre au logout.
5. **Phase 5 — Design System Premium :** Consolidation des tokens, composants réutilisables (AmountInput, Selectors, States, BottomSheet/Modal, StatCard, AccountCard, WalletCard), Light/Dark & RTL.
6. **Phase 6-7 — Refonte de tous les écrans & Navigation :** Harmonisation complète de tous les écrans dans `src/app/`.
7. **Phase 8-11 — Performance, i18n/A11y, Tests & Préparation Stores :** Pagination SQLite réelle, parité 5 langues + RTL, suite de tests complète, checklist Google Play / App Store et rapports finaux.
