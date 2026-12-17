# Ajiyata - Task Tracker (A→N)

**Last updated:** 2026-12-14  
**Rule:** mark `[x]` only when implemented + verified (or explicitly noted as external validation). Keep `docs/implementation-ajiyata/EXECUTION-STATE.md` in sync.

## Phase 0 - Audit baseline (done)
- [x] Read-only audit completed (`docs/audit-ajiyata/*`, 15 reports)
- [x] P0/P1/P2 findings registered with evidence
- [x] Master implementation plan created (`implementation-plan.md`)
- [x] Execution continuity docs initialized (`docs/implementation-ajiyata/`)

## Phase A - Stabilisation & tooling
- [x] Confirm package manager/lockfile and current toolchain (bun (`bun.lock`) present; Node v26.2.0, TS 6.x, pnpm 11.9.0 also present)
- [x] Record baseline commands (`typecheck`, lint, test, build) in `docs/implementation-ajiyata/TEST-RESULTS.md`
- [x] Fix/add `typecheck` script and TS config issues (`tsconfig.json` suspicious include) - fixed `toast-config.tss` -> `toast-config.tsx`; added `typecheck` script
- [x] Fix/add lint/format tooling to match installed deps (no blind upgrades) - devDeps added to package.json and installed; configs prepared (`eslint.config.mjs`, `.prettierrc`, `.prettierignore`); `npm run lint` passes (0 errors, 238 warnings) after prettier write on src/JSON/TS config files.
- [x] Add minimal automated test runner + first smoke tests - using Node built-in test runner with alias loader (`node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"`); 7 tests pass (finance calculations + uuid)
- [x] Verify `db:generate`/Drizzle config sanity (no migration apply) - `drizzle-kit check` reports "Everything's fine".
- [x] Phase A exit gate passed (typecheck PASS; lint PASS with warnings; tests 7/7 PASS)

## Phase B - Identity, auth, profile (PARTIAL)
- [x] Schema: add `users.firebase_uid` (migration 0003, registered in journal/migrations.js)
- [x] Create identity linking service (`src/features/users/identity.service.ts`)
- [x] Route Google login through `AuthService.loginWithGoogle()` (unified auth path)
- [x] Link Firebase identity to local user on email register/login and Google login (AuthService.linkLocalProfile)
- [x] Hydrate app store (currentUser/currentAccount) from linked local user in auth context
- [x] Fix bootstrap guard (`src/app/index.tsx`) to use auth initialized state
- [x] Logout clears store user/account (auth-context logout)
- [x] Update onboarding-config to link identity after account creation (passes created local user id to linkFirebaseIdentity)
- [ ] Make profile edits local-first + outbox sync + field ownership mapping (Phase C) - settings UI path is local-first (local users repo update + outbox enqueue, then Firebase profile update); direct `AuthService.updateUserProfile` remains Firebase-first; full field-ownership mapping still pending
- [x] Tests: identity link unit tests - `tests/features/identity-link.test.ts` (7 tests, injected store; PASS)

## Phase C - Single sync engine & offline-first
- [x] Design migrations: outbox/cursors/tombstones/version fields (data-preserving) - outbox table added (`drizzle/0004_sync_outbox.sql`, `src/db/schema.ts` syncOutbox, repo `src/features/sync/outbox.repository.ts`)
- [x] Implement `SyncEngine` (idempotent push/pull/retry/ACK/cursors) - pure engine `src/features/sync/sync-engine.ts` (processOutbox: collapse duplicates, exponential backoff, dead-letter after max attempts; decideRemoteAction LWW merge incl. tombstones) + Firestore adapter `src/features/sync/firestore.adapter.ts` (merge-set by entityId idempotent push, tombstone deletes, pullAndMerge). Pull is full-scan by userId (no cursor yet).
- [x] Mount one sync provider; remove/wire dead sync paths - single provider `src/contexts/sync-context.tsx` (mounted in `_layout`); legacy `src/providers/sync-provider.tsx` is now a re-export shim; `src/hooks/use-sync.ts` repointed to the single provider; `NetworkProvider` mounted (was never mounted, `SyncStatusIndicator` would have thrown)
- [x] Make `syncEnabled` real (gates auto sync) - provider loads settings row `syncEnabled` (storage fallback), toggle in Settings sync card persists to settings row + enqueues `settings` update; manual backup/restore remain available (explicit user actions)
- [x] Replace destructive restore with controlled merge/import - `SyncService.restoreFromCloud` now delegates to `pullAndMerge` (per-record LWW merge; local-only rows preserved; no `db.delete(table)`)
- [x] Real sync status UI/model (pending/syncing/error/conflict/last success) - provider exposes status/pendingCount/failedCount/lastSyncAt + legacy syncStatus shape; Settings sync card shows toggle + pending/failed counts; `SyncStatusIndicator` works via hooks (not yet placed on a screen - Phase J)
- [x] Attachment sync strategy (metadata + Cloudinary) - adapter syncs attachment metadata; `file://` binaries uploaded to Cloudinary first, remote doc carries `cloudUrl` (failure keeps metadata-only sync)
- [ ] Tests: offline/reconnect/restart/dup/delete/conflict/multi-device simulation - unit coverage done (`tests/features/sync-engine.test.ts`, 18 tests: backoff, dedupe collapse, retry, dead-letter, idempotent re-push, tombstone/conflict merge decisions); device-level offline/reconnect/multi-device simulation still pending (Phase N manual matrix)

