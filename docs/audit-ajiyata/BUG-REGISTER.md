# BUG REGISTER — Ajiyata (audit statique)

Colonnes: ID | Priorité | Statut preuve | Fichier(s) | Symbole/fonction | Comportement | Problème | Impact | Reco | Dépendances | Tests

## P0
| ID | Statut preuve | Fichier(s) | Symbole | Comportement | Problème | Impact | Reco | Dépendances | Tests |
|---|---|---|---|---|---|---|---|---|---|
| BUG-001 | Static-confirmed | `src/app/_layout.tsx`, `src/contexts/sync-context.tsx`, `src/providers/sync-provider.tsx`, `src/hooks/use-sync.ts` | root providers / `useSync` | Root monte sync manuel; moteur auto non monté | 2 systèmes sync non unifiés | aucune sync auto fiable; dérive code | 1 seul SyncEngine monté | auth identité | create offline->online |
| BUG-002 | Static-confirmed | `src/services/firebase/sync.service.ts:98-103`, `src/services/auth/AuthService.ts` | `syncAll`, session storage | sync auto lit `Storage.getSession()`; AuthService stocke SecureStore | mismatch session/UID | sync auto no-op | unifier session/UID | auth refactor | login puis syncAll |
| BUG-003 | Static-confirmed | `src/services/sync/SyncService.ts:333-345` | `restoreFromCloud` | delete table puis insert cloud | restore destructif non transactionnel | perte données locales non sync | merge/upsert transactionnel + backup préalable | outbox/conflicts | restore avec pending local |
| BUG-004 | Static-confirmed | `src/services/firebase/sync.service.ts:244-262` | push loop/batch commit | marque `synced` avant `batch.commit()` | faux succès sync | perte silencieuse | ack après commit | outbox | simuler échec commit |
| BUG-005 | Static-confirmed | `src/services/firebase/sync.service.ts:199-239`, `src/services/sync/SyncService.ts:113-218` | duplicate checks | dédup par nom/titre+montant/date fenêtre | heuristique non idempotente | doublons ou transactions perdues | idempotency key | schema outbox | mêmes montants répétés |
| BUG-006 | Static-confirmed | repos delete + sync services | `delete`/pull `deletedAt` | suppressions locales hard delete; pas de tombstones propagées | delete sync cassé | résurrection/suppression non propagée | soft-delete tombstones | tous repos | delete offline multi-device |
| BUG-007 | Static-confirmed | `src/app/index.tsx`, `src/contexts/auth-context.tsx:166-204` | bootstrap/loginWithGoogle | route par store; Google bypass session/service | identité/session incohérente | accès stale, sync/profil cassés | guard auth réel + service unique | auth | restart après Google login |
| BUG-008 | Static-confirmed | `features/accounts/services.ts:373-403`, `settings.tsx:162-200` | initializeAccount/update profile | UUID local != Firebase UID | identité fragmentée | mauvais ciblage update/sync | UID canonique/liaison | migration DB | login+edit profil |
| BUG-009 | Static-confirmed | `transactions/repositories.ts:44-167`, dashboards, budgets hooks | paginated result used as full dataset | stats/budgets calculés sur page 20 | KPI faux | décisions financières erronées | agrégats SQL/full dataset | repos/hooks | >20 transactions |
| BUG-010 | Static-confirmed | `transaction-create.tsx:66-109,360-376`, `AttachmentPicker.tsx:129-165` | add attachment/create tx | attachements UI local seulement | non persistance | pièces jointes perdues | persister attachment lié tx atomiquement | attachments repo | create tx + photo |
| BUG-011 | Static-confirmed | `saving-goal-create.tsx`, `saving-goal-edit.tsx`, `goals.tsx:353-388` | goal contribution/withdraw | modifie currentAmount sans mouvement compte/tx | modèle comptable faux | solde/épargne incohérents | ledger/transfert atomique | schema finance | contribution/retrait |
| BUG-012 | Static-confirmed | `android/app/build.gradle:112-120` | signingConfigs release | release signé clé debug | publication impossible/sûre | rejet Play/signature invalide | keystore release | EAS creds | build AAB release |

## P1 (extraits)
| ID | Statut preuve | Fichier(s) | Symbole | Problème | Impact | Reco |
|---|---|---|---|---|---|---|
| BUG-013 | Static-confirmed | repos getById/update/delete par id | account scoping manquant | fuite/modif cross-compte | scope owner+accountId |
| BUG-014 | Static-confirmed | `budget-create.tsx:131-151` | multi-create bypass cache | UI stale/duplication | batch mutation |
| BUG-015 | Static-confirmed | `settings.tsx:208-233` | update account sans syncStatus | modif non propagée | marquer pending/outbox |
| BUG-016 | Static-confirmed | `hooks/use-daily-reminders.ts` | ID rappel en mémoire | doublons après restart | ID stable persisté |
| BUG-017 | Static-confirmed | `hooks/use-budget-notifications.ts` | alertes non idempotentes | spam notif | dédup persistée |
| BUG-018 | Static-confirmed | `export.tsx`/export services | pas CSV/champs/thème/destination | export incomplet | service export unifié |
| BUG-019 | Static-confirmed | locales AR + clés manquantes | i18n cassé | texte manquant/ar | parité clés CI |
| BUG-020 | Static-confirmed | `i18n.ts`/`use-language.ts` | RTL/reload fragile | arabe/switch cassé | applyLanguage centralisé |

## P2/P3 (synthèse)
- P2: hardcoded strings, duplication services morts, `syncEnabled` non câblé, `getStorageInfo` fake, permissions Android non alignées, toolchain lint/typecheck incohérente, index DB absents.
- P3: `notifications-1.ts` mort, `temp-device-id`, logs debug, `tsconfig` include `.tss` suspect.

*La liste complète détaillée est ventilée dans les rapports thématiques.*
