# MASTER AUDIT REPORT — Ajiyata (Phase 0)

Date: 2026-12-14 (audit statique, lecture seule)
Périmètre: dépôt complet `ajiya/` (code app, config Expo/EAS/Firebase, Android, migrations Drizzle, locales, scripts package.json). Aucun fichier source modifié.

## 1) Confirmation de périmètre
- Fichiers TS/TSX/JS/JSON sous `src/`: 170 (inventaire complet listé).
- Routes Expo auditées: `src/app/**` (29 fichiers) incluant tabs, auth, onboarding, create/edit/details/export.
- Couches auditées: `components/`, `contexts/`, `providers/`, `hooks/`, `features/`, `services/`, `repositories/`, `db/`, `stores/`, `configs/`, `lib/`, `locales/`, `utils/`, `types/`.
- Données/config auditées: `package.json`, `app.json`, `eas.json`, `tsconfig.json`, `drizzle.config.ts`, `drizzle/*` (3 migrations + journal), `google-services.json`, `android/` (gradle/manifest), `.env` (présence seulement), `docs/` absent avant audit.
- i18n comparée: `fr/en/ha/zrm/ar` (`src/locales/*/translation.json`).
- Git: dépôt sale avant audit (suppressions `.claude/skills/...` + fichier non suivi `ajiya.zip`). État préservé.

