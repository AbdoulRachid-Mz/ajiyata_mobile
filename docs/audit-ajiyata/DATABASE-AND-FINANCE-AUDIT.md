# DATABASE AND FINANCE AUDIT — Ajiyata

## 1) Modèle de données (source: `src/db/schema.ts`, migrations `drizzle/0000_*`)

### Entités / relations
- `users` (PK id UUID) -> `accounts.user_id`, `settings.user_id`, `devices.user_id`, `sync_logs.user_id`.
- `accounts` (PK id) -> `categories`, `transactions`, `attachments`, `budgets`, `saving_goals`.
- `categories` -> référencée par `transactions.category_id` (nullable), `budgets.category_id` (NOT NULL).
- `transactions` -> `attachments.transaction_id` (nullable).
- `auth_sessions` isolée (pas FK user). `exchange_rates` isolée.
- Migrations: 0000 base + 0001 `initial_balance` + 0002 `is_local/is_synced` sur `auth_sessions`.

### Constats schéma
| ID | Fichier/zone | Comportement actuel | Problème | Conséquences | Priorité | Recommandation | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|
| DB-001 | `schema.ts` (toutes tables métier) | Colonnes sync (`syncStatus`, `isSynced`, `lastSyncedAt`, `deviceId`, `version`) | Modèle sync redondant/incohérent | Statuts faux, logique complexe | P1 | Normaliser un seul modèle d'état + outbox | refonte sync | migration + backfill |
| DB-002 | `schema.ts:56-68,70-81` | `accounts.balance` et `budgets.spent` stockés (dérivables) | Risque de dérive entre valeur stockée et transactions réelles | Soldes/budgets faux | P0 | Définir source calculée (vue/recalcul atomique) + invariants | transactions/budgets | tests recalcul solde/budget |
| DB-003 | `schema.ts:133-146` | `saving_goals.currentAmount` stocké sans table de mouvements | Contributions/retraits non traçables comptablement | Épargne incohérente, impossible audit | P0 | Ajouter table `savings_movements` (ou ledger) atomique | comptes/transactions | tests contribution/retrait/annulation |
| DB-004 | `schema.ts:115-131` | Budget lié à `categoryId` + `period` mais sans unicité | Plusieurs budgets actifs possibles pour même catégorie/période | Calcul dépassement ambigu | P1 | Contrainte unique logique (account,category,period,start) | budgets hooks/UI | test création doublon budget |
| DB-005 | `schema.ts` / migrations | Pas d'index visibles (hors PK/FK implicites) | Scans complets sur historiques | Lenteur avec volume | P2 | Index `(accountId,date)`, `(accountId,categoryId)`, `(syncStatus)` etc. | requêtes repos | perf test 10k tx |
| DB-006 | `schema.ts:22-38` | `users.isSynced` bool + syncStatus; email non unique | Identité locale/cloud duplicable | doublons users/profils | P1 | contrainte unique email/firebaseUid + modèle identité unique | auth/sync | tests onboarding/login répétés |

## 2) Scoping accountId / userId

### Confirmé
- Requêtes liste par account: `transactions.getPaginatedForAccount` filtre `accountId` (l.50), budgets/savingGoals idem (`budgets/repositories.ts:36`, `saving-goals/repositories.ts:37`), categories `getAllForAccount` (l.14).
- Création transactions injecte `accountId` depuis formulaire/store (`transaction-create.tsx:88-101`).

### Manques / risques
| ID | Fichier/zone | Comportement actuel | Problème | Conséquences | Priorité | Recommandation | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|
| SCOPE-001 | `transactions/repositories.ts:178-252` (`getById`, `delete`) | `getById/delete` filtrent par `transactionId` uniquement | Pas de garde accountId/userId | suppression/lecture cross-compte si ID connu | P0 | Exiger accountId (ou ownerId) dans signature + where composé | hooks/screens | test accès ID autre compte |
| SCOPE-002 | `budgets/repositories.ts:121-132`, `saving-goals/repositories.ts:113-164` | update/delete/getById par id seul | Pas de scope compte | fuite/modif cross-compte | P0 | where id+accountId | hooks | tests isolation |
| SCOPE-003 | `categories/repositories.ts:21-24` | getById par id seul; pas d'update/delete scopé | contrôle d'accès absent | fuite catégorie cross-compte | P1 | API scopée accountId + update/delete | category picker | tests |
| SCOPE-004 | `attachments/repositories.ts` (lecture/update/delete par id/transactionId) | pas de vérification owner/account | pièces jointes potentiellement accessibles hors compte | fuite données | P1 | joindre transaction/account ou stocker ownerId + check | media viewer | tests |
| SCOPE-005 | stores/routes | un seul `currentAccount` en mémoire (`stores/app-store.ts`) sans liste/switcher | multi-compte non opérationnel | impossible isoler UX comptes | P1 | sélecteur compte + requêtes keyées accountId partout | dashboard/nav | tests switch compte |

