/**
 * Firestore Emulator security scenarios for Ajiya Ta (REST-based, no extra deps).
 *
 * Prereqs: Firebase CLI available (e.g. `npx --yes firebase-tools emulators:start
 * --only auth,firestore --project ajiya-emulator`) and Java 17+.
 *
 * Run:  node scripts/firestore-emulator-test.mjs
 * Env:  FIRESTORE_EMULATOR_HOST (default http://127.0.0.1:18080)
 *       FIREBASE_AUTH_EMULATOR_HOST (default http://127.0.0.1:19099)
 *       FIREBASE_PROJECT_ID (default ajiya-emulator)
 *
 * Exits non-zero if any scenario fails. This is an emulator-only check: it
 * never touches a production project.
 */

const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || "http://127.0.0.1:18080";
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || "http://127.0.0.1:19099";
const PROJECT = process.env.FIREBASE_PROJECT_ID || "ajiya-emulator";
const API_KEY = "fake-api-key";

let failures = 0;
function check(name, ok, detail = "") {
  const status = ok ? "PASS" : "FAIL";
  if (!ok) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` — ${detail}` : ""}`);
}

async function signUp(email) {
  const res = await fetch(
    `${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "password123", returnSecureToken: true }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.idToken || !body.localId) {
    throw new Error(`signUp failed for ${email}: HTTP ${res.status} ${JSON.stringify(body)}`);
  }
  return { email, uid: body.localId, token: body.idToken };
}

function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return { integerValue: String(Math.trunc(value)) };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  const fields = {};
  for (const [k, v] of Object.entries(value)) fields[k] = encodeValue(v);
  return { mapValue: { fields } };
}

function encodeFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = encodeValue(v);
  return fields;
}

