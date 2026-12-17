# Ajiyata — Master Implementation Plan (Execution)

**Status:** ACTIVE PLAN (no implementation started by this plan document)  
**Date:** 2026-12-14  
**Baseline audit:** `docs/audit-ajiyata/MASTER-AUDIT-REPORT.md` (+ 13 companion reports)  
**Execution tracker:** `task.md`  
**Continuity docs:** `docs/implementation-ajiyata/EXECUTION-STATE.md`, `DECISIONS.md`, `TEST-RESULTS.md`, `BLOCKERS.md`, `FINAL-REPORT.md`

## 0. Mission rules (non-negotiable)

- Execute end-to-end (A→N) until “Done” criteria are met; do not stop at planning.
- Preserve existing dirty Git state. No `git reset --hard`, no `git clean -fd`, no reverting user changes.
- No destructive data actions. No production Firebase data/rules/credentials changes without explicit owner authorization.
- No fake secrets/credentials. No debug keystore/signing as release.
- SQLite is local source of truth for UI; one sync engine only; no parallel sync systems.
- Every mutation that must sync = domain write + outbox record in same SQLite transaction.
- Never mark synced before remote ACK. No fuzzy dedupe (title/amount/date).
- No destructive cloud restore (no wipe-all then refill). Restore = controlled merge/upsert.
- Migrations must preserve existing data; never delete already-applied migrations.
- A feature is done only when implemented + tested + verified (or explicitly marked external-validation-required).

## 1. Baseline (verified static audit)

### Confirmed P0 blockers
1. **Dual sync systems / wrong one mounted**: root mounts manual backup/restore (`src/app/_layout.tsx` -> `src/contexts/sync-context.tsx`/`src/services/sync/SyncService.ts`); incremental engine (`src/providers/sync-provider.tsx`, `src/services/firebase/sync.service.ts`, `src/hooks/use-sync.ts`) not mounted and session-mismatched with `AuthService`.
2. **Destructive restore**: `SyncService.restoreFromCloud()` deletes local tables then reinserts.
3. **Unsafe sync semantics**: synced marked before batch commit; no outbox/retry; hard deletes/no tombstones; `version` not incremented; pull can overwrite pending local edits; duplicate heuristics risky.
4. **Identity fragmentation**: local UUID onboarding user vs Firebase UID; Google login bypasses AuthService/session linkage; bootstrap routes by persisted `currentUser` only (`src/app/index.tsx`).
5. **Finance/scope correctness**: dashboard/budget stats use paginated tx data (default 20); ID-only get/update/delete without owner+account scoping; transaction attachments not persisted on create.
6. **Savings not accounting-safe**: contribution/withdraw mutates `savingGoals.currentAmount` only (no transfer/ledger/idempotence).
7. **Store/security readiness**: Android release uses debug signing (`android/app/build.gradle`); Firebase config fallbacks/placeholders (`src/configs/firebase/config.ts`, `app.json`); no Firestore/Storage rules in repo.

### Key P1/P2
- `syncEnabled` unused; sync status UI shows backup dates, not real state.
- Notifications: in-memory daily reminder ID, `cancelAll()` side effects, unwired/dedup-unsafe alerts, permission/plugin alignment needs device verification.
- Export: no CSV, no field/theme/period/destination/preview real flow; budgets/goals paths incomplete.
- i18n: AR missing 9 keys / 5 extras / 1 empty; used keys missing baseline; RTL/reload fragile; Firebase errors FR-only.
- UX: 6 tabs incl. Settings/About; no multi-wallet carousel; single currentAccount model.
- Perf/quality: full-scan JS filtering, missing indexes, business logic in screens, dead/duplicate services, broken lint toolchain, `temp-device-id`.

## 2. Target architecture (end state)

- **Identity:** Firebase UID canonical for authenticated identity; local user row linked by `firebaseUid`/canonical id; guest/local mode supported; clean identity switch/logout cache clearing.
- **Local data:** SQLite/Drizzle = source of truth. Zustand = UI/session/preferences cache only (no business truth). React Query = server-state/cache keyed by owner+account.
- **Sync:** one `SyncEngine` + one provider + persistent `sync_outbox` + per-entity cursors + tombstones + deterministic conflict policy + real status.
- **Domain model:** accounts owned by user; all entities account-scoped; categories hybrid (system/user/account) with stable keys.
- **Finance:** money movements ledger; savings = internal transfer; balances/budgets derived from reliable transactions/aggregations; idempotent mutations.
- **UI:** 4 tabs (Home, Transactions, Budgets, Goals) + elevated central `+`; Settings in header; About inside Settings; wallet carousel; full redesign across all screens.
- **i18n:** FR/EN/AR/HA/ZRM parity, localized errors/notifications/exports, real RTL.
- **Release:** secure env/config, release signing, permissions minimal, Android/iOS build readiness.

