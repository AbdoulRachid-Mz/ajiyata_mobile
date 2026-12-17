/**
 * Pure identity-linking logic, independent from the database.
 *
 * Extracted from identity.service.ts so it can be unit-tested with an
 * injected store (no expo-sqlite / drizzle dependency).
 */

export interface FirebaseIdentity {
  uid: string;
  email: string | null;
  displayName: string | null;
  phoneNumber: string | null;
  photoURL: string | null;
}

/** Minimal shape of a local user row needed for identity linking. */
export interface IdentityUserRecord {
  id: string;
  email: string | null;
  phoneNumber: string | null;
  firebaseUid: string | null;
}

export interface IdentityStore<T extends IdentityUserRecord = IdentityUserRecord> {
  findById(id: string): Promise<T | null>;
  findByEmail(email: string): Promise<T | null>;
  findByFirebaseUid(uid: string): Promise<T | null>;
  update(id: string, updates: Partial<T>): Promise<T | null>;
}

export interface LinkFirebaseIdentityOptions {
  localUserId?: string | null;
}

/**
 * Links a Firebase identity to an existing local user row, or links an
 * existing unlinked local user (e.g. created during onboarding).
 * It never creates a new local user from remote data: the local user row
 * (created during onboarding) is the business profile source of truth.
 */
export async function linkFirebaseIdentity<T extends IdentityUserRecord>(
  identity: FirebaseIdentity,
  store: IdentityStore<T>,
  options?: LinkFirebaseIdentityOptions
): Promise<T | null> {
  // 1) Existing row already linked to this Firebase uid.
  const byUid = await store.findByFirebaseUid(identity.uid);
  if (byUid) {
    return applyIdentityToUser(byUid, identity, store, false);
  }

  // 2) Link an existing local user (by explicit id or by email).
  const candidateId = options?.localUserId ?? null;
  if (candidateId) {
    const candidate = await store.findById(candidateId);
    if (candidate && !candidate.firebaseUid) {
      return applyIdentityToUser(candidate, identity, store, true);
    }
  }

  // 3) If only an email was provided, find a local user with the same email.
  if (identity.email) {
    const byEmail = await store.findByEmail(identity.email);
    if (byEmail && !byEmail.firebaseUid) {
      return applyIdentityToUser(byEmail, identity, store, true);
    }
  }

  // 4) No local profile to link. Do not invent one here:
  // the local profile is created by onboarding and linked afterwards.
  return null;
}

async function applyIdentityToUser<T extends IdentityUserRecord>(
  target: T,
  identity: FirebaseIdentity,
  store: IdentityStore<T>,
  forceLink: boolean
): Promise<T | null> {
  const updates: Partial<T> = {};
  if (identity.email && identity.email !== target.email) {
    updates.email = identity.email;
  }
  if (identity.phoneNumber && identity.phoneNumber !== target.phoneNumber) {
    updates.phoneNumber = identity.phoneNumber;
  }
  if (forceLink || target.firebaseUid !== identity.uid) {
    updates.firebaseUid = identity.uid;
  }
  if (Object.keys(updates).length > 0) {
    return store.update(target.id, updates);
  }
  return target;
}