async function fsRequest(method, path, token, fields) {
  const url = `${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: fields ? JSON.stringify({ fields: encodeFields(fields) }) : undefined,
  });
  return res.status;
}

const now = new Date();
const aggregate = (uid, sequence, totalAppOpens, extra = {}) => ({
  firebaseUid: uid,
  totalAppOpens,
  totalSessions: totalAppOpens,
  totalActiveDays: 1,
  activeDays: { "2026-12-18": true },
  firstSeenAt: now,
  lastOpenAt: now,
  lastActiveAt: now,
  byPlatform: { android: totalAppOpens },
  byVersion: { "2.0.0": totalAppOpens },
  installationId: "install-emulator-1",
  platform: "android",
  appVersion: "2.0.0",
  buildNumber: "1",
  lastAppliedBatchId: `batch-${sequence}-abcdef`,
  lastAppliedSequence: sequence,
  updatedAt: now,
  ...extra,
});

async function main() {
  const alice = await signUp("alice@emulator.test");
  const bob = await signUp("bob@emulator.test");
  console.log(`Emulator users: alice=${alice.uid} bob=${bob.uid}`);

  // 1. Unauthenticated write to an aggregate doc is denied.
  let status = await fsRequest(
    "PATCH",
    `users_usages/${alice.uid}`,
    null,
    aggregate(alice.uid, 1, 3)
  );
  check("unauthenticated cannot create users_usages doc", status === 403, `HTTP ${status}`);

  // 2. Owner creates their aggregate (sequence 1).
  status = await fsRequest(
    "PATCH",
    `users_usages/${alice.uid}`,
    alice.token,
    aggregate(alice.uid, 1, 3)
  );
  check("owner creates own aggregate", status === 200, `HTTP ${status}`);

  // 3. Owner applies the next batch (sequence 2, monotonic totals).
  status = await fsRequest(
    "PATCH",
    `users_usages/${alice.uid}`,
    alice.token,
    aggregate(alice.uid, 2, 8)
  );
  check("owner applies next sequenced batch", status === 200, `HTTP ${status}`);

  // 4. Stale sequence retry is denied by rules (no double counting).
  status = await fsRequest(
    "PATCH",
    `users_usages/${alice.uid}`,
    alice.token,
    aggregate(alice.uid, 1, 999)
  );
  check("stale sequence update is denied", status === 403, `HTTP ${status}`);

  // 5. Decreasing lifetime counter is denied.
  status = await fsRequest(
    "PATCH",
    `users_usages/${alice.uid}`,
    alice.token,
    aggregate(alice.uid, 3, 1)
  );
  check("decreasing totalAppOpens is denied", status === 403, `HTTP ${status}`);

  // 6. Another user cannot read or write Alice's aggregate.
  status = await fsRequest("GET", `users_usages/${alice.uid}`, bob.token);
  check("non-owner cannot read aggregate", status === 403, `HTTP ${status}`);
  status = await fsRequest(
    "PATCH",
    `users_usages/${alice.uid}`,
    bob.token,
    aggregate(alice.uid, 3, 50)
  );
  check("non-owner cannot write aggregate", status === 403, `HTTP ${status}`);

  // 7. Bob can create and read his own aggregate; clients cannot delete.
  status = await fsRequest("PATCH", `users_usages/${bob.uid}`, bob.token, aggregate(bob.uid, 1, 1));
  check("second user creates own aggregate", status === 200, `HTTP ${status}`);
  status = await fsRequest("DELETE", `users_usages/${alice.uid}`, alice.token);
  check("client delete of aggregate is denied", status === 403, `HTTP ${status}`);

  // 8. Feedback: owner create OK, other read denied, delete denied.
  const feedback = {
    id: "feedback-emulator-1",
    ownerUid: alice.uid,
    stars: 5,
    comment: "Great app",
    context: "about",
    createdAt: "2026-12-18T00:00:00.000Z",
    appVersion: "2.0.0",
    platform: "android",
    synced: true,
    uploadedAt: now,
  };
  status = await fsRequest("PATCH", "users_feedback/feedback-emulator-1", alice.token, feedback);
  check("owner creates feedback", status === 200, `HTTP ${status}`);
  status = await fsRequest("GET", "users_feedback/feedback-emulator-1", bob.token);
  check("non-owner cannot read feedback", status === 403, `HTTP ${status}`);
  status = await fsRequest("DELETE", "users_feedback/feedback-emulator-1", alice.token);
  check("client delete of feedback is denied", status === 403, `HTTP ${status}`);

  // 9. Push token registry: owner only.
  const tokenDoc = {
    token: "fcm-token-alice-1",
    device: "Pixel",
    platform: "android",
    createdAt: now,
    updatedAt: now,
    isActive: true,
  };
  status = await fsRequest(
    "PATCH",
    `users/${alice.uid}/tokens/fcm-token-alice-1`,
    alice.token,
    tokenDoc
  );
  check("owner registers push token", status === 200, `HTTP ${status}`);
  status = await fsRequest("GET", `users/${alice.uid}/tokens/fcm-token-alice-1`, bob.token);
  check("non-owner cannot read push token", status === 403, `HTTP ${status}`);

  // 10. Auth profile doc keyed by uid.
  const profile = {
    uid: alice.uid,
    email: alice.email,
    displayName: "Alice",
    photoURL: null,
    phoneNumber: null,
    createdAt: now,
    updatedAt: now,
    isActive: true,
  };
  status = await fsRequest("PATCH", `users/${alice.uid}`, alice.token, profile);
  check("owner creates auth profile", status === 200, `HTTP ${status}`);

  // 11. Self-elevation to admin is denied for a normal user.
  status = await fsRequest("PATCH", `admins/${alice.uid}`, alice.token, {
    uid: alice.uid,
    email: alice.email,
    role: "super_admin",
    isActive: true,
    createdBy: alice.uid,
  });
  check("normal user cannot self-create admin record", status === 403, `HTTP ${status}`);

  // 12. Unknown paths are denied by default.
  status = await fsRequest("PATCH", "no_such_collection/doc1", alice.token, { userId: alice.uid });
  check("unknown collection is denied by default", status === 403, `HTTP ${status}`);

  // 13. Public settings read is allowed shape-wise (404 if absent, never 403 for global).
  status = await fsRequest("GET", "app_settings/global", null);
  check("public settings read is not denied", status === 200 || status === 404, `HTTP ${status}`);

  console.log(
    failures === 0 ? "\nALL EMULATOR SCENARIOS PASS" : `\n${failures} SCENARIO(S) FAILED`
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("Emulator test crashed:", error);
  process.exit(2);
});
