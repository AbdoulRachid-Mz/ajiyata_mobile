/**
 * Pure canonical-profile logic for the Firestore `users` collection.
 *
 * Identity rule: the Firebase UID is the only primary identity. The remote
 * profile document is always `users/{firebaseUid}`; a local SQLite UUID is
 * never a remote identity, and e-mail is only a secondary matching signal.
 * Kept free of Firebase/RN imports so every rule here is unit-testable.
 */

export interface CanonicalAuthIdentity {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
  phoneNumber?: string | null;
  /** From the authenticated Firebase user/token — never from client fields. */
  emailVerified?: boolean;
}

export interface LegacyProfileCandidate {
  id: string;
  data: Record<string, unknown>;
}

export interface CandidateClassification {
  /** Docs bound to this identity by an owner field (userId/uid/firebaseUid). */
  identityBoundIds: string[];
  /** Single ownerless e-mail match that may be merged (verified e-mail only). */
  mergeableByEmailId: string | null;
  /** E-mail matches that must NOT be auto-merged (conflicts or unverified). */
  ambiguousIds: string[];
  unrelatedIds: string[];
}

/** Trim + lowercase + basic format validation. No provider-specific rewrites. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized.length > 320) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return null;
  return normalized;
}

function ownerField(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function hasConflictingOwner(data: Record<string, unknown>, uid: string): boolean {
  return (["userId", "uid", "firebaseUid"] as const).some((key) => {
    const owner = ownerField(data, key);
    return owner != null && owner !== uid;
  });
}

function isIdentityBound(data: Record<string, unknown>, uid: string): boolean {
  return (["userId", "uid", "firebaseUid"] as const).some((key) => ownerField(data, key) === uid);
}

/**
 * Classifies legacy profile documents found for an identity.
 * - Identity-bound docs (an owner field already equals the Firebase UID) are
 *   safe merge sources: the linkage is proven by ownership, not by e-mail.
 * - Ownerless docs matching the normalized e-mail may merge only when the
 *   e-mail is verified AND there is exactly one such candidate.
 * - Everything else that matches the e-mail is reported as ambiguous and is
 *   never merged or claimed.
 */
export function classifyLegacyCandidates(
  candidates: LegacyProfileCandidate[],
  identity: CanonicalAuthIdentity
): CandidateClassification {
  const uid = identity.uid.trim();
  const targetEmail = normalizeEmail(identity.email);
  const identityBoundIds: string[] = [];
  const emailOnlyIds: string[] = [];
  const ambiguousIds: string[] = [];
  const unrelatedIds: string[] = [];

  for (const candidate of candidates) {
    const data = candidate.data ?? {};
    if (candidate.id === uid) continue; // the canonical doc itself
    if (isIdentityBound(data, uid) && !hasConflictingOwner(data, uid)) {
      identityBoundIds.push(candidate.id);
      continue;
    }
    const candidateEmail = normalizeEmail(data.email);
    const emailMatches = targetEmail != null && candidateEmail === targetEmail;
    if (!emailMatches) {
      unrelatedIds.push(candidate.id);
    } else if (hasConflictingOwner(data, uid)) {
      ambiguousIds.push(candidate.id);
    } else if (
      ownerField(data, "userId") == null &&
      ownerField(data, "uid") == null &&
      ownerField(data, "firebaseUid") == null
    ) {
      emailOnlyIds.push(candidate.id);
    } else {
      ambiguousIds.push(candidate.id);
    }
  }

  let mergeableByEmailId: string | null = null;
  if (identity.emailVerified === true && emailOnlyIds.length === 1) {
    mergeableByEmailId = emailOnlyIds[0];
  } else {
    ambiguousIds.push(...emailOnlyIds);
  }

  return { identityBoundIds, mergeableByEmailId, ambiguousIds, unrelatedIds };
}

