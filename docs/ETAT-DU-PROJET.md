# Ajiya Ta — État du projet

**Date :** 26 décembre 2026 · **Version :** 2.1.0 · **Branche :** `main` (modifications non commitées)

## En bref

L'application est fonctionnelle et ses calculs sont justes sur les parcours testés. L'audit a révélé des défauts sérieux que les écrans ne laissaient pas voir : listes limitées à 20 lignes, suppression de compte sans effet, sauvegardes cloud invisibles. Ils sont corrigés.

Reste à faire avant une publication : **un essai sur un vrai téléphone Android** et les actions listées en fin de document.

## Défauts graves corrigés

| Défaut | Effet pour l'utilisateur | Correction |
| --- | --- | --- |
| Lectures limitées à 20 lignes | Listes, totaux et exports incomplets | Pagination explicite (`src/lib/pagination.ts`) |
| « Supprimer mon compte » ne faisait que déconnecter | Compte et données conservés malgré un message de succès | Suppression réelle des données cloud, du profil puis du compte |
| Liste des sauvegardes cloud refusée par les règles Firestore | Toujours vide, sans erreur | Requête limitée au propriétaire |
| File de synchronisation sans propriétaire | Risque de mélange entre utilisateurs du même appareil | Migration `0011_outbox_owner` |
| Appui sur un onglet (Expo Router 58) | Plantage | Barre d'onglets adaptée |
| « Redémarrer » après le passage à l'arabe | Aucun effet | Redémarrage réel |

## État par domaine

| Domaine | État | Détail |
| --- | --- | --- |
| Synchronisation | Refondue, testée en unitaire | Envoi groupé, reprise après erreur, propriétaire par opération, indicateur d'état |
| Scanner de reçus | Refondu, caméra non testée | Lecture par lignes, vérification avant enregistrement, QR code |
| Notifications | Refondues, non testées sur téléphone | Conseils variés selon la situation, heures calmes, plafonds, ouverture du bon écran |
| Widgets Android | 4 widgets, compilés, rendu non testé | Résumé, budget, **objectif d'épargne** et **actions rapides** (nouveaux) |
| Design | Unifié | Puces, sélecteurs, en-têtes, champs de date et fenêtres de formulaire communs |
| Liquid glass | Refait | Pas de vrai flou sur Android : surface translucide |
| Statistiques | Refaites | Graphique lisible, couleurs adaptées au daltonisme, une devise à la fois |
| Budgets | Corrigés | Périodes calendaires, pas de doublon, dépassement réel, renouvellement en un geste |
| Accessibilité | Améliorée, TalkBack non testé | Rôles, libellés, zones tactiles, éléments masqués ignorés |
| Langues | 5 langues | Dates et montants localisés, arabe de droite à gauche vérifié |

## Vérifications

- Types : 0 erreur. ESLint : 0 erreur, 61 avertissements. Prettier : conforme.
- Tests : 364/364 avec Bun et avec Node.
- Bundles Android et web : générés ; aucune clé privée du `.env` recherchée ne s'y trouve.
- Dans le navigateur : comptes, transactions (création, modification, suppression), transferts (création, annulation), budgets, objectifs, catégories, statistiques et réglages, en clair et en sombre. Les soldes ont été contrôlés à chaque étape.

**Non vérifié :** caméra, notifications, widgets, sélecteur de date et effet de verre sur un téléphone ; synchronisation et suppression de compte avec un vrai compte cloud ; iOS.

## Limites connues

1. Les points de restauration locaux ne fonctionnent pas dans la version web.
2. Les budgets ne se renouvellent pas seuls : l'action de duplication crée la période suivante.
3. Le son de notification choisi peut rester sans effet sur Android.
4. Un lien direct vers un écran protégé n'est pas bloqué quand personne n'est connecté.
5. `app.json` contient encore un identifiant Google iOS fictif (`REPLACE_WITH_IOS_REVERSED_CLIENT_ID`).

## À faire par le propriétaire

1. Déployer les index : `firebase deploy --only firestore:indexes`.
2. Ajouter au `.env` : `EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME` et `EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET` (preset non signé), nécessaires à l'envoi des pièces jointes.
3. Reconstruire l'application Android (widgets natifs), puis l'essayer sur un téléphone.
4. Retirer du `.env` de l'application les clés serveur (`FIREBASE_PRIVATE_KEY`, `FIREBASE_MESSAGING_PRIVATE_KEY`, `CLOUDINARY_API_SECRET`) : elles n'ont leur place que sur un serveur.
5. Faire relire le haoussa et le zarma par un locuteur ; les nouveaux textes zarma sont encore en français.
6. Pour héberger la version web : en-têtes `Cross-Origin-Opener-Policy: same-origin` et `Cross-Origin-Embedder-Policy: credentialless`.
