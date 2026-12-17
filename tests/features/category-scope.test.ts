import test from "node:test";
import assert from "node:assert/strict";
import {
  canTransitionScope,
  categoryScopeOf,
  filterVisibleCategories,
  findDuplicateCategory,
  isCategoryVisibleToAccount,
  normalizeCategoryName,
  planCategoryRemoval,
  planMissingSystemCategories,
  resolveCategoryLabel,
  type CategoryLike,
} from "../../src/features/categories/category-scope.ts";

const cat = (overrides: Partial<CategoryLike> & { id: string }): CategoryLike => ({
  accountId: "a1",
  scope: "account",
  stableKey: null,
  userId: null,
  name: "Divers",
  type: "expense",
  isActive: true,
  ...overrides,
});

test("normalizeCategoryName trims, collapses spaces and lowercases", () => {
  assert.equal(normalizeCategoryName("  Alimentation "), "alimentation");
  assert.equal(normalizeCategoryName("Autres   dépenses"), "autres dépenses");
});

test("categoryScopeOf defaults legacy rows to account scope", () => {
  assert.equal(categoryScopeOf(cat({ id: "1", scope: null })), "account");
  assert.equal(categoryScopeOf(cat({ id: "1", scope: "system" })), "system");
  assert.equal(categoryScopeOf(cat({ id: "1", scope: "user" })), "user");
});

test("visibility: account categories only on their account", () => {
  const c = cat({ id: "1", accountId: "a1", scope: "account" });
  assert.equal(isCategoryVisibleToAccount(c, "a1", "u1"), true);
  assert.equal(isCategoryVisibleToAccount(c, "a2", "u1"), false);
});

test("visibility: system categories are visible on their seeded account only", () => {
  const c = cat({
    id: "1",
    accountId: "a1",
    scope: "system",
    stableKey: "categories.expense.food",
  });
  assert.equal(isCategoryVisibleToAccount(c, "a1", "u1"), true);
  assert.equal(isCategoryVisibleToAccount(c, "a2", "u1"), false);
});

test("visibility: user categories follow the owner across accounts", () => {
  const c = cat({ id: "1", accountId: "a1", scope: "user", userId: "u1" });
  assert.equal(isCategoryVisibleToAccount(c, "a1", "u1"), true);
  assert.equal(isCategoryVisibleToAccount(c, "a2", "u1"), true);
  assert.equal(isCategoryVisibleToAccount(c, "a2", "u2"), false);
  assert.equal(isCategoryVisibleToAccount(c, "a2", null), false);
});

test("filterVisibleCategories applies visibility and active filtering", () => {
  const all = [
    cat({ id: "acc", accountId: "a1", name: "Local" }),
    cat({ id: "sys", accountId: "a1", scope: "system", stableKey: "k" }),
    cat({ id: "usr", accountId: "a9", scope: "user", userId: "u1" }),
    cat({ id: "other", accountId: "a2", name: "Autre compte" }),
    cat({ id: "off", accountId: "a1", name: "Désactivée", isActive: false }),
  ];

  const visible = filterVisibleCategories(all, "a1", "u1", { activeOnly: true });
  assert.deepEqual(
    visible.map((c) => c.id),
    ["acc", "sys", "usr"]
  );

  const withInactive = filterVisibleCategories(all, "a1", "u1");
  assert.deepEqual(
    withInactive.map((c) => c.id),
    ["acc", "sys", "usr", "off"]
  );
});

test("findDuplicateCategory matches normalized names within the same account and type", () => {
  const existing = [
    cat({ id: "1", name: "Alimentation", type: "expense" }),
    cat({ id: "2", name: "Salaire", type: "income" }),
    cat({ id: "3", name: "Inactif", isActive: false }),
  ];

  assert.equal(
    findDuplicateCategory(existing, { accountId: "a1", name: " alimentation ", type: "expense" })
      ?.id,
    "1"
  );
  // Different type -> not a duplicate.
  assert.equal(
    findDuplicateCategory(existing, { accountId: "a1", name: "Alimentation", type: "income" }),
    null
  );
  // Different account -> not a duplicate.
  assert.equal(
    findDuplicateCategory(existing, { accountId: "a2", name: "Alimentation", type: "expense" }),
    null
  );
  // Inactive rows do not block creation.
  assert.equal(
    findDuplicateCategory(existing, { accountId: "a1", name: "Inactif", type: "expense" }),
    null
  );
  // Self is excluded on update.
  assert.equal(
    findDuplicateCategory(existing, {
      accountId: "a1",
      name: "Alimentation",
      type: "expense",
      excludeId: "1",
    }),
    null
  );
});

