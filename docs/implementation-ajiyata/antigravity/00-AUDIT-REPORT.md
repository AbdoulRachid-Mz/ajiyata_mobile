# 00 — AUDIT REPORT (Phase 0)

Ce rapport consolide l'audit initial de la mission Antigravity. Voir également le rapport détaillé [ANTIGRAVITY-AUDIT-REPORT.md](../ANTIGRAVITY-AUDIT-REPORT.md).

## Résumé Exécutif
- **Base saine sur le plan outillage :** `tsc --noEmit` PASS (0 erreur), `npm test` PASS (156/156), ESLint 0 erreur (175 warnings), Prettier 2 fichiers à formater.
- **Anomalies P0 majeures identifiées dans le code réel :**
  1. L'épargne (`saving-goals/repositories.ts`) crée des transactions `expense`/`income` classiques au lieu de mouvements internes, polluant les dépenses/revenus/stats, et `savingGoalEntries` n'est pas synchronisé.
  2. Aucun vrai moteur de transferts (même devise & multidevise avec frais, taux figé, atomicité et idempotence) n'existe.
  3. `pullAndMerge` (`firestore.adapter.ts`) supprime `deviceId` avant `db.insert`, faisant échouer toute insertion distante (`NOT NULL constraint failed`), et l'upload/sync Cloudinary a des champs incompatibles (`cloudUrl` vs `uploadUrl`, `localUri` manquant).
  4. `AuthProvider` a une condition de course au démarrage avec `onAuthStateChanged`.
- **Anomalies P1 majeures :**
  1. `accountRepository.deleteScoped` supprime les catégories `USER` créées sur le compte supprimé et oublie `savingGoalEntries`.
  2. `categoryRepository.remove` réaffecte mal les transactions pour l'outbox et oublie de synchroniser/recalculer les budgets.
  3. `money.ts` force 2 décimales pour toutes les devises (XOF = 0, KWD = 3).
  4. Mutations + outbox non atomiques (`db.transaction` absent) ; `getPaginatedForAccount` pagine en JS au lieu de SQL.
  5. Logout ne nettoie pas SQLite/outbox/AsyncStorage/QueryClient.
- **Anomalies P2 / UX-UI :**
  1. Refonte visuelle partielle (beaucoup d'écrans secondaires/auth/budgets/goals/transactions utilisent encore d'anciens styles).
  2. Composants et services morts à nettoyer après vérification.
