# AUTH, PROFILE, SETTINGS AUDIT — Ajiyata

## Périmètre
- Auth: `src/contexts/auth-context.tsx`, `src/services/auth/AuthService.ts`, `src/services/auth/auth-manager.ts`, `src/services/auth/local-auth.service.ts`, `src/services/auth/session.service.ts`, `src/services/firebase/auth.service.ts`, `src/utils/firebase-auth-utils.ts`, `src/app/auth/*`, `src/app/index.tsx`, `src/hooks/use-auth-route.ts`
- Profil/settings: `src/app/(tabs)/settings.tsx`, `src/stores/app-store.ts`, `src/stores/settings.store.ts`, `src/features/users/*`, `src/features/accounts/*`, `src/db/schema.ts` (users/accounts/settings/auth_sessions)

## 1) Flux réel (statique)

| Zone | Comportement actuel (preuve) | Statut |
|---|---|---|
| Bootstrap | `src/app/index.tsx` route selon `useAppStore.currentUser` + `AsyncStorage.hasCompletedOnboarding`; n'utilise pas `useAuth()`/session Firebase (l.11-31). | Static-confirmed |
| Provider auth | `AuthProvider` utilise `services/auth/AuthService` singleton; init mappe user Firebase ou pseudo-user local `{uid:'local', isAnonymous:true}` ( `src/contexts/auth-context.tsx:71-107`). | Static-confirmed |
| Session locale | `AuthService` stocke session SQLite `auth_sessions` + sessionId SecureStore; restaure par SecureStore puis dernière session locale (`src/services/auth/AuthService.ts:346-507`). | Static-confirmed |
| Email login/register | Firebase Auth email/password puis migration session locale -> session Firebase (`AuthService.ts:589-671`). | Static-confirmed |
| Google login | `AuthContext.loginWithGoogle()` appelle directement `firebaseSignInWithGoogle()` (GoogleSignin + credential Firebase), met seulement l'état React; ne passe pas par `AuthService`, ne crée pas session locale/SecureStore, ne persiste pas profil Firestore via AuthService (`auth-context.tsx:166-204`, `utils/firebase-auth-utils.ts:100-138`). | Static-confirmed |
| Biometric | `loginWithBiometric()` fait juste une prompt locale puis réutilise user courant; enable/disable modifie `auth_sessions.biometricEnabled` (`auth-context.tsx:206-249`, `AuthService.ts:801-873`). | Static-confirmed |
| Onboarding compte | `onboarding-config.tsx` appelle `initializeAccount()` qui crée user local UUID + account + catégories par défaut, puis stocke dans Zustand (`features/accounts/services.ts:365-468`, `onboarding-config.tsx:61-83`). Pas de liaison Firebase UID. | Static-confirmed |

## 2) Source de vérité (par champ)

| Champ | Source de vérité actuelle | Écrit par | Lu par | Risque |
|---|---|---|---|---|
| Identité Firebase (uid/email/displayName/photo) | Firebase Auth + état mémoire `AuthService.currentUser` | AuthService/Firebase SDK | AuthProvider, settings | P1 |
| Profil Firestore `users/{uid}` | Firestore | `AuthService.saveUserToFirestore/updateUserProfile/deleteAccount` | pas de lecture runtime claire | P1 |
| Profil local app (`currentUser`) | Zustand persisté `ajiya-app-storage` | onboarding/login/settings | index route, écrans, hooks | P0 |
| User métier local | SQLite `users` | initializeAccount, updateUser repo | settings hook/useUser | P1 |
| Compte courant | Zustand `currentAccount` + SQLite `accounts` | onboarding, account hooks | tabs/dashboard/CRUD | P1 |
| Session auth locale | SQLite `auth_sessions` + SecureStore sessionId | AuthService | AuthService init/biometric | P1 |
| Lock/timeout/reminder | Zustand `app-store` | settings/app lock | AppLock, reminders | P2 |
| Langue | Zustand `settings-store` + i18n runtime | LanguageSelector/settings store | UI/i18n | P2 |
| `settings` table (`theme/language/currency/biometricEnabled/syncEnabled`) | SQLite schema seulement | personne (aucun wiring trouvé) | personne | P2 |

## 3) Findings

