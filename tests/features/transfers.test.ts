import test from "node:test";
import assert from "node:assert/strict";
import {
  computeTransferPreview,
  validateTransferAccounts,
} from "@/features/transfers/transfer-math";

test("validateTransferAccounts rejects same account, cross-user, and inactive", () => {
  const activeA = { id: "a", userId: "u1", currency: "XOF", isActive: true };
  const activeB = { id: "b", userId: "u1", currency: "EUR", isActive: true };
  const otherUser = { id: "c", userId: "u2", currency: "XOF", isActive: true };
  const inactive = { id: "d", userId: "u1", currency: "XOF", isActive: false };

  assert.deepEqual(validateTransferAccounts(activeA, activeA, "u1"), {
    ok: false,
    error: "TRANSFER_SAME_ACCOUNT",
  });
  assert.deepEqual(validateTransferAccounts(activeA, otherUser, "u1"), {
    ok: false,
    error: "TRANSFER_ACCOUNT_NOT_OWNED",
  });
  assert.deepEqual(validateTransferAccounts(activeA, inactive, "u1"), {
    ok: false,
    error: "TRANSFER_ACCOUNT_INACTIVE",
  });
  assert.deepEqual(validateTransferAccounts(activeA, activeB, "u1"), { ok: true });
});

test("computeTransferPreview handles same-currency transfer without fees", () => {
  const res = computeTransferPreview({
    sourceAmount: 25000,
    sourceCurrency: "XOF",
    destinationCurrency: "XOF",
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.preview.sourceAmount, 25000);
    assert.equal(res.preview.destinationAmount, 25000);
    assert.equal(res.preview.totalSourceDebit, 25000);
    assert.equal(res.preview.exchangeRate, 1);
    assert.equal(res.preview.feeMode, "none");
  }
});

test("computeTransferPreview handles multi-currency with explicit rate and source fee", () => {
  const res = computeTransferPreview({
    sourceAmount: 65595.7,
    sourceCurrency: "XOF",
    destinationCurrency: "EUR",
    exchangeRate: 1 / 655.957,
    feeAmount: 500,
    feeMode: "source",
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.preview.sourceAmount, 65596); // XOF 0dp
    assert.equal(res.preview.grossConvertedAmount, 100);
    assert.equal(res.preview.destinationAmount, 100);
    assert.equal(res.preview.totalSourceDebit, 66096);
    assert.equal(res.preview.feeCurrency, "XOF");
  }
});

test("computeTransferPreview handles destination fee reducing net received", () => {
  const res = computeTransferPreview({
    sourceAmount: 100,
    sourceCurrency: "EUR",
    destinationCurrency: "USD",
    exchangeRate: 1.1,
    feeAmount: 2.5,
    feeMode: "destination",
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.preview.grossConvertedAmount, 110);
    assert.equal(res.preview.destinationAmount, 107.5);
    assert.equal(res.preview.totalSourceDebit, 100);
    assert.equal(res.preview.feeCurrency, "USD");
  }
});

test("computeTransferPreview rejects missing exchange rate on multi-currency", () => {
  const res = computeTransferPreview({
    sourceAmount: 100,
    sourceCurrency: "EUR",
    destinationCurrency: "XOF",
    exchangeRate: null,
  });
  assert.deepEqual(res, { ok: false, error: "EXCHANGE_RATE_REQUIRED" });
});

test("computeTransferPreview rejects fee >= destination amount", () => {
  const res = computeTransferPreview({
    sourceAmount: 10,
    sourceCurrency: "EUR",
    destinationCurrency: "EUR",
    feeAmount: 10,
    feeMode: "destination",
  });
  assert.deepEqual(res, { ok: false, error: "FEE_EXCEEDS_DESTINATION_AMOUNT" });
});
