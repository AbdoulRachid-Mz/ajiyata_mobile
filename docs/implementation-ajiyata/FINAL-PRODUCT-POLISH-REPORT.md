# AJIYATA — Final Product Polish Report

Date: 2026-12-15
Basis: code verified in repo (not report claims). No device test claimed unless executed.

## Statuses legend
- **TERMINÉ ET VÉRIFIÉ** = implemented + automated tests / typecheck executed here.
- **IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL** = code complete, needs manual device pass.
- **NON TERMINÉ** = partial.

## Done and verified
- **Navigation (Phase 2)** — TERMINÉ ET VÉRIFIÉ (code + tsc): explicit whitelist `VISIBLE_TABS` in `src/app/(tabs)/_layout.tsx`; exactly dashboard/transactions/budgets/goals + central `+`; settings/about routes kept routable, never rendered in bar.
- **OCR parser (Phase 8 core)** — TERMINÉ ET VÉRIFIÉ: `ocr-dictionaries.ts` + pure `receipt-parser.ts`; TOTAL phrases win over TVA/subtotal/change/paid; FR/EN amount formats; per-field confidences. `tests/ocr/receipt-parse.test.ts` PASS.
- **Statistics math (Phase 5 core)** — TERMINÉ ET VÉRIFIÉ: `src/features/stats/stats.ts`; currencies never mixed; transfers excluded from income/expense; previous-period windows. `tests/stats/stats.test.ts` PASS.
- **Currency math (Phase 9 core)** — TERMINÉ ET VÉRIFIÉ: pure `calcCrossRate` returns null when impossible. `tests/currency/exchange-rate.test.ts` PASS.
- **i18n parity** — TERMINÉ ET VÉRIFIÉ: new keys (accounts/stats/wallet/converter/tabs.stats) added to fr/en/ar/ha/zrm; locale-parity test PASS (included in 144).
- **Validation** — TERMINÉ ET VÉRIFIÉ: `tsc --noEmit` PASS; `node --test tests/**/*.test.ts` 144/144 PASS; eslint 0 errors; prettier applied to changed files.

## Implemented, not device-tested
- **Accounts screen** (`src/app/accounts.tsx`, `AccountCard.tsx`): list/active/create/edit/deactivate/scoped-delete (last-account guard), initial balance immutable after creation, currency locked when transactions exist, per-type visual identity, available/locked/wealth. → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL
- **Wallet Cards stack** (DashboardHeader): vertical stack, swipe up/down (Reanimated+GestureHandler) switches account via existing `useSwitchAccount` (selectedAccountId persisted by store), depth/scale/opacity animation, per-type accents. → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL (swipe feel/perf on low-end Android to confirm)
- **Stats screen** (`src/app/stats.tsx`): filters (account/all/custom period/type), per-currency summaries, line evolution, donut breakdown, activity bars, top categories, recent list -> details. Fed by flat loads, never paginated page. → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL (gifted-charts rendering on device)
- **Tx forms (Phase 6)**: shared visual type selector, native localized date picker (create had none), currency-aware amount label, double-submit guard, edit attachments persisted. Details: localized category/date. → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL
- **Settings entries (Phase 7, partial regroup)**: embedded accounts CRUD removed; Accounts/Statistics entries added; About remains reachable from Settings. → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL
- **Converter offline UX (Phase 9 UI)**: `getRatesWithStatus`; unavailable/stale warnings localized x5 + retry; never shows source amount as converted result. → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL
- **Onboarding (Phase 10)**: fictitious phone removed, real deviceId, multi-account slide + hint, first account selected (existing `setCurrentAccount`). → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL
- **Scanner UI wiring**: uses new parser fields (merchant/category/currency/confidences available via service); screen flow unchanged (user confirms before save — no auto-save of uncertain extraction). → IMPLÉMENTÉ MAIS NON TESTÉ SUR APPAREIL

## Removed (grep-verified zero importers before deletion)
- `src/providers/network-provider.tsx` (replaced by NetInfo hook; never mounted)
- `src/components/charts/IncomeExpenseChart.tsx`, `CategoryBreakdownChart.tsx` (superseded by stats screen)
- Dead settings account switch/delete handlers + unused imports; `temp-device-id` fallbacks.

## Non terminé / limites restantes
- Phase 11 full-screen redesign: only dashboard header/wallet, tx forms/details, accounts, stats, settings entries polished this pass. Auth/budgets/goals/transactions lists/onboarding visuals still largely pre-existing styling.
- Settings full regroup (Profile/Preferences/Application/Data/Info/Account cards): entries added, but existing sections (sync/profile/preferences/export/delete) not restructured into the target IA.
- Wallet: only front card is pannable; behind cards are visual. No haptics on switch.
- Stats: category filter UI not exposed (type + period + account only; breakdown/top categories still computed). Savings-linked transactions are classified by stored type (no ledger join), transfers shown separately.
- OCR: dictionary-based, not ML; real-receipt accuracy needs device corpus testing.
- Phase N device matrix + Phase M owner actions (secret rotation, rules deploy, signing, store) unchanged — still pending/external.

## Manual checks to run on device
1. Tabs show exactly 4 + central +; settings via gear on Bonjour row; about via Settings; accounts/stats reachable, no settings/about tab reappears (incl. after restart/deep link).
2. Accounts: create personal/family/business, edit name/type, currency lock with transactions, deactivate, delete with confirm, last-account guard, active reselection.
3. Wallet swipe up/down changes dashboard/budgets/transactions/stats consistently; fast successive swipes; RTL swipe.
4. Stats: each preset + custom, all-accounts vs single, income/expense filter, compare vs previous, transfers excluded, empty period state.
5. Tx create/edit: type selector, amount+currency, date picker, category picker, attachments add/remove in edit, save/recalc balances+budgets, double-tap submit.
6. Scanner: FR + EN receipts (totals with TVA/change/subtotal), correct amount/currency/category suggestion, manual correction before save.
7. Converter: online fresh, offline with cache (stale warning + date), offline without cache (unavailable + retry, no fake result), API-down path.
8. Onboarding fresh install: slides incl. multi-account, no prefilled phone, first account selected + wallet visible; restart keeps state.
9. 5 languages + Arabic RTL visual pass; dark/light theme on new screens.
