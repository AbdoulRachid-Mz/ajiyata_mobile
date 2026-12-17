# EXECUTION STATE

## Current phase
- Phase A — Stabilisation & tooling (COMPLETED)
- Phase B — Identity, auth, profile (NEARLY COMPLETE) — identity link done + unit-tested (7 tests); remaining: full field-ownership mapping for profile edits
- Phase C — Single sync engine & offline-first (IMPLEMENTED, unit-verified) — remaining: device-level sync simulation (Phase N), pull cursor optimization
- Phase D — Multi-accounts & isolation (IMPLEMENTED, unit-verified) — remaining: device-level verification (Phase N)
- Phase E — Categories hybrid model (IMPLEMENTED, unit-verified) — remaining: category management screens + remaining raw-name label sites (Phase J), migration apply validation (Phase N)
- Phase F — Financial model & savings (IMPLEMENTED, unit-verified) — remaining: entry-level ledger sync, attachment picker in transaction edit (Phase J), device verification (Phase N)
- Phase G — Notifications (IMPLEMENTED, unit-verified) — remaining: device permission/restart checks (Phase N), dead legacy `notifications-1.ts` removal (Phase K)
- Phase H — Export & portability (IMPLEMENTED, unit-verified) — remaining: device share-sheet verification (Phase N), structured-export dead code removal (Phase K)
- Phase I — i18n complete + RTL (IMPLEMENTED, parity-tested) — remaining: manual/visual checks in 5 languages (Phase N), intelligence-service string sweep (Phase J/N)
- Phase J — UI/UX redesign (FOUNDATION IMPLEMENTED) — tokens/components/navigation/wallet carousel done; per-screen redesign + device UX validation pending
- Phase K — Performance & quality (IMPLEMENTED) — remaining: device-level DB timing (Phase N), migration 0007 apply validation
- Phase L — Native/mobile behaviors (IMPLEMENTED, unit-verified where possible) — remaining: iOS/device validation (Phase N)
- Phase M — Security & store readiness (PREPARED, repo-side) — remaining: OWNER ACTIONS (secret rotation/history scrub, API key restrictions, EAS secrets + real google-services/GoogleService-Info.plist, rules review+deploy, signing, privacy/data-deletion flow, store submission)

