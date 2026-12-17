# REFACTOR MASTER PLAN — Ajiyata

## Règle
Audit only terminé. **Aucune refactorisation/fix ne doit démarrer sans validation explicite de cet audit.**

## 1) Ordre d'exécution recommandé (safe)

### Phase A — Stabilisation & garde-fous (avant tout changement)
- Geler le scope de refactor (no big-bang).
- Ajouter instrumentation et scripts de vérification (typecheck/lint/tests) sans changer logique métier.
- Créer sauvegarde/export manuel de données de test locales.
- Définir environnements Firebase/dev/stage/prod.
**Sortie**: baseline mesurable.

### Phase B — Fondations identité & données (P0)
- Unifier identité: Firebase UID canonique + liaison user local.
- Corriger scoping `ownerId + accountId` sur toutes les opérations.
- Introduire outbox/sync metadata cohérente (sans activer sync auto tant que non validé).
**Dépendances**: schéma/migration prudente, migration données.
**Tests**: migration, isolation multi-compte, non-régression CRUD.

### Phase C — Moteur sync unique (P0)
- Remplacer coexistence backup manuel / auto engine par **un seul SyncEngine**.
- Push idempotent, pull delta, tombstones suppressions, conflits déterministes.
- UI statut réel (pending/failed/lastSuccess).
**Dépendances**: Phase B.
**Tests**: offline->online, multi-device, restart, delete/restore, idempotence.

### Phase D — Modèle financier fiable (P0/P1)
- Recalculs SQL/aggrégés; corriger pagination/stats.
- Modèle épargne comptable (mouvements/ledger, pas simple `currentAmount`).
- Corriger attachements transactionnels (persist/link).
**Dépendances**: B.
**Tests**: soldes, budgets, épargne, exports cohérents.

### Phase E — Auth/profil/settings UX de confiance (P1)
- Source de vérité profil/settings claire.
- Logout/delete/reset cohérents (state local + caches + session).
- Settings hub: profil, sync, notif, export, sécurité, about.
**Dépendances**: B/C.

### Phase F — Notifications fiables (P1)
- Un scheduler idempotent, IDs persistés, réconciliation boot.
- Respect enable/time/timezone; zéro duplication.
**Dépendances**: settings profil/preferences.
**Tests**: reboot, changement heure, permission denied.

### Phase G — Export & i18n (P1/P2)
- Export unifié PDF/CSV/XLSX/JSON avec champs/période/thème/destination/preview.
- Parité i18n 5 langues + RTL fiable + erreurs localisées.
**Dépendances**: D.

### Phase H — UX/navigation & multi-comptes (P1/P2)
- 4 tabs + bouton central + settings header.
- Carrousel wallets + stats séparé.
- Catégories modèle système/user/account avec clés i18n.
**Dépendances**: B/D.

### Phase I — Native/store hardening (P0/P1)
- Signing release, permissions minimales, plugins Expo complets.
- iOS prebuild/EAS, Android target policy, privacy compliance.
**Tests**: EAS builds, TestFlight/internal Play.

## 2) Découpage PR/commits (proposé)
1. PR-0 audit baseline + CI checks.
2. PR-1 identity/account scoping + migration.
3. PR-2 sync engine/outbox + statut.
4. PR-3 finance ledger/budgets/attachments.
5. PR-4 auth/settings flows.
6. PR-5 notifications scheduler.
7. PR-6 export service.
8. PR-7 i18n/RTL.
9. PR-8 navigation/dashboard multi-wallet.
10. PR-9 native/release hardening.

## 3) Risques de régression
- **Sync/data loss** (élevé): mitigé par backup local, migration réversible, tests device.
- **Identity mismatch** (élevé): script migration UID + logs.
- **Finance incorrecte** (élevé): golden tests calculs.
- **Notifications dupliquées** (moyen): IDs stables + tests reboot.
- **i18n/RTL cassé** (moyen): snapshot/visuel.
- **Store rejection** (élevé): checklist permissions/privacy/signing.

## 4) Critères go/no-go
- Go phase suivante seulement si tests de la phase précédente passent.
- No-go si perte données détectée, sync non idempotent, ou build release non signé.
