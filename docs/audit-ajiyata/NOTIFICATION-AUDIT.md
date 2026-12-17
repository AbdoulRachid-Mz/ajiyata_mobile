# NOTIFICATION AUDIT — Ajiyata

## Périmètre inspecté
- `src/contexts/notification-context.tsx`
- `src/contexts/permission-context.tsx`
- `src/hooks/use-daily-reminders.ts`
- `src/hooks/use-budget-notifications.ts`
- `src/services/notification-scheduler.service.ts`
- `src/configs/notifications/index.ts`
- `src/configs/notifications/handler.ts`
- `src/configs/notifications/notifications.native.ts`
- `src/configs/notifications/notifications.mock.ts`
- `src/configs/notifications-1.ts`
- usages: `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `src/app/(tabs)/settings.tsx`

## Architecture actuelle (confirmée)

| Composant | Rôle actuel | Preuve |
|---|---|---|
| `NotificationProvider` (`contexts/notification-context.tsx`) | Initialise service natif (non Expo Go), expose send/schedule/cancel, écoute `notification-navigation` | l.52-121 |
| `configs/notifications/index.ts` | Sélection mock/native selon Expo Go | l.1-56 |
| `notifications.native.ts` | Permissions, token Expo push, canaux/catégories, listeners, navigation sur tap | l.1-320+ |
| `handler.ts` | Handler foreground + catégories Android + canaux | l.1-157 |
| `use-daily-reminders.ts` | Planifie rappel quotidien répété selon store | l.1-78 |
| `notification-scheduler.service.ts` | API alternative (budget/savings reminder, budget alert, goal achieved) | l.1-133 |
| `use-budget-notifications.ts` | Hooks budget/savings (envoi/schedule sur effet) | l.1-81 |
| `PermissionProvider` | Demande permissions notifications+camera+media au démarrage | `contexts/permission-context.tsx` |

## Findings

| ID | Fichier/fonction | Comportement actuel | Problème | Conséquences | Priorité | Correction recommandée | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|
| NOTIF-001 | `hooks/use-daily-reminders.ts:15-77`, `app/(tabs)/_layout.tsx:132` | Hook appelé dans layout tabs; annule ancien ID ref puis schedule notification répétée | Planification liée au cycle de vie du composant tabs; ID seulement en `useRef` (perdu au redémarrage) | Risque de doublons/manques après redémarrage, remount, multi-montage | P1 | Service unique de scheduling avec IDs déterministes persistés (AsyncStorage/SQLite), réconciliation au boot | store settings, boot app | test reboot/device: 1 seule notif/jour |
| NOTIF-002 | `services/notification-scheduler.service.ts:21-50` | `scheduleBudgetReminder()` annule **toutes** les notifications puis planifie rappel budget 20:00 | Effet de bord global destructif | Peut supprimer rappel quotidien utilisateur | P0/P1 | Ne jamais `cancelAll` pour un rappel ciblé; annuler par ID/tag | notification service | test: activer daily + budget reminder |
| NOTIF-003 | `notification-scheduler.service.ts` + `use-budget-notifications.ts` | Deux APIs de rappel budget/épargne coexistent; hooks non branchés (aucun usage trouvé hors définitions) | Architecture fragmentée, code mort/ambigu | Comportement imprévisible lors de futurs branchements | P2 | Garder un seul scheduler/service; supprimer ou intégrer clairement | product decision | tests unitaires scheduler |
| NOTIF-004 | `use-budget-notifications.ts:14-50,52-80` | `useEffect` envoie notifications dès qu'un budget dépasse 80%/100% ou planifie rappel épargne pour chaque goal active | Aucune déduplication persistante, pas de cooldown, pas de clé "déjà notifié" | Spam notifications à chaque recalcul/render | P0 | Moteur d'alertes idempotent (clé budget+seuil+période), persistance état envoyé | budgets/goals repos | test rendu répété => 1 alerte |
| NOTIF-005 | `use-budget-notifications.ts:65-77` | Rappel épargne planifié `repeats:true` à 20:00 pour chaque goal active | Multiplication par nombre d'objectifs; aucune annulation des anciens | N notifications quotidiennes | P0 | Un seul rappel épargne global configurable ou IDs par goal persistés + cleanup | scheduler | test 3 goals => 1 ou 3 contrôlés selon spec |
| NOTIF-006 | `handler.ts:29-155` | Titres/actions/canaux en français codé en dur | Non internationalisé | UX incohérente en en/ar/ha/zrm | P2 | Externaliser labels via i18n au moment config (ou clés stockées + traduction affichage) | i18n | test changement langue |
| NOTIF-007 | `notifications.native.ts` (navigation handler) | Utilise `global.dispatchEvent` CustomEvent + fallback `router.push` | Compatibilité RN/Expo incertaine; double navigation possible | Tap notification peut ne rien faire ou naviguer deux fois | P1 | Canal unique de deep-link (router ou event) testé sur device | expo-router | tests device tap notif foreground/background/killed |
| NOTIF-008 | `configs/notifications-1.ts` | Fichier legacy parallèle | Surface morte/confusion | Maintenance risquée | P3 | Supprimer après migration validée | none | build/lint |
| NOTIF-009 | `settings.tsx:972-1066` | Toggle permission + test notification locale; utilise `scheduleNotification` via hook pour daily? (daily hook dépend store) | Bon point: contrôle utilisateur; mais pas de feedback sur état permission OS réel | utilisateur peut croire actif alors OS refusé | P2 | Afficher statut permission OS + lien paramètres | permission context | test permission denied |
| NOTIF-010 | Permissions/config native | Android manifest ne déclare pas explicitement `POST_NOTIFICATIONS`/`SCHEDULE_EXACT_ALARM`/`RECEIVE_BOOT_COMPLETED`; app.json plugins notif absents | Dépendance au comportement Expo prebuild/plugin par défaut | Rappels potentiellement non fiables Android 13+ / reboot | P1 | Auditer config expo-notifications plugin + permissions Android/iOS; valider build | native build | test Android 13/14 reboot |

## Réponse aux objectifs demandés
- **Une seule notification quotidienne de rappel**: Non garanti. Pas d'ID stable persisté ni réconciliation globale.
- **Heure choisie par utilisateur / défaut 08:00**: partiellement oui (`app-store` default 08:00, settings TimePicker). Mais scheduling fragile.
- **Aucune notification si désactivé**: daily hook respecte `reminderEnabled`; autres hooks/scheduler non cohérents.
- **Aucune duplication après redémarrage**: non prouvé/non garanti.
- **Annulation contrôlée anciennes notifications**: insuffisante (ref mémoire seulement; scheduler budget annule tout).
- **Compat Android/iOS**: non validable statiquement (pas iOS natif dans repo, pas tests device).

## Architecture cible (recommandée)
1. `NotificationPolicyService` unique (domain) + `ExpoNotificationGateway` (infra).
2. IDs déterministes: `daily-reminder`, `budget-threshold:<budgetId>:<period>:<threshold>`, `goal:<goalId>:<event>`.
3. Persister registre des notifications planifiées/envoyées (SQLite table ou AsyncStorage versionnée).
4. Réconcilier au boot/app foreground: calculer état désiré -> diff -> schedule/cancel.
5. Respect strict `enabled`, `time`, timezone locale, DST.
6. Zéro `cancelAllNotifications()` sauf reset explicite utilisateur.
