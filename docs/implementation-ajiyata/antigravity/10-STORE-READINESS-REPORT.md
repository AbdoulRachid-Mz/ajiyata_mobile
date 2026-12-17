# 10 — STORE READINESS REPORT (Phase 11)

## Checklist Google Play & App Store

### Déjà Prêt dans le Dépôt
- `app.json` : nom (`Ajiya Ta`), version (`2.0.0`), permissions Android minimales (`USE_BIOMETRIC`, `USE_FINGERPRINT`, `CAMERA`, `POST_NOTIFICATIONS`, `RECORD_AUDIO` bloqué), `ITSAppUsesNonExemptEncryption: false`, descriptions iOS (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`).
- `eas.json` : profil `production` configuré en `app-bundle` (AAB) pour Android et `simulator: false` pour iOS avec `autoIncrement: true`.
- `firestore.rules` : règles scopées par propriétaire (`userId == request.auth.uid`), incluant `saving_goal_entries` et `transfers`, deny-by-default.
- `.env` et `google-services.json` retirés du suivi Git.

### Actions Propriétaire Requises (Bloquantes avant Publication)
1. **Rotation des secrets :** Révoquer/régénérer les clés exposées dans l'historique Git antérieur et restreindre les clés API Firebase.
2. **Fichiers & Secrets EAS :** Fournir `google-services.json` (Android), `GoogleService-Info.plist` (iOS), remplacer `REPLACE_WITH_IOS_REVERSED_CLIENT_ID` dans `app.json`, et configurer les variables EAS (`EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET`, clés Firebase).
3. **Signature Release :** Configurer le keystore Android de production et les certificats/provisioning profiles Apple via EAS.
4. **Déploiement Firebase :** Relire et déployer `firestore.rules` manuellement après validation.
5. **Conformité Stores :** Vérifier les URLs publiques de politique de confidentialité et de suppression de compte.