## 3. Phase plan (A→N)

### Phase A — Stabilisation & tooling (foundation)
**Goal:** reproducible verification.
- Confirm package manager/lockfile, Expo/React Native/TS/Drizzle/SQLite/Firebase versions.
- Fix broken scripts (lint/format reference missing deps) or align deps; add `typecheck` script; add test runner (Vitest/Jest compatible with RN/Expo) minimal but real.
- Fix `tsconfig.json` suspicious include (`toast-config.tss`).
- Baseline commands/results recorded in `TEST-RESULTS.md`.
- Add CI-friendly scripts: `typecheck`, `lint`, `test`, `test:watch` (as applicable), `db:generate` check.
**Exit:** typecheck/lint/test commands run reliably (or failures documented with fix plan). No blind dependency upgrades.

### Phase B — Identity, auth, profile (P0)
**Goal:** one coherent identity model.
- Introduce canonical identity mapping (Firebase UID <-> local user) with migration preserving data.
- Unify auth path: email, Google, biometric, restore, logout, delete account all through one auth facade/service.
- Fix Google sign-in to create/link local session/profile/outbox ownership.
- Fix bootstrap guard (`src/app/index.tsx`) to use initialized auth + onboarding state, not stale persisted user only.
- Make profile edits: local SQLite write -> UI update -> outbox -> remote sync; field ownership defined.
- Clear user/account/query caches on logout/identity switch.
- Keep guest/local mode functional offline.
**Exit:** login/register/google/logout/restart/profile edit coherent; no identity split.

### Phase C — Single sync engine & offline-first (P0)
**Goal:** one reliable sync engine.
- Design `sync_outbox`, `sync_state/cursors`, tombstone fields; migrations preserving data.
- Implement `SyncEngine` (push/pull/retry/backoff/idempotent ACK/ordered apply).
- Mount one provider; remove/wire dead paths; make `syncEnabled` real.
- Replace destructive restore with merge import/restore flow.
- Add real sync status model/UI.
- Cover entities: users/accounts/categories/transactions/budgets/savingGoals/attachments/settings.
- Attachment strategy: local file + Cloudinary upload state machine.
**Exit:** offline create/edit/delete/restart/reconnect/idempotent/dedup-safe tests pass.

### Phase D — Multi-accounts & data isolation (P0/P1)
**Goal:** independent wallets.
- Persist selected account id; hydrate safely; account CRUD.
- Scope all repo/service/query operations by ownerId + accountId.
- Fix React Query keys/invalidation per account.
- Account switcher/carousel data model.
- Secure deletion with confirmation and scoped cleanup.
**Exit:** two+ accounts isolated; no cross-account leakage.

### Phase E — Categories hybrid model (P1)
**Goal:** system/user/account categories.
- Migration: category scope/key/owner/account/user fields; stable system keys.
- Idempotent system-category seeding.
- CRUD + scope change rules + duplicate validation.
- Safe delete/reassign/disable for referenced categories.
- Localized labels by key (no persisted translated default names).
**Exit:** categories consistent in forms/filters/budgets/stats/exports/sync.

### Phase F — Financial model & savings (P0/P1)
**Goal:** reliable accounting.
- Fix paginated-stat bug: SQL aggregates/full-scope calculations.
- Define money representation/rounding strategy.
- Savings as internal transfer ledger (contribution/withdraw/cancel/idempotency/atomic).
- Distinguish available balance vs total wealth.
- Budget calculations by account/period/currency; atomic updates/recalc.
- Persist/attach transaction attachments correctly.
**Exit:** financial invariants and tests pass.

### Phase G — Notifications single scheduler (P1)
**Goal:** reliable, idempotent reminders.
- One scheduler service; stable persisted IDs; boot reconciliation.
- Daily reminder default 08:00, user time, disable=none, reschedule on change.
- Idempotent budget/goal alerts; no global cancelAll side effects.
- Permission handling; localized content.
**Exit:** no duplicates after restart/reschedule/re-render.

### Phase H — Export & data portability (P1)
**Goal:** real user-controlled exports.
- Unified export service + request model (scope/entities/period/fields/locale/theme/destination).
- PDF/XLSX/CSV/JSON.
- Preview before generation.
- Real destination/save (SAF/document picker/share) + zip for multi-file.
- Accurate data, encoding, separators, dates/amounts.
**Exit:** all 4 formats verified on device/emulator.

