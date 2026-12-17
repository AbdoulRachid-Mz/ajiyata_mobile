## Google auth button
correction de l'auth signIn button qui affiche cette erreur apres la selection du compte google: `
 ERROR  Erreur Google Auth: [Error: DEVELOPER_ERROR: Follow troubleshooting instructions at https://react-native-google-signin.github.io/docs/troubleshooting] Error: DEVELOPER_ERROR: Follow troubleshooting instructions at https://react-native-google-signin.github.io/docs/troubleshooting`

 ## correction afficher message erreur auth avec toast: 
 ici on doit formatter, traduire et afficher les messages d'erreurs auth dans toast et dans les descriptions des input.
  `ERROR  Login error: [FirebaseError: Firebase: Error (auth/invalid-credential).]

Call Stack
  apply (<native>)
  createErrorInternal (node_modules\@firebase\auth\dist\rn\index-DSVEw5ju.js:412:47)
  apply (<native>)
  _fail (node_modules\@firebase\auth\dist\rn\index-DSVEw5ju.js:377:30)
  _performFetchWithErrorHandling (node_modules\@firebase\auth\dist\rn\index-DSVEw5ju.js:874:22)
  next (<native>)
  anonymous (address at (InternalBytecode.js:1:8765)
  step (address at (InternalBytecode.js:1:6505)
  anonymous (address at (InternalBytecode.js:1:7664)
  tryCallOne (address at (InternalBytecode.js:1:1274)
  anonymous (address at (InternalBytecode.js:1:4865)
 ERROR  Login error: [FirebaseError: Firebase: Error (auth/invalid-credential).]

Call Stack
  apply (<native>)
  createErrorInternal (node_modules\@firebase\auth\dist\rn\index-DSVEw5ju.js:412:47)
  apply (<native>)
  _fail (node_modules\@firebase\auth\dist\rn\index-DSVEw5ju.js:377:30)
  _performFetchWithErrorHandling (node_modules\@firebase\auth\dist\rn\index-DSVEw5ju.js:874:22)
  next (<native>)
  anonymous (address at (InternalBytecode.js:1:8765)
  step (address at (InternalBytecode.js:1:6505)
  anonymous (address at (InternalBytecode.js:1:7664)
  tryCallOne (address at (InternalBytecode.js:1:1274)
  anonymous (address at (InternalBytecode.js:1:4865)`

## correction de synchronisation
quand l'utilisateur est connecte l'application detruit les donnees stockees en local et tout devient vide comme si c'est une application. on doit corriger ca, car la connection au compte cloud ne doit pas toucher les donnees en local: user infos, transactions, budgets, accounts etc...

## correction des cards wallets [accounts-cards]
chaque compte doit avoir un theme specifique selon son domaines.

## ajout des autres types de comptes
on doit ajouter les autres types de comptes qu'on peut avoir dans tous les domaines

## ajout de button passer auth.
on ajoute un button pour passer les ecrans auth sans auth obligatoire.

## ajout de swipe horizontal dans l'ecran home
on ajoute le swipe en X pour les card accounts. donc on peut swipe en vertical ou en horizontal mais il faut ameliorer la logique. 

## creation des sounds personalises des notifications
ici si possible tu me genere des sounds selon les notifications qui va accompagner une notification. on peut meme ajouter possibilite a l'utilisateur d'en personliser selon son choix et/ou d'en uploader dans 

## corrections des tabs et comptes actifs
il faut corriger l'affichage des comptes actifs dans l'ecran accounts qui devient tout noir et le tab actif dans les ecrans transaction-create et edit [au niveau de type de transaction: revenu, depanse, transfert] qui devient aussi noir.