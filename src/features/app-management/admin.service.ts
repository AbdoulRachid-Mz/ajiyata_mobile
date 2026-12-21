import { firestore } from "@/configs/firebase/config";
import { db } from "@/db";
import { adminAuthorizations } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, Timestamp } from "firebase/firestore";
import { generateUUID } from "@/utils/uuid";
import {
  ADMIN_CACHE_TTL_MS,
  ADMIN_COLLECTION,
  evaluateAdminAuthorization,
  isAdminRole,
  shouldBootstrapAdmin,
  type AdminEvaluation,
} from "./admin-core";
import type { AdminAuthorization, AdminRole } from "./types";

export interface AdminAuthIdentity {
  uid: string | null | undefined;
  email: string | null | undefined;
  displayName?: string | null;
  emailVerified?: boolean;
}

function normalizeAdminRecord(uid: string, raw: Record<string, any>): AdminAuthorization | null {
  if (!raw) return null;
  const role = isAdminRole(raw.role) ? (raw.role as AdminRole) : null;
  if (!role) return null;
  return {
    uid: String(raw.uid ?? uid),
    email: raw.email ?? null,
    displayName: raw.displayName ?? null,
    role,
    isActive: raw.isActive === true,
    createdAt: raw.createdAt ?? null,
    updatedAt: raw.updatedAt ?? null,
    createdBy: raw.createdBy ?? null,
  };
}

async function readRemoteAdmin(uid: string): Promise<AdminAuthorization | null> {
  const snap = await getDoc(doc(firestore, ADMIN_COLLECTION, uid));
  if (!snap.exists()) return null;
  return normalizeAdminRecord(uid, snap.data() as Record<string, any>);
}

