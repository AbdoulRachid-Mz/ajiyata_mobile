import { db } from "@/db";
import { users } from "@/db/schema";
import type { NewUser, User } from "@/types";
import { eq } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncTouch } from "@/features/sync/touch";

export const userRepository = {
  async create(newUser: NewUser): Promise<User> {
    const [created] = await db
      .insert(users)
      .values(newUser as any)
      .returning();
    const result = created as User;
    await enqueueSyncEvent("users", result.id, "create", result as any);
    return result;
  },

  async getById(userId: string): Promise<User | null> {
    const [user] = (await db.select().from(users).where(eq(users.id, userId))) as User[];
    return user || null;
  },

  async update(userId: string, updates: Partial<User>): Promise<User | null> {
    const [updated] = await db
      .update(users)
      .set({ ...updates, ...syncTouch(users) } as any)
      .where(eq(users.id, userId))
      .returning();
    const result = updated as User | null;
    if (result) {
      await enqueueSyncEvent("users", result.id, "update", result as any);
    }
    return result;
  },
};
