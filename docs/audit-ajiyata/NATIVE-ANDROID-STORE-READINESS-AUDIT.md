# NATIVE, ANDROID, STORE READINESS AUDIT — Ajiyata

## Périmètre
- Config: `app.json`, `eas.json`, `package.json`, `android/*`, `google-services.json`, `android/app/google-services.json`
- Permissions/features: notifications, biométrie, fichiers/médias, caméra, Google Sign-In

## 1) Constat plateformes

| Élément | État | Preuve |
|---|---|---|
| Android natif | Présent | dossier `android/`, `AndroidManifest.xml`, `build.gradle` |
| iOS natif | Absent du repo | pas de dossier `ios/` |
| Expo/EAS | Présent | `app.json`, `eas.json`, scripts `eas build` |
| New Arch / edge-to-edge | edge-to-edge activé | `android/gradle.properties` `edgeToEdgeEnabled=true` |

## 2) Findings

| ID | Sévérité | Statut preuve | Fichier/symbole | Comportement actuel | Problème | Conséquences | Correction recommandée | Dépendances | Tests nécessaires |
|---|---|---|---|---|---|---|---|---|---|
| NAT-001 | P0 | Static-confirmed | `android/app/build.gradle:112-120` | release `signingConfig` = `signingConfigs.debug`; shrink/minify false | build release non publiable sainement | rejet Play Store / signature invalide | config release keystore EAS/gradle properties | credentials Play | build AAB release signé |
| NAT-002 | P0 | Static-confirmed | `app.json` Google plugin, `configs/firebase/config.ts`, `google-services.json` | `iosUrlScheme` placeholder `YOUR_CLIENT_ID`; clé API Firebase hardcodée/fallback; google-services présent en repo | config auth/Firebase incomplète/sensible | Google Sign-In iOS cassé; fuite config; risque mauvaise env | secrets/env par environnement; retirer placeholders/fallbacks | EAS secrets | login Google Android/iOS |
| NAT-003 | P1 | Static-confirmed | `android/app/src/main/AndroidManifest.xml` | pas de `POST_NOTIFICATIONS`; stockage legacy (`READ/WRITE_EXTERNAL_STORAGE` maxSdk32) + READ_MEDIA_*; pas de RECEIVER boot si requis | permissions non alignées aux features Android 13+ | notif/export défaillants selon version | aligner manifest + plugins Expo permissions | notification/export design | tests Android 10/13/14 |
| NAT-004 | P1 | Static-confirmed | `app.json` plugins | pas de plugin `expo-notifications` (icon/color/channels) explicite; plugin Google Sign-In présent mais incomplet iOS | comportement natif dépend des défauts prebuild | régressions build/release | déclarer plugins explicitement | expo prebuild | prebuild clean + device tests |
| NAT-005 | P1 | Static-confirmed | `package.json` scripts | `lint` appelle eslint+prettier mais dépendances absentes; TS `~6.0.3` (atypique) | CI/qualité non exécutable | dette non détectée | corriger toolchain scripts/deps | lockfile | `npm run lint`, typecheck |
| NAT-006 | P1 | Needs-test | iOS absent | pas de projet ios, pas de Pod config versionné | readiness iOS inconnue | risque bloquant release Apple | prebuild iOS EAS + vérifier Info.plist/privacy | Apple creds | EAS iOS build/TestFlight |
| NAT-007 | P2 | Static-confirmed | `app.json` Android permissions | `CAMERA` dupliqué style (permission + plugin use case) + permissions stockage larges | surface permission excessive | review store/privacy plus stricte | principe du moindre privilège | export refactor | policy review |
| NAT-008 | P2 | Static-confirmed | Android package/id | package `ajiyata.com` (et app.json ios bundle `ajiyata.com`) | identifiant inhabituel | confusion domaines/provisioning | confirmer ID définitif reverse-DNS | stores consoles | build/store config |
| NAT-009 | P2 | Needs-test | notifications background/reboot | pas de RECEIVER/handling explicite boot | rappel peut disparaître après reboot | rappels non fiables | valider stratégie expo-notifications/re-schedule on boot | notification service | test reboot device |
| NAT-010 | P3 | Static-confirmed | `eas.json` | production android `buildType: apk` | APK utile interne mais AAB recommandé Play | distribution sous-optimale | conserver APK preview, AAB production Play | EAS profile | Play submission dry run |

## 3) Checklist release (à exécuter avant toute soumission)
- Générer keystore release / config EAS credentials.
- Fournir vrais Google services files + iOS URL scheme.
- Définir politique permissions (notifications, photos, camera, files).
- Prebuild clean Android+iOS, build release, smoke tests offline/online.
- Vérifier privacy policy, data safety, account deletion, export user data.
