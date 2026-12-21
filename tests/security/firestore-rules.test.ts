import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const rules = fs.readFileSync("firestore.rules", "utf8");

function functionBody(name: string): string {
  const match = new RegExp(`function ${name}\\([^)]*\\)\\s*\\{([\\s\\S]*?)\\n\\s*\\}`).exec(rules);
  assert.ok(match, `function ${name} missing from firestore.rules`);
  return match[1];
}

function blockAfter(needle: string, length = 1200): string {
  const index = rules.indexOf(needle);
  assert.ok(index >= 0, `missing rules block: ${needle}`);
  return rules.slice(index, index + length);
}

test("firestore rules keep deny-by-default and legacy owner-scoped rules", () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(
    rules,
    /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/s
  );
  for (const collection of [
    "users",
    "accounts",
    "transactions",
    "categories",
    "budgets",
    "saving_goals",
    "saving_goal_entries",
    "transfers",
    "attachments",
    "settings",
  ]) {
    assert.ok(
      rules.includes(`match /${collection}/{docId}`),
      `owner rule for ${collection} preserved`
    );
  }
  const ownerUpdateRules = rules.match(/allow update: if ownsExisting\(\) && ownsIncoming\(\);/g);
  // 9 business collections (users now has its own validated match below).
  assert.ok((ownerUpdateRules?.length ?? 0) >= 9);
  assert.equal(/allow\s+(read,\s*write|write)\s*:\s*if\s+true/.test(rules), false);
});

test("admin authorization trusts admins/{uid}, not client email claims", () => {
  const adminBlock = blockAfter("match /admins/{adminUid}", 1200);
  assert.match(
    adminBlock,
    /allow get: if signedIn\(\) && \(request\.auth\.uid == adminUid \|\| isAdmin\(\)\);/
  );
  assert.match(adminBlock, /allow list: if isAdmin\(\);/);
  assert.match(adminBlock, /allow delete: if isSuperAdmin\(\) && request\.auth\.uid != adminUid;/);

  const isAdmin = functionBody("isAdmin");
  assert.match(isAdmin, /exists\(adminPath\(request\.auth\.uid\)\)/);
  assert.match(isAdmin, /adminData\(\)\.isActive == true/);
  assert.equal(/email/i.test(isAdmin), false, "isAdmin must not trust email");

  const role = functionBody("adminRole");
  assert.match(role, /adminData\(\)\.role/);

  const bootstrap = functionBody("isValidBootstrap");
  assert.match(bootstrap, /request\.auth\.uid == adminUid/);
  assert.match(bootstrap, /isInitialOwnerEmail\(\)/);
  assert.match(bootstrap, /request\.resource\.data\.role == "super_admin"/);
  assert.match(bootstrap, /request\.resource\.data\.createdBy == "bootstrap"/);

  const ownerEmail = functionBody("isInitialOwnerEmail");
  assert.match(ownerEmail, /email_verified == true/);
  assert.match(ownerEmail, /request\.auth\.token\.email\.lower\(\) == "rashwrightmz@gmail\.com"/);
});

test("public config is readable by all and writable only by permitted admins", () => {
  const settingsBlock = blockAfter("match /app_settings/{docId}", 400);
  assert.match(settingsBlock, /allow read: if docId == "global";/);
  assert.match(settingsBlock, /allow create, update: if canManageSettings\(\)/);
  assert.match(settingsBlock, /allow delete: if false;/);

  const versionsBlock = blockAfter("match /app_versions/{versionId}", 400);
  assert.match(versionsBlock, /allow read: if true;/);
  assert.match(versionsBlock, /allow create, update: if canManageSettings\(\)/);
  assert.match(versionsBlock, /allow delete: if canManageSettings\(\);/);

  const announcementsBlock = blockAfter("match /app_announcements/{announcementId}", 400);
  assert.match(announcementsBlock, /allow read: if true;/);
  assert.match(announcementsBlock, /allow create, update: if canManageAnnouncements\(\)/);
  assert.match(announcementsBlock, /allow delete: if canManageAnnouncements\(\);/);

  const statsBlock = blockAfter("match /app_statistics/{statId}", 200);
  assert.match(statsBlock, /allow read: if isAdmin\(\);/);
  assert.match(statsBlock, /allow write: if false;/);
});

