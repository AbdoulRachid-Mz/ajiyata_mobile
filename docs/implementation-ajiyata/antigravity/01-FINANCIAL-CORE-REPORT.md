# 01 — FINANCIAL CORE REPORT (Phase 1)

## 1. Politique Monétaire & Précision par Devise (`src/lib/finance/money.ts`)
- **Stockage SQLite :** `REAL` en unités majeures (compatibilité ascendante garantie avec les données et migrations existantes sans migration destructive).
- **Arithmétique interne :** Toutes les additions, soustractions et sommes passent par `toMinorUnits(value, currency)` et `fromMinorUnits(minor, currency)` avec arrondi déterministe `half-up` (`roundMoney`).
- **Précision par devise (`getCurrencyDecimals`) :**
  - **0 décimale :** `XOF`, `XAF`, `JPY`, `KRW`, `VND`, `GNF`, `BIF`, `DJF`, `KMF`, `MGA`, `PYG`, `RWF`, `UGX`, `VUV`
  - **3 décimales :** `KWD`, `BHD`, `OMR`, `JOD`, `TND`, `LYD`, `IQD`
  - **2 décimales (défaut) :** `EUR`, `USD`, `GBP`, `CAD`, `CHF`, `MAD`, `NGN`, `GHS`, `KES`, `ZAR`, etc.
- `computeBudgetSpent` (`src/lib/finance/budget-calc.ts`) utilise désormais `sumMoney(amounts, currency)`.

## 2. Comptes Financiers (`src/features/accounts/repositories.ts`)
- `deleteScoped(accountId, userId)` :
  - Préserve les catégories de portée `scope = "user"` en réaffectant leur `accountId` d'origine vers un autre compte de l'utilisateur (et en enqueuant un `update` sync) au lieu de les supprimer.
  - Supprime également `savingGoalEntries` du compte avant de supprimer `savingGoals` et `accounts`.

## 3. Catégories (`src/features/categories/repositories.ts`)
- `remove(categoryId, scopeAccountId, fallbackCategoryId)` :
  - Capture les IDs exacts des transactions et budgets référençant `categoryId` **avant** la réaffectation vers `fallbackCategoryId` (corrige le bug qui ré-enqueuait toutes les transactions déjà dans la catégorie cible).
  - Enqueue également les `budgets` réaffectés et déclenche `budgetRepository.recomputeSpentForAccount` pour les comptes concernés.

## 4. Cohérence des Caches (`src/lib/query-keys.ts`)
- Ajout de `invalidateFinancialCaches(queryClient, accountId, userId)` pour invalider de façon centralisée `accounts`, `transactions`, `recentTransactions`, `budgets`, `saving-goals`, `categories`, et `transfers`.