## Completed
- Phase 0 audit completed (read-only). Reports in `docs/audit-ajiyata/`.
- Created `implementation-plan.md` and `task.md`.
- Initialized continuity docs in `docs/implementation-ajiyata/`.
- Baseline toolchain inspected (bun lockfile; Node v26.2.0, TS 6.x).
- Baseline typecheck: PASS.
- `tsconfig.json` fixed (removed `src/configs/toast-config.tss`, added real `src/configs/toast-config.tsx`); added `typecheck` script.
- Minimal test runner set up: Node built-in test + custom alias loader (`scripts/alias-loader.mjs`); smoke tests in `tests/finance/calculations.test.ts` (4 pass).
- Created lint configs: `eslint.config.mjs`, `.prettierrc`, `.prettierignore`; devDeps added and installed; `npm run lint` passes (0 errors, 238 warnings).
- Prettier `--write` applied to `src/**/*.{js,jsx,ts,tsx}` and remaining json/ts config files.
- `drizzle-kit check` passes ("Everything's fine").
- Phase B start: schema `users.firebase_uid`; migration 0003 (`drizzle/0003_identity_link.sql`) registered in journal/migrations.js; identity linking service; Google login routed through AuthService; auth context hydration; login.tsx store write removed; index guard uses auth init; logout clears store; onboarding-config best-effort link with local user id.
- Phase C foundation start: `sync_outbox` table in schema (`src/db/schema.ts`), migration 0004 (`drizzle/0004_sync_outbox.sql`) registered; outbox repository (`src/features/sync/outbox.repository.ts`); `SyncOutbox` type in `src/types/index.ts`.
- Phase B tests: identity-link logic extracted to pure `src/features/users/identity-link.ts` (injected `IdentityStore`); `identity.service.ts` keeps the same API backed by drizzle; 7 unit tests PASS (`tests/features/identity-link.test.ts`).
- Phase C engine: pure `src/features/sync/sync-engine.ts` (processOutbox push/retry-backoff/dedupe-collapse/dead-letter, decideRemoteAction LWW+tombstone merge) + `src/features/sync/firestore.adapter.ts` (idempotent merge-set push keyed by entityId, tombstone deletes, Cloudinary attachment upload, pullAndMerge controlled import); outbox repo extended (getDue/reschedule/getCounts); best-effort `enqueueSyncEvent` wired into transactions/accounts/categories/budgets/savingGoals/attachments/users repositories (create/update/delete) + identity service updates.
- Phase C provider unification: single mounted provider `src/contexts/sync-context.tsx` rewritten (status model, syncNow/syncAll, syncEnabled gate from settings row + Storage fallback, auto-sync on auth/connectivity/5min interval, legacy backup/restore API preserved); `src/providers/sync-provider.tsx` reduced to re-export shim; `src/hooks/use-sync.ts` repointed; `NetworkProvider` mounted in `_layout` (previously unmounted); Settings sync card gained syncEnabled toggle + pending/failed counts (i18n keys added in fr/en/ar/ha/zrm).
- Phase C restore safety: `SyncService.restoreFromCloud` no longer deletes local tables; it merges via pullAndMerge (local-only rows preserved). `deleteLocalData` wrapper also clears queued outbox rows so wiped data cannot resurrect via pending pushes.
- Phase D: `selectedAccountId` persisted in app store; auth hydration uses `pickSelectedAccount` (persisted selection validated against the user's accounts, else active/first); logout/account-deletion clear selection. Pure helpers in `src/features/accounts/account-scope.ts` + centralized `src/lib/query-keys.ts` (all account hooks refactored; budget/goal mutations invalidate exact account scope). Ownership checks on account switch (`useSwitchAccount`) and scoped deletion (`accountRepository.deleteScoped`: tombstones for children+account, last-account guard + destructive confirmation in Settings, account list/switch UI in Settings). Account-mismatch guards added to transaction/budget/goal/attachment update+delete. Fixed `useUpdateAccount` switching current account when editing a non-current account. 9 new unit tests PASS (41/41 total).
- Phase E: hybrid categories. Additive migration 0005 (`scope`/`stable_key`/`user_id`/`is_active` columns, account-scope index, partial unique `(account_id, stable_key)` index) registered, not applied. Pure rules in `src/features/categories/category-scope.ts` (visibility, duplicate detection, label resolution by key, scope transitions, removal plans, seeding plan) + 17 unit tests. Idempotent system seeding (`seedSystemCategoriesForAccount`) wired into onboarding and `accountRepository.create`, persisting canonical name + stableKey (no longer translated names frozen at insert). Category repository rewritten (duplicate validation, system identity immutable, disable/reassign-safe removal, scope change, reference counts) + hooks. Labels localized via `resolveCategoryLabel` in picker/dashboards/filters/budget card/budgets search; `MiniCategory` extended with scope/stableKey/isActive and join mappings updated; sync pull remaps user-scope owner; structured export includes new fields.
- Phase F: money strategy (`src/lib/finance/money.ts`, integer minor units, storage stays REAL), SQL aggregate stats (`getStatsForAccount`) + flat transaction fetch fixing paginated-stat derivation in budgets, `accounts.balance` recalculation and budget spent/status recomputation after every transaction mutation, budget input validation (pure `budget-calc.ts`). Savings ledger: migration 0006 `saving_goal_entries` (unique idempotency index), pure rules (`ledger.ts`), `contribute/withdraw/cancelEntry` with linked transactions, opening baseline for legacy amounts, direct currentAmount writes rejected; Goals screen uses ledger hooks with per-modal idempotency keys. Available-vs-wealth via `deriveAccountFinances` + account stats (`lockedSavings`/`totalWealth`). Attachment persistence fixed in transaction-create (picked attachments now inserted and linked to the created transaction). 24 new unit tests PASS (82/82 total).
- Phase G: single notification scheduler rewritten with stable identifiers + reconciliation (no cancelAll anywhere in active code; only `ajiya:`-managed ids are ever cancelled). Service layer extended (`identifier` passthrough, `getAllScheduledNotifications`; mock tracks scheduled/sent). Pure planning in `src/features/notifications/notification-plan.ts` (time parsing with 08:00 default, alert levels, reconciliation plans, fired-key dedupe, localized content builders). Daily-reminder and budget/savings hooks rewritten as thin idempotent wrappers over the scheduler; previously dead `useBudgetNotifications`/`useSavingsNotifications` now mounted in tabs layout. Provider reconciles on init and on reminder-settings/user changes; `setEnabled(false)` cancels managed ids only. New `savings_daily` i18n keys in 5 locales. 13 new unit tests PASS (95/95 total).
- Phase H: unified export. Pure core `src/lib/export/export-core.ts` (request model, period filtering, minor-unit summaries, JSON bundle, CSV with BOM/escaping, XLSX workbook, escaped PDF HTML with light/dark themes, slug filenames) + pure stored-entries ZIP writer (`zip.ts`, CRC32). Service `runExport` loads full datasets (flat/all repos — fixes the first-page-only export bug), writes to cache, packages multi-file results as one ZIP, and shares via the system sheet (real user-chosen destination); PDF rendered via expo-print. Legacy `exportData` kept as compat shim; structured folder export marked deprecated. Export screen rewritten: account chips, scope, period presets, field toggles, summary switch, format (incl. CSV), live preview from the same pure core. New `export.*` i18n keys in 5 locales. 16 new unit tests PASS (111/111 total).
- Phase I: i18n parity completed (699 keys x 5 locales, 0 interpolation mismatches; CI parity test added). Localized Firebase/auth errors (`auth.errors.*` x12 keys, AuthService + getFirebaseErrorMessage via i18n), AttachmentPicker (new `attachments.*` keys), notification categories/channels. Language application centralized in `applyAppLanguage` (boot no longer forces LTR over persisted Arabic; settings store + useLanguage use it; reload attempts lazy expo-updates with manual-restart fallback). Directional icons mirrored via `src/lib/rtl.ts` across 19 files. 3 parity tests PASS (114/114 total).
- Phase J (foundation): design tokens hardened (RN shadow objects replacing invalid CSS strings, borders, touch targets, radius 2xl). Card rebuilt (hoisted animated components — previously recreated per render causing remounts; entry animation moved from render body to mount effect; elevated/outlined/flat variants). Button: loading state, a11y role/state, 44px targets. TextInput: card background + input-token border, stale isFocused read fixed, optional error message. Text: per-size line-height. Theme context: OS scheme in state (removed storage-writing listener hack). Navigation: 4 tabs + elevated central create button, Settings/About hidden from bar (href:null), Settings gear in dashboard header, About row in Settings. Wallet carousel above type dashboards with ownership-verified switching. No LiquidGlass component exists in the codebase (grep-verified) — floating bar restyled solid with token shadows.
- Phase K: DB perf indexes (migration 0007, 13 indexes, registered not applied; mirrored in schema). Backup N+1 removed (per-row Firestore duplicate-check queries → id-keyed merge writes). Dead code deleted after grep verification: FirebaseSyncService, structured-export, notifications-1, sync-provider shim, use-auth-route, legacy exportData shim; carousel unused imports cleaned; auth-manager chain kept (live via use-biometric-auth). SyncStatusIndicator mounted in dashboard header (completes its wiring). Dataset perf tests (10k rows) added — 118/118 total PASS.
- Phase L: double-back-to-exit centralized (`useDoubleBackToExit` + pure `shouldExitOnBackPress`, boundary-tested; 3 dashboards deduplicated, unused imports cleaned). AttachmentPicker least-privilege permissions (source-specific). Notification deep links single-pathed (native service no longer double-navigates; cold-start route consumed once via `getLastNotificationRoute`). Foreground resume triggers: sync retry (SyncProvider AppState) + notification reconciliation (NotificationProvider AppState). Transaction-edit wrapped in themed KeyboardAvoidingView (was missing). 122/122 tests PASS.

- Phase M: secrets/config hardened. `.env` + `google-services.json` removed from git tracking (`git rm --cached`) and gitignored; local files kept. `.env.example` placeholders only (service-account vars marked SERVER-ONLY, never EXPO_PUBLIC). Firebase config now fail-fast on missing `EXPO_PUBLIC_FIREBASE_*` env (no hardcoded fallbacks). `drizzle.config.ts` points to local SQLite `DB_FILE_NAME` (no service-account ref). `firestore.rules` added (owner-scoped by `request.auth.uid == userId`, deny-by-default, aligned with sync adapter) — NOT deployed. Android: permissions minimized (CAMERA/USE_BIOMETRIC/USE_FINGERPRINT/POST_NOTIFICATIONS; RECORD_AUDIO blocked), eas prod = AAB + autoIncrement. iOS: ITSAppUsesNonExemptEncryption=false, usage descriptions; GoogleSignIn iosUrlScheme/GoogleService-Info.plist = placeholders. package.json version aligned to 2.0.0. `docs/implementation-ajiyata/SECURITY-STORE-READINESS.md` added. No prod deploy / no secret rotation / no history scrub performed.

## In progress
- Phase B: field-ownership mapping for profile edits (settings UI path already local-first + outbox enqueue via users repo).
- Phase C: pull cursor optimization; device-level offline/reconnect/multi-device simulation (Phase N).
- Legacy `FirebaseSyncService` (`src/services/firebase/sync.service.ts`) is now unreferenced by mounted code (kept for Phase K dead-code removal after validation).

## Files modified in this session
- `implementation-plan.md`, `task.md`, `docs/implementation-ajiyata/*` (continuity docs)
- `tsconfig.json`, `package.json`
- `src/lib/finance/calculations.ts` (import type Transaction)
- `src/db/schema.ts` (users.firebase_uid; syncOutbox)
- `src/types/index.ts` (SyncOutbox type)
- `src/features/users/identity.service.ts` (new)
- `src/services/auth/AuthService.ts` (loginWithGoogle, linkLocalProfile, auth listener linking)
- `src/contexts/auth-context.tsx` (hydration, google route, logout clear)
- `src/app/index.tsx` (auth-init guard)
- `src/app/auth/login.tsx` (removed direct Firebase-user store write)
- `src/app/onboarding-config.tsx` (best-effort identity link with local user id)
- `src/features/sync/outbox.repository.ts` (new)
- `drizzle/0003_identity_link.sql`, `drizzle/0004_sync_outbox.sql` (new)
- `drizzle/meta/_journal.json`, `drizzle/migrations.js`
- `eslint.config.mjs`, `.prettierrc`, `.prettierignore`, `scripts/alias-loader.mjs`, `tests/finance/calculations.test.ts` (new)
- Many `src/**` files reformatted by Prettier.

## Migrations
- Created: 0003_identity_link.sql (users.firebase_uid + unique partial index), 0004_sync_outbox.sql (sync_outbox table). Status: created, not applied. Must not be applied to real DB; validate on test DB.

## Tests executed
- `node node_modules/typescript/bin/tsc --noEmit` — PASS.
- `node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"` — 127/127 PASS (… + 4 dataset-perf + 4 back-press + 2 migration-apply + 3 category-name).
- `npm run lint` equivalent (`eslint "**/*.{js,jsx,ts,tsx}"` errors-only + `prettier -c "**/*.{js,jsx,ts,tsx,json}"`) — PASS (0 errors; warnings only, pre-existing; prettier clean).
- `node node_modules/drizzle-kit/bin.cjs check` — PASS (earlier; no schema changes since).

## Results
- TypeScript clean; smoke tests pass; lint passes with warnings; identity linking wired; outbox schema/repo added.

## Issues / risks
- Pre-existing dirty git state preserved (do not reset/clean). Note: pnpm-lock.yaml/pnpm-workspace.yaml deletions and bun.lock creation observed (environment/bun switch).
- Migration 0003/0004 not applied.
- ESLint warnings remain (245) — future cleanup task.

- Phase N — Integral validation (IN PROGRESS, partial) — migrations 0003–0007 validated on a fresh local test DB (node:sqlite) + data-preservation smoke automated; remaining = real device/emulator validation (sync, account isolation, category/finance flows, notifications permissions/restart, export share sheet, 5-language visual/RTL, native behaviors) + FINAL-REPORT.

## Phase N (2026-12-14, partial)
- Validated migrations 0003–0007 on a fresh local SQLite test DB (node:sqlite): all 8 migrations apply cleanly; expected tables/columns/indexes present (firebase_uid unique partial, sync_outbox+indexes, categories scope/stable_key/user_id/is_active+indexes, saving_goal_entries+indexes, perf indexes). Data-preservation smoke: pre-0005 categories/transaction/goal preserved after 0005–0007 (categories backfilled scope=account/is_active=1/stable_key null; tx->category FK intact; goal currentAmount preserved; 0006 creates ledger structure only, no spurious baseline rows). Automated as `tests/db/migrations-apply.test.ts`.
- Fixed remaining category raw-name display sites (Phase J remainder): `src/app/transaction-details.tsx` and `src/components/charts/CategoryBreakdownChart.tsx` now resolve labels via `getLocalizedCategoryName` (stableKey-aware) + localized chart title/empty state. Added missing helper `src/lib/i18n/category-name.ts` + tests.
- Still pending (cannot be executed here): device/emulator validation (sync multi-device, account isolation, category CRUD/merge UI, finance flows, notification permissions/cold-start/restart, export share sheet, 5-language visual/RTL, Android back/iOS checks), and `FINAL-REPORT.md`.

- Final Polish mission (2026-12-15): nav whitelist, accounts screen, wallet stack, stats screen+pure aggregations, tx form type/date redesign, settings entries, OCR dictionaries/parser, converter offline states, onboarding fixes, dead-code cleanup. Validation: tsc PASS, 144/144 tests PASS, eslint 0 errors. Device validation of new screens pending. See FINAL-PRODUCT-POLISH-REPORT.md.

## Next exact action
1. OWNER ACTIONS Phase M (bloquants, hors code): rotation des secrets exposés dans l'historique git, restriction des clés API, ajout secrets EAS + vrais google-services/GoogleService-Info.plist, revue+déploiement manuel firestore.rules, signing, privacy/data-deletion flow, soumission store.
2. Phase N device/manual validation on emulator/device, then write `docs/implementation-ajiyata/FINAL-REPORT.md` (honest statuses) and mark checklist.
3. Remainders: Phase B field-ownership mapping for profile edits; Phase J per-screen redesign + transaction-edit attachment picker.