test("usage aggregate is owner-scoped by doc id, sequenced and never client-deletable", () => {
  const validation = functionBody("validUsageAggregateFields");
  assert.match(validation, /d\.keys\(\)\.hasOnly\(\[/);
  assert.match(validation, /d\.firebaseUid is string/);
  assert.match(validation, /d\.totalAppOpens is int/);
  assert.match(validation, /d\.totalSessions is int/);
  assert.match(validation, /d\.activeDays is map/);
  assert.match(validation, /d\.lastAppliedSequence is int/);
  assert.match(validation, /d\.lastAppliedBatchId\.matches/);
  assert.match(validation, /d\.updatedAt is timestamp/);

  const block = blockAfter("match /users_usages/{uid}", 2600);
  assert.match(block, /allow get: if signedIn\(\)/);
  assert.match(block, /request\.auth\.uid == uid/);
  assert.match(block, /allow list: if isAdmin\(\);/);
  assert.match(block, /allow create: if signedIn\(\)/);
  assert.match(block, /validUsageAggregateFields\(request\.resource\.data\)/);
  assert.match(block, /lastAppliedSequence > resource\.data\.lastAppliedSequence/);
  assert.match(block, /totalAppOpens >= resource\.data\.totalAppOpens/);
  assert.match(block, /totalSessions >= resource\.data\.totalSessions/);
  assert.match(block, /allow delete: if false;/);
  assert.equal(/allow create: if true/.test(block), false);
  assert.equal(/\{eventId\}/.test(block), false, "no per-event usage documents");

  const processed = blockAfter("match /usage_processed/{uid}", 300);
  assert.match(processed, /allow read: if isAdmin\(\);/);
  assert.match(processed, /allow write: if false;/);
});

test("push tokens and auth profile are owner-scoped", () => {
  const tokens = blockAfter("match /users/{userId}/tokens/{tokenId}", 1200);
  assert.match(tokens, /allow get, list: if signedIn\(\) && request\.auth\.uid == userId;/);
  assert.match(
    tokens,
    /allow create: if signedIn\(\) && request\.auth\.uid == userId && isValidToken\(\);/
  );
  assert.match(tokens, /d\.token == tokenId/);

  const profileExisting = functionBody("ownsProfileExisting");
  assert.match(profileExisting, /'userId' in resource\.data/);
  assert.match(profileExisting, /'uid' in resource\.data/);
  const profileIncoming = functionBody("ownsProfileIncoming");
  assert.match(profileIncoming, /'userId' in request\.resource\.data/);
  assert.match(profileIncoming, /'uid' in request\.resource\.data/);

  // Single hardened users match: immutable identity fields, no role promotion.
  const usersMatches = rules.match(/match \/users\/\{docId\}/g) ?? [];
  assert.equal(usersMatches.length, 1, "exactly one users/{docId} match");
  const identityFields = functionBody("validUserIdentityFields");
  assert.match(identityFields, /d\.uid == request\.auth\.uid/);
  assert.match(identityFields, /d\.userId == request\.auth\.uid/);
  assert.match(identityFields, /d\.role == "user"/);
  const usersBlock = blockAfter("match /users/{docId}", 1400);
  assert.match(usersBlock, /validUserIdentityFields\(request\.resource\.data, docId\)/);
  assert.match(usersBlock, /hasAny\(\["uid", "userId", "firebaseUid"\]\)/);
  assert.match(usersBlock, /emailChangeStaysCoherent\(\)/);
});

test("cloud restore points are private and chunks immutable", () => {
  const metaBlock = blockAfter("match /users/{userId}/restore_points/{restorePointId}", 1900);
  assert.match(metaBlock, /request\.auth\.uid == userId/);
  assert.match(metaBlock, /resource\.data\.ownerUid == userId/);
  assert.match(metaBlock, /allow create: if signedIn\(\)/);
  assert.match(metaBlock, /validRestoreMeta\(restorePointId, true\)/);
  assert.match(
    metaBlock,
    /request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasOnly\(\["status", "updatedAt"\]\)/
  );

  const chunkBlock = blockAfter("match /chunks/{chunkId}", 1200);
  assert.match(chunkBlock, /d\.ownerUid == userId/);
  assert.match(chunkBlock, /d\.restorePointId == restorePointId/);
  assert.match(
    chunkBlock,
    /d\.keys\(\)\.hasOnly\(\["index", "dataBase64", "byteLength", "checksum", "ownerUid", "restorePointId"\]\)/
  );
  assert.match(chunkBlock, /d\.byteLength <= 262144/);
  assert.match(chunkBlock, /d\.dataBase64\.size\(\) <= 400000/);
  assert.match(chunkBlock, /allow create: if isValidChunk\(\);/);
  assert.match(chunkBlock, /allow update: if false;/);
  assert.equal(/allow update: if true/.test(chunkBlock), false);
});

test("rating feedback is owner-scoped, validated and never deletable by clients", () => {
  const validation = functionBody("validOwnFeedback");
  assert.match(validation, /d\.ownerUid == request\.auth\.uid/);
  assert.match(validation, /d\.stars is int/);
  assert.match(validation, /d\.stars >= 1/);
  assert.match(validation, /d\.stars <= 5/);
  assert.match(validation, /d\.comment\.size\(\) <= 1000/);
  assert.match(validation, /d\.synced == true/);

  const block = blockAfter("match /users_feedback/{feedbackId}", 800);
  assert.match(
    block,
    /allow get, list: if signedIn\(\) && resource\.data\.ownerUid == request\.auth\.uid;/
  );
  assert.match(block, /allow create: if validOwnFeedback\(feedbackId\);/);
  assert.match(block, /allow update: if signedIn\(\)/);
  assert.match(block, /allow delete: if false;/);
  assert.equal(/allow create: if true/.test(block), false);
});

test("usage aggregation Cloud Function source is server-only and idempotent", () => {
  const source = fs.readFileSync("functions/src/index.ts", "utf8");
  assert.match(source, /document:\s*"users_usages\/\{uid\}"/);
  assert.match(source, /collection\("app_statistics"\)\.doc\("global"\)/);
  assert.match(source, /collection\("usage_processed"\)\.doc\(uid\)/);
  assert.match(source, /sequence <= prevSequence/);
  assert.match(source, /FieldValue\.increment\(opensDelta\)/);
  assert.match(source, /from "firebase-admin\/app"/);
  assert.equal(/from "firebase\//.test(source), false, "function must not import client SDK");
  assert.equal(/EXPO_PUBLIC/.test(source), false);
});