## 2) État Git / sécurité de l'audit
- `git status --short` (début d'audit): suppressions trackées de 18 fichiers `.claude/skills/*` et `?? ajiya.zip`.
- Aucune commande destructive exécutée. Aucune écriture hors création du dossier `docs/audit-ajiyata/`.
- Aucun changement de schéma/migration/dépendance/config native.

## 3) Synthèse exécutive (priorisée)
### P0 (bloquants données/finance/sécurité/publication)
1. **Deux moteurs de synchro concurrents, non branchés ensemble, avec comportements incompatibles** (`src/services/sync/SyncService.ts`, `src/services/firebase/sync.service.ts`, `src/contexts/sync-context.tsx`, `src/providers/sync-provider.tsx`, `src/app/_layout.tsx`, `src/app/(tabs)/settings.tsx`, `src/hooks/use-sync.ts`). Risque: perte/duplication de données, faux statut "synchronisé".
2. **Les écritures métier locales ne déclenchent pas de push Firestore automatique** (repositories transactions/budgets/goals/categories/users sans enqueue/sync; hooks mutations n'appellent pas sync). Le sync auto du provider ne pousse que les entités déjà `syncStatus=pending` mais la couverture est incomplète et les chemins de lecture/merge sont risqués.
3. **Restauration cloud destructive**: `restoreFromCloud()` supprime les tables locales puis réinsère les docs Firestore (`SyncService.restoreFromCloud`, lignes ~306-365). Perte possible des changements locaux non sauvegardés / conflits non résolus.
4. **Suppression cloud/local non scopée compte/utilisateur de façon cohérente** et destructive (`deleteLocalData` supprime toutes les tables métier locales). Risque d'effacement multi-compte.
5. **Secrets/identifiants Firebase embarqués dans le repo** (`src/configs/firebase/config.ts` clés API en dur + fallback, `google-services.json`, `android/app/google-services.json` présent). Risque sécurité/compliance store.
6. **Règles de sécurité Firestore non vérifiables dans le repo** (aucun `firestore.rules`/`storage.rules`). L'isolation utilisateur côté backend ne peut pas être confirmée (risque P0 potentiel).

### P1 (fonctionnalités majeures incorrectes)
- Modèle épargne incohérent comptablement: ajout/retrait modifie `savingGoals.currentAmount` seulement, sans mouvement de compte/transaction (`saving-goal-edit.tsx`, `saving-goal-create.tsx`, `features/saving-goals/*`). Pas de trace comptable ni idempotence.
- Multi-compte incomplet: schéma supporte `accounts.userId` mais l'initialisation crée toujours 1 user + 1 account locale sans liaison Firebase UID; pas de sélecteur de compte; `currentAccount` unique en store.
- Profil/settings désynchronisés: `settings.tsx` sauvegarde nom/téléphone/pays/devise dans `users` table locale + Firebase profile (displayName/photo/phone) mais pas de source unifiée; devise/pays non propagés à Firestore profil métier; `settings` table quasi inutilisée.
- Notifications: rappels quotidiens planifiés dans `use-daily-reminders` (hook appelé dans tabs layout) + service natif séparé (`notification-scheduler.service.ts`) + écrans/hooks budget/savings non câblés uniformément; risque doublons/incohérence (à confirmer sur device).
- Export: PDF/JSON/Excel existent mais pas CSV, pas de sélection de champs/thème, pas de prévisualisation, pas de choix de dossier de destination réel (partage/print/share sheet), JSON structuré écrit dans documentDirectory app.

### P2/P3
- Nombreux textes hardcodés (notamment onboarding-config, toasts, labels), clés i18n manquantes en AR (9 clés), incohérences UX (tabs incluent settings/about alors cible demandée différente), composants UI avec dette.
- Performance: requêtes non paginées côté calcul (`getAllForAccount` charge tout), calculs de stats en JS après fetch complet, pas d'index SQL visibles dans migrations, FlatList/SectionList parfois OK mais analytics recalculent sur gros ensembles.

## 4) Bugs confirmés (inspection statique)
- `SyncService.backupToCloud()` vérifie les doublons via requêtes Firestore (`where userId==...`) puis marque local comme synchronisé seulement en flux FirebaseSyncService; mais `SyncService` ne met pas à jour `syncStatus` local des lignes sauvegardées. (`src/services/sync/SyncService.ts` ~223-305)
- `FirebaseSyncService.pushLocalToFirestore()` marque `syncStatus='synced'` local après ajout au batch (et même sur doublon détecté) avant/indépendamment d'un commit final robuste par entité; échecs partiels possibles. (`src/services/firebase/sync.service.ts` ~160-260)
- `FirebaseSyncService.syncAll()` ne synchronise pas `attachments` (liste fixe) alors que schéma/support Cloudinary existe. (`src/services/firebase/sync.service.ts` ~95-120)
- `restoreFromCloud()` écrase les données locales par table sans fusion ni protection "unsynced local changes". (`src/services/sync/SyncService.ts` ~329-365)
- `deleteLocalData()` supprime aussi catégories/budgets/goals/etc. globalement sans filtre utilisateur/compte; peut casser session multi-compte locale. (`src/services/sync/SyncService.ts` ~367-395)
- `AuthService.loginWithGoogle()` met à jour l'état auth Firebase mais ne crée pas de session locale/AuthService session, ne lie pas `currentUser` app-store/SQLite; flux hybride incohérent (`src/contexts/auth-context.tsx` ~150-205, `src/services/auth/AuthService.ts`).
- `useBudgetNotifications` / `useSavingsNotifications` envoient/planifient notifications dans `useEffect` sans garde de déduplication persistante; risque spam à chaque render/changement de données (inspection statique). (`src/hooks/use-budget-notifications.ts`).
- Export PDF/JSON libellés/types partiellement codés en dur et devise par défaut XOF; ne respecte pas sélection champs/thème/destination. (`src/lib/export/export-service.ts`, `src/app/export.tsx`).

## 5) Risques majeurs (à valider par tests device/build)
- Doublons/suppressions croisées multi-device (horloge, pas de LWW strict global, pas de tombstones propagées partout).
- Notifications dupliquées après redémarrage/reinstall (pas d'identifiant stable unique persistant centralisé).
- Échec build store: Android release signé avec debug keystore (`android/app/build.gradle` signingConfig release). iOS non présent dans repo.
- Permissions Android manifest incluent READ/WRITE_EXTERNAL_STORAGE maxSdk32 + READ_MEDIA_*; comportement export/storage Android 13+ à tester.

## 6) Validations non destructives exécutées
- Inventaire fichiers / structure / git status / lecture configs & code.
- Comparaison clés i18n: FR=642 EN=642 HA=642 ZRM=642 AR=638 (9 clés manquantes en AR).
- Scan patterns sync/notifications/export/auth via rg.
- Aucune migration, aucun build, aucun test modifiant données (tests non lancés: voir limites).

## 7) Éléments non vérifiables sans exécution / environnement
- Comportement réel Firebase Auth/Firestore (règles, index, conflits réseau, quotas).
- Déclenchement réel des notifications sur Android/iOS physiques, exact alarms, reboot.
- Build EAS iOS/Android, signature Play/App Store, Google Sign-In end-to-end.
- Comportement offline/reconnect réel, temps de sync, taille DB.
- Permissions runtime Android 13+/iOS et accès dossier utilisateur (SAF).

## 8) Ordre recommandé (implémentation future, après validation)
1. Geler périmètre + ajouter observabilité/backup local export debug (sans toucher données prod).
2. Concevoir moteur sync unique (outbox SQLite + pull/push idempotent + tombstones + conflits).
3. Migrer flux auth/profil/settings vers modèle de source d'autorité clair.
4. Sécuriser modèle financier (épargne comptable, transactions atomiques, account scoping).
5. Refaire notifications (service unique, IDs stables, préférences persistées).
6. Refaire export (service unifié, CSV + champ/thème/destination/preview).
7. i18n + UX/navigation + performance.
8. Hardening natif/store (signing, permissions, privacy, EAS, QA device).

## 9) Confirmation finale
- **Aucun fichier source applicatif modifié.**
- **Aucune migration exécutée.**
- **Aucun changement de dépendance/config native.**
- Livrables d'audit créés uniquement sous `docs/audit-ajiyata/`.