function candidateTime(data: Record<string, unknown>): number {
  const raw = data.updatedAt ?? data.lastLoginAt ?? data.createdAt;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (raw && typeof raw === "object" && "toDate" in raw) {
    const converted = (raw as { toDate?: unknown }).toDate;
    if (typeof converted === "function") {
      const date = (converted as () => Date)();
      return date instanceof Date ? date.getTime() : 0;
    }
  }
  return 0;
}

/**
 * Builds the legacy base whose fields may fill gaps in the canonical
 * profile: all eligible candidates (identity-bound, plus the sole verified
 * e-mail candidate) merged oldest-to-newest so newer values win per field
 * without losing fields only older documents carried. Returns null when
 * nothing may be merged.
 */
export function pickLegacyBase(
  candidates: LegacyProfileCandidate[],
  classification: CandidateClassification
): LegacyProfileCandidate | null {
  const eligibleIds = new Set<string>([
    ...classification.identityBoundIds,
    ...(classification.mergeableByEmailId ? [classification.mergeableByEmailId] : []),
  ]);
  const eligible = candidates
    .filter((candidate) => eligibleIds.has(candidate.id))
    .sort((a, b) => {
      const byTime = candidateTime(a.data ?? {}) - candidateTime(b.data ?? {});
      return byTime !== 0 ? byTime : a.id.localeCompare(b.id);
    });
  if (eligible.length === 0) return null;
  const merged: Record<string, unknown> = {};
  for (const candidate of eligible) {
    for (const [key, value] of Object.entries(candidate.data ?? {})) {
      if (value !== undefined && value !== null && value !== "") merged[key] = value;
    }
  }
  return { id: eligible[eligible.length - 1].id, data: merged };
}

export interface MergeCanonicalResult {
  /** Full canonical document data (Date values for known timestamp fields). */
  data: Record<string, unknown>;
  created: boolean;
  /** Fields whose value differs from `existing` (all fields when created). */
  changedFields: string[];
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function firstPresentString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/**
 * Merges auth identity + existing canonical doc + optional legacy base into
 * the canonical profile. Precedence for business fields: existing canonical
 * > legacy base; empty/null incoming values never erase stored data. Auth
 * fields (e-mail/displayName/photo/phone) update only from non-empty values.
 * Identity fields are always pinned to the Firebase UID and `role` is forced
 * to "user" (admin authority lives in `admins/{uid}`, never in the profile).
 */
export function mergeCanonicalProfile(
  existing: Record<string, unknown> | null,
  identity: CanonicalAuthIdentity,
  legacyBase: Record<string, unknown> | null,
  now: Date = new Date()
): MergeCanonicalResult {
  const uid = identity.uid.trim();
  const result: Record<string, unknown> = {};

  // Legacy fields first, then existing canonical fields win when present.
  for (const source of [legacyBase, existing]) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source)) {
      if (key === "id") continue; // re-pinned below
      if (isPresent(value)) result[key] = value;
    }
  }

  result.id = uid;
  result.uid = uid;
  result.userId = uid;
  result.firebaseUid = uid;

  const email = normalizeEmail(identity.email) ?? normalizeEmail(result.email);
  if (email) result.email = email;
  else if (result.email != null) delete result.email;

  const displayName =
    firstPresentString(identity.displayName, result.displayName, result.name) ?? "Utilisateur";
  result.displayName = displayName;
  if (!isPresent(result.name)) result.name = displayName;

  const photoURL = firstPresentString(identity.photoURL, result.photoURL);
  if (photoURL) result.photoURL = photoURL;
  const phoneNumber = firstPresentString(identity.phoneNumber, result.phoneNumber);
  if (phoneNumber) result.phoneNumber = phoneNumber;

  result.role = "user";
  if (typeof result.isActive !== "boolean") result.isActive = true;
  if (!isPresent(result.createdAt)) result.createdAt = now;
  result.updatedAt = now;
  result.lastLoginAt = now;

  const changedFields = existing
    ? Object.keys(result).filter(
        (key) => JSON.stringify(result[key]) !== JSON.stringify(existing[key])
      )
    : Object.keys(result);
  return { data: result, created: !existing, changedFields };
}
