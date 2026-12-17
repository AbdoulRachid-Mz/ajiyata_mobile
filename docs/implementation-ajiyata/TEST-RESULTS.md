# TEST RESULTS

## Baseline (Phase A)
| Date | Command | Result | Notes |
|---|---|---|---|
| 2026-12-14 | toolchain inspection | PASS (info) | bun lockfile (`bun.lock`) present; Node v26.2.0, TS 6.x, pnpm 11.9.0 also present. |
| 2026-12-14 | `node node_modules/typescript/bin/tsc --noEmit` | PASS | Exit 0. |
| 2026-12-14 | node test runner (node:built-in + alias loader) | PASS | 7/7 tests pass (finance calculations smoke tests). Command: `node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"` |
| 2026-12-14 | `npm run lint` | PASS (warnings only) | ESLint: 0 errors / 238 warnings; Prettier check: all files pass. |
| 2026-12-14 | `node node_modules/drizzle-kit/bin.cjs check` | PASS | "Everything's fine". |
| 2026-12-14 | android debug build | NOT RUN | Deferred. |

## Phase A changes
- `tsconfig.json`: removed `src/configs/toast-config.tss`, added real `src/configs/toast-config.tsx`; added `exclude` for `tests` and `scripts`.
- `package.json`: added `typecheck` script; `test` script runs node built-in test runner with alias loader; lint devDeps added (eslint, prettier, typescript-eslint, eslint-config-prettier, globals).
- New: `scripts/alias-loader.mjs`, `tests/finance/calculations.test.ts`, `eslint.config.mjs`, `.prettierrc`, `.prettierignore`.
- Prettier `--write` applied to `src/**/*.{js,jsx,ts,tsx}` and remaining json/ts config files to satisfy `prettier -c`.

## Phase B changes
- `src/db/schema.ts`: added `users.firebase_uid`.
- `drizzle/0003_identity_link.sql`: adds column + unique partial index; registered in `drizzle/meta/_journal.json` and `drizzle/migrations.js`.
- New: `src/features/users/identity.service.ts` (find by firebaseUid, link local user, update).
- `src/services/auth/AuthService.ts`: added `loginWithGoogle()`, `linkLocalProfile()`, identity linking on register/login and auth state listener.
- `src/contexts/auth-context.tsx`: Google login routed through `authService.loginWithGoogle()`; hydrate store from linked local user; logout clears store.
- `src/app/index.tsx`: routing waits for auth init and uses auth state.
- `src/app/auth/login.tsx`: removed incorrect `setCurrentUser(response.data)` with Firebase AuthUser.
- `src/app/onboarding-config.tsx`: best-effort identity link after account creation (passes created local user id).

## Phase C foundation
- `src/db/schema.ts`: added `syncOutbox` table.
- `drizzle/0004_sync_outbox.sql`: creates `sync_outbox`; registered in journal/migrations.js.
- New: `src/features/sync/outbox.repository.ts` (enqueue/getPending/getFailed/claimNext/markDone/markFailed/getById).
- `src/types/index.ts`: added `SyncOutbox` type.

## Phase C engine (2026-12-14)
- New pure engine `src/features/sync/sync-engine.ts`: `processOutbox` (push + markDone ACK, exponential backoff reschedule, dead-letter at max attempts, duplicate collapse keeping newest per entity+id), `decideRemoteAction` (LWW merge incl. tombstones and local-pending protection), `computeBackoffMs`, `isDueEntry`, `toSyncPayload`.
- New `src/features/sync/firestore.adapter.ts`: idempotent pusher (merge-set keyed by entityId, tombstone payloads for deletes, Cloudinary upload for `file://` attachments) and `pullAndMerge` (controlled import; skips `users` collection; remaps cloud owner uid to local user id for accounts/settings).
- `outbox.repository.ts`: added `getDue`, `reschedule`, `getCounts`.
- `enqueueSyncEvent` wired into transactions/accounts/categories/budgets/savingGoals/attachments/users repos + identity service update (best-effort, local-first).
- Single provider: `src/contexts/sync-context.tsx` rewritten (auto-sync gated by `syncEnabled`, NetInfo reconnect trigger, 5-min interval, status model); `src/providers/sync-provider.tsx` is a re-export shim; `src/hooks/use-sync.ts` repointed; `NetworkProvider` mounted in `_layout`.
- `SyncService.restoreFromCloud`: destructive delete-all replaced by `pullAndMerge`.
- Validation 2026-12-14: typecheck PASS; tests 32/32 PASS (7 smoke + 7 identity-link + 18 sync-engine); eslint 0 errors repo-wide; prettier clean.

