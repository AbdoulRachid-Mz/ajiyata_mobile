# MULTI-ACCOUNT AND CATEGORIES AUDIT — Ajiyata

## Périmètre
- `src/db/schema.ts` (accounts/categories/transactions/budgets/saving_goals/attachments/users)
- `src/features/accounts/*`, `src/features/categories/*`
- `src/features/transactions|budgets|saving-goals|attachments/repositories.ts`
- `src/stores/app-store.ts`
- `src/app/onboarding-config.tsx`, `src/app/(tabs)/dashboard.tsx`, `src/app/(tabs)/settings.tsx`
- `src/components/screens/dashboard/*`, `src/components/finance/balance-card.tsx`

## 1) État actuel multi-comptes

| ID | Fichier/fonction | Comportement actuel | Problème | Conséquences | Priorité | Correction recommandée | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|
| MAC-001 | `db/schema.ts:56-67` | `accounts.userId -> users.id`, type/currency/balance/initialBalance par compte | Modèle permet plusieurs comptes par user | Base saine mais inexploitée | P2 | Conserver; ajouter contraintes/index `(userId, name)`/unicité métier | migration | test création 2 comptes |
| MAC-002 | `features/accounts/services.ts:365-468` (`initializeAccount`) | Crée 1 user + 1 account + catégories par défaut à l'onboarding | Flux mono-compte implicite; pas de création compte additionnel | Multi-compte impossible UX | P1 | Ajouter use-case "create account for existing user" sans recréer user | auth/profil identité | test ajout 2e compte |
| MAC-003 | `stores/app-store.ts:7-41` | Store persiste un seul `currentAccount` | Pas de liste comptes actifs/sélection | Pas de switch compte | P1 | `currentAccountId` + sélecteur; hydrater depuis SQLite | dashboard/header | test switch |
| MAC-004 | `app/index.tsx:11-31`, `onboarding-config.tsx:74-77` | Routing basé sur `currentUser` store; onboarding met un account | Pas de notion "comptes de l'utilisateur" | Reprise/session ambiguë | P1 | Bootstrap par session + comptes du user | auth refactor | test restart |
| MAC-005 | `app/(tabs)/dashboard.tsx:8-19` | Dashboard choisit vue par `currentAccount.type` | Un seul wallet affiché | Pas de carrousel tous comptes | P1 | Dashboard agrégé + carrousel comptes (soldes par compte) | repos accounts | UI test |
| MAC-006 | `features/accounts/repositories.ts:12-69` | `getById/update` sans userId | Accès/mutation compte non scopée user | Fuite cross-user possible | P0 | `getByIdForUser`, `updateForUser` (id+userId) | hooks | tests isolation |
| MAC-007 | Tous repos domaine | Listes filtrent par `accountId` (bon) mais opérations par ID souvent sans `accountId` | Scope partiel | fuite/modif cross-compte sur ID | P0 | where composé `id AND accountId` partout | toutes features | tests sécurité données |
| MAC-008 | `app/(tabs)/settings.tsx:208-233` | Change le type du compte courant | Confond "type du compte" et profil user | incohérence modèle | P2 | UI explicite: type du compte vs type utilisateur | schema produit | test UX |

## 2) Fuites de données au changement de compte (risques)
- **Confirmé par code**: caches React Query sont keyés par `accountId` pour la plupart (`transactions/hooks.ts`, `budgets/hooks.ts` avec accountId) -> bon point.
- **Risque**: `saving-goal update/delete` invalide `['saving-goals']` global (`saving-goals/hooks.ts:41-53`), `useUpdateBudget` invalide `['budgets']` global (l.194-197) => refetch inutile multi-compte.
- **Risque P0**: détails par ID (`transaction-details.tsx` via `useTransactionDetails(id)` sans accountId) peuvent afficher une entité d'un autre compte si ID injecté/stale.
- **Risque**: `currentAccount` persistant contient solde/devise; pas de revalidation au switch.

## 3) Exigence cible (à implémenter plus tard)
- Chaque compte = portefeuille indépendant (solde, transactions, budgets, catégories, épargnes, pièces jointes, stats).
- Dashboard: carrousel wallets de tous les comptes + vue agrégée optionnelle explicite.
- Switch compte sûr: reset sélecteurs/queries contexte compte, pas de mélange caches.
- Règle d'accès: toute lecture/écriture par `ownerId + accountId + entityId`.

## 4) Catégories

| ID | Fichier/fonction | Comportement actuel | Problème | Conséquences | Priorité | Correction recommandée | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|
| CAT-001 | `schema.ts:70-80` | Catégorie liée à `accountId` uniquement; `isDefault` bool; nom stocké texte | Pas de portée système/personnelle/partagée par user; pas de clé i18n stable | Impossible partager entre comptes d'un même user | P1 | Modèle: `scope=system|account|user`, `ownerUserId`, `accountId nullable`, `key` stable | migration | migration tests |
| CAT-002 | `features/accounts/services.ts:91-114` | Crée catégories par défaut par compte à init | Duplication par compte et par device | explosion doublons | P1 | Seed idempotent (clé+scope) | sync engine | test réinit |
| CAT-003 | `features/categories/constants.ts` | Définitions ont `translationKey` mais nom traduit stocké (`name: cat.name`) | Langue figée au moment création | changement langue sans effet | P1 | Stocker `key`, rendre label via i18n; fallback custom name | i18n | test switch langue |
| CAT-004 | `features/categories/repositories.ts` | create/getAll/getByType/getById seulement | Pas update/delete/merge; getById non scopé | gestion cycle de vie impossible | P2 | CRUD complet scopé + soft delete | UI | tests CRUD |
| CAT-005 | `features/categories/components/category-picker.tsx:95-126` | Création catégorie custom avec `id: ''` | ID vide côté payload (repo insère données reçues) | risque PK vide/collision | P0 | Générer UUID côté repo/service; valider input | types | test création |
| CAT-006 | Sync/backup | backup exclut categories default (`SyncService.ts:251-253`) | catégories système traitées spécialement, autres catégories sync partielles | incohérence multi-device | P1 | stratégie explicite par scope | sync refactor | tests restore |

## 5) Recommandation de modèle catégories (cible)
- **System**: clés canoniques (`food`, `salary`...), non supprimables, traduites au rendu.
- **User-shared**: personnalisées, visibles par tous comptes du même user.
- **Account-specific**: visibles seulement sur un compte.
- Résolution d'affichage: `account-specific > user-shared > system`; interdiction de suppression si référencée (soft-disable).
