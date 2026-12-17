# FINAL UI POLISH STATE

Date: 2026-12-15

## Diagnostic
- Settings: actual route is `src/app/(tabs)/settings.tsx` (no `src/app/settings.tsx`). Render order: Sync card on top, Profile, AccountType, Accounts/Stats entries, Preferences (theme+language+about+biometric+lock), Reminders (+ test-notification button), Export, DeleteData, Logout. Test button at former line ~1013-1034.
- Wallet disappearance: contributing causes verified in code:
  1. Dashboards render `<ScreenSkeleton type="dashboard"/>` = full-screen SafeAreaView+ScrollView **nested inside the dashboard ScrollView flow** while loading; unmount at load-end recomputes layout abruptly.
  2. WalletStack depended directly on transient query data (`accountsResult?.data || []` → empty array renders null); any refetch/key/enabled transient empties it with no loading/empty distinction.
  3. New `Gesture.Pan()` instances created every render (front pan + empty pan per behind card) churn GestureDetectors on each re-render (loading-end re-render included).
  Fix: stabilized snapshot + explicit loading/data/empty states, single memoized gesture on container, compact skeleton in dashboards, keepPreviousData on useAccounts.
- Categories: repo/hooks complete (create/update/remove w/ reassign-or-disable/changeScope/setActive); `getAllForAccount` filters activeOnly — management screen needs incl.-inactive load (additive repo method). No dedicated screen existed.
- Amount: plain TextInput label in create/edit (previous pass added type selector + date picker; amount not yet hero).

## Progress
- [x] Phase 2 wallet fix + pure state tests (snapshot + 3 états + geste unique + skeleton compact)
- [x] Phase 1 settings reorder A-G + remove test button + uniform rows
- [x] Phase 3 categories screen + i18n + settings entry
- [x] Phase 4 amount hero (create+edit)
- [x] Phase 5 validation (tsc PASS, 156/156 tests, eslint 0 err) + FINAL-UI-POLISH-REPORT.md
