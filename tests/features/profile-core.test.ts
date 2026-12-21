import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  classifyLegacyCandidates,
  mergeCanonicalProfile,
  normalizeEmail,
  pickLegacyBase,
  type CanonicalAuthIdentity,
  type LegacyProfileCandidate,
} from "../../src/features/users/profile-core.ts";

const NOW = new Date("2026-12-19T12:00:00.000Z");
const identity = (overrides: Partial<CanonicalAuthIdentity> = {}): CanonicalAuthIdentity => ({
  uid: "firebase-uid-1",
  email: "User@Example.com",
  displayName: "Awa Diallo",
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  ...overrides,
});
const candidate = (id: string, data: Record<string, unknown>): LegacyProfileCandidate => ({
  id,
  data,
});

test("normalizeEmail trims, lowercases and validates without provider rewrites", () => {
  assert.equal(normalizeEmail("  User@Example.COM "), "user@example.com");
  assert.equal(normalizeEmail("first.last+tag@example.com"), "first.last+tag@example.com");
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeEmail(""), null);
  assert.equal(normalizeEmail(null), null);
  assert.equal(normalizeEmail(42), null);
});

test("first login creates the canonical profile keyed by Firebase UID", () => {
  const merged = mergeCanonicalProfile(null, identity(), null, NOW);
  assert.equal(merged.created, true);
  assert.equal(merged.data.uid, "firebase-uid-1");
  assert.equal(merged.data.userId, "firebase-uid-1");
  assert.equal(merged.data.firebaseUid, "firebase-uid-1");
  assert.equal(merged.data.id, "firebase-uid-1");
  assert.equal(merged.data.email, "user@example.com");
  assert.equal(merged.data.displayName, "Awa Diallo");
  assert.equal(merged.data.role, "user");
  assert.equal(merged.data.isActive, true);
  assert.equal((merged.data.createdAt as Date).getTime(), NOW.getTime());
});

test("second login and relaunch reuse the profile without recreating it", () => {
  const first = mergeCanonicalProfile(null, identity(), null, NOW).data;
  const later = new Date(NOW.getTime() + 86_400_000);
  const second = mergeCanonicalProfile(first, identity(), null, later);
  assert.equal(second.created, false);
  assert.equal((second.data.createdAt as Date).getTime(), NOW.getTime());
  assert.equal((second.data.updatedAt as Date).getTime(), later.getTime());
  assert.equal(second.data.email, "user@example.com");
});

test("existing business fields are preserved and never cleared by empty auth fields", () => {
  const existing: Record<string, unknown> = {
    uid: "firebase-uid-1",
    userId: "firebase-uid-1",
    email: "user@example.com",
    displayName: "Awa D.",
    name: "Awa D.",
    country: "NE",
    defaultCurrency: "XOF",
    accountType: "business",
    role: "user",
    isActive: true,
    createdAt: NOW,
    updatedAt: NOW,
    customBusinessField: "keep-me",
  };
  const merged = mergeCanonicalProfile(
    existing,
    identity({ displayName: null, email: null, photoURL: null }),
    null,
    NOW
  );
  assert.equal(merged.data.customBusinessField, "keep-me");
  assert.equal(merged.data.country, "NE");
  assert.equal(merged.data.defaultCurrency, "XOF");
  assert.equal(merged.data.accountType, "business");
  assert.equal(merged.data.displayName, "Awa D.");
  assert.equal(merged.data.email, "user@example.com");
});

test("changed auth fields update while untouched identity fields stay put", () => {
  const existing = mergeCanonicalProfile(null, identity(), null, NOW).data;
  const merged = mergeCanonicalProfile(
    existing,
    identity({ displayName: "Awa D. Diallo", email: "new@example.com" }),
    null,
    NOW
  );
  assert.equal(merged.data.displayName, "Awa D. Diallo");
  assert.equal(merged.data.email, "new@example.com");
  assert.ok(!merged.changedFields.includes("uid"));
  assert.ok(!merged.changedFields.includes("userId"));
  assert.ok(!merged.changedFields.includes("firebaseUid"));
});

test("identity-bound legacy duplicates fill gaps but never delete anything implicitly", () => {
  const legacyOld = candidate("random-old-1", {
    userId: "firebase-uid-1",
    firebaseUid: "firebase-uid-1",
    email: "User@Example.com",
    displayName: "Ancien Nom",
    country: "NE",
    defaultCurrency: "NGN",
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-06-01T00:00:00Z"),
  });
  const legacyNew = candidate("random-old-2", {
    userId: "firebase-uid-1",
    email: "user@example.com",
    displayName: "Nom Récent",
    country: "BF",
    updatedAt: new Date("2025-01-01T00:00:00Z"),
  });
  const classification = classifyLegacyCandidates([legacyOld, legacyNew], identity());
  assert.deepEqual(classification.identityBoundIds.sort(), ["random-old-1", "random-old-2"]);
  assert.deepEqual(classification.ambiguousIds, []);

  const base = pickLegacyBase([legacyOld, legacyNew], classification);
  assert.equal(base?.id, "random-old-2");

  const merged = mergeCanonicalProfile(null, identity(), base?.data ?? null, NOW);
  // Auth display name wins; gaps (country/defaultCurrency) come from legacy.
  assert.equal(merged.data.displayName, "Awa Diallo");
  assert.equal(merged.data.country, "BF");
  assert.equal(merged.data.defaultCurrency, "NGN");
  // The oldest legacy creation time survives the merge.
  assert.equal(
    (merged.data.createdAt as Date).getTime(),
    new Date("2024-01-01T00:00:00Z").getTime()
  );
});

