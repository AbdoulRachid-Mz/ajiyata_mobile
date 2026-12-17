# SYNC AND OFFLINE AUDIT — Ajiyata

## Scope
- `src/services/sync/SyncService.ts`
- `src/services/firebase/sync.service.ts`
- `src/providers/sync-provider.tsx`
- `src/contexts/sync-context.tsx`
- `src/hooks/use-sync.ts`
- `src/features/sync/types.ts`
- `src/services/auth/AuthService.ts`
- `src/features/users/*`, `src/features/accounts/*`
- `src/db/schema.ts`, `src/db/index.ts`
- `src/app/_layout.tsx`, `src/app/index.tsx`, `src/app/(tabs)/settings.tsx`
- mutation paths: transactions/budgets/goals/categories/attachments/users/accounts

## 1) Cartographie des deux systèmes

### Système A — Manuel "backup/restore" (monté, utilisé par Settings)
- **Fichiers**: `src/contexts/sync-context.tsx`, `src/services/sync/SyncService.ts`, `src/app/(tabs)/settings.tsx`.
- **Montage**: `src/app/_layout.tsx` importe `SyncProvider` depuis `@/contexts/sync-context` (l.9) et l'installe (l.33).
- **Déclencheurs**: actions utilisateur Settings (`handleBackup` l.272-291, `handleRestore` l.293-313, suppressions l.236-270).
- **Flux backup**: `SyncService.backupToCloud(firebaseUid)` lit toutes les lignes des tables `accounts,categories,transactions,budgets,savingGoals,settings` (l.230-248), déduplique par requêtes Firestore (l.113-218, 256), puis `batch.set(...,{merge:true})` (l.265-269). Pas de mise à jour locale `syncStatus`. Stocke `ajiya_last_backup` (l.286).
- **Flux restore**: pour chaque entité, query Firestore par `userId`, puis **`db.delete(table)`** avant réinsertion (l.333-345). Stocke `ajiya_last_restore` (l.347).
- **Flux delete**: `deleteLocalData()` supprime tables locales (l.367-395, sans `users`); `deleteCloudData()` supprime docs Firestore par `userId` (l.396-441).

### Système B — Moteur incrémental "pending push/pull" (non monté)
- **Fichiers**: `src/services/firebase/sync.service.ts`, `src/providers/sync-provider.tsx`, `src/hooks/use-sync.ts`, `src/components/finance/SyncStatusIndicator.tsx`, `src/features/sync/types.ts`.
- **Montage**: aucun. `providers/sync-provider.tsx` seulement importé par `hooks/use-sync.ts`; `hooks/use-sync.ts` seulement par `SyncStatusIndicator.tsx`; `SyncStatusIndicator.tsx` non rendu.
- **Déclencheurs prévus**: auto-sync 5 min + sync au retour réseau (`providers/sync-provider.tsx` l.60-74), refresh statut 30s (l.77-85), actions manuelles via `useSyncAll/useSyncEntity`.
- **Flux prévu**: `syncAll()` -> vérifie `NetInfo` + `Storage.getSession()` (l.88-102) -> push local `syncStatus='pending'` puis pull Firestore (`l.104-132,155-270,272-381`).
- **Conflits prévus**: comparaison `version` puis `updatedAt` côté pull (l.347-367). `deletedAt` distant => suppression locale (l.354-358).

## 2) Constats détaillés

