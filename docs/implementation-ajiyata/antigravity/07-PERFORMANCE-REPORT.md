# 07 — PERFORMANCE REPORT (Phase 8)

## 1. Pagination SQLite Réelle (`src/features/transactions/repositories.ts`)
- `getPaginatedForAccount` n'effectue plus de chargement complet en mémoire suivi d'un `.slice()` JavaScript.
- Il exécute désormais une pagination SQLite native (`LIMIT` / `OFFSET` sur `transactions.id`) puis ne joint `accounts`, `categories` et `attachments` que pour les `id` de la page (`inArray`), réduisant la complexité mémoire et I/O de $O(N)$ à $O(\text{limit})$.
- Les statistiques agrégées sont calculées par `getStatsForAccount` (SQL `SUM` / `COUNT`).

## 2. Index & Nettoyage
- Index de performance `0007_perf_indexes` + nouveaux index `transfers` (`0008_account_transfers.sql`).
- Suppression du composant mort `NotificationSettings.tsx` (0 importeur).
- Benchmarks synthétiques (`tests/perf/dataset.test.ts` sur 10 000 transactions et 5 000 entrées d'épargne) : **PASS**.