## Phase D - Multi-accounts & isolation
- [x] Persist selected account id + safe hydration - `selectedAccountId` persisted in app store (synced by `setCurrentAccount`); auth hydration picks persisted selection only if it belongs to the user (`pickSelectedAccount`), else active/first; logout and account deletion clear the selection
- [x] Scope all repo/service operations by ownerId+accountId - account lists scoped by userId and child lists by accountId (pre-existing); added ownership checks on account switch/delete and account-mismatch guards on transaction/budget/goal/attachment update+delete (`*_ACCOUNT_MISMATCH` errors); detail-by-id reads remain (unique PKs)
- [x] Fix React Query keys/invalidation per account - centralized builders in `src/lib/query-keys.ts` used by accounts/transactions/budgets/saving-goals/categories hooks; budget/goal update+delete now invalidate the exact account scope (returned record) instead of broad roots
- [x] Account CRUD/switch/select flows - create/update existed; switch flow added (`useSwitchAccount`: ownership-verified fresh fetch + scoped-root invalidation) with Settings account list UI; fixed `useUpdateAccount` silently switching current account when editing a non-current account
- [x] Secure account deletion (scoped, confirmed) - `accountRepository.deleteScoped(accountId, userId)`: ownership check, tombstone sync events for children+account, deletes only that account's rows; Settings UI with destructive confirmation and last-account guard; current-account reselection after delete
- [x] Tests: 2+ accounts no leakage - `tests/features/account-scope.test.ts` (9 tests: selection/hydration fallback, ownership, mismatch guard, filter isolation, scoped key shapes); device-level verification pending Phase N

## Phase E - Categories hybrid model
- [x] Migration for system/user/account category scope + stable keys - additive migration `drizzle/0005_categories_hybrid.sql` (scope/stable_key/user_id/is_active + account-scope index + partial unique stable-key index), registered in journal/migrations.js; created, not applied (test-DB validation pending)
- [x] Idempotent system category seeding - `seedSystemCategoriesForAccount` (pure plan `planMissingSystemCategories`); wired in onboarding `initializeAccount` and `accountRepository.create` (previously only onboarding seeded, and with translated names frozen at insert)
- [x] Category CRUD + scope change + duplicate validation - repository rewritten: create (id generation, duplicate check by normalized name+type within visible scope), update (duplicate check, system identity immutable), soft enable/disable, `changeScope` (account<->user only); hooks `useUpdateCategory/useDeleteCategory/useChangeCategoryScope/useSetCategoryActive` added. Dedicated management screens still pending (Phase J)
- [x] Safe handling of referenced categories (reassign/disable, no history loss) - `remove()` counts transaction/budget references: unreferenced -> delete+tombstone; referenced + valid same-type fallback -> reassign then delete; referenced otherwise -> disable; system categories -> disable only
- [x] Localized system labels by key (not persisted translated names) - seeded system rows persist canonical name + stableKey; `resolveCategoryLabel` resolves by key at display; applied in category picker, 3 dashboards, TransactionFilters, budget card, budgets search. Remaining raw-name sites: transaction-details, CategoryBreakdownChart (Phase J)
- [x] Tests: categories in forms/filters/budgets/stats/exports/sync - `tests/features/category-scope.test.ts` (17 tests: visibility per scope, duplicate rules, label resolution/fallback, scope transitions, removal plans, seeding idempotency); pull remap for user-scope owner and export fields added; device-level checks pending Phase N

