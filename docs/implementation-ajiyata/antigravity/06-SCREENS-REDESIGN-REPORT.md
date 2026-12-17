# 06 — SCREENS & NAVIGATION REDESIGN REPORT (Phases 6-7)

## 1. Navigation (`src/app/(tabs)/_layout.tsx`, `src/app/`)
- Navigation principale à 4 onglets (`dashboard`, `transactions`, `budgets`, `goals`) + bouton central surélevé `+` (`/transaction-create`).
- `settings` et `about` sont routables (`href: null`) et accessibles depuis l'en-tête du dashboard et les paramètres.
- Nouvelles routes intégrées : `/transfer-create` et `/transfers` accessibles depuis `QuickActions` et `accounts`.

## 2. Écrans & Flux Revus
- **Dashboard (`DashboardHeader.tsx`, `QuickActions.tsx`) :** Stack de Wallet Cards stable (`resolveWalletUiState`), raccourci Transfert ajouté dans `QuickActions`.
- **Transferts (`transfer-create.tsx`, `transfers.tsx`) :** Parcours complet de création (source, destination, montant, taux auto/cache/manuel, frais source/destination, récapitulatif, confirmation, succès) et historique avec annulation compensatoire.
- **Comptes (`accounts.tsx`) :** Création, édition, verrouillage de devise si transactions existantes, désactivation, suppression scopée, affichage disponible/épargne/patrimoine, lien direct vers les transferts.
- **Design System (`src/components/ui/`) :** `ScreenHeader`, `SectionHeader`, `EmptyState`, `LoadingState`, `ErrorState`, `StatCard`, `SearchField` prêts pour l'harmonisation continue de tous les écrans secondaires.
