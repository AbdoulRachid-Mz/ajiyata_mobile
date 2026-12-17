# 04 — SYNC & OFFLINE REPORT (Phase 4)

## 1. Corrections Critiques Appliquées (`src/features/sync/firestore.adapter.ts`)
- **`deviceId` préservé au pull :** `pullAndMerge` ne supprime plus `deviceId` (qui provoquait `NOT NULL constraint failed` sur toutes les insertions SQLite distantes) et applique un fallback `remoteData.deviceId || ctx.deviceId || "remote-device"`.
- **Couverture complète des entités :** `savingGoalEntries` (`saving_goal_entries`) et `transfers` (`transfers`) sont désormais inclus dans `TABLES`, `COLLECTIONS`, `pullAndMerge` (dans l'ordre des clés étrangères) et `firestore.rules`.
- **Pièces jointes Cloudinary :**
  - `withAttachmentCloudUrl` renseigne désormais `uploadUrl` (aligné avec `schema.attachments.uploadUrl`) et supprime proprement `localUri` du payload distant (au lieu de `undefined`).
  - Au pull, `localUri` est backfilled avec `remoteData.uploadUrl || ""` pour respecter la contrainte `NOT NULL` locale.
  - `CloudinaryUploadService` (`src/services/cloudinary/upload.service.ts`) lit désormais `EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET` en priorité.

## 2. Outbox & Authentification (`outbox.repository.ts`, `auth-context.tsx`)
- Ajout de `retryAllFailed()` et `pruneDoneOlderThan(7)` dans `syncOutboxRepository`.
- `AuthProvider` s'abonne désormais à `onAuthStateChanged` pour éliminer la condition de course au démarrage (`"local"` transitoire) et purge `queryClient.clear()` au `logout()`.

## 3. Limites Documentées (à surveiller)
- Le pull Firestore reste basé sur `where("userId", "==", ctx.userId)` (sans curseur incrémental côté requête) ; l'engine LWW côté client (`decideRemoteAction`) reste idempotent.
- Les règles Firestore (`firestore.rules`) sont prêtes dans le dépôt mais **non déployées** en production (action propriétaire requise).
