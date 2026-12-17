# AJIYATA — Final UI Polish Report

Date: 2026-12-15
Basis: previous mission (`FINAL-PRODUCT-POLISH-REPORT.md`) + code verified in this pass. No device test claimed unless executed.

## 1. Wallet Cards disappearance — exact cause & fix

**Verified contributing causes (in code):**
1. **Nested full-screen skeleton**: the three dashboards rendered `<ScreenSkeleton type="dashboard"/>` = a full `SafeAreaView flex:1` + its **own ScrollView**, inserted *inside* the dashboard ScrollView flow while loading. Its mount/unmount at load-end abruptly recomputed the layout around the absolutely-positioned wallet stack.
2. **Transient empty data rendered as nothing**: `WalletStack` returned `null` whenever `accounts` was momentarily `[]` (query pending/refetch/key switch/enabled flip during store hydration). There was no loading/data/empty distinction, and no data retention between refetches.
3. **Gesture churn**: a new `Gesture.Pan()` was created on every render (front card + an empty pan per behind card), re-registering GestureDetectors on each re-render — including the load-end re-render.

**Fix:**
- Data/animation separation: stabilized accounts snapshot (`useRef`) + `keepPreviousData` on `useAccounts`; pure `resolveWalletUiState` (`src/features/accounts/wallet-state.ts`) with explicit **loading (compact placeholder) / data / empty (create CTA)** states. Loaded wallets can never be replaced by a transient empty result.
- ONE memoized pan gesture on the stack container; no per-card detectors; stable keys = account ids; pure index/visibility helpers (`walletVisibleRels`, `walletSwipeTarget`) unit-tested incl. rapid/edge swipes and single-account case.
- Dashboards: nested full-screen skeleton replaced by a compact in-flow placeholder (same in Personal/Business/Family).
- Status: **TERMINÉ ET VÉRIFIÉ** (logic + tests); swipe feel/animations **IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL**.

## 2. Settings rebuilt (`src/app/(tabs)/settings.tsx` — actual route; no `src/app/settings.tsx` exists)

New order (verified by markers in file): **A Profil** (avatar initials, name, email/phone, name+phone edit, country, save) → **B Comptes financiers** (entry to dedicated screen + accounts count, current account type) → **C Affichage** (dark mode, language, preferred currency) → **D Application** (reminders+time, sync status/toggle/backup/restore, biometric/app-lock/lock-timeout) → **E Données et outils** (export, catégories, statistiques) → **F Informations** (à propos, version `Constants.expoConfig.version`, conditions, confidentialité) → **G Compte utilisateur** (delete-data drawer, logout).

- **Removed**: « Tester les notifications » button + its inline handler (notification service/reminders untouched; grep-verified absent from screen).
- Uniformity: shared `SectionTitle`/`SettingRow` (one card per section — not per row), consistent `padding md`, row `minHeight comfortable`, `paddingVertical sm`, hairline separators, `switchTrack` token colors, chevrons RTL-aware (`forwardIconName`), destructive actions grouped in G.
- Status: **IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL** (structure verified by tsc/eslint + section-order grep).

## 3. Categories screen (`src/app/categories.tsx` + `CategoryForm.tsx`)

- Header, total count, account selector (when >1 account), type Dépense/Revenu, scope filters (Toutes/Système/Partagées/Compte), add button; system rows protected (no edit/delete, badge), inactive visible + reactivate, localized labels via stableKey.
- Create/edit form: name, type, icon grid, color swatches, scope (partagée ↔ compte) with explanatory hints, account picker for account scope. Scope changes go through existing `changeScope` (account↔user only; system immutable enforced by repo).
- Deletion: reference counts checked first; if used → reassign-to-fallback picker (same-type actives) or disable (history preserved); hard delete only when unreferenced — all via existing `categoryRepository.remove` plan. No transaction/budget is ever deleted.
- Additive repo method `getAllIncludingInactive` (management load; pickers keep active-only). All mutations use existing hooks → existing query invalidation (`["categories", accountId]` prefix) refreshes pickers/stats/exports immediately.
- Entry from Settings section E. New i18n namespace `categories_manage` ×5 locales (parity test green).
- Status: **IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL** (rules reuse existing unit-tested scope logic: `tests/features/category-scope.test.ts` still green in full suite).

## 4. Amount hero (`AmountHero.tsx`, shared create+edit)

- Very large centered amount (44px/800), type-colored (income green / expense red / transfer amber from Ajiya financial tokens — **not** Games Trafics violet/gold, which belongs to that web product; Ajiya tokens kept per design-system rule), currency as distinct pill, tinted 2px-bordered container, formatted preview line, inline error.
- Typing safety: pure `sanitizeAmountInput`/`parseAmountInput` (`src/lib/finance/amount-input.ts`, tested) — comma→dot, single separator, junk dropped, **no thousands reformatting while typing** (cursor/value stable); decimal-pad keyboard.
- Status: logic **TERMINÉ ET VÉRIFIÉ**; visual rendering **IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL**.

## 5. Files changed (this pass)
- `src/components/screens/dashboard/DashboardHeader.tsx` (rewrite: snapshot/states/single gesture), `Personal/Business/FamilyDashboard.tsx` (compact skeleton), `src/features/accounts/hooks.ts` (keepPreviousData), `src/features/accounts/wallet-state.ts` (new).
- `src/app/(tabs)/settings.tsx` (render rebuilt A–G, test button removed, SectionTitle/SettingRow).
- `src/app/categories.tsx` (new), `src/features/categories/components/CategoryForm.tsx` (new), `src/features/categories/repositories.ts` (+getAllIncludingInactive).
- `src/features/transactions/components/AmountHero.tsx` (new), `src/lib/finance/amount-input.ts` (new), `src/app/transaction-create.tsx`, `src/app/transaction-edit.tsx` (AmountHero wiring).
- Locales ×5 (`settings.sections…`, `categories_manage.*`), tests `tests/wallet/wallet-state.test.ts`, `tests/finance/amount-input.test.ts`.
- No migrations. No data changes.

## 6. Tests executed
- `tsc --noEmit` PASS.
- Full suite: **156/156 PASS** (incl. wallet-state 6, amount-input 6, locale parity, category-scope 17, stats/ocr/currency from previous pass).
- ESLint: 0 errors (full `--quiet` run + targeted runs; remaining warnings pre-existing).
- Prettier applied to all touched files.
- Section-order + test-button-absence verified by grep.

## 7. Remaining problems / manual device checks
- Wallet swipe on device: rapid successive swipes, single account (no hint), empty state CTA, restart persistence, RTL.
- Settings: every switch/picker/drawer still functional after regroup (profile save, country/currency drawers, lock timeout, backup/restore, delete drawer, logout), small-screen scroll, dark mode.
- Categories: create user vs account scope visibility across accounts, edit + scope change with existing transactions, referenced-category reassign/disable panel, system protection, immediate appearance in tx form/budgets/stats/export.
- Amount hero: long amounts, empty/zero, comma decimal on device keyboard, type switch recolors, edit preserves exact stored value, dark theme contrast.
- Known limits: stats category-filter UI still absent (from previous pass); wallet behind-card tap does not select (swipe only); settings currency saved via profile save (unchanged behavior).
