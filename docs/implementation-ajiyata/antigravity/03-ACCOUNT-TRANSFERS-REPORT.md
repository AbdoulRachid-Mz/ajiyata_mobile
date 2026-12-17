# 03 — ACCOUNT TRANSFERS REPORT (Phase 3)

## 1. Modèle de Données & Migration (`drizzle/0008_account_transfers.sql`, `src/db/schema.ts`)
- Table dédiée `transfers` avec :
  - `userId`, `sourceAccountId`, `destinationAccountId`
  - `sourceAmount`, `destinationAmount`, `grossConvertedAmount`
  - `sourceCurrency`, `destinationCurrency`, `exchangeRate` (figé à l'exécution, jamais recalculé rétroactivement)
  - `feeAmount`, `feeCurrency`, `feeMode` (`none` | `source` | `destination`), `totalSourceDebit`, `feeTransactionId`
  - `date`, `note`, `status` (`completed` | `cancelled`), `idempotencyKey` (index unique partiel), `cancelledAt`, `cancellationReason`

## 2. Logique Métier & Intégrité (`src/features/transfers/transfer-math.ts`, `repositories.ts`)
- Validation stricte : comptes différents, même propriétaire, comptes actifs, montant positif, taux explicite obligatoire en multidevise, solde disponible suffisant (`INSUFFICIENT_ACCOUNT_BALANCE`).
- Frais explicites :
  - `source` : `totalSourceDebit = sourceAmount + feeAmount`, transaction de frais `expense` sur le compte source.
  - `destination` : `destinationAmount = grossConvertedAmount - feeAmount`, transaction de frais `expense` sur le compte destinataire.
  - Le principal du transfert n'est **jamais** comptabilisé comme dépense ou revenu ni dans les budgets.
- `recalculateAccountBalance` intègre le net des transferts (`status = 'completed'`).
- Annulation compensatoire (`cancel`) : vérifie le solde du compte destinataire, marque `cancelled`, crée une transaction de remboursement si frais, et recalcule les deux comptes.

## 3. Interface (`src/app/transfer-create.tsx`, `src/app/transfers.tsx`)
- Parcours complet : sélection source/destination, montant, récupération automatique/cache du taux ou saisie manuelle explicite (blocage si indisponible), choix des frais, récapitulatif, confirmation, résultat et historique avec annulation.