### Phase I — Full i18n (P1)
**Goal:** 5 languages complete + RTL.
- Key parity across fr/en/ar/ha/zrm; remove empty/missing/extra drift.
- Localize Firebase errors, notifications, exports, hardcoded UI strings.
- RTL real layout support; language persistence/apply/restart flow.
- Automated locale parity test.
**Exit:** parity test passes; visual check in 5 languages.

### Phase J — Complete UI/UX redesign (P1/P2)
**Goal:** modern coherent app, all screens.
- Design system (tokens/components/states/themes).
- Navigation: 4 tabs + elevated central `+`; Settings in header; About in Settings.
- Home wallet carousel + account-scoped dashboard/stats.
- Redesign all screens listed in mission (onboarding/auth/tabs/details/forms/settings/utilities/modals).
- Fix Liquid Glass white screen; safe theme switching.
**Exit:** all screens consistent, light/dark readable, no dead-end nav.

### Phase K — Performance & quality (P1/P2)
**Goal:** fast, maintainable.
- Indexes, SQL aggregates, remove N+1, pagination real.
- Query keys/invalidation cleanup.
- Memoization/virtualization where measured needed.
- Remove dead services after migration.
- Logging cleanup.
**Exit:** no critical calc on partial page; realistic dataset smooth.

### Phase L — Native/mobile behaviors (P1)
**Goal:** correct Android/iOS behavior.
- Android back/double-back exit behavior, keyboard/safe areas, notification deep links, permissions, background/resume/network.
- iOS-specific checks.
**Exit:** device-verified behaviors.

### Phase M — Security & store readiness (P0/P1 external)
**Goal:** publish-ready technical posture.
- Env/config cleanup; remove dangerous fallbacks; document credential rotation needs.
- Firestore/Storage rules prepared (no prod deploy without auth).
- Android release signing/AAB, permissions minimization, manifest alignment.
- iOS EAS/prebuild config, URL scheme/privacy/permissions.
- Privacy policy/data deletion/export/data safety notes.
**Exit:** releasable builds/configs or precisely documented external blockers.

### Phase N — Final integral validation (mandatory)
**Goal:** evidence-based completion.
- Full test matrix executed; failures fixed and re-run.
- Migration/data preservation verified.
- Builds executed where possible.
- Final report with honest statuses.

## 4. Cross-cutting implementation rules

- Prefer small reversible commits/PR-sized batches internally (even if local): schema -> repo -> service -> hook -> UI -> tests.
- Write/update tests with critical fixes (auth, sync, finance, notifications, export, i18n parity).
- No `any`/`@ts-ignore`/rule disabling without strong justification.
- Remove dead code only after replacement validated.
- Keep feature flags only if needed for safe rollout; prefer deleting old path once new path passes.

## 5. Validation gates (must pass before phase close)

| Gate | Minimum evidence |
|---|---|
| A | typecheck/lint/test commands run; results logged |
| B | auth matrix (email/google/guest/logout/restart/profile edit offline) |
| C | sync matrix (offline/reconnect/restart/dup/conflict/delete/multi-device simulation) |
| D | account isolation tests + manual 2-account flow |
| E | category CRUD/scope/reference/export/i18n tests |
| F | finance invariant tests (contrib/withdraw/cancel/double-submit/balance/budget) |
| G | reminder schedule/restart/reschedule/no-dup tests |
| H | PDF/XLSX/CSV/JSON file verification + destination/share |
| I | locale parity test + RTL/manual language checks |
| J | all screens navigable, light/dark, no white screen |
| K | perf check on realistic dataset |
| L | Android back/permissions/notifications device checks |
| M | release build/signing/config checklist |
| N | final report with VERIFIED / EXTERNAL VALIDATION / NOT DONE |

## 6. External actions requiring explicit owner authorization

- Firebase production rules deploy / production data access / credential revocation-rotation.
- App store submission/publishing.
- Any destructive cleanup of remote data.
- Creating/using real release signing credentials (owner must provide/confirm).

## 7. Immediate next actions

1. Read `task.md` and `docs/implementation-ajiyata/EXECUTION-STATE.md`.
2. Start Phase A: inspect package manager/lockfile, scripts, TS/lint/test toolchain, run baseline checks.
3. Record results in `docs/implementation-ajijata/TEST-RESULTS.md` and update `EXECUTION-STATE.md`.
4. Fix Phase A blockers, then proceed to Phase B without waiting. (Note: keep docs path consistent: `docs/implementation-ajiyata/`.)
