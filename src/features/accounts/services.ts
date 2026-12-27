import { db } from "@/db";
import { accounts, users } from "@/db/schema";
import { seedSystemCategoriesForAccount } from "@/features/categories/seeding";
import type { Account, Category, NewAccount, NewUser, User } from "@/types";
import { generateUUID, getCurrentTimestamp } from "@/utils/uuid";

export type AccountType = Account["type"];

export type InitializeAccountResult = {
  user: User;
  account: Account;
  categories: Category[];
};

export async function initializeAccount(
  userName: string,
  accountName: string,
  phoneNumber: string,
  accountType: AccountType,
  currency: string,
  initialBalance: number = 0,
  deviceIdParam?: string
): Promise<InitializeAccountResult> {
  const userId = generateUUID();
  const accountId = generateUUID();
  const deviceId = deviceIdParam || "unknown-device";
  const now = getCurrentTimestamp();
  const userProfileType: "personal" | "business" | "family" =
    accountType === "business" || accountType === "family" ? accountType : "personal";
  const safeInitialBalance =
    Number.isFinite(initialBalance) && initialBalance >= 0 ? initialBalance : 0;

  // Utiliser la fonction de traduction i18n
  console.log(
    "Initializing account for:",
    userName,
    "Account:",
    accountName,
    "Initial balance:",
    initialBalance
  );

  try {
    // Create user data
    const userData: NewUser = {
      id: userId,
      name: userName,
      phoneNumber: phoneNumber,
      defaultCurrency: currency,
      accountType: userProfileType,
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: "pending",
      metadata: {},
      role: "user",
      isSynced: false,
    };

    const userResult = await db.insert(users).values(userData).returning();
    const insertedUser = userResult[0];

    if (!insertedUser) throw new Error("Failed to insert user");

    // Create account data
    const accountData: NewAccount = {
      id: accountId,
      userId: userId,
      name: accountName,
      type: accountType,
      currency,
      initialBalance: safeInitialBalance,
      balance: safeInitialBalance,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: "pending",
      metadata: {},
    };

    console.log("Inserting account...");
    const accountResult = await db.insert(accounts).values(accountData).returning();
    const insertedAccount = accountResult[0];

    if (!insertedAccount) throw new Error("Failed to insert account");

    // Seed system categories hybrid model (Phase E): stableKey + canonical
    // name persisted, labels localized by key at display time. Idempotent.
    console.log("Creating categories...");
    const insertedCategories = await seedSystemCategoriesForAccount(
      accountId,
      userProfileType,
      deviceId
    );

    console.log("Initialization complete.");

    return {
      user: insertedUser,
      account: insertedAccount,
      categories: insertedCategories,
    };
  } catch (error) {
    console.error("CRITICAL: Error in initializeAccount:", error);
    throw error;
  }
}