## 3) Logique financière / épargne

| ID | Fichier/zone | Comportement actuel | Problème | Conséquences | Priorité | Recommandation | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|
| FIN-001 | `src/app/saving-goal-create.tsx:42-73` | Création objectif crée un objectif + optionnellement une transaction "Épargne: ..." si `initialAmount>0` | Pas de lien fort mouvement->objectif; pas d'idempotence; catégorie "Épargne/Économies" cherchée par nom | doublons si retry; échec silencieux possible | P0 | Transaction DB atomique: créer goal + mouvement + transaction ledger liée | schema savings | test retry création |
| FIN-002 | `src/app/saving-goal-edit.tsx:58-113` | Ajout/retrait modifie `currentAmount` du goal puis crée transaction income/expense | Épargne traitée comme revenu/dépense ordinaire du compte; double vérité (goal.currentAmount + transactions) sans clé de liaison | solde/budget faussés, historique non fiable | P0 | Modèle comptable: transfert compte->cagnotte (non dépense budgetaire) + table mouvements | transactions/budgets/dashboard | tests solde/budget après contribution |
| FIN-003 | `src/app/saving-goal-edit.tsx` | pas de contrôle de retrait > currentAmount visible ici (à confirmer UX), pas d'annulation | retraits incohérents possibles | solde négatif cagnotte | P1 | valider montant, empêcher retrait excessif, supporter annulation | UI + repo | tests limites |
| FIN-004 | `src/lib/finance/calculations.ts` | `calculateFinancialSummary` = somme income-expense transactions | ne distingue pas transferts/épargne | métriques trompeuses | P1 | introduire types `transfer/saving_deposit/saving_withdrawal` ou ledger dédié | schema + repos | tests calculs |
| FIN-005 | `src/components/finance/balance-card.tsx` | Affiche solde fourni; commentaire indique solde final déjà calculé | Dépend de cohérence calcul amont | incohérence affichage si calcul faux | P2 | afficher solde dérivé d'une source unique + tests snapshot | dashboard services | UI tests |

## 4) Catégories

| ID | Fichier/zone | Comportement actuel | Problème | Conséquences | Priorité | Recommandation | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|
| CAT-001 | `features/categories/constants.ts`, `accounts/services.ts:81-115` | Catégories par défaut traduites au moment de l'initialisation et stockées en texte | Nom traduit figé; changement langue ne met pas à jour; doublons possibles entre devices | incohérence i18n / doublons | P1 | catégories système à clés stables + label i18n au rendu; catégories user séparées | migration données | test switch langue |
| CAT-002 | `categories/repositories.ts` | CRUD minimal (create/getAll/getByType/getById) | pas d'update/delete, pas de scope user, pas de gestion catégorie partagée | impossible gérer cycle de vie propre | P2 | compléter repo + règles scope/partage | schema | tests CRUD |
| CAT-003 | `category-picker.tsx:74-88` | création catégorie avec `syncStatus pending` | OK localement, mais pas d'intégration outbox sync réelle | catégories jamais auto-sync | P1 | passer par outbox | sync engine | test create category offline/online |

## 5) Budgets / transactions / attachements
- Budgets: dépenses/limites calculées côté repo/hook; `spent` stocké en DB (risque dérive). `useUpdateBudgetSpent` met à jour champ (l.64+).
- Transactions: repo pagine/filtre par account; stats calculées en JS sur toutes les lignes chargées (`getPaginatedForAccount` l.58-165). Attachments jointes par requête puis regroupement.
- Attachments: `AttachmentPicker` crée localement avec `isSynced:false/syncStatus:pending` (l.134-141), upload Cloudinary au moment du sync engine (mort).
- Formulaires transaction/budget/goal: logique métier dans écrans (création transaction, association catégorie, toasts).

## 6) Recommandations prioritaires DB/finance
1. Verrouiller le scope `accountId/userId` sur toutes les opérations par ID (P0).
2. Introduire ledger épargne (mouvements) + transaction atomique compte<->cagnotte (P0).
3. Recalculer soldes/budgets depuis source transactionnelle (ou trigger transactionnel applicatif) (P0).
4. Ajouter index SQLite pour requêtes account/date/catégorie/sync (P2).
5. Revoir catégories en clés système + catégories utilisateur scopées (P1).
