# AJIYATA — MASTER EXECUTION PLAN

See root plan: `../../implementation-plan.md`
Tracker: `../../task.md`

## Current phase
- Phase A — Stabilisation & tooling (starting)

## Phase order
A. Stabilisation & tooling
B. Identity/auth/profile
C. Single sync engine & offline-first
D. Multi-accounts & isolation
E. Categories hybrid model
F. Financial model & savings
G. Notifications
H. Export & portability
I. i18n + RTL
J. Full UI/UX redesign
K. Performance & quality
L. Native/mobile behaviors
M. Security & store readiness
N. Final integral validation

## Non-negotiables
- No destructive git/data actions.
- No production Firebase/data/rules/credential changes without explicit owner authorization.
- One sync engine only; SQLite local source of truth; outbox in same transaction.
- No synced-before-ACK; no fuzzy dedupe; no destructive restore.
- Migrations preserve data.
- Done = implemented + verified.
