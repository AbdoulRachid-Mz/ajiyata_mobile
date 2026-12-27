import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { User } from "@/types";
import {
  linkFirebaseIdentity as linkWithStore,
  type FirebaseIdentity,
  type IdentityStore,
} from "./identity-link";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncTouch } from "@/features/sync/touch";

export type { FirebaseIdentity };

export const userRepository: IdentityStore<User> = {
  async findById(id: string): Promise<User | null> {
    const [user] = (await db.select().from(users).where(eq(users.id, id))) as User[];
    return user || null;
  },

  async findByEmail(email: string): Promise<User | null> {
    const [user] = (await db.select().from(users).where(eq(users.email, email))) as User[];
    return user || null;
  },

  async findByFirebaseUid(uid: string): Promise<User | null> {
    const [user] = (await db.select().from(users).where(eq(users.firebaseUid, uid))) as User[];
    return user || null;
  },

  async update(id: string, updates: Partial<User>): Promise<User | null> {
    const [updated] = (await db
      .update(users)
      .set({ ...updates, ...syncTouch(users) } as any)
      .where(eq(users.id, id))
      .returning()) as User[];
    const result = updated || null;
    if (result) {
      await enqueueSyncEvent("users", result.id, "update", result as any);
    }
    return result;
  },
};

/**
 * Links a Firebase identity to an existing local user row, or links an
 * existing unlinked local user (e.g. created during onboarding).
 * It never creates a new local user from remote data: the local user row
 * (created during onboarding) is the business profile source of truth.
 */
export async function linkFirebaseIdentity(
  identity: FirebaseIdentity,
  options?: { localUserId?: string | null }
): Promise<User | null> {
  return linkWithStore(identity, userRepository, options);
}
