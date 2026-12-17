import test from "node:test";
import assert from "node:assert/strict";
import {
  filterByAccountId,
  isAccountOwnedBy,
  isRecordInAccount,
  pickSelectedAccount,
} from "../../src/features/accounts/account-scope.ts";
import { ACCOUNT_SCOPED_ROOTS, queryKeys } from "../../src/lib/query-keys.ts";

const account = (id: string, userId = "u1", isActive = false) => ({ id, userId, isActive });

test("pickSelectedAccount prefers the persisted selection", () => {
  const accounts = [account("a1", "u1", true), account("a2"), account("a3")];
  assert.equal(pickSelectedAccount(accounts, "a2")?.id, "a2");
});

test("pickSelectedAccount falls back to active account when selection is gone", () => {
  const accounts = [account("a1"), account("a2", "u1", true), account("a3")];
  assert.equal(pickSelectedAccount(accounts, "missing")?.id, "a2");
  assert.equal(pickSelectedAccount(accounts, null)?.id, "a2");
});

test("pickSelectedAccount falls back to first account, then null", () => {
  const accounts = [account("a1"), account("a2")];
  assert.equal(pickSelectedAccount(accounts, null)?.id, "a1");
  assert.equal(pickSelectedAccount([], "a1"), null);
});

test("pickSelectedAccount never returns another user's persisted selection", () => {
  // Hydration only ever passes the current user's accounts, so a stale
  // selection id from a previous user simply does not match.
  const accounts = [account("b1", "u2", true), account("b2", "u2")];
  const picked = pickSelectedAccount(accounts, "a1-from-other-user");
  assert.equal(picked?.id, "b1");
  assert.equal(picked?.userId, "u2");
});

test("isAccountOwnedBy guards ownership", () => {
  assert.equal(isAccountOwnedBy(account("a1", "u1"), "u1"), true);
  assert.equal(isAccountOwnedBy(account("a1", "u1"), "u2"), false);
  assert.equal(isAccountOwnedBy(null, "u1"), false);
  assert.equal(isAccountOwnedBy(account("a1", "u1"), null), false);
  assert.equal(isAccountOwnedBy(undefined, "u1"), false);
});

test("isRecordInAccount requires both ids present and equal", () => {
  assert.equal(isRecordInAccount("a1", "a1"), true);
  assert.equal(isRecordInAccount("a1", "a2"), false);
  assert.equal(isRecordInAccount(null, "a1"), false);
  assert.equal(isRecordInAccount("a1", null), false);
  assert.equal(isRecordInAccount("", ""), false);
});

test("filterByAccountId keeps only one account's records (no leakage)", () => {
  const records = [
    { id: "t1", accountId: "a1", amount: 10 },
    { id: "t2", accountId: "a2", amount: 20 },
    { id: "t3", accountId: "a1", amount: 30 },
    { id: "t4", accountId: null, amount: 40 },
  ];

  const forA1 = filterByAccountId(records, "a1");
  const forA2 = filterByAccountId(records, "a2");

  assert.deepEqual(
    forA1.map((r) => r.id),
    ["t1", "t3"]
  );
  assert.deepEqual(
    forA2.map((r) => r.id),
    ["t2"]
  );
  assert.equal(
    forA1.some((r) => r.accountId === "a2"),
    false
  );
  assert.equal(
    forA2.some((r) => r.accountId === "a1"),
    false
  );
  assert.deepEqual(filterByAccountId(records, ""), []);
});

test("query keys are scoped per account/user and distinct across scopes", () => {
  assert.notDeepEqual(queryKeys.transactions("a1"), queryKeys.transactions("a2"));
  assert.notDeepEqual(queryKeys.budgets("a1"), queryKeys.budgets("a2"));
  assert.notDeepEqual(queryKeys.savingGoals("a1"), queryKeys.savingGoals("a2"));
  assert.notDeepEqual(queryKeys.categories("a1"), queryKeys.categories("a2"));
  assert.notDeepEqual(queryKeys.accounts("u1"), queryKeys.accounts("u2"));

  // Invalidation by root prefix matches every account-scoped key shape.
  const roots = ACCOUNT_SCOPED_ROOTS.map((r) => [...r]);
  const sampleKeys = [
    queryKeys.transactions("a1"),
    queryKeys.transactionDetail("t1"),
    queryKeys.recentTransactions("a1"),
    queryKeys.budgets("a1"),
    queryKeys.savingGoals("a1"),
    queryKeys.savingGoalDetail("g1"),
    queryKeys.categories("a1"),
  ];
  for (const key of sampleKeys) {
    const flat = [...key];
    assert.ok(
      roots.some((root) => root.every((part, i) => flat[i] === part)),
      `key ${JSON.stringify(flat)} should be covered by an account-scoped root`
    );
  }
});

test("account-scoped keys embed the accountId at a stable position", () => {
  assert.deepEqual([...queryKeys.transactions("a1")].slice(0, 2), ["transactions", "a1"]);
  assert.deepEqual([...queryKeys.budgets("a2")].slice(0, 2), ["budgets", "a2"]);
  assert.deepEqual([...queryKeys.savingGoals("a1")].slice(0, 2), ["saving-goals", "a1"]);
  assert.deepEqual([...queryKeys.categories("a1")].slice(0, 2), ["categories", "a1"]);
  assert.deepEqual([...queryKeys.categories("a1", "u1")], ["categories", "a1", "u1"]);
  assert.deepEqual([...queryKeys.accounts("u1")].slice(0, 2), ["accounts", "u1"]);
});