## Phase D (2026-12-14)
- `src/features/accounts/account-scope.ts` (pure): `pickSelectedAccount`, `isAccountOwnedBy`, `isRecordInAccount`, `filterByAccountId`.
- `src/lib/query-keys.ts`: centralized account-scoped key builders + `ACCOUNT_SCOPED_ROOTS`; accounts/transactions/budgets/saving-goals/categories hooks refactored (same key shapes).
- `src/stores/app-store.ts`: persisted `selectedAccountId` kept in sync by `setCurrentAccount`.
- `src/contexts/auth-context.tsx`: hydration via `pickSelectedAccount` (selection validated per user); `deleteAccount` clears store user/account.
- `accountRepository.deleteScoped(accountId, userId)`: ownership check, tombstone enqueues for child rows + account, deletes only that account's rows. Hooks: `useSwitchAccount`, `useDeleteAccount`; `useUpdateAccount` no longer switches current account when editing another account.
- Scope guards: transaction/budget/goal/attachment `update`/`delete` accept optional `scopeAccountId` and throw `*_ACCOUNT_MISMATCH`; hooks pass scope (`useDeleteTransaction`, `useDeleteBudget`, `useDeleteSavingGoal(accountId)`, updates via payload/returned record); budget/goal mutations invalidate exact account scope.
- Settings: account list with switch (tap) + delete (destructive Alert confirmation, last-account guard); i18n keys in fr/en/ar/ha/zrm.
- Validation 2026-12-14: typecheck PASS; tests 41/41 PASS (+9 account-scope); eslint 0 errors; prettier clean.

## Phase E (2026-12-14)
- Migration 0005 `drizzle/0005_categories_hybrid.sql` (additive, data-preserving): `scope` (default account), `stable_key`, `user_id`, `is_active` (default 1), index `(account_id, scope)`, partial unique `(account_id, stable_key)`. Registered; not applied. `drizzle-kit check` PASS.
- `src/features/categories/category-scope.ts` (pure): visibility per scope, `normalizeCategoryName`, `findDuplicateCategory`, `resolveCategoryLabel`, `canTransitionScope`, `planCategoryRemoval`, `planMissingSystemCategories`.
- `src/features/categories/seeding.ts`: idempotent `seedSystemCategoriesForAccount`; wired in `initializeAccount` (no more translated names persisted) and `accountRepository.create`.
- `categories/repositories.ts` rewritten: create with duplicate validation + id generation, guarded update (system name/type/scope immutable), `setActive`, `changeScope`, `countReferences`, safe `remove` (delete / disable / reassign-then-delete). Hooks added for update/delete/scope/active; `useCategories` passes current userId.
- Labels: `resolveCategoryLabel` in category picker, 3 dashboards, TransactionFilters, budget-card, budgets search; `MiniCategory` + transaction/budget join mappings carry scope/stableKey/isActive. Sync pull remaps user-scope category owner uid->local uuid; structured export includes scope/stableKey/isActive.
- Validation 2026-12-14: typecheck PASS; tests 58/58 PASS (+17 category-scope); eslint 0 errors; prettier clean; drizzle-kit check PASS.

## Phase F (2026-12-14)
- Money: `src/lib/finance/money.ts` (minor-unit arithmetic, half-up 2dp); applied in `calculations.ts` (+`deriveAccountFinances` available-vs-wealth), transaction/budget/goal writes/stats.
- Stats: `transactionRepository.getStatsForAccount` SQL aggregates (full filtered scope) used by paginated queries; `getAllForAccountFlat` for budget computation; `useBudgetsWithPeriod` no longer derives spent from page 1.
- Derived values: `recalculateAccountBalance` (initial+income-expense) and `budgetRepository.recomputeSpentForAccount` (account/category/period/currency via pure `budget-calc.ts`) run after every transaction mutation; only changed rows written/enqueued. Account stats: SQL derived available balance + `lockedSavings`/`totalWealth`.
- Savings ledger: migration 0006 `saving_goal_entries` (unique partial idempotency index) registered, not applied; pure `ledger.ts`; repository `contribute/withdraw/cancelEntry` (linked expense/income transactions, opening baseline for legacy amounts, rollback of entry on tx failure, recompute-from-entries), direct currentAmount writes rejected; hooks + Goals screen wired with per-modal idempotency keys.
- Attachments: transaction-create persists picked attachments linked to the created transaction (were lost); repository generates ids when empty.
- Validation 2026-12-14: typecheck PASS; tests 82/82 PASS (+8 money, +6 budget-calc, +10 saving-ledger); eslint 0 errors; prettier clean; drizzle-kit check PASS.

