# 02 — SAVINGS REPORT (Phase 2)

## 1. Mouvement Financier Interne (`src/features/saving-goals/repositories.ts`)
- **Contribution (`applyEntry("contribution", ...)`) :**
  - Ne crée **plus** de transaction `expense` classique (les dépenses, budgets et statistiques ne sont plus pollués).
  - Vérifie le solde disponible du compte source (`recalculateAccountBalance(goal.accountId)`) et rejette avec `INSUFFICIENT_ACCOUNT_BALANCE` si insuffisant.
  - Enregistre l'entrée dans `saving_goal_entries` (`transactionId: null`), enqueue l'événement dans `sync_outbox`, recalcule `accounts.balance` et met à jour `savingGoals.currentAmount` + `status`.
- **Retrait (`applyEntry("withdrawal", ...)`) :**
  - Ne crée **plus** de transaction `income` classique.
  - Vérifie `INSUFFICIENT_GOAL_BALANCE` sur la réserve de l'objectif, enregistre l'entrée, enqueue vers `sync_outbox` et restaure `accounts.balance`.
- **Annulation (`cancelEntry`) :**
  - Crée une écriture compensatoire `reversal` sans créer de transaction `income`/`expense`, vérifie `INSUFFICIENT_GOAL_BALANCE` ou `INSUFFICIENT_ACCOUNT_BALANCE` selon le sens, enqueue vers `sync_outbox` et recalcule les soldes.
- **Compatibilité ascendante :**
  - `recalculateAccountBalance` (`src/features/transactions/repositories.ts`) distingue les anciennes entrées pré-Phase 2 (`transactionId != null`, dont l'impact était déjà porté par leur transaction historique) des nouvelles entrées internes (`transactionId == null`, hors `opening`), évitant toute double comptabilisation.
- **Synchronisation :**
  - `savingGoalEntries` ajouté à `SyncEntity` (`src/features/sync/types.ts`) et `saving_goal_entries` ajouté dans `firestore.rules`.
  - `savingGoalRepository.delete` supprime et tombstone désormais les `savingGoalEntries` associés avant de recalculer le solde du compte.