## Phase F - Financial model & savings
- [x] Fix paginated-stat bug (SQL aggregates/full-scope calcs) - `getStatsForAccount` SQL aggregates used by paginated queries; `useBudgetsWithPeriod` now reads flat (unpaginated) transactions; account stats use SQL derived balances instead of summing `initialBalance` only
- [x] Money representation/rounding strategy applied - `src/lib/finance/money.ts`: storage stays REAL major units, all arithmetic in integer minor units (half-up 2dp at boundaries); applied in calculations, transaction/budget/goal writes and stats
- [x] Savings ledger/transfer model (contribution/withdraw/cancel/idempotent/atomic) - new `saving_goal_entries` table (migration 0006) as source of truth; contribute/withdraw create linked expense/income transactions and recompute goal amount+status from entries; cancel appends reversal (+compensating tx, except opening baseline); idempotency keys (unique index, replay-safe with rollback of the entry if tx creation fails); legacy currentAmount materialized as opening baseline on first ledger op; direct `currentAmount` writes rejected (`USE_SAVINGS_LEDGER`). Entries themselves are not yet enqueued for sync (goal+transaction payloads carry the effects; entry-level sync deferred)
- [x] Distinguish available balance vs total wealth - `deriveAccountFinances` (available = derived balance incl. contribution expenses; wealth = available + locked savings); account stats expose `lockedSavings`/`totalWealth`; `accounts.balance` maintained by `recalculateAccountBalance` after every transaction mutation
- [x] Budget correctness (period/account/currency/atomic) - spent/status recomputed from expense transactions by account+category+explicit period+account currency after every transaction mutation and budget write (`recomputeSpentForAccount`, only changed rows written/enqueued); creation/update validate positive limit and start<end
- [x] Fix transaction attachment persistence/linking - create flow now persists picked attachments linked to the created transaction id with the screen deviceId (previously kept only in component state and lost); repository generates ids when empty. Transaction-edit screen still has no attachment picker (Phase J)
- [x] Tests: finance invariants - money (8), budget-calc (6), saving-ledger (10) unit tests; device-level finance flows pending Phase N

## Phase G - Notifications
- [x] Single scheduler service + persisted stable IDs - `src/services/notification-scheduler.service.ts` rewritten as the only scheduling path; stable identifiers (`ajiya:daily:{user}:{HH:mm}`, `ajiya:savings-daily:{user}`, `ajiya:budget:{id}:{level}:{period}`, `ajiya:goal-done:{id}:{target}`) passed through the service layer (native schedule/send + mock now honor `identifier` and expose `getAllScheduledNotifications`)
- [x] Boot reconciliation (no duplicates) - provider reconciles after init and on reminder settings/user change; daily/savings hooks are thin idempotent reconciliation wrappers (previous in-memory ref id lost on restart caused duplicates); plans computed purely in `src/features/notifications/notification-plan.ts`
- [x] Daily reminder default 08:00/user time/disable behavior - store default already 08:00; invalid times fall back to 08:00 in `parseReminderTime`; disabled cancels only managed daily ids via reconciliation plan
- [x] Idempotent budget/goal alerts; no cancelAll side effects - budget warning/exceeded and goal-achieved alerts deduplicated by persisted fired keys (AsyncStorage, restart-safe); scheduler/context only cancel `ajiya:`-prefixed identifiers (grep-verified: no active `cancelAllNotifications` call sites left in src, only interface/native/mock definitions and the dead legacy file)
- [x] Localized notification content - all titles/bodies resolved via i18n keys at schedule/send time (existing `notifications.*` keys in 5 locales + new `savings_daily`); previously hardcoded French strings in hooks/scheduler removed; budget alerts use category display labels
- [x] Tests: restart/reschedule/permissions/re-render dedupe - `tests/features/notification-plan.test.ts` (13 tests: time parsing/defaults, stable identifiers, alert levels, reconciliation plans incl. foreign-id preservation, budget alert dedupe across re-renders and escalation, content builders). Device-level permission/restart checks pending Phase N; `useBudgetNotifications`/`useSavingsNotifications` now mounted in tabs layout (previously dead hooks)