## Phase G (2026-12-14)
- Single scheduler `src/services/notification-scheduler.service.ts` rewritten: stable identifiers, reconciliation vs actually scheduled notifications (`getAllScheduledNotifications` added to service interface; native passes `identifier` through, mock tracks scheduled map + sent log), persisted fired-keys dedupe for budget/goal alerts, managed-prefix-only cancellation (grep-verified no active cancelAll call sites).
- Pure plan `src/features/notifications/notification-plan.ts`: `parseReminderTime` (08:00 default), identifier builders, `budgetAlertLevel` (80%/exceeded), `planReconciliation`, `planBudgetAlerts`, localized content builders (existing `notifications.*` keys + new `savings_daily` in 5 locales).
- Hooks: `useDailyReminders` thin reconciliation wrapper (no in-memory id, no unmount cancel); `useBudgetNotifications`/`useSavingsNotifications` rewritten over scheduler and mounted in tabs layout (were dead). Provider reconciles on init/settings/user change; `setEnabled(false)` cancels managed ids only.
- Validation 2026-12-14: typecheck PASS; tests 95/95 PASS (+13 notification-plan); eslint 0 errors; prettier clean.

## Phase H (2026-12-14)
- Pure core `src/lib/export/export-core.ts`: `ExportRequest` model, period filtering (tx date / budget overlap / goal created), minor-unit summaries, JSON bundle, CSV (BOM, escaping, field selection), XLSX workbook (Summary + per-entity sheets), PDF HTML template (escaped, light/dark), slug filenames. Pure ZIP writer `src/lib/export/zip.ts` (stored entries, CRC32).
- Service `runExport` (`export-service.ts` rewritten): loads full datasets via flat/all repo methods (fixes first-page-only exports), resolves category labels by key, writes to cache, packages >1 files into one ZIP, shares via system sheet; PDF via expo-print. Legacy `exportData` shim kept; `structured-export.ts` marked deprecated.
- Screen `src/app/export.tsx` rewritten: account chips, scope, period presets, field toggles, summary switch, JSON/CSV/XLSX/PDF, live preview (counts+totals from same pure core/filter). New `export.*` i18n keys in 5 locales.
- Validation 2026-12-14: typecheck PASS; tests 111/111 PASS (+16 export-core/zip incl. real XLSX round-trip); eslint 0 errors; prettier clean.

## Phase I (2026-12-14)
- Parity completed: 699 keys in fr/en/ar/ha/zrm (added goals.*/terms.*/transactions.* gaps, fixed 4 interpolation mismatches in ar/zrm budget bodies, ar empty `export.items_plural_suffix` allowlisted as intentional). New CI test `tests/i18n/locale-parity.test.ts` (key-set, non-empty, interpolation parity).
- Localization: `auth.errors.*` (12 keys ×5) wired into AuthService.getErrorMessage + getFirebaseErrorMessage (errors.json fallback only); AttachmentPicker fully localized (`attachments.*` keys, useTranslation added); notification categories/channels via `notifications.actions/categories` keys.
- Language/RTL: single `applyAppLanguage` (i18n + I18nManager) used by settings store set/rehydrate and useLanguage; boot no longer forces LTR over persisted Arabic; reloadApp tries lazy expo-updates then honest manual-restart fallback. Directional icons mirrored in 19 files via `src/lib/rtl.ts`.
- Validation 2026-12-14: typecheck PASS; tests 114/114 PASS (+3 locale-parity); eslint 0 errors; prettier clean.

