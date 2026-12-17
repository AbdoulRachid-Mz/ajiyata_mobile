# ARCHITECTURE MAP — Ajiyata

## Stack / Entry points
- Expo Router entry: `package.json` (`main: expo-router/entry`).
- Root layout/providers: `src/app/_layout.tsx` (GestureHandler -> SafeArea -> QueryClient -> Theme -> AuthProvider -> SyncProvider(from contexts/sync-context) -> PermissionProvider -> NotificationProvider -> AppLock -> MigrationLoader -> Stack; Toast outside tree end).
- Bootstrap route: `src/app/index.tsx` (redirect based on persisted `currentUser` + `hasCompletedOnboarding` AsyncStorage).
- DB migration gate: `src/components/MigrationLoader.tsx` uses `useDatabaseMigrations()` from `src/db/index.ts`.

## Folder responsibility map
- `src/app/`: route screens (tabs + auth + onboarding + CRUD screens + export). Contains business logic directly in some screens.
- `src/components/`: UI/shared/finance/dashboard/animation components.
- `src/contexts/`: auth, theme, permission, notification, sync (manual backup/restore context).
- `src/providers/`: network provider, alternate sync provider (auto-sync) not mounted by root layout.
- `src/hooks/`: app lock/biometric/language/sync wrappers/notification hooks.
- `src/features/*`: repositories/hooks/types/services per domain (accounts/users/transactions/categories/budgets/saving-goals/attachments/auth/sync type).
- `src/services/`: auth services, firebase sync services (2), notification scheduler, OCR, cloudinary, exchange-rate, intelligence services.
- `src/db/`: Drizzle schema + expo-sqlite connection/migrations hook.
- `src/stores/`: Zustand persisted app store + settings store.
- `src/lib/`: export, finance calculations, currency formatter, storage wrapper, validation, countries.
- `src/configs/`: firebase config, i18n config, notifications config, query client, toast config.
- `src/locales/`: fr/en/ar/ha/zrm translation JSON.
- `android/`: native Android project (present). `ios/`: absent.

## Runtime data flow (actual)
- **UI state**: Zustand (`useAppStore` persisted AsyncStorage key `ajiya-app-storage`; `useSettingsStore` key `ajiya-settings-storage`).
- **Server state/cache**: TanStack Query (`src/configs/query-client.ts`) used by feature hooks.
- **Local source of truth (intended/actual mix)**: SQLite via Drizzle (`src/db/index.ts`, `src/db/schema.ts`). Many screens read through React Query hooks -> repositories -> SQLite.
- **Remote auth**: Firebase Auth (`src/configs/firebase/config.ts`, `src/services/auth/AuthService.ts`, `src/utils/firebase-auth-utils.ts`).
- **Remote data**: Firestore via two sync services (`src/services/sync/SyncService.ts` manual backup/restore; `src/services/firebase/sync.service.ts` auto-ish entity sync). No single outbox.
- **Files/media**: Cloudinary upload service (`src/services/cloudinary/upload.service.ts`), attachments stored locally in DB.

## Dependency / ownership hotspots
- **Sync duplication**: `contexts/sync-context.tsx` (used by settings) vs `providers/sync-provider.tsx` + `hooks/use-sync.ts` + `services/firebase/sync.service.ts` (not mounted).
- **Auth duplication**: `AuthService` used by context; `AuthManager` + `services/firebase/auth.service.ts` + `features/auth/hooks/use-session.ts` exist but not wired in root flow.
- **Profile duplication**: Firebase Auth user, Firestore users doc, SQLite `users`, Zustand `currentUser`.
- **Settings duplication**: Zustand app-store/settings-store vs SQLite `settings` table (unused).

## Route/screen map
- Tabs (`src/app/(tabs)/_layout.tsx`): dashboard, transactions, budgets, goals, settings, about (custom tab bar).
- Auth: login/register/forgot-password.
- Onboarding: onboarding + onboarding-config.
- Domain CRUD/detail: transaction create/edit/details, budget create/edit, saving goal create/edit.
- Utilities: export, calculator, currency-converter, receipt-scanner, image-viewer, privacy, terms.

## External integrations
- Firebase Auth/Firestore/Database/Messaging init: `src/configs/firebase/config.ts` (Messaging web only).
- Google Sign-In: `@react-native-google-signin/google-signin` + Firebase credential.
- Notifications: expo-notifications native/mock config.
- File/export/share/print: expo-print, expo-sharing, expo-file-system, xlsx.
- OCR: tesseract.js + mlkit provider.

## Architectural constraints observed
- Offline-first intent present (SQLite + syncStatus fields) but no transactional outbox and no unified sync coordinator.
- Multi-account schema exists, but UX/state mostly single-current-account.
- No backend rules in repo (Firestore/Storage) -> security model incomplete.
