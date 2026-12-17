import { roundMoney, subtractMoney, sumMoney } from "@/lib/finance/money";

export type TransferFeeMode = "none" | "source" | "destination";

export interface TransferAccountLike {
  id: string;
  userId: string;
  currency: string;
  isActive: boolean;
  balance?: number;
}

export interface TransferPreviewInput {
  sourceAmount: number;
  sourceCurrency: string;
  destinationCurrency: string;
  exchangeRate?: number | null;
  feeAmount?: number | null;
  feeMode?: TransferFeeMode;
}

export interface TransferPreview {
  sourceAmount: number;
  sourceCurrency: string;
  destinationCurrency: string;
  isMultiCurrency: boolean;
  exchangeRate: number;
  grossConvertedAmount: number;
  feeAmount: number;
  feeCurrency: string | null;
  feeMode: TransferFeeMode;
  totalSourceDebit: number;
  destinationAmount: number;
}

export function validateTransferAccounts(
  source: TransferAccountLike | null | undefined,
  destination: TransferAccountLike | null | undefined,
  userId: string
): { ok: true } | { ok: false; error: string } {
  if (!source || !destination) return { ok: false, error: "ACCOUNT_NOT_FOUND" };
  if (source.id === destination.id) return { ok: false, error: "TRANSFER_SAME_ACCOUNT" };
  if (source.userId !== userId || destination.userId !== userId) {
    return { ok: false, error: "TRANSFER_ACCOUNT_NOT_OWNED" };
  }
  if (!source.isActive || !destination.isActive) {
    return { ok: false, error: "TRANSFER_ACCOUNT_INACTIVE" };
  }
  return { ok: true };
}

/**
 * Pure deterministic calculation for same-currency and multi-currency transfers.
 * - Same-currency enforces exchangeRate = 1.
 * - Multi-currency requires an explicit positive exchangeRate (never invented).
 * - Source fees add to totalSourceDebit; destination fees reduce destinationAmount.
 */
export function computeTransferPreview(
  input: TransferPreviewInput
): { ok: true; preview: TransferPreview } | { ok: false; error: string } {
  const sourceCurrency = (input.sourceCurrency || "").trim().toUpperCase();
  const destinationCurrency = (input.destinationCurrency || "").trim().toUpperCase();
  if (!sourceCurrency || !destinationCurrency) {
    return { ok: false, error: "INVALID_CURRENCY" };
  }

  const sourceAmount = roundMoney(Number(input.sourceAmount), sourceCurrency);
  if (!Number.isFinite(sourceAmount) || sourceAmount <= 0) {
    return { ok: false, error: "INVALID_AMOUNT" };
  }

  const isMultiCurrency = sourceCurrency !== destinationCurrency;
  const exchangeRate = isMultiCurrency ? Number(input.exchangeRate) : 1;
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    return { ok: false, error: "EXCHANGE_RATE_REQUIRED" };
  }

  const feeMode: TransferFeeMode = input.feeMode ?? "none";
  const rawFee = Number(input.feeAmount ?? 0);
  if (!Number.isFinite(rawFee) || rawFee < 0) {
    return { ok: false, error: "INVALID_FEE" };
  }

  const feeCurrency =
    feeMode === "source" ? sourceCurrency : feeMode === "destination" ? destinationCurrency : null;
  const feeAmount = feeCurrency ? roundMoney(rawFee, feeCurrency) : 0;
  const effectiveFeeMode: TransferFeeMode = feeAmount > 0 ? feeMode : "none";

  const grossConvertedAmount = isMultiCurrency
    ? roundMoney(sourceAmount * exchangeRate, destinationCurrency)
    : roundMoney(sourceAmount, destinationCurrency);

  if (grossConvertedAmount <= 0) {
    return { ok: false, error: "CONVERTED_AMOUNT_TOO_SMALL" };
  }

  const totalSourceDebit =
    effectiveFeeMode === "source"
      ? sumMoney([sourceAmount, feeAmount], sourceCurrency)
      : sourceAmount;

  const destinationAmount =
    effectiveFeeMode === "destination"
      ? subtractMoney(grossConvertedAmount, feeAmount, destinationCurrency)
      : grossConvertedAmount;

  if (destinationAmount <= 0) {
    return { ok: false, error: "FEE_EXCEEDS_DESTINATION_AMOUNT" };
  }

  return {
    ok: true,
    preview: {
      sourceAmount,
      sourceCurrency,
      destinationCurrency,
      isMultiCurrency,
      exchangeRate,
      grossConvertedAmount,
      feeAmount,
      feeCurrency: effectiveFeeMode === "none" ? null : feeCurrency,
      feeMode: effectiveFeeMode,
      totalSourceDebit,
      destinationAmount,
    },
  };
}