## Phase H - Export & portability
- [x] Unified export service/request model - pure core `src/lib/export/export-core.ts` (`ExportRequest`: format/scope/account/period/fields/language/theme/summary/labels) + service `runExport` in `export-service.ts` (legacy `exportData` kept as compat shim); old structured multi-folder service marked deprecated (superseded by ZIP packaging)
- [x] PDF/XLSX/CSV/JSON implemented - JSON single bundle, CSV per-entity tables (BOM + escaping), XLSX workbook (Summary/Transactions/Budgets/Goals/Categories sheets, real SheetJS round-trip tested), PDF via escaped HTML template rendered by expo-print (light/dark themes)
- [x] Field/period/theme/language/account selection + preview - screen rewritten: account chips (multi-account), scope types, period presets (all/30d/90d/YTD), transaction field toggles, include-summary switch, theme from app theme, language from i18n; preview card shows filtered counts + totals computed by the same pure core used for generation. Exports now load the FULL dataset (flat/all repos) instead of the first paginated page (20 rows bug)
- [x] Real destination save/share (SAF/document picker) + multi-file packaging - files written to cache dir and handed to the system share sheet (user picks destination: Files/Drive/mail/...); multi-file results packaged into a single ZIP by a pure stored-entries writer (`src/lib/export/zip.ts`, CRC32) since no zip dependency exists
- [x] Tests: file correctness/open/share - `tests/lib/export-core.test.ts` (16 tests: slug, CSV escaping/BOM/field selection, period filtering, summary totals, JSON bundle structure/scope, XLSX round-trip via reader, PDF HTML escaping + themes, ZIP CRC32 + structure, base64/UTF-8 handling); device share-sheet verification pending Phase N

## Phase I - i18n complete + RTL
- [x] Key parity fr/en/ar/ha/zrm + CI test - completed missing keys (goals.*, terms.service_desc/nature_desc, transactions.* in ar), fixed 4 interpolation mismatches (ar/zrm budget bodies now include {{categoryName}}); final parity: 699 keys in every locale, 0 interpolation mismatches (only intentionally empty `export.items_plural_suffix` in ar, allowlisted). CI test `tests/i18n/locale-parity.test.ts` enforces key-set parity, non-empty values and interpolation-variable parity on every test run
- [x] Localize Firebase errors/notifications/exports/hardcoded UI - new `auth.errors.*` keys (12) in 5 locales; AuthService error map and `getFirebaseErrorMessage` resolve via i18n (legacy errors.json kept only as fallback); AttachmentPicker fully localized (permissions/limit/pick/process/delete/buttons, new `attachments.*` keys); notification categories/channels localized via existing `notifications.actions/categories` keys; exports already localized in Phase H. Remaining French literals are developer-facing logs/errors and intelligence-service heuristics (documented, Phase J/N sweep)
- [x] RTL layout fixes and language apply/persist/restart - single `applyAppLanguage` entry point (i18n change + I18nManager RTL flags) used by settings store (set + boot rehydrate) and `useLanguage`; boot no longer forces RTL=false over a persisted Arabic preference; `reloadApp` attempts lazy expo-updates reload with honest manual-restart fallback; directional icons fixed in 19 files via `src/lib/rtl.ts` (`backIconName`/`forwardIconName` mirroring arrow/chevron glyphs); no `textAlign:"left"` found in tsx sources, tabs bar uses full-width left/right:0 (RTL-safe)
- [ ] Manual/visual checks 5 languages - pending device/emulator matrix (Phase N): Arabic RTL visual pass, Hausa/Zarma rendering, restart-on-language-switch behavior

