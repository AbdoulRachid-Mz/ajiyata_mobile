import test from "node:test";
import assert from "node:assert/strict";
import {
  linkFirebaseIdentity,
  type FirebaseIdentity,
  type IdentityStore,
  type IdentityUserRecord,
} from "../../src/features/users/identity-link.ts";

interface UserFixture {
  id: string;
  email: string | null;
  phoneNumber: string | null;
  firebaseUid: string | null;
}

const makeIdentity = (
  uid: string,
  email: string | null = null,
  phoneNumber: string | null = null
): FirebaseIdentity => ({
  uid,
  email,
  displayName: null,
  phoneNumber,
  photoURL: null,
});

const createStore = (initial: UserFixture[]) => {
  const users: UserFixture[] = initial.map((u) => ({ ...u }));
  const updateCalls: Array<{ id: string; updates: Partial<UserFixture> }> = [];

  const store: IdentityStore = {
    async findById(id: string): Promise<IdentityUserRecord | null> {
      return (users.find((u) => u.id === id) as IdentityUserRecord) || null;
    },
    async findByEmail(email: string): Promise<IdentityUserRecord | null> {
      return (users.find((u) => u.email === email) as IdentityUserRecord) || null;
    },
    async findByFirebaseUid(uid: string): Promise<IdentityUserRecord | null> {
      return (users.find((u) => u.firebaseUid === uid) as IdentityUserRecord) || null;
    },
    async update(
      id: string,
      updates: Partial<IdentityUserRecord>
    ): Promise<IdentityUserRecord | null> {
      updateCalls.push({ id, updates });
      const idx = users.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      const merged: UserFixture = { ...users[idx], ...updates };
      users[idx] = merged;
      return merged;
    },
  };

  return { store, users, updateCalls };
};

test("linkFirebaseIdentity links an existing unlinked local user by localUserId", async () => {
  const { store, users } = createStore([
    { id: "u1", email: "local@example.com", phoneNumber: null, firebaseUid: null },
  ]);

  const identity = makeIdentity("fb-uid-1");
  const linked = await linkFirebaseIdentity(identity, store, { localUserId: "u1" });

  assert.ok(linked);
  assert.equal(linked.firebaseUid, "fb-uid-1");
  assert.equal(linked.id, "u1");
  assert.equal(users[0].firebaseUid, "fb-uid-1");
  const found = await store.findByFirebaseUid("fb-uid-1");
  assert.ok(found);
  assert.equal(found.id, "u1");
});

test("linkFirebaseIdentity links an unlinked local user found by email", async () => {
  const { store } = createStore([
    { id: "u1", email: "local@example.com", phoneNumber: null, firebaseUid: null },
  ]);

  const identity = makeIdentity("fb-uid-2", "local@example.com");
  const linked = await linkFirebaseIdentity(identity, store);

  assert.ok(linked);
  assert.equal(linked.firebaseUid, "fb-uid-2");
  assert.equal(linked.id, "u1");
});

test("linkFirebaseIdentity merges email/phone into an already linked user", async () => {
  const { store, users } = createStore([
    { id: "u1", email: null, phoneNumber: null, firebaseUid: "fb-uid-1" },
  ]);

  const identity = makeIdentity("fb-uid-1", "new@example.com", "+221 000 000 000");
  const linked = await linkFirebaseIdentity(identity, store);

  assert.ok(linked);
  assert.equal(linked.email, "new@example.com");
  assert.equal(linked.phoneNumber, "+221 000 000 000");
  assert.equal(linked.firebaseUid, "fb-uid-1");
  assert.equal(users[0].email, "new@example.com");
  assert.equal(users[0].phoneNumber, "+221 000 000 000");
});

test("linkFirebaseIdentity returns null and creates nothing when no local profile matches", async () => {
  const { store, users, updateCalls } = createStore([]);

  const identity = makeIdentity("fb-unknown");
  const linked = await linkFirebaseIdentity(identity, store);

  assert.equal(linked, null);
  assert.equal(users.length, 0);
  assert.equal(updateCalls.length, 0);
});

test("linkFirebaseIdentity does not relink a candidate that already has a firebaseUid", async () => {
  const { store } = createStore([
    { id: "u1", email: "taken@example.com", phoneNumber: null, firebaseUid: "fb-other" },
  ]);

  const identity = makeIdentity("fb-uid-9", "taken@example.com");
  const linked = await linkFirebaseIdentity(identity, store, { localUserId: "u1" });

  assert.equal(linked, null);
});

test("linkFirebaseIdentity is idempotent for an already linked identity", async () => {
  const { store, updateCalls } = createStore([
    { id: "u1", email: null, phoneNumber: null, firebaseUid: "fb-uid-1" },
  ]);

  const identity = makeIdentity("fb-uid-1", null, null);
  const first = await linkFirebaseIdentity(identity, store);
  const second = await linkFirebaseIdentity(identity, store);

  assert.ok(first);
  assert.ok(second);
  assert.equal(first.id, second.id);
  assert.equal(updateCalls.length, 0);
});

test("linkFirebaseIdentity sets firebaseUid even without email or phoneNumber", async () => {
  const { store } = createStore([{ id: "u1", email: null, phoneNumber: null, firebaseUid: null }]);

  const identity = makeIdentity("fb-uid-3");
  const linked = await linkFirebaseIdentity(identity, store, { localUserId: "u1" });

  assert.ok(linked);
  assert.equal(linked.firebaseUid, "fb-uid-3");
});