| ID | Sévérité | Statut preuve | Fichier/symbole | Comportement actuel | Problème | Conséquences | Correction recommandée | Dépendances | Tests nécessaires |
|---|---|---|---|---|---|---|---|---|---|
| AUTH-001 | P0 | Static-confirmed | `src/app/index.tsx` routing | Décide dashboard/onboarding via Zustand `currentUser` persisté uniquement | Auth réelle (Firebase/session) ignorée; stale state route vers dashboard | Utilisateur non authentifié peut voir app; état incohérent après logout/delete | Guard basé sur état auth initialisé + onboarding + session valide | refonte auth | test cold start/logout/delete account |
| AUTH-002 | P0 | Static-confirmed | `src/contexts/auth-context.tsx:166-204` `loginWithGoogle` | Google sign-in écrit seulement `setUser(...)` | Bypass AuthService/session locale/Firestore profile save | Session absente, restart incohérent, sync impossible | Passer par service auth unique qui crée session locale + lie UID + persiste profil | AuthService | test Google login puis restart/offline |
| AUTH-003 | P0 | Static-confirmed | `src/features/accounts/services.ts:373-403`, `src/app/(tabs)/settings.tsx:162-200`, `src/app/auth/login.tsx:69-71` | Onboarding crée UUID local; login stocke user Firebase dans store; settings update `currentUser?.id || user?.uid` | Identités locale/Firebase divergentes | Updates profil/sync ciblent mauvais ID; données orphelines | Canonicaliser `users.id = firebaseUid` ou FK `firebaseUid` + migration liaison | schéma DB + sync | test login après onboarding, update profil |
| AUTH-004 | P1 | Static-confirmed | `AuthService.logout/deleteAccount` (`:673-695,768-799`) + `settings.tsx:357-360` | Logout/déconnexion supprime session auth mais pas `currentUser/currentAccount` ni données domaine | Stale local state; index route redirige dashboard | UI trompeuse, fuite données locale entre sessions | Politique explicite: clear store + caches + option garder données locales | stores/react-query | test logout puis relaunch |
| AUTH-005 | P1 | Static-confirmed | `src/services/auth/auth-manager.ts`, `src/services/firebase/auth.service.ts`, `src/hooks/use-auth-route.ts`, `src/features/auth/hooks/use-session.ts` | Implémentations auth parallèles non branchées au root | Double logique/session store | Dérive maintenance, bugs de wiring | Supprimer/merge vers un seul chemin | refactor | tests unitaires auth service |
| AUTH-006 | P1 | Static-confirmed | `src/app/(tabs)/settings.tsx:162-205` | Sauvegarde profil: update SQLite `users` (name/phone/country/currency) puis update Firebase profile (displayName/phoneNumber) | Champs country/currency non propagés Firebase/Firestore; pas de mapping compte | Profil incohérent cross-device | Définir contrat profil (SQLite/Firestore/Auth) et mapper tous champs | sync/users schema | test edit profil offline/online |
| AUTH-007 | P1 | Static-confirmed | `src/app/(tabs)/settings.tsx:208-233`, `src/features/accounts/repositories.ts:63-71` | Changement type de compte met à jour `accounts` sans `syncStatus` ni scope user | Mutation non marquée pour sync; ambiguïté compte vs user | Perte de propagation cloud | Ajouter `syncStatus/updatedAt/version` + outbox; scoper par user/account | repos/sync | test update type puis sync |
| AUTH-008 | P2 | Static-confirmed | `src/db/schema.ts:653-668`, `types/index.ts` | Table `settings` et `syncEnabled` existent sans usage runtime | Modèle mort | Fausse confiance, dette | soit câbler, soit retirer du plan actif | migration | test migration/usage |
| AUTH-009 | P2 | Static-confirmed | `src/configs/firebase/config.ts:10-18` | Fallback clés Firebase hardcodées | Secrets/config en dur dans source | fuite config, confusion env | retirer fallbacks sensibles; env obligatoires | CI/EAS env | build sans env => fail fast |
| AUTH-010 | P2 | Needs-test | `AuthService` biometric methods | Biometric = flag local/session, pas preuve cryptographique | UX sécurité peut être surinterprétée | clarifier "déverrouillage local" vs auth compte | app-lock UX | tests device biométrie |

## 4) Recommandation cible
- Un seul `AuthFacade` (Firebase identity + session locale) utilisé par UI.
- Identité canonique = Firebase UID; onboarding local doit être lié/migré.
- `index.tsx` guard sur `authInitialized + onboardingCompleted + localProfileReady`.
- Édition profil = transaction locale + invalidation cache + enqueue sync + push remote.
- `settings` DB: choisir rôle réel (local-only) ou supprimer du scope.
