# Phase M — Sécurité & Store Readiness (préparé, non déployé)

> Statut : **préparé côté repo**. Aucun déploiement prod / rules / store n'a été effectué. Les éléments marqués `OWNER ACTION` exigent une action explicite du propriétaire.

## 1) Secrets / configuration (CORRIGÉ côté code)
- `.env` et `google-services.json` **retirés du tracking git** (`git rm --cached`) et ajoutés à `.gitignore` (avec `GoogleService-Info.plist`, `*.jks/*.keystore/*.p12/*.key`, credentials service-account). Les fichiers locaux existent encore pour le dev/build local, mais ne sont plus versionnés.
- `.env.example` réécrit : placeholders uniquement, **aucune clé/secret réel** ; section `FIREBASE_MESSAGING_*` marquée SERVER-ONLY (jamais `EXPO_PUBLIC_`).
- `src/configs/firebase/config.ts` : **suppression des fallbacks hardcodés** (clé API / IDs projet). La config est lue depuis `EXPO_PUBLIC_FIREBASE_*` et échoue explicitement si absente (`requireEnv`). Aucune clé en dur dans le bundle.
- `drizzle.config.ts` : `dbCredentials.url` pointe vers le fichier SQLite local (`DB_FILE_NAME`, défaut `ajiya.db`) — plus de pointeur vers un JSON service-account.
- **OWNER ACTION (critique, hors repo)** : les secrets déjà exposés dans l'historique git (`.env` contenait une clé privée service-account Firebase Admin + config, `google-services.json` tracké) doivent être considérés **compromis**. Actions requises par le propriétaire : rotation de la clé service-account Firebase Admin, rotation/révocation des clés exposées selon politique, restriction des clés API Firebase (HTTP referrers / app package+SHA / quotas) dans la console Google/Firebase, puis nettoyage d'historique git (`git filter-repo`/BFG) et force-push coordonné. **Non effectué ici** (destructif / coordonnées projet).

## 2) Firebase / règles (PRÉPARÉ, NON DÉPLOYÉ)
- `firestore.rules` ajouté (owner-scoped) : lecture/écriture limitées à `request.auth.uid == resource/request.resource.data.userId` sur `users/accounts/transactions/categories/budgets/saving_goals/attachments/settings`; tout le reste refusé par défaut. **Aligné sur le contrat de l'adapter** (`src/features/sync/firestore.adapter.ts` écrit `userId = ctx.userId` + `id` doc = id entité). 
- `firestore.rules` = source de vérité à réviser puis déployer manuellement. **Non déployé** (aucune action prod sans autorisation).
- Stockage pièces jointes : upload Cloudinary côté client (pas de règles Firebase Storage dans le repo). À confirmer : politique Cloudinary (upload preset restreint/signé, pas de secret côté client).
- **OWNER ACTION** : revoir `firestore.rules`, tester en émulateur, puis `firebase deploy --only firestore:rules` (autorisation explicite requise). Confirmer qu'aucune collection hors liste n'est utilisée en prod.

## 3) Android — release / permissions
- `app.json` android : package `ajiyata.com` conservé (cohérent google-services existant). Permissions réduites au strict nécessaire : `CAMERA`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, `POST_NOTIFICATIONS`. `RECORD_AUDIO` bloqué. (Les lectures média legacy ont été retirées car l'app utilise le photo picker / document picker ; à revalider sur device Android 13+.)
- `eas.json` production : `buildType: "app-bundle"` (AAB) + `autoIncrement` remote; submit track `internal`. Profil preview = APK interne.
- **OWNER ACTION** : fournir/choisir la stratégie de signing (Play App Signing recommandé / keystore EAS), configurer les credentials EAS (`eas credentials`), renseigner les secrets EAS (`EXPO_PUBLIC_FIREBASE_*`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`), placer `google-services.json` (fichier réel, non versionné) dans le CI/EAS secret file, puis lancer le build AAB.
- **OWNER ACTION** : vérifier la cohérence package/SHA-1/SHA-256 dans Firebase console (Google Sign-In Android).

## 4) iOS — readiness
- `app.json` ios : `bundleIdentifier` `ajiyata.com`, `supportsTablet: false`, descriptions d'usage caméra/galerie/ajout photo, `ITSAppUsesNonExemptEncryption: false`.
- Plugin Google Sign-In : `iosUrlScheme` est un **placeholder** (`REPLACE_WITH_IOS_REVERSED_CLIENT_ID`) car aucun `GoogleService-Info.plist` n'est présent dans le repo.
- **OWNER ACTION** : ajouter le vrai `GoogleService-Info.plist` (non versionné / secret EAS file), remplacer `iosUrlScheme` par le `REVERSED_CLIENT_ID` réel, confirmer l'Apple Team/provisioning/profile EAS, et compléter App Privacy / data collection dans App Store Connect.

## 5) Versioning / cohérence
- Version unifiée `2.0.0` (`package.json` + `app.json`). `appVersionSource: remote` + `autoIncrement: true` (EAS) pour les builds prod.
- **OWNER ACTION** : confirmer la version marketing/numéro de build avant soumission.

## 6) Privacy / compte / données (à finaliser avant soumission)
- Données locales : SQLite sur l'appareil; données compte/sync dans Firestore scopées par UID (voir règles). Pièces jointes : Cloudinary (URL distante stockée). Auth : Firebase Auth.
- **OWNER ACTION** : publier une politique de confidentialité (URL) couvrant collecte, stockage local/cloud, photos/reçus, analytics/crash (si ajoutés), suppression; fournir le mécanisme/lien de suppression de compte et de données (Firebase Auth + données Firestore + médias Cloudinary) et le documenter dans la fiche store / dans l'app. Aucune suppression de compte en production ne doit être codée sans valider le flux complet (local + remote + média).
- **OWNER ACTION** : compléter les formulaires Data Safety (Play) / App Privacy (App Store) en cohérence avec les permissions et SDK réels.

## 7) Commandes de vérification (repo)
- `node node_modules/typescript/bin/tsc --noEmit` PASS
- `node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"` PASS (122/122)
- `npm run lint` 0 erreurs

## 8) Non fait (bloqué / nécessite autorisation)
- Aucune rotation de secrets, aucun nettoyage d'historique git, aucun déploiement de rules Firebase, aucun build/signing/store submission, aucune modification de données prod.