## Phase J - Full UI/UX redesign
- [x] Design system tokens/components (light/dark) - tokens hardened in `src/constants/theme.ts` (RN shadow objects replacing invalid CSS strings, `borders` hairline/thin/strong, `touchTarget` 24/44/52, radius 2xl; dark mirrors light); Card rebuilt (module-hoisted animated components, mount-only entry animation via useEffect, `elevated|outlined|flat` variants, memoized styles); Button gained `loading` + a11y role/state and 44px minimum targets; TextInput fixed (card background, input-token border, stale-state focus bug removed, optional `errorMessage`); Text line-height scale per size
- [x] Navigation: 4 tabs + elevated central `+`; Settings in header; About inside Settings - tabs are now dashboard/transactions/budgets/goals with an elevated central create button (primary circle, → `/transaction-create`); Settings and About are `href: null` screens (still routable, hidden from bar); Settings gear in dashboard header; About row added in Settings preferences
- [x] Wallet carousel + account-scoped home dashboard - horizontal account carousel above the type dashboards (name/type icon/derived balance, tap = ownership-verified switch via Phase D hook, selected ring), dashboards themselves remain account-scoped by `currentAccount.type`
- [ ] Redesign all screens (auth/onboarding/tabs/details/forms/settings/utils/modals) - foundation + navigation + screen headers done; per-screen visual redesign continues screen by screen on the new tokens/components (forms/details/settings/utils adoption pending)
- [x] Fix Liquid Glass white-screen/theme switch - no LiquidGlass component exists in the codebase (grep-verified); the floating tab bar is now solid card surface with hairline top border + token shadows. Theme-switch instability root cause fixed in `theme-context`: OS scheme tracked in state (previous listener wrote `setMode("system")` to storage on every OS change and the resolved-theme memo ignored scheme changes)
- [ ] UX validation pass - pending device/emulator visual pass (Phase N): tab bar overlap with scroll content, carousel headers inside type dashboards, RTL + dark mode checks

## ajout de l'ecran stats dans l'application

- [ ] Ajouter l'ecran stats dans l'application
- [ ] stats selon le compte
- [ ] stats selon la transaction
- [ ] stats selon la period
- [ ] stats selon la categorie
- [ ] stats selon un filtre personalisé
- [ ] ...

## Phase K - Performance & quality
- [x] DB indexes + SQL aggregates + remove N+1 - migration 0007 `perf_indexes` (13 indexes: accounts.user_id, categories account+scope, transactions account+date/account+category/category, attachments tx/account, budgets account+category/account+status, goals account+status, goal entries goal+created, outbox status+created/status+next) added to schema + registered, not applied; stats already SQL-aggregated (Phase F); backupToCloud per-row duplicate-check Firestore queries removed (id-keyed merge writes are idempotent by construction)
- [x] React Query key/invalidation cleanup - centralized scoped keys (Phase D) + exact-scope invalidations (budget/goal mutations, ledger surfaces incl. transactions/budgets/accounts); remaining broad fallbacks only where the scope is genuinely unknown (documented in hooks)
- [x] Virtualization/memoization where needed (measured) - transactions list already uses SectionList (verified); dataset perf test added (`tests/perf/dataset.test.ts`: summary/filter/budget/ledger over 10k rows with correctness assertions + timing logs, all well under thresholds); Card/Button memoization fixes from Phase J (hoisted animated components, memoized styles) retained
- [x] Remove dead code/services after validated replacement - deleted (grep-verified zero importers): `src/services/firebase/sync.service.ts` (FirebaseSyncService), `src/lib/export/structured-export.ts` (superseded by ZIP unified export), `src/configs/notifications-1.ts` (legacy parallel notifications), `src/providers/sync-provider.tsx` (re-export shim, hooks repointed in Phase C), `src/hooks/use-auth-route.ts` (unused); legacy `exportData` shim removed from export-service; carousel unused imports cleaned. Auth-manager chain intentionally KEPT (live via use-biometric-auth in login/app-lock)
- [x] Realistic dataset performance check - 10k-transaction logic benchmarks pass with exact minor-unit assertions (summary, date filter, budget spent, 5k-entry ledger recompute); DB-level timing requires device (Phase N)

