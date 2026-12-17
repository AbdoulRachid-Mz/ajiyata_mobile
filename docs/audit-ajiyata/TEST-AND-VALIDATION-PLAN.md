# TEST AND VALIDATION PLAN — Ajiyata (à exécuter avant implémentation/fixes)

## 0) Préconditions
- Ne pas modifier les données réelles utilisateur.
- Utiliser dataset de test seedé (petit + volumineux) sur device/émulateur isolé.
- Capturer logs, captures écran, DB snapshot avant/après.

## 1) Baseline technique (sans mutation code)
- [ ] `npm ci` (ou install contrôlé) sur environnement isolé.
- [ ] Typecheck: ajouter/valider script `tsc --noEmit` (script manquant actuellement).
- [ ] Lint: constater échec actuel (`lint` référence eslint/prettier non installés) — à corriger en PR-0.
- [ ] `npx expo-doctor` (lecture seule).
- [ ] Build debug Android.

## 2) Sync/offline (priorité P0)
- [ ] Créer transaction offline -> vérifier row SQLite `pending` -> reconnecter -> vérifier présence Firestore (doit échouer avec état actuel; documenter).
- [ ] Edit/delete offline puis online: propagation multi-device.
- [ ] Double tap sync/backup: pas de doublons.
- [ ] Restore avec changements locaux pending: vérifier perte/merge (attendu: risque perte).
- [ ] Suppression d'une transaction sur device A -> device B après sync.
- [ ] Conflit même entité modifiée sur 2 devices (horloges différentes).
- [ ] Redémarrage app pendant sync.
- [ ] Vérifier `syncEnabled` (attendu sans effet).

## 3) Finance/DB
- [ ] Dataset > 20 transactions: dashboard/budgets/stats correspondent à la DB complète.
- [ ] Création/édition/suppression transaction: solde, stats, budgets impactés.
- [ ] Budget journalier/hebdo/mensuel bornes dates.
- [ ] Épargne: contribution/retrait n'impacte pas indûment dépenses/budgets (attendu bug actuel) puis valider modèle cible.
- [ ] Pièces jointes: ajout lors création transaction, affichage détail, export, suppression.
- [ ] Multi-compte: données isolées par accountId; aucun item du compte B visible en A.

## 4) Auth/profil/settings
- [ ] Onboarding local -> login Google/email -> redémarrage: identité cohérente.
- [ ] Edition profil (nom/tel/pays/devise): persistance locale + remote + UI.
- [ ] Logout/login: état store nettoyé correctement.
- [ ] Suppression compte/données local/cloud: effets séparés et explicites.
- [ ] Biometric enable/disable + app lock timeout.

## 5) Notifications
- [ ] Activer rappel quotidien 08:00 par défaut; changer heure; désactiver.
- [ ] Redémarrer app/appareil: une seule notification planifiée.
- [ ] Permission refusée Android/iOS: comportement UI.
- [ ] Tap notification ouvre bonne route.
- [ ] Pas de duplication budget/savings.

## 6) Export
- [ ] PDF/Excel/CSV/JSON pour transactions/budgets/goals.
- [ ] Champs sélectionnés + période + thème + preview.
- [ ] Destination choisie par utilisateur + partage.
- [ ] Fichier ouvert sur Android/iOS/Desktop.
- [ ] Données exportées = données filtrées.

## 7) i18n/RTL
- [ ] Parité clés FR/EN/AR/HA/ZRM (script CI).
- [ ] Switch langue runtime + persistence reboot.
- [ ] Arabe RTL: layout, icônes, alignements, formulaires, montants, dates.
- [ ] Erreurs Firebase localisées.

## 8) Natif/store
- [ ] Android AAB release signé (pas debug key).
- [ ] iOS build EAS/TestFlight.
- [ ] Permissions minimales: camera/media/notifications/biometric.
- [ ] Google Sign-In Android/iOS.
- [ ] Privacy policy, suppression compte, data export.

## 9) Evidence à collecter
- Matrice device/OS (Android 10/13/14, iOS si dispo).
- Vidéo/capture pour chaque bug P0.
- Logs sync/notifications/export.
- Avant/après DB row counts par entité.
