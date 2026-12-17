# UX, NAVIGATION AND SCREENS AUDIT — Ajiyata

## Périmètre
- Routes: `src/app/index.tsx`, `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, tous écrans `src/app/**`
- Composants navigation/layout: `src/components/tab-bar.tsx`, `src/components/ui/header.tsx`, `src/components/ui/screen-wrapper.tsx`, `src/components/shared/ScreenHeader.tsx`
- Référence: patterns Expo Router / ergonomie mobile (audit statique)

## 1) Carte d'écrans réelle

| Groupe | Écrans |
|---|---|
| Bootstrap/Auth/Onboarding | `index`, `onboarding`, `onboarding-config`, `auth/login`, `auth/register`, `auth/forgot-password` |
| Tabs | `dashboard`, `transactions`, `budgets`, `goals`, `settings`, `about` (`src/app/(tabs)/_layout.tsx`) |
| Détails/CRUD | `transaction-create/edit/details/[id]`, `budget-create/edit`, `saving-goal-create/edit` |
| Utilitaires | `export`, `calculator`, `currency-converter`, `receipt-scanner`, `image-viewer/[uri]`, `privacy`, `terms`, `profile`, `modal` |

## 2) Écarts vs cible UX demandée

| Cible demandée | État actuel | Preuve |
|---|---|---|
| 4 onglets: Accueil, Transactions, Stats, Budgets | 6 onglets déclarés: dashboard, transactions, budgets, goals, settings, about | `src/app/(tabs)/_layout.tsx` (Tabs.Screen dashboard/transactions/budgets/goals/settings/about) |
| Bouton central d'ajout | Présent (bouton custom central ouvre modal add transaction/budget/goal) | `_layout.tsx` custom tabBar + `AddActionSheet` |
| Paramètres dans icône header | Settings est un onglet; header param icon absent côté dashboard | `dashboard.tsx` header sans action settings; settings dans tabs |
| About dans Paramètres | About est un onglet dédié | `_layout.tsx` + `app/(tabs)/about.tsx` |
| Dashboard avec carousel wallets | Dashboard rend `Personal/Family/BusinessDashboard` selon type de compte courant, pas carrousel multi-comptes | `app/(tabs)/dashboard.tsx:8-19` |
| Stats dédié | Onglet Stats absent; analytics/graphes intégrés au dashboard | structure tabs |

## 3) Findings

| ID | Sévérité | Statut preuve | Fichier/symbole | Comportement actuel | Problème | Conséquences | Correction recommandée | Dépendances | Tests nécessaires |
|---|---|---|---|---|---|---|---|---|---|
| UX-001 | P1 | Static-confirmed | `src/app/(tabs)/_layout.tsx` | 6 tabs dont Settings/About | Écart majeur avec cible UX | Navigation surchargée, repères faibles | Réduire à 4 tabs + action centrale + settings via header | routing + deep links | test navigation/end-to-end |
| UX-002 | P1 | Static-confirmed | `src/app/(tabs)/dashboard.tsx` | Vue dashboard dépend d'un seul `currentAccount.type` | Pas de vue portefeuille/carrousel multi-comptes | impossible gérer plusieurs comptes | Header wallet carousel + carte solde du compte sélectionné | modèle multi-comptes | UI tests switch compte |
| UX-003 | P1 | Static-confirmed | `src/app/index.tsx`, `src/hooks/use-auth-route.ts` | Routeur index basé sur store; hook auth route inutilisé/incohérent (`/dashboard`) | Plusieurs stratégies de navigation | redirections cassées/stales | Un seul route guard | auth refactor | tests restart/login/logout |
| UX-004 | P2 | Static-confirmed | `src/app/(tabs)/_layout.tsx` `useDailyReminders()` | Hook de scheduling dans layout tabs | Couplage navigation/effet de fond | ré-exécution selon lifecycle tabs | déplacer dans provider/app bootstrap dédié | notifications | test remount tabs |
| UX-005 | P2 | Static-confirmed | écrans create/edit (transactions/budgets/goals) | Formulaires longs, logique métier + UI mélangées | Complexité maintenance et validation inégale | bugs formulaire/états | extraire form schemas/hooks/use-cases | refactor features | tests formulaires |
| UX-006 | P2 | Static-confirmed | `transaction-details.tsx` | Charge transaction par ID seul; actions suppression sans scope compte explicite | UX expose état potentiellement hors contexte | fuite/confusion compte | charger par accountId+id, gérer not-found scoped | repos | test deep link ID étranger |
| UX-007 | P2 | Static-confirmed | `onboarding.tsx` / `onboarding-config.tsx` | Mélange `router.push` onboarding-config et init locale; textes/valeurs par défaut à vérifier | Flux d'entrée long avec logique de données | abandon/erreurs setup | découper onboarding UI / initialisation données | auth/account | test first-run |
| UX-008 | P3 | Static-confirmed | `src/app/modal.tsx`, `profile.tsx` (présence) | Écrans utilitaires génériques présents | Risque d'écrans orphelins/non alignés | dette UX | confirmer usage ou retirer du flux | product | audit routes mortes |

## 4) Recommandation de structure cible
- Tabs: `index`(Accueil), `transactions`, `stats`, `budgets`; bouton central `+`.
- Header Accueil: avatar/profil + titre + icône paramètres.
- Settings: hub (profil, sécurité, sync, notifications, export, langue/devise, about, légal, danger zone).
- About: sous-écran de Settings.
- Dashboard: carrousel comptes + résumé du compte actif + stats globales filtrées.