test("verified e-mail may merge a single ownerless legacy doc; unverified never does", () => {
  const ownerless = candidate("legacy-mail-only", {
    email: "user@example.com",
    displayName: "Legacy Name",
  });
  const verified = classifyLegacyCandidates([ownerless], identity({ emailVerified: true }));
  assert.equal(verified.mergeableByEmailId, "legacy-mail-only");
  assert.deepEqual(verified.ambiguousIds, []);

  const unverified = classifyLegacyCandidates([ownerless], identity({ emailVerified: false }));
  assert.equal(unverified.mergeableByEmailId, null);
  assert.deepEqual(unverified.ambiguousIds, ["legacy-mail-only"]);
  assert.equal(pickLegacyBase([ownerless], unverified), null);
});

test("multiple ownerless e-mail matches stay ambiguous (no abusive merge)", () => {
  const a = candidate("legacy-a", { email: "user@example.com" });
  const b = candidate("legacy-b", { email: "USER@example.com" });
  const classification = classifyLegacyCandidates([a, b], identity());
  assert.equal(classification.mergeableByEmailId, null);
  assert.deepEqual([...classification.ambiguousIds].sort(), ["legacy-a", "legacy-b"]);
  assert.equal(pickLegacyBase([a, b], classification), null);
});

test("another user's legacy doc with the same e-mail is never claimed", () => {
  const other = candidate("someone-else", {
    userId: "firebase-uid-2",
    uid: "firebase-uid-2",
    email: "user@example.com",
    displayName: "Autre Personne",
  });
  const classification = classifyLegacyCandidates([other], identity());
  assert.deepEqual(classification.identityBoundIds, []);
  assert.equal(classification.mergeableByEmailId, null);
  assert.deepEqual(classification.ambiguousIds, ["someone-else"]);
  assert.equal(pickLegacyBase([other], classification), null);
});

test("two different identities classify and merge independently", () => {
  const mine = candidate("mine", {
    userId: "firebase-uid-1",
    email: "user@example.com",
    country: "NE",
  });
  const theirs = candidate("theirs", {
    userId: "firebase-uid-2",
    email: "other@example.com",
    country: "SN",
  });
  const forMe = classifyLegacyCandidates([mine, theirs], identity());
  const forOther = classifyLegacyCandidates(
    [mine, theirs],
    identity({ uid: "firebase-uid-2", email: "other@example.com" })
  );
  assert.deepEqual(forMe.identityBoundIds, ["mine"]);
  assert.deepEqual(forOther.identityBoundIds, ["theirs"]);
  const mergedOther = mergeCanonicalProfile(
    null,
    identity({ uid: "firebase-uid-2", email: "other@example.com" }),
    pickLegacyBase([mine, theirs], forOther)?.data ?? null,
    NOW
  );
  assert.equal(mergedOther.data.uid, "firebase-uid-2");
  assert.equal(mergedOther.data.country, "SN");
});

test("google-style identity without e-mail still creates a canonical profile by UID", () => {
  const merged = mergeCanonicalProfile(
    null,
    identity({
      email: null,
      displayName: "G User",
      photoURL: "https://photo.example/x.png",
      emailVerified: true,
    }),
    null,
    NOW
  );
  assert.equal(merged.data.uid, "firebase-uid-1");
  assert.equal(merged.data.photoURL, "https://photo.example/x.png");
  assert.equal("email" in merged.data, false);
});

test("sync adapter and auth services route users through the canonical identity", () => {
  const adapter = fs.readFileSync("src/features/sync/firestore.adapter.ts", "utf8");
  assert.match(adapter, /resolveRemoteDocId\(entry\.entity, entry\.entityId, withAttachment\)/);
  assert.match(adapter, /data\.uid = canonicalUid/);
  assert.match(adapter, /delete data\.createdAt/);

  const authService = fs.readFileSync("src/services/auth/AuthService.ts", "utf8");
  assert.match(authService, /resolveOrCreateUserProfile\(/);
  assert.equal(/doc\(firestore, "users", user\.uid\)[\s\S]{0,80}setDoc/.test(authService), false);

  const resolver = fs.readFileSync("src/features/users/profile.service.ts", "utf8");
  assert.match(resolver, /runTransaction\(firestore/);
  assert.match(resolver, /doc\(firestore, "users", uid\)/);
  assert.match(resolver, /classifyLegacyCandidates/);
  // The resolver never deletes legacy documents.
  assert.equal(/deleteDoc\(|tx\.delete/.test(resolver), false);
});

test("a legacy admin role in profile data can never survive canonical merge", () => {
  const legacy = candidate("legacy-admin", {
    userId: "firebase-uid-1",
    role: "admin",
    email: "user@example.com",
  });
  const classification = classifyLegacyCandidates([legacy], identity());
  const base = pickLegacyBase([legacy], classification);
  const merged = mergeCanonicalProfile(null, identity(), base?.data ?? null, NOW);
  assert.equal(merged.data.role, "user");
});