## Phase K (2026-12-14)
- Migration 0007 `perf_indexes` (registered, not applied): 13 indexes (accounts.user, categories account+scope, tx account+date/account+category/category, attachments tx/account, budgets account+category/account+status, goals account+status, entries goal+created, outbox status+created/status+next) mirrored in `schema.ts`. `drizzle-kit check` PASS.
- N+1 removed: `SyncService.backupToCloud` no longer runs a Firestore duplicate-check query per row (writes are id-keyed merge = idempotent); `checkDuplicate` deleted.
- Dead code deleted (grep-verified zero importers): `services/firebase/sync.service.ts`, `lib/export/structured-export.ts`, `configs/notifications-1.ts`, `providers/sync-provider.tsx`, `hooks/use-auth-route.ts`, legacy `exportData` shim. Carousel unused imports cleaned. Auth-manager chain kept (live via use-biometric-auth).
- `SyncStatusIndicator` mounted in dashboard header (now fully wired: NetworkProvider + single sync provider).
- Perf: `tests/perf/dataset.test.ts` — 10k-row summary/filter/budget + 5k-entry ledger with exact assertions and timings logged (all ≪5s); transactions list already SectionList-virtualized.
- Validation 2026-12-14: typecheck PASS; tests 118/118 PASS (+4 dataset-perf); eslint 0 errors; prettier clean; drizzle-kit check PASS.

## Phase L (2026-12-14)
- Back: `useDoubleBackToExit` shared hook (Android-only, focus-scoped) + pure `shouldExitOnBackPress` (2s window, boundary-tested); 3 dashboards deduplicated.
- Permissions: AttachmentPicker least-privilege per source (receipt-scanner already was); document picker needs no runtime permission.
- Deep links: single navigation path (native service dispatches only the provider-consumed event; duplicate direct push removed); cold-start `getLastNotificationRoute` consumed once in provider.
- Resume: AppState "active" triggers outbox sync retry (SyncProvider) and notification reconciliation (NotificationProvider); NetInfo reconnect already covered sync.
- Keyboard: themed KAV verified on forms; transaction-edit wrapped (was missing).
- Validation 2026-12-14: typecheck PASS; tests 122/122 PASS (+4 back-press); eslint 0 errors; prettier clean. iOS/device checks remain Phase N.

## Phase J foundation (2026-12-14)
- Tokens (`constants/theme.ts`): RN shadow objects (were invalid CSS strings), `borders` (hairline/thin/strong), `touchTarget` (24/44/52), radius 2xl; dark mirrors structural tokens.
- Components: Card rebuilt (module-hoisted Animated components — previously created per render; entry animation in mount effect instead of setTimeout in render; `elevated|outlined|flat` variants; memoized styles); Button `loading` + a11y role/state + 44px targets; TextInput card background + input-token border, stale-focus fix, optional error message; Text per-size line heights.
- Theme context: OS color scheme tracked in state (removed listener that wrote setMode("system") to storage on every OS change; resolved memo now reacts to scheme).
- Navigation: 4 tabs + elevated central create (`/transaction-create`), Settings/About `href:null` (hidden, still routable), Settings gear in dashboard header, About row in Settings. Tab bar solid card surface + hairline border + token shadows (no LiquidGlass component exists in repo — grep-verified).
- Dashboard: wallet carousel (accounts w/ derived balances, tap-to-switch via Phase D verified hook) above type dashboards.
- Validation 2026-12-14: typecheck PASS; tests 114/114 PASS; eslint 0 errors; prettier clean. Per-screen redesign + device UX validation remain open.

## Test status summary
- Typecheck: PASS
- Unit/smoke tests: 122/122 PASS
- Lint: PASS (0 errors; pre-existing warnings only)
- Migrations: 0003/0004/0005/0006/0007 created, not applied






## Phase M (2026-12-14) - security & store readiness (repo-side)
- Code/config: removed hardcoded Firebase fallbacks (fail-fast env), removed drizzle service-account ref, hardened .gitignore, removed `.env` + `google-services.json` from git tracking (local files kept), rewrote `.env.example` (placeholders only). Added `firestore.rules` (owner-scoped, NOT deployed). Minimized Android permissions / AAB prod profile / iOS encryption+usage declarations. Added `docs/implementation-ajiyata/SECURITY-STORE-READINESS.md`.
- `node node_modules/typescript/bin/tsc --noEmit` PASS.
- `node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"` PASS (122/122).
- `npm run lint` (targeted changed ts files) 0 errors.
- NOT done (owner/external): secret rotation + git-history scrub, API key restriction, EAS secrets + real google-services/GoogleService-Info.plist, rules deploy, signing, privacy/data-deletion flow, store submission, device validation.
