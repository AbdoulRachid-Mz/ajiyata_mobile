/**
 * Central canonical profile resolution for Firestore `users/{firebaseUid}`.
 *
 * Every authentication path (e-mail/password, Google, session restore)
 * funnels through here instead of ad-hoc get-then-set writes:
 *  - the document id is ALWAYS the Firebase UID (never a local UUID, never
 *    the e-mail), so reinstalls and second devices converge on one document;
 *  - application happens inside a Firestore transaction on that single ref,
 *    so concurrent initialisations serialize instead of racing to create
 *    two profiles;
 *  - when the canonical document is missing, identity-bound legacy documents
 *    (owner field already equals the UID) may fill gaps via profile-core's
 *    prudent classification; ambiguous e-mail matches are reported, never
 *    merged or deleted.
 *
 * Legacy documents are never deleted by this resolver. Consolidation of
 * historical duplicates beyond gap-filling is a separate, manual operation
 * (see USER-IDENTITY-CONSOLIDATION-REPORT.md).
 */
import { firestore } from "@/configs/firebase/config";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  Timestamp,
  where,
  type DocumentData,
} from "firebase/firestore";
import {
  classifyLegacyCandidates,
  mergeCanonicalProfile,
  normalizeEmail,
  pickLegacyBase,
  type CanonicalAuthIdentity,
  type LegacyProfileCandidate,
} from "./profile-core";

export type { CanonicalAuthIdentity };

export interface ResolveProfileResult {
  uid: string;
  /** Full canonical profile data (timestamps as Date). */
  profile: Record<string, unknown>;
  /** True when this call created the canonical document. */
  created: boolean;
  /** Legacy candidate doc ids examined (never deleted by the resolver). */
  legacyCandidateIds: string[];
  /** Legacy docs whose e-mail matches but must be resolved manually. */
  ambiguousIds: string[];
  /** Legacy doc whose fields filled gaps in the canonical profile, if any. */
  mergedLegacyId: string | null;
}

const DATE_FIELDS = [
  "createdAt",
  "updatedAt",
  "lastLoginAt",
  "deletedAt",
  "lastSyncedAt",
  "syncedAt",
];

function toPlainProfile(data: DocumentData): Record<string, unknown> {
  const result: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  for (const key of DATE_FIELDS) {
    const value = result[key] as { toDate?: unknown } | undefined;
    if (value && typeof value.toDate === "function") {
      const converted = (value.toDate as () => Date)();
      if (converted instanceof Date) result[key] = converted;
    }
  }
  return result;
}

function toFirestoreData(data: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    result[key] = value instanceof Date ? Timestamp.fromDate(value) : value;
  }
  return result;
}

async function findLegacyCandidates(
  identity: CanonicalAuthIdentity
): Promise<LegacyProfileCandidate[]> {
  const uid = identity.uid.trim();
  const byId = new Map<string, LegacyProfileCandidate>();
  const runQuery = async (field: string, value: string) => {
    try {
      const snap = await getDocs(query(collection(firestore, "users"), where(field, "==", value)));
      for (const docSnap of snap.docs) {
        if (docSnap.id === uid || byId.has(docSnap.id)) continue;
        byId.set(docSnap.id, { id: docSnap.id, data: toPlainProfile(docSnap.data()) });
      }
    } catch {
      // Some discovery queries may be denied by rules (e.g. ownerless docs);
      // that only narrows detection, identity-bound queries still apply.
    }
  };

  await runQuery("userId", uid);
  await runQuery("firebaseUid", uid);
  const normalized = normalizeEmail(identity.email);
  const emailVariants = new Set<string>();
  if (identity.email?.trim()) emailVariants.add(identity.email.trim());
  if (normalized) emailVariants.add(normalized);
  for (const variant of emailVariants) {
    await runQuery("email", variant);
  }
  return [...byId.values()];
}

/**
 * Resolves (creating if needed) the canonical Firestore profile for an
 * authenticated Firebase identity. Idempotent and transaction-safe: calling
 * it any number of times, from any number of entry points, converges on the
 * single `users/{uid}` document. Returns null when the uid is missing.
 */
export async function resolveOrCreateUserProfile(
  input: CanonicalAuthIdentity
): Promise<ResolveProfileResult | null> {
  const uid = typeof input?.uid === "string" ? input.uid.trim() : "";
  if (!uid) return null;
  const identity: CanonicalAuthIdentity = { ...input, uid };
  const now = new Date();
  const profileRef = doc(firestore, "users", uid);

  // Fast path check + legacy discovery only when the canonical doc is absent.
  const preliminary = await getDoc(profileRef).catch(() => null);
  const candidates = preliminary?.exists() ? [] : await findLegacyCandidates(identity);
  const classification = classifyLegacyCandidates(candidates, identity);
  const legacyBase = preliminary?.exists() ? null : pickLegacyBase(candidates, classification);

  let created = false;
  let mergedData: Record<string, unknown> = {};
  await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(profileRef);
    const existing = snap.exists() ? toPlainProfile(snap.data()) : null;
    const merged = mergeCanonicalProfile(existing, identity, legacyBase?.data ?? null, now);
    created = merged.created;
    mergedData = merged.data;
    if (merged.created) {
      tx.set(profileRef, toFirestoreData(merged.data));
    } else if (merged.changedFields.length > 0) {
      const patch: Record<string, unknown> = {};
      for (const field of merged.changedFields) patch[field] = merged.data[field];
      tx.update(profileRef, toFirestoreData(patch));
    }
  });

  return {
    uid,
    profile: mergedData,
    created,
    legacyCandidateIds: candidates.map((c) => c.id),
    ambiguousIds: classification.ambiguousIds,
    mergedLegacyId: legacyBase?.id ?? null,
  };
}
