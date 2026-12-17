# PERFORMANCE, QUALITY AND MAINTENANCE AUDIT — Ajiyata

## Périmètre
- Qualité statique: structure `src/`, scripts `package.json`, config TS/Drizzle/Expo
- Perf data/UI: repos transactions/budgets/goals, écrans dashboard/tabs, sync/export/notifications
- Dette: duplication services, écrans orphelins, code mort détecté

## 1) Findings

| ID | Sévérité | Statut preuve | Fichier/symbole | Comportement actuel | Problème | Conséquences | Correction recommandée | Dépendances | Tests nécessaires |
|---|---|---|---|---|---|---|---|---|---|
| PERF-001 | P0 | Static-confirmed | `transactions/repositories.ts:44-167`, dashboards/budgets hooks | Repos chargent toutes lignes du compte puis filtrent/paginent/stats en JS; dashboards/budgets utilisent `useTransactions` (page défaut 20) | Calculs financiers sur sous-ensemble + scans complets | KPI/soldes/budgets faux; lenteur avec volume | requêtes SQL agrégées + pagination réelle + indices | DB indexes | tests volume 10k |
| PERF-002 | P1 | Static-confirmed | `transactions/repositories.ts:169-258` | `getRecentForAccount` puis charge pièces jointes pour chaque transaction; `getById` charge similar puis toutes lignes account | N+1 / sur-lecture | latence écran détails/liste | join ciblé, limit strict, prefetch sélectif | schema/index | profiling requêtes |
| PERF-003 | P1 | Static-confirmed | `budget-create.tsx:131-151` | multi-création budgets via boucle `budgetRepository.create` directe sans invalidation mutation | contournement cache React Query | UI stale, logique dupliquée | mutation batch/use-case + invalidate | budgets hooks | test multi-create |
| PERF-004 | P1 | Static-confirmed | `use-budget-notifications.ts:14-80` | effets envoient/schedulent notifications sans garde persistante | travail redondant au render/data change | spam + perf | déplacer vers scheduler idempotent | notification service | tests re-render |
| PERF-005 | P1 | Static-confirmed | `SyncService`/`FirebaseSyncService` | sync full-scan, doublon-check par item, N+1 Firestore | coût réseau/CPU | batterie/data lenteur | outbox delta + batch cursors | sync refactor | benchmark sync |
| PERF-006 | P2 | Static-confirmed | `src/components/MigrationLoader.tsx` | `console.log` en render | bruit logs/prod | perf/log pollution | logger dev-only | none | smoke run |
| PERF-007 | P2 | Static-confirmed | structure code | logique métier dans écrans (create/edit/settings/export) | faible testabilité | régressions faciles | extraire use-cases/services purs | refactor | tests unitaires |
| PERF-008 | P2 | Static-confirmed | duplication modules | 2 sync, 2 auth stacks, 2 notifications services (`notifications-1.ts` mort) | dette structurelle | bugs incohérents | supprimer dead paths après migration | architecture cible | grep imports + tests |
| PERF-009 | P2 | Static-confirmed | `package.json` | scripts lint/format/test non soutenus par deps; pas de script typecheck | pas de garde-fou CI | régressions silencieuses | ajouter eslint/prettier/test/typecheck réels | devDeps | CI run |
| PERF-010 | P2 | Static-confirmed | `tsconfig.json` include `src/configs/toast-config.tss` | entrée suspecte | config bruit | masque vrais problèmes | corriger include | none | tsc --noEmit |
| PERF-011 | P3 | Needs-test | UI lists | FlatList/SectionList utilisés sur écrans clés mais pas de mesure runtime | risque jank sur gros volumes | UX lente | profiler + memoization ciblée | device perf | test 1k/10k rows |

## 2) Zones de dette prioritaire
- **Sync/auth**: duplication + identités multiples (plus gros risque).
- **Repos**: lecture full-table et filtrage JS.
- **Écrans**: trop de responsabilités.
- **Tooling**: lint/typecheck/tests non fiables.

## 3) Plan qualité minimal recommandé
1. `npm run typecheck` (script dédié) + corriger config TS.
2. Lint/format réels en CI.
3. Tests unitaires use-cases finance/sync/notifications.
4. Tests intégration DB migration + repositories.
5. Profilage device (Android bas/moyen gamme) avec dataset réaliste.