test("findDuplicateCategory checks user scope across the owner's accounts", () => {
  const existing = [cat({ id: "u", accountId: "a9", scope: "user", userId: "u1", name: "Voyage" })];

  assert.equal(
    findDuplicateCategory(existing, {
      scope: "user",
      userId: "u1",
      accountId: "a1",
      name: "voyage",
      type: "expense",
    })?.id,
    "u"
  );
  assert.equal(
    findDuplicateCategory(existing, {
      scope: "user",
      userId: "u2",
      accountId: "a1",
      name: "voyage",
      type: "expense",
    }),
    null
  );
});

const tFr = (key: string) => (key === "categories.expense.food" ? "Alimentation" : key);

test("resolveCategoryLabel translates system categories by stableKey", () => {
  const system = cat({
    id: "1",
    scope: "system",
    stableKey: "categories.expense.food",
    name: "Alimentation-canonique",
  });
  assert.equal(resolveCategoryLabel(system, tFr), "Alimentation");
});

test("resolveCategoryLabel falls back to persisted name when translation is missing", () => {
  const system = cat({
    id: "1",
    scope: "system",
    stableKey: "categories.unknown.key",
    name: "Nom canonique",
  });
  assert.equal(resolveCategoryLabel(system, tFr), "Nom canonique");
});

test("resolveCategoryLabel keeps user/account names as-is", () => {
  assert.equal(resolveCategoryLabel(cat({ id: "1", name: "Perso" }), tFr), "Perso");
  assert.equal(
    resolveCategoryLabel(cat({ id: "2", scope: "user", userId: "u1", name: "Shared" }), tFr),
    "Shared"
  );
});

test("canTransitionScope allows account <-> user only", () => {
  assert.deepEqual(canTransitionScope("account", "user", { userId: "u1" }), { ok: true });
  assert.deepEqual(canTransitionScope("user", "account", {}), { ok: true });
  assert.equal(canTransitionScope("system", "user", { userId: "u1" }).ok, false);
  assert.equal(canTransitionScope("account", "system", {}).ok, false);
  assert.equal(canTransitionScope("account", "account", {}).reason, "SAME_SCOPE");
  assert.equal(canTransitionScope("account", "user", {}).reason, "USER_ID_REQUIRED");
  assert.equal(canTransitionScope(null, "user", { userId: "u1" }).ok, true);
});

test("planCategoryRemoval deletes only unreferenced categories", () => {
  assert.deepEqual(planCategoryRemoval({ transactionRefs: 0, budgetRefs: 0 }), { mode: "delete" });
});

test("planCategoryRemoval disables referenced categories without fallback", () => {
  assert.deepEqual(planCategoryRemoval({ transactionRefs: 3, budgetRefs: 0 }), {
    mode: "disable",
    reason: "REFERENCED",
  });
  assert.deepEqual(planCategoryRemoval({ transactionRefs: 0, budgetRefs: 1 }), {
    mode: "disable",
    reason: "REFERENCED",
  });
});

test("planCategoryRemoval reassigns with a valid same-type fallback", () => {
  assert.deepEqual(
    planCategoryRemoval({
      transactionRefs: 2,
      budgetRefs: 0,
      fallbackCategoryId: "fb",
      fallbackType: "expense",
      categoryType: "expense",
      categoryId: "c1",
    }),
    { mode: "reassign-then-delete", fallbackCategoryId: "fb" }
  );
});

test("planCategoryRemoval rejects invalid fallbacks (self or type mismatch)", () => {
  assert.deepEqual(
    planCategoryRemoval({
      transactionRefs: 1,
      budgetRefs: 0,
      fallbackCategoryId: "c1",
      fallbackType: "expense",
      categoryType: "expense",
      categoryId: "c1",
    }),
    { mode: "disable", reason: "INVALID_FALLBACK" }
  );
  assert.deepEqual(
    planCategoryRemoval({
      transactionRefs: 1,
      budgetRefs: 0,
      fallbackCategoryId: "fb",
      fallbackType: "income",
      categoryType: "expense",
      categoryId: "c1",
    }),
    { mode: "disable", reason: "INVALID_FALLBACK" }
  );
});

test("planMissingSystemCategories is idempotent", () => {
  const defaults = [
    { translationKey: "categories.expense.food", name: "Alimentation" },
    { translationKey: "categories.expense.transport", name: "Transport" },
  ];

  assert.deepEqual(
    planMissingSystemCategories([], defaults).map((d) => d.translationKey),
    ["categories.expense.food", "categories.expense.transport"]
  );
  assert.deepEqual(
    planMissingSystemCategories(["categories.expense.food"], defaults).map((d) => d.translationKey),
    ["categories.expense.transport"]
  );
  assert.deepEqual(
    planMissingSystemCategories(
      ["categories.expense.food", "categories.expense.transport", null],
      defaults
    ),
    []
  );
});
