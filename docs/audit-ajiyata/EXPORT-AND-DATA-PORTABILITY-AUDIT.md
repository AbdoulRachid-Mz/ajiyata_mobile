# EXPORT AND DATA PORTABILITY AUDIT — Ajiyata

## Périmètre
- UI: `src/app/export.tsx`
- Services: `src/lib/export/export-service.ts`, `src/lib/export/structured-export.ts`
- Permissions/partage: `src/contexts/permission-context.tsx`, usage `expo-sharing`, `expo-print`, `expo-file-system`

## 1) Matrice capacité (actuelle)

| Capacité demandée | Statut | Preuve |
|---|---|---|
| PDF | Partiel | `export-service.ts:71-180` génère HTML+print+share; transaction-only |
| Excel | Partiel | `export-service.ts:238-333` `.xlsx` transactions; dépendance `xlsx` présente |
| CSV | Non implémenté | aucun export CSV; seulement texte locale (`locales/fr/translation.json` mention CSV) |
| JSON | Oui (2 formes) | `export-service.ts:184-234` JSON transactions; `structured-export.ts` JSON multi-fichiers |
| Sélection champs | Non | colonnes/fields fixes (PDF l.146-155, Excel l.282, JSON l.196-225) |
| Sélection thème | Non | PDF CSS hardcodé vert/blanc/rouge (`export-service.ts:126-163`) |
| Prévisualisation | Non | écran montre seulement compteurs ( `export.tsx:363-427`) |
| Choix destination dossier | Non réel | écrit dans `Paths.document`/temp puis share; structured export sous `ajiyata/` (`structured-export.ts:45-71`) |
| Partage | Partiel | PDF/JSON/Excel partagent; bouton Share UI partage 1er fichier structuré seulement (`export.tsx:132-142,467-474`) |
| Permissions | Partiel/fragile | pas de flow permission stockage export; PDF check `Sharing.isAvailableAsync` seulement |
| Données complètes compte | Partiel | utilise compte courant; budgets/goals/categories/transactions limités selon chemin |

## 2) Findings

| ID | Sévérité | Statut preuve | Fichier/symbole | Comportement actuel | Problème | Conséquences | Correction recommandée | Dépendances | Tests nécessaires |
|---|---|---|---|---|---|---|---|---|---|
| EXP-001 | P1 | Static-confirmed | `src/app/export.tsx:82-118` | Bloque export si `transactions.length===0`; PDF/Excel routent vers `exportData` transactions | Budgets/goals non exportables seuls; PDF/Excel ignorent budgets/goals | perte fonctionnelle/export incomplet | Séparer use-cases export par type; autoriser budgets/goals-only | service export | tests budgets-only/goals-only |
| EXP-002 | P1 | Static-confirmed | `src/app/export.tsx:29-36`, locales | UI propose PDF/Excel/JSON seulement | CSV demandé absent | besoin utilisateur non couvert | ajouter export CSV (transactions/budgets/goals/categories) | format service | test CSV colonnes/encodage |
| EXP-003 | P1 | Static-confirmed | `export-service.ts:71-333`, `structured-export.ts` | champs fixes, pas d'options colonnes/période/thème | pas de personnalisation ni preview | exports peu exploitables | API `ExportRequest{format,scope,fields,period,theme,destination}` + preview | UI refactor | tests options |
| EXP-004 | P1 | Static-confirmed | `export-service.ts:169-179,228-233,326-332`, `structured-export.ts:45-71` | écrit en document/temp/app folder puis partage | "choisir dossier" non respecté | UX trompeuse sur Android/iOS | utiliser Storage Access Framework / document picker destination | expo-file-system/dev-client | tests device Android/iOS |
| EXP-005 | P2 | Static-confirmed | `structured-export.ts:529-547` | `getStorageInfo()` valeurs hardcodées | info capacité fausse | décisions utilisateur erronées | retirer ou implémenter vraie mesure | FS APIs | test |
| EXP-006 | P2 | Static-confirmed | `export-service.ts`/`structured-export.ts`/`export.tsx` | messages FR hardcodés (`Erreur...`, labels, success) | i18n incomplète | UX incohérente multilingue | passer par clés i18n | locales | tests fr/en/ar/ha/zrm |
| EXP-007 | P2 | Static-confirmed | `export-service.ts:15-19,89-91,204-206` | `period` prévu mais UI ne le renseigne jamais | filtre période mort | export trop large/pas contrôlé | UI période + filtre requête | repos queries | test période |
| EXP-008 | P2 | Needs-test | Android manifest/storage permissions | pas de flow runtime export; permissions média anciennes + READ_MEDIA_* | comportement variable Android 13+ | échec sauvegarde/partage | aligner permissions au scénario réel + SAF | config native | tests Android 10/13/14 |
| EXP-009 | P3 | Static-confirmed | `export.tsx:132-142` | partage structured export = premier fichier seulement | partage incomplet | utilisateur croit tout partager | partager zip ou dossier manifest | archiving | test share all |

## 3) Architecture cible recommandée
- `ExportService` unique (domain + adapters PDF/CSV/XLSX/JSON).
- `ExportRequest` typé: compte(s), entités, période, champs, tri, thème, locale, destination.
- Prévisualisation (table/summary) avant génération.
- Génération fichier temp -> sauvegarde destination choisie -> partage optionnel.
- Journalisation erreurs utilisateur localisée; pas de valeurs hardcodées.