| ID | Fichier / fonction | Comportement actuel | Problème constaté | Conséquences | Priorité | Correction recommandée | Dépendances | Tests nécessaires |
|---|---|---|---|---|---|---|---|---|
| SYNC-001 | `src/app/_layout.tsx:9,33` | Monte `SyncProvider` de `contexts/sync-context` | Le moteur incrémental (`providers/sync-provider`) n'est jamais monté | Aucun push/pull auto; lignes `pending` jamais drainées | P0 | Unifier sur un seul provider/engine monté au root | Auth, network provider, hooks sync | Test intégration: create tx offline -> reconnect -> doc Firestore créé |
| SYNC-002 | `src/services/firebase/sync.service.ts:98-103`, `src/lib/storage.ts:73-76`, `src/services/auth/AuthService.ts:147-204` | Sync auto lit `Storage.getSession()` (AsyncStorage) | Auth réelle stocke session en SecureStore (`ajiya_current_session_id`) et n'écrit jamais `Storage.setSession()` | Même monté, `syncAll()` retournerait "Utilisateur non connecté" | P0 | Source unique d'identité session/UID; passer UID Firebase explicite au moteur | Refonte auth/session | Test login Firebase puis syncAll(); vérifier UID résolu |
| SYNC-003 | Repositories/hooks create/update (ex: `transactions/repositories.ts:10-34`, `budget-create.tsx:118`, `saving-goal-create.tsx:67`, `users/repositories.ts:23-30`, `accounts/repositories.ts:63-71`) | Écritures locales SQLite; certaines marquent `syncStatus=pending`, d'autres non | Pas d'enqueue outbox, pas de déclenchement sync; update/delete n'incrémentent pas version | Modifs locales non propagées automatiquement; conflits impossibles à résoudre proprement | P0 | Ajouter outbox transactionnelle + marquage version/updatedAt/syncStatus uniforme | Tous repos/features | Tests CRUD par entité: row outbox créée, version++ |
| SYNC-004 | `src/services/sync/SyncService.ts:306-365` | Restore: delete table locale puis insert cloud | Destructif, non transactionnel, pas de fusion | Perte de données locales non sauvegardées; état partiel si crash milieu | P0 | Restore merge/upsert transactionnel avec stratégie conflit/tombstones; backup local avant restore | Modèle sync, UI confirmation | Test restore avec modif locale pending -> aucune perte |
| SYNC-005 | `src/services/firebase/sync.service.ts:244-262` | Marque local `synced` dans la boucle puis commit batch après | "Synced" marqué avant durabilité cloud | Faux positifs sync; perte silencieuse si commit échoue | P0 | Marquer synced seulement après ack commit; retry par item/batch | Outbox/idempotence | Simuler échec batch commit -> rows restent pending |
| SYNC-006 | `src/services/firebase/sync.service.ts:199-239`, `src/services/sync/SyncService.ts:113-218` | Dédup Firestore par nom/titre+montant(+fenêtre 24h backup) | Heuristiques différentes et non idempotentes | Doublons ou pertes de transactions légitimes; divergence local/cloud | P0 | Clé idempotente stable (`entityId`/`clientMutationId`), pas de fuzzy match métier | Schéma outbox | Test 2 tx même montant/titre/date différente => 2 docs |
| SYNC-007 | `src/services/firebase/sync.service.ts:354-367`, repos delete (`transactions/repositories.ts:249-251` etc.) | Suppressions locales = hard delete; pull supprime local seulement si remote `deletedAt` | Pas de tombstone local propagé; hard delete cloud non propagé aux autres devices | Résurrection d'éléments supprimés / suppressions non propagées | P0 | Soft-delete (`deletedAt`, `deletedBy`, `version++`) + propagation + purge après rétention | Tous repos + UI listes | Test delete offline puis sync multi-device |
| SYNC-008 | `src/services/sync/SyncService.ts:230-237,312-319` | Backup/restore excluent `users` et `attachments` | Couverture entités incomplète | Profil/pièces jointes non restaurés; backup incomplet | P1 | Définir matrice entités synchronisées; inclure attachments/métadonnées fichiers | Cloudinary/storage | Test backup/restore attachment + user profile |
| SYNC-009 | `src/services/sync/SyncService.ts:223-269`, `src/contexts/sync-context.tsx:69-97` | Backup envoie tout, sans `updatedSince`, sans verrou distribué | Coût élevé, risques doublons/conflits, pas de reprise | Lenteur, batterie/data, incohérences sur gros volumes | P1 | Delta sync par curseur/outbox; batch par entité avec checkpoints | Perf/index | Test 5k rows backup delta |
| SYNC-010 | `src/db/schema.ts:196`, `src/types/index.ts:34` | `settings.syncEnabled` existe | Jamais lu/écrit/appliqué | Option trompeuse; aucune maîtrise utilisateur | P1 | Implémenter toggle réel + gate moteur + persistance | Settings UI/store | Test toggle OFF => aucun push/pull auto |
| SYNC-011 | `src/contexts/sync-context.tsx:41-67`, `src/app/(tabs)/settings.tsx:399-545` | Statut basé sur auth + dates backup/restore + `hasCloudData(accounts)` | Pas d'état réel pending/failed/lastSync/error | UI peut afficher "connecté" alors que données non synchronisées | P1 | Exposer statut outbox (pending/failed/retrying/lastSuccess/conflict) | Moteur sync | Test erreur réseau => statut failed visible |
| SYNC-012 | `src/services/firebase/sync.service.ts:155-270` | Push/pull sans transaction locale, sans verrou multi-engine | Concurrence possible avec backup manuel | Race conditions, doublons, état mixte | P1 | Mutex unique + file monotone + migrations de verrou | Tous services sync | Test sync + backup simultanés |
| SYNC-013 | `src/db/schema.ts:7-20,36,95,110`, `drizzle/0000_*` | `syncStatus`, `isSynced`, `version`, `lastSyncedAt`, `deviceId` coexistent | Modèle sync incohérent (double signal) | Bugs de statut, requêtes ambigües | P2 | Normaliser modèle (`sync_state` unique + outbox) | Migration DB | Migration test + backfill |

## 3) Réponses aux questions clés

1. **Sync auto réelle vers Firestore ?** Non. Le moteur auto n'est pas monté; le bouton "Sync now" fait un backup snapshot manuel. Les écrans CRUD écrivent surtout SQLite.
2. **File d'attente/retry/reprise ?** Non. Pas d'outbox persistante; `SyncOperation/SyncConfig` déclarés mais inutilisés (`src/features/sync/types.ts`), helpers storage pending non utilisés (`src/lib/storage.ts:119-135`). Échecs push deviennent `failed` sans retry.
3. **Reconnexion/redémarrage ?** Pas de drain automatique. Le seul mécanisme prévu est dans provider non monté.
4. **Multi-device ?** Risqué: pas de tombstones, conflit basé sur horloge client/version non incrémentée, identité user locale != Firebase UID.
5. **syncEnabled ?** Champ DB présent, aucun effet runtime.
6. **Statut affiché fiable ?** Non. Affiche connexion cloud + dates backup/restore, pas l'état réel des mutations.

## 4) Architecture cible recommandée (à implémenter plus tard)
- **Un seul moteur** `SyncEngine` (service) + un provider monté.
- **SQLite = source de vérité locale**; UI lit SQLite/React Query.
- **Outbox persistante** (`sync_outbox`) écrite dans la même transaction que la mutation métier.
- **Push idempotent** par `mutationId`/`entityId+version`; ack serveur avant marquage `synced`.
- **Pull delta** par curseur (`updatedAt` serveur / token) + pagination.
- **Conflits déterministes**: LWW sur horodatage serveur + version monotone; table conflits pour cas sensibles.
- **Suppressions**: tombstones propagées (`deletedAt`) puis GC.
- **Isolation utilisateur**: `ownerId` = Firebase UID partout; requêtes locales/remote filtrées owner+account.
- **Observabilité**: pending/failed/retrying/lastSuccess/lastError par entité.