## Phase L - Native/mobile behaviors
- [x] Android back/double-back/exit behavior - triplicated inline double-back-to-exit logic extracted to shared `useDoubleBackToExit` hook (Android-only, focus-scoped, 2s window via pure `shouldExitOnBackPress` in `src/lib/back-press.ts`, unit-tested incl. boundary); dashboards cleaned of now-unused BackHandler/useFocusEffect/Toast imports
- [x] Keyboard/safe areas/permissions/camera/files/biometric - themed KeyboardAvoidingView (iOS padding/Android height) verified across form screens; transaction-edit wrapped (was missing) + keyboardShouldPersistTaps; AttachmentPicker now requests only the permission for the chosen source (camera XOR gallery; receipt-scanner already least-privilege; document picker needs none); biometric/app-lock flow unchanged (verified live chain)
- [x] Notification deep links/background/resume/network - single navigation path: native service now only dispatches the navigation event (removed duplicate direct router push that could double-navigate with the provider handler); cold-start route consumed once via new `getLastNotificationRoute` (provider, guarded ref); AppState resume triggers sync (outbox retry) in SyncProvider and notification reconciliation in NotificationProvider; NetInfo reconnect already triggers sync (Phase C)
- [ ] iOS behavior checks (where available) - pending device/emulator validation (Phase N): RTL flip restart, keyboard avoidance on iOS, biometric prompt, notification tap cold/warm paths, safe-area rendering of the new tab bar/carousel

## Phase M - Security & store readiness
- [x] Env/config cleanup; no dangerous fallbacks; secrets review - .env + google-services.json removed from git tracking and gitignored (.env.example placeholders only); hardcoded Firebase fallbacks removed (src/configs/firebase/config.ts fail-fast on env); drizzle.config.ts points to local SQLite (no service-account ref); .gitignore hardened.
- [x] Firestore/Storage rules prepared (no prod deploy without explicit auth) - firestore.rules owner-scoped, aligned with sync adapter (userId == request.auth.uid), deny-by-default; NOT deployed.
- [x] Android release signing/AAB + manifest/permissions/versioning - permissions minimized (CAMERA/BIOMETRIC/POST_NOTIFICATIONS, RECORD_AUDIO blocked); eas.json prod=AAB+autoIncrement; signing/keystore/EAS secrets = OWNER ACTION.
- [x] iOS EAS/privacy/URL scheme readiness (GoogleService-Info.plist pending) - ITSAppUsesNonExemptEncryption=false, usage descriptions; iosUrlScheme/GoogleService-Info.plist placeholder = OWNER ACTION.
- [x] Privacy/data-deletion + restore validation (owner actions) - docs/implementation-ajiyata/SECURITY-STORE-READINESS.md (explicit owner actions, no deploy).
- [ ] OWNER ACTIONS (blocking, outside code) - rotate secrets exposed in git history, restrict API keys, add EAS secrets + real google-services/GoogleService-Info.plist, review+deploy rules, signing, privacy policy / data-deletion flow, store submission.

## Phase N - Final integral validation
- [ ] Full automated checks pass (typecheck/lint/tests)
- [ ] Migration/data preservation verified
- [ ] Device/emulator manual matrix executed
- [ ] Builds (Android debug/release, iOS if possible) recorded
- [ ] `docs/implementation-ajiyata/FINAL-REPORT.md` completed with honest statuses

## External blockers (owner action required)
- [ ] Provide/confirm release signing credentials (Android/iOS)
- [ ] Provide/confirm Firebase env files/secrets/real iOS Google URL scheme
- [ ] Authorize any production Firebase rules deploy, credential rotation, or store submission





## Phase N - Validation intégrale finale
- [x] Migrations validées sur DB de test - 0000-0007 appliquent proprement sur SQLite frais (node:sqlite) + smoke data-preservation (catégories/tx/goal conservés, backfill scope/is_active, FK intacte, ledger 0006 structure-only). Automatisé: tests/db/migrations-apply.test.ts.
- [x] Unit/smoke tests passés (domain/sync/i18n/finance/categories/account scope) - 127/127 PASS (incl. migration-apply + category-name + perf + back-press + sync/finance/categories/account-scope/i18n existants). typecheck PASS, eslint 0 erreurs.
- [ ] Tests manuels device/simulateur documentés - PENDING (sync multi-device, isolation comptes, catégories/finance UI, permissions/cold-start notifications, export share sheet, 5 langues/RTL visuel, Android back/iOS). Aucun device dispo dans cet environnement.
- [ ] Rapport final honnête produit - à produire après validation device (docs/implementation-ajiyata/FINAL-REPORT.md)
