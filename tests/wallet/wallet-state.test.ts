import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveWalletUiState,
  walletCurrentIndex,
  walletSwipeTarget,
  walletVisibleRels,
} from "../../src/features/accounts/wallet-state.ts";

describe("wallet ui state", () => {
  it("loading before user/query ready and no snapshot", () => {
    assert.equal(
      resolveWalletUiState({
        isPending: true,
        hasUser: true,
        accountsCount: 0,
        hasSnapshot: false,
      }),
      "loading"
    );
    assert.equal(
      resolveWalletUiState({
        isPending: false,
        hasUser: false,
        accountsCount: 0,
        hasSnapshot: false,
      }),
      "loading"
    );
  });
  it("data wins over pending (transient refetch never hides wallets)", () => {
    assert.equal(
      resolveWalletUiState({ isPending: true, hasUser: true, accountsCount: 0, hasSnapshot: true }),
      "data"
    );
    assert.equal(
      resolveWalletUiState({
        isPending: false,
        hasUser: true,
        accountsCount: 2,
        hasSnapshot: false,
      }),
      "data"
    );
  });
  it("empty only after loaded with a user", () => {
    assert.equal(
      resolveWalletUiState({
        isPending: false,
        hasUser: true,
        accountsCount: 0,
        hasSnapshot: false,
      }),
      "empty"
    );
  });
});

describe("wallet indexes", () => {
  it("clamps current index and falls back to first", () => {
    assert.equal(walletCurrentIndex(3, "b", ["a", "b", "c"]), 1);
    assert.equal(walletCurrentIndex(3, "missing", ["a", "b", "c"]), 0);
    assert.equal(walletCurrentIndex(0, "a", []), 0);
  });
  it("visible rels include previous/front/next/next2 in range", () => {
    assert.deepEqual(walletVisibleRels(1, 0), [0]);
    assert.deepEqual(walletVisibleRels(4, 0), [0, 1, 2]);
    assert.deepEqual(walletVisibleRels(4, 2), [-1, 0, 1]);
    assert.deepEqual(walletVisibleRels(4, 3), [-1, 0]);
  });
  it("swipe targets clamp at edges", () => {
    assert.equal(walletSwipeTarget(3, 0, -1), null);
    assert.equal(walletSwipeTarget(3, 2, 1), null);
    assert.equal(walletSwipeTarget(3, 1, 1), 2);
    assert.equal(walletSwipeTarget(3, 1, -1), 0);
  });
});
