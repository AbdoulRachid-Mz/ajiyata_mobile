# I18N AUDIT — Ajiyata

## Périmètre
- Config: `src/configs/i18n.ts`, `src/hooks/use-language.ts`, `src/stores/settings.store.ts`
- UI langue: `src/components/shared/LanguageSelector.tsx`, `src/app/(tabs)/settings.tsx`, `src/app/onboarding-config.tsx`
- Locales: `src/locales/{fr,en,ar,ha,zrm}/translation.json`, `src/locales/fr/errors.json`
- Usage: `rg "t('" src/app src/components src/features src/hooks`

## 1) État de couverture

| Locale | Clés leaf | Manquantes vs fr | Extras vs fr | Vide | Note |
|---|---:|---:|---:|---:|---|
| fr | 642 | - | - | 0 | baseline |
| en | 642 | 0 | 0 | 0 | 35 valeurs identiques à fr (à valider métier) |
| ha | 642 | 0 | 0 | 0 | 4 identiques à fr |
| zrm | 642 | 0 | 0 | 0 | 4 identiques à fr |
| ar | 638 | 9 | 5 | 1 | manque clés transactions/terms; 1 vide |

### Clés manquantes en `ar`
- `terms.service_nature_desc`
- `transactions.client_supplier_placeholder`
- `transactions.create_success`
- `transactions.created_at`
- `transactions.edit_success`
- `transactions.not_found_description`
- `transactions.note_placeholder`
- `transactions.paid_by_placeholder`
- `transactions.title_placeholder`

### Clé vide
- `ar.export.items_plural_suffix` = "" (`src/locales/ar/translation.json:729`) utilisée par `src/app/export.tsx`.

### Clés utilisées dans le code mais absentes de la baseline complète
- `common.total` (`src/app/(tabs)/transactions.tsx:411`)
- `finance.categories` (`src/components/finance/TransactionFilters.tsx:324`, `src/features/categories/components/category-picker.tsx:256`)
- `goals.edit_success/title_label/title_placeholder/target_label` (saving-goal screens; existent seulement en ar)
- `terms.service_desc` (`src/app/terms.tsx:106`; existe seulement en ar)

## 2) Findings

| ID | Sévérité | Statut preuve | Fichier/symbole | Comportement actuel | Problème | Conséquences | Correction recommandée | Dépendances | Tests nécessaires |
|---|---|---|---|---|---|---|---|---|---|
| I18N-001 | P1 | Static-confirmed | `src/configs/i18n.ts:91-98`, `src/stores/settings.store.ts:16-44`, `src/hooks/use-language.ts:28-65` | RTL appliqué au boot selon langue device; changement langue ne force pas RTL fiable; reload appelle `Updates.reloadAsync()` sans import/fallback | RTL/arabe peut ne pas s'appliquer ou rester bloqué | UI cassée pour arabe / switch langue non fiable | Centraliser `applyLanguage(lang)` (i18n.changeLanguage + forceRTL + persist + restart strategy) | expo-updates/build | test RTL cold start + switch |
| I18N-002 | P1 | Static-confirmed | locales AR + `export.tsx`, `saving-goal-*.tsx`, `terms.tsx` | clés manquantes/extras, clé vide, clés code absentes baseline | incohérence de contrat i18n | texte manquant/clé affichée en arabe | aligner toutes locales sur schéma FR; CI de parité clés | locales | test parité + runtime screens |
| I18N-003 | P1 | Static-confirmed | `src/utils/getFirebaseErrorMessage.ts`, `src/locales/fr/errors.json` | erreurs Firebase FR-only, hors i18n resources | erreurs auth/sync non traduites | UX incohérente non-FR | migrer `errors` dans ressources i18n par langue ou namespace errors | auth UX | tests erreurs auth par langue |
| I18N-004 | P2 | Static-confirmed | `hooks/use-daily-reminders.ts`, `hooks/use-budget-notifications.ts`, `services/notification-scheduler.service.ts`, `services/*intelligence.service.ts` | titres/messages notifications hardcodés FR | notifications non localisées | rappel/alarmes incompréhensibles en autres langues | externaliser vers i18n keys | notification refactor | tests locales notifications |
| I18N-005 | P2 | Static-confirmed | `lib/export/export-service.ts`, `app/export.tsx` | labels/succès/erreurs export hardcodés FR | export non localisé | incohérence UX | clés i18n export | export refactor | tests export locales |
| I18N-006 | P2 | Static-confirmed | `components/shared/LanguageSelector.tsx` | texte fallback FR embarqué dans appels `t()` | maintenance confuse | dérive traductions | supprimer fallbacks FR inline, s'appuyer sur locales | none | lint i18n |
| I18N-007 | P2 | Static-confirmed | `src/app/onboarding.tsx` / `onboarding-config.tsx` et composants divers | mélange de `t()` et textes fixes (à réduire) | hardcoded résiduel | écrans partiellement traduits | audit `no-literal-string` ciblé UI | lint | test manuel 5 langues |
| I18N-008 | P3 | Needs-test | layout/styles | RTL logique partiellement gérée; composants avec row/flex-start non audit exhaustif visuellement | risques d'alignement icônes/back/swipe | UI dégradée en arabe | audit RTL visuel + logical styles | UI pass | screenshots RTL |

## 3) Recommandations
- Ajouter test CI: parité clés + clés utilisées existent + aucune valeur vide critique.
- Introduire namespace `errors` localisé.
- Définir politique pour catégories par défaut: stocker clé, traduire au rendu.
- Vérifier arabe sur device réel (police, chiffres, alignement, pickers, toasts).
