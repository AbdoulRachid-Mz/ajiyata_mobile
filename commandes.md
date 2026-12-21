# Guide des Commandes - Ajiya Ta (Bun, Expo, Android, Gradle & ADB)

Ce document regroupe toutes les commandes utiles pour développer, vérifier, compiler, signer, installer et déboguer **Ajiya Ta** sous Windows (**CMD** et **PowerShell**).

---

## 1. Installation & Développement (`bun`)

```bash
# Installer les dépendances
bun install

# Installer un package Expo compatible avec le SDK courant
bunx expo install <nom-du-package>

# Démarrer Metro (Dev Client)
bunx expo start --dev-client

# Démarrer Metro en vidant le cache
bunx expo start --clear

# Compiler et lancer le Dev Client sur Android branché en USB
bunx expo run:android
```

---

## 2. Vérifications, Tests & Qualité

```bash
# Vérification TypeScript (0 erreur attendue)
bun run typecheck

# Lancer toute la suite de tests unitaires et d'intégration
bun run test

# Lint + vérification Prettier
bun run lint

# Corriger automatiquement ESLint / formater Prettier
bun run lint:fix
bun run format

# Vérifier la compatibilité des versions Expo
bunx expo install --check

# Diagnostic complet du projet Expo
bunx expo-doctor
```

Commande de test directe (Node test runner, si Bun n'exécute pas le script) :

```bash
node --experimental-strip-types --loader ./scripts/alias-loader.mjs --test "tests/**/*.test.ts"
```

---

## 3. Base de données (Drizzle / SQLite)

```bash
# Générer une nouvelle migration après modification de src/db/schema.ts
bun run db:generate

# Appliquer / pousser / inspecter
bun run db:migrate
bun run db:push
bun run db:studio
```

---

## 4. Génération native Android (`prebuild`)

À exécuter après toute modification de `app.json` ou ajout d'un module natif (`expo-camera`, `expo-notifications`, etc.) :

```bash
# Régénérer / mettre à jour le dossier android/
bunx expo prebuild --platform android

# Régénération complète à zéro (supprime et recrée android/)
bunx expo prebuild --platform android --clean
```

> Attention : `--clean` supprime `android/`. Les modules natifs locaux (`modules/ajiya-widgets`, `plugins/with-cmake-long-paths.js`) doivent rester dans le dépôt et être repris par `prebuild`.

---

## 5. Build Android local (Gradle)

Prérequis : **JDK 17** (`JAVA_HOME` configuré, ex. `C:\Program Files\Eclipse Adoptium\jdk-17.x.x-hotspot\`) et Android SDK installé.

```bash
# Build debug local
bun run apk:debug

# Build release local
bun run apk:release

# Bundle release (AAB) pour le Play Store
bun run aab:release

# Installer sur l'appareil/émulateur connecté
bun run install:debug
bun run install:release

# Nettoyer le projet Android
bun run gradle:clean
```

Les scripts utilisent `scripts/gradle.mjs` (fixe `NODE_ENV=production` et `CMAKE_VERSION=4.1.2` pour les chemins longs Windows). Équivalent manuel :

```powershell
cd android
.\gradlew.bat assembleDebug
.\gradlew.bat assembleRelease
.\gradlew.bat bundleRelease
cd ..
```

Sorties principales :

- APK debug : `android/app/build/outputs/apk/debug/app-debug.apk`
- APK release : `android/app/build/outputs/apk/release/app-release.apk`
- AAB release : `android/app/build/outputs/bundle/release/app-release.aab`

---

## 6. Build et soumission EAS

```bash
# Builds prévisualisation (APK Android / iOS interne)
bun run aes:build:android
bun run aes:build:ios
bun run aes:build:web

# Builds production
bun run aes:build:release
bun run aes:build:ios:release
bun run aes:build:web:release

# Connexion / diagnostic EAS
bunx eas login
bunx eas whoami
bunx eas build:list
```

Soumission (à faire uniquement avec les comptes et secrets de production) :

```bash
bunx eas submit -p android
bunx eas submit -p ios
```

---

## 7. ADB, appareil et débogage

```bash
# Lister les appareils connectés
adb devices

# Installer un APK
adb install -r android/app/build/outputs/apk/debug/app-debug.apk

# Désinstaller / vider les données de l'application
adb uninstall ajiyata.com
adb shell pm clear ajiyata.com

# Journaux en temps réel (filtrer par tag)
adb logcat -c
adb logcat *:E ReactNativeJS:V

# Redémarrer l'application
adb shell am force-stop ajiyata.com
adb shell monkey -p ajiyata.com -c android.intent.category.LAUNCHER 1

# Lister les paquets / vérifier la version installée
adb shell pm list packages | findstr ajiyata
adb shell dumpsys package ajiyata.com | findstr versionName
```

---

## 8. Firebase, Firestore et Cloud Functions

Configuration locale : `firebase.json`, `firestore.rules`, `functions/src/index.ts`.

```bash
# Démarrer les émulateurs Auth + Firestore
bunx firebase emulators:start --only auth,firestore

# Vérifier les règles Firestore localement (script du dépôt)
node scripts/firestore-emulator-test.mjs

# Déployer uniquement les règles Firestore (compte propriétaire)
bunx firebase deploy --only firestore:rules

# Déployer les Cloud Functions (nécessite le plan Blaze et les dépendances functions/)
bunx firebase deploy --only functions

# État du projet Firebase
bunx firebase projects:list
```

> Ne jamais déployer de règles, Functions ou données sans autorisation explicite du propriétaire. Ne jamais commiter `.env`, `google-services.json` ou un fichier de service.

---

## 9. Git et release

```bash
# État du dépôt et branche courante
git status --short
git branch --show-current

# Vérifier les remotes et les tags
git remote -v
git tag --list

# Commit et push
git add -A
git commit -m "message"
git push origin main

# Créer et pousser un tag annoté
git tag -a v2.1.0 -m "Ajiya Ta v2.1.0"
git push origin v2.1.0

# Vérifier les tags distants
git ls-remote --tags origin
```

---

## 10. Dépannage Windows / Android

```powershell
# Vérifier Java
java -version
echo $env:JAVA_HOME

# Arrêter les démons Gradle bloqués
cd android
.\gradlew.bat --stop
cd ..

# Nettoyer Metro / Expo
bun run clean

# Vérifier les chemins longs CMake/Ninja
# Le plugin plugins/with-cmake-long-paths.js force CMake 4.1.2 (Ninja 1.12.1).
# Vérifier que CMAKE_VERSION=4.1.2 est bien utilisé par scripts/gradle.mjs.
```

Si une commande Gradle échoue avec `Filename longer than 260 characters`, vérifier que le plugin CMake est présent dans `app.json` et que le build passe par `scripts/gradle.mjs`.