async function readCachedAdmin(uid: string): Promise<{
  record: AdminAuthorization;
  expiresAt: Date;
} | null> {
  try {
    const [row] = (await db
      .select()
      .from(adminAuthorizations)
      .where(eq(adminAuthorizations.uid, uid))
      .limit(1)) as Array<typeof adminAuthorizations.$inferSelect>;
    if (!row) return null;
    return {
      record: {
        uid: row.uid,
        email: row.email,
        displayName: row.displayName,
        role: row.role,
        isActive: row.isActive,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      expiresAt: row.expiresAt,
    };
  } catch {
    return null;
  }
}

async function writeCachedAdmin(
  uid: string,
  record: AdminAuthorization,
  now: Date = new Date()
): Promise<void> {
  const expiresAt = new Date(now.getTime() + ADMIN_CACHE_TTL_MS);
  try {
    const values = {
      id: uid,
      uid,
      email: record.email,
      displayName: record.displayName ?? null,
      role: record.role,
      isActive: record.isActive,
      verifiedAt: now,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    };
    await db
      .insert(adminAuthorizations)
      .values(values)
      .onConflictDoUpdate({ target: adminAuthorizations.id, set: values });
  } catch (error) {
    console.warn("Failed to cache admin authorization", error);
  }
}

export async function clearCachedAdmin(uid?: string | null): Promise<void> {
  try {
    if (uid) {
      await db.delete(adminAuthorizations).where(eq(adminAuthorizations.uid, uid));
    } else {
      await db.delete(adminAuthorizations);
    }
  } catch {
    // best-effort
  }
}

export interface VerifyAdminResult extends AdminEvaluation {
  source: "remote" | "cache" | "bootstrap" | "denied";
  networkError?: string;
}

/**
 * Verifies administrator status against `admins/{uid}`. Falls back to a
 * short-lived local cache only when the network read fails (offline), and
 * the cache entry is still re-validated against uid/email/role/active/expiry.
 */
export async function verifyAdminAuthorization(
  identity: AdminAuthIdentity,
  now: Date = new Date()
): Promise<VerifyAdminResult> {
  const uid = identity.uid?.trim();
  if (!uid || uid === "local") {
    return { isAdmin: false, role: null, reason: "guest", record: null, source: "denied" };
  }

  let remoteRecord: AdminAuthorization | null = null;
  let networkError: string | undefined;
  try {
    remoteRecord = await readRemoteAdmin(uid);
  } catch (error) {
    networkError = error instanceof Error ? error.message : String(error);
  }

  if (networkError) {
    const cached = await readCachedAdmin(uid);
    if (!cached) {
      return {
        isAdmin: false,
        role: null,
        reason: "no_record",
        record: null,
        source: "cache",
        networkError,
      };
    }
    const evaluation = evaluateAdminAuthorization({
      authUid: uid,
      authEmail: identity.email,
      record: cached.record,
      now,
      fromCache: true,
      cacheExpiresAt: cached.expiresAt,
    });
    return { ...evaluation, source: evaluation.isAdmin ? "cache" : "denied", networkError };
  }

  if (!remoteRecord) {
    const shouldBootstrap = shouldBootstrapAdmin({
      uid,
      email: identity.email,
      emailVerified: identity.emailVerified === true,
      existingRecord: null,
    });
    if (shouldBootstrap) {
      const nowDate = now;
      const created: AdminAuthorization = {
        uid,
        email: (identity.email ?? "").trim().toLowerCase(),
        displayName: identity.displayName ?? null,
        role: "super_admin",
        isActive: true,
        createdBy: "bootstrap",
      };
      try {
        await setDoc(doc(firestore, ADMIN_COLLECTION, uid), {
          uid,
          email: created.email,
          displayName: created.displayName,
          role: "super_admin",
          isActive: true,
          createdAt: Timestamp.fromDate(nowDate),
          updatedAt: Timestamp.fromDate(nowDate),
          createdBy: "bootstrap",
        });
        await writeCachedAdmin(uid, created, nowDate);
        const evaluation = evaluateAdminAuthorization({
          authUid: uid,
          authEmail: identity.email,
          emailVerified: true,
          record: created,
          now,
        });
        return { ...evaluation, source: "bootstrap" };
      } catch (error) {
        networkError = error instanceof Error ? error.message : String(error);
        // Bootstrap write denied or offline: deny access (never trust email alone).
        await clearCachedAdmin(uid);
        return {
          isAdmin: false,
          role: null,
          reason: "no_record",
          record: null,
          source: "denied",
          networkError,
        };
      }
    }
    await clearCachedAdmin(uid);
    return { isAdmin: false, role: null, reason: "no_record", record: null, source: "denied" };
  }

  const evaluation = evaluateAdminAuthorization({
    authUid: uid,
    authEmail: identity.email,
    emailVerified: identity.emailVerified,
    record: remoteRecord,
    now,
  });
  if (evaluation.isAdmin) {
    await writeCachedAdmin(uid, remoteRecord, now);
    return { ...evaluation, source: "remote" };
  }
  await clearCachedAdmin(uid);
  return { ...evaluation, source: "denied" };
}

export async function listAdminRecords(): Promise<AdminAuthorization[]> {
  const snap = await getDocs(collection(firestore, ADMIN_COLLECTION));
  return snap.docs
    .map((d) => normalizeAdminRecord(d.id, d.data() as Record<string, any>))
    .filter((r): r is AdminAuthorization => r !== null);
}

export async function saveAdminRecord(input: {
  uid: string;
  email: string | null;
  displayName?: string | null;
  role: AdminRole;
  isActive: boolean;
  actorUid: string;
}): Promise<void> {
  const now = new Date();
  await setDoc(
    doc(firestore, ADMIN_COLLECTION, input.uid),
    {
      uid: input.uid,
      email: input.email ? input.email.trim().toLowerCase() : null,
      displayName: input.displayName ?? null,
      role: input.role,
      isActive: input.isActive,
      updatedAt: Timestamp.fromDate(now),
      createdBy: input.actorUid,
    },
    { merge: true }
  );
}

export async function removeAdminRecord(uid: string): Promise<void> {
  await deleteDoc(doc(firestore, ADMIN_COLLECTION, uid));
}

// Silence unused import in environments that tree-shake differently.
void and;
void generateUUID;
