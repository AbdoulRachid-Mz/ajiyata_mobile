import test from "node:test";
import assert from "node:assert/strict";
import {
  compareReleaseVersions,
  compareVersions,
  evaluateUpdate,
  isCompatibleRelease,
  isVersionAtLeast,
  parseVersion,
  resolveUpdateAction,
  selectLatestCompatibleRelease,
  validateReleaseInput,
} from "../../src/features/app-management/version-core.ts";
import { defaultAppSettings } from "../../src/features/app-management/config-core.ts";
import type {
  AppVersionRecord,
  InstalledAppInfo,
} from "../../src/features/app-management/types.ts";

const NOW = new Date("2026-12-18T12:00:00.000Z");

function release(overrides: Partial<AppVersionRecord> = {}): AppVersionRecord {
  return {
    id: "2.1.0-0-android-production",
    version: "2.1.0",
    buildNumber: 2,
    platform: "android",
    releaseChannel: "production",
    title: "Release 2.1.0",
    description: "New release",
    changelog: null,
    newFeatures: [],
    bugFixes: [],
    improvements: [],
    isMandatory: false,
    minimumSupportedVersion: null,
    downloadUrl: "https://example.com/app.apk",
    storeUrl: "https://play.google.com/store/apps/details?id=example",
    releaseDate: NOW,
    isPublished: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function installed(overrides: Partial<InstalledAppInfo> = {}): InstalledAppInfo {
  return { version: "2.0.0", buildNumber: 1, platform: "android", ...overrides };
}

test("parseVersion enforces strict semver", () => {
  assert.deepEqual(parseVersion("v2.0.0-beta.1+build.5"), {
    major: 2,
    minor: 0,
    patch: 0,
    prerelease: ["beta", "1"],
    raw: "v2.0.0-beta.1+build.5",
  });
  assert.equal(parseVersion("1.2"), null);
  assert.equal(parseVersion("1.2.3.4"), null);
  assert.equal(parseVersion("abc"), null);
  assert.equal(parseVersion(""), null);
  assert.equal(parseVersion(null), null);
});

test("compareVersions uses numeric ordering, not alphabetical", () => {
  assert.equal(compareVersions("1.2.3", "1.2.3"), 0);
  assert.equal(compareVersions("1.2.3", "1.2.4"), -1);
  assert.equal(compareVersions("1.10.0", "1.9.9"), 1);
  assert.equal(compareVersions("2.0.0", "2.0.0"), 0);
  assert.equal(compareVersions("10.0.0", "9.9.9"), 1);
  assert.equal(compareVersions("1.2.3+build1", "1.2.3+build2"), 0);
});

test("compareVersions orders prerelease identifiers per semver", () => {
  assert.equal(compareVersions("2.0.0", "2.0.0-beta"), 1);
  assert.equal(compareVersions("2.0.0-beta", "2.0.0"), -1);
  assert.equal(compareVersions("2.0.0-beta.2", "2.0.0-beta.10"), -1);
  assert.equal(compareVersions("2.0.0-alpha", "2.0.0-beta"), -1);
  assert.equal(compareVersions("2.0.0-1", "2.0.0-alpha"), -1);
  assert.equal(compareVersions("2.0.0-alpha.1", "2.0.0-alpha"), 1);
  assert.equal(compareVersions("invalid", "1.0.0"), -1);
  assert.equal(compareVersions("1.0.0", "invalid"), 1);
  assert.equal(compareVersions("invalid", "also-invalid"), 0);
});

test("compareReleaseVersions breaks ties with numeric build then date", () => {
  assert.equal(
    compareReleaseVersions(
      { version: "2.0.0", buildNumber: 10, releaseDate: NOW },
      { version: "2.0.0", buildNumber: 9, releaseDate: NOW }
    ),
    1
  );
  assert.equal(
    compareReleaseVersions(
      { version: "2.0.0", buildNumber: 9, releaseDate: new Date(NOW.getTime() + 1) },
      { version: "2.0.0", buildNumber: 9, releaseDate: NOW }
    ),
    1
  );
});

test("isVersionAtLeast treats missing minimum as compatible", () => {
  assert.equal(isVersionAtLeast("1.0.0", null), true);
  assert.equal(isVersionAtLeast("1.0.0", undefined), true);
  assert.equal(isVersionAtLeast("1.0.0", "2.0.0"), false);
  assert.equal(isVersionAtLeast("2.0.0", "2.0.0"), true);
});

test("release compatibility filters unpublished, platform and channel", () => {
  assert.equal(isCompatibleRelease(release({ isPublished: false }), "android"), false);
  assert.equal(isCompatibleRelease(release({ platform: "ios" }), "android"), false);
  assert.equal(isCompatibleRelease(release({ platform: "universal" }), "ios"), true);
  assert.equal(
    isCompatibleRelease(release({ releaseChannel: "production" }), "android", "beta"),
    true
  );
  assert.equal(
    isCompatibleRelease(release({ releaseChannel: "beta" }), "android", "production"),
    false
  );
  assert.equal(isCompatibleRelease(release({ releaseChannel: "beta" }), "android", "beta"), true);
  assert.equal(
    isCompatibleRelease(release({ releaseChannel: "preview" }), "android", "production"),
    false
  );
  assert.equal(
    isCompatibleRelease(release({ releaseChannel: "preview" }), "android", "development"),
    true
  );
});

test("selectLatestCompatibleRelease picks the highest eligible release", () => {
  const releases = [
    release({ id: "r1", version: "2.0.0", buildNumber: 1 }),
    release({ id: "r2", version: "2.10.0", buildNumber: 2 }),
    release({ id: "r3", version: "2.2.0", platform: "ios" }),
    release({ id: "r4", version: "9.0.0", isPublished: false }),
  ];
  const latest = selectLatestCompatibleRelease(releases, "android", "production");
  assert.equal(latest?.id, "r2");
  assert.equal(selectLatestCompatibleRelease([], "android", "production"), null);
});

test("resolveUpdateAction prefers store, then platform-specific download", () => {
  const store = "https://play.google.com/store/apps/details?id=example";
  const download = "https://example.com/app.apk";
  assert.equal(resolveUpdateAction(null, "android"), "none");
  assert.equal(
    resolveUpdateAction(release({ storeUrl: store, downloadUrl: download }), "android"),
    "store"
  );
  assert.equal(
    resolveUpdateAction(release({ storeUrl: null, downloadUrl: download }), "android"),
    "download"
  );
  assert.equal(
    resolveUpdateAction(release({ storeUrl: null, downloadUrl: download }), "ios"),
    "none"
  );
  assert.equal(
    resolveUpdateAction(release({ storeUrl: null, downloadUrl: download }), "web"),
    "web"
  );
  assert.equal(
    resolveUpdateAction(release({ storeUrl: "bad-url", downloadUrl: null }), "android"),
    "none"
  );
});

test("evaluateUpdate reports up_to_date when installed is current", () => {
  const decision = evaluateUpdate(
    installed({ version: "2.1.0", buildNumber: 2 }),
    [release()],
    defaultAppSettings(NOW)
  );
  assert.equal(decision.status, "up_to_date");
  assert.equal(decision.canPostpone, true);
  assert.equal(decision.action, "none");
});

test("evaluateUpdate reports optional update for a newer release", () => {
  const decision = evaluateUpdate(installed(), [release()], defaultAppSettings(NOW));
  assert.equal(decision.status, "optional");
  assert.equal(decision.canPostpone, true);
  assert.equal(decision.latest?.version, "2.1.0");
  assert.equal(decision.action, "store");
  assert.equal(decision.message, "New release");
});

test("evaluateUpdate forces mandatory update for mandatory release, forceUpdate or below minimum", () => {
  const mandatoryRelease = evaluateUpdate(
    installed(),
    [release({ isMandatory: true })],
    defaultAppSettings(NOW)
  );
  assert.equal(mandatoryRelease.status, "mandatory");
  assert.equal(mandatoryRelease.canPostpone, false);

  const settings = { ...defaultAppSettings(NOW), forceUpdate: true };
  const forced = evaluateUpdate(installed(), [release()], settings);
  assert.equal(forced.status, "mandatory");
  assert.equal(forced.canPostpone, false);

  const belowMinimum = evaluateUpdate(installed({ version: "1.9.0" }), [release()], {
    ...defaultAppSettings(NOW),
    minimumSupportedVersion: "2.0.0",
  });
  assert.equal(belowMinimum.status, "mandatory");
  assert.equal(belowMinimum.canPostpone, false);
});

test("evaluateUpdate uses release minimumSupportedVersion when settings does not define one", () => {
  const decision = evaluateUpdate(
    installed({ version: "1.0.0" }),
    [release({ minimumSupportedVersion: "1.5.0" })],
    defaultAppSettings(NOW)
  );
  assert.equal(decision.status, "mandatory");
  assert.equal(decision.minimumSupportedVersion, "1.5.0");
});

test("evaluateUpdate detects newer build number for same version", () => {
  const decision = evaluateUpdate(
    installed({ version: "2.1.0", buildNumber: 1 }),
    [release({ version: "2.1.0", buildNumber: 4 })],
    defaultAppSettings(NOW)
  );
  assert.equal(decision.status, "optional");
  assert.equal(decision.latest?.buildNumber, 4);
});

test("evaluateUpdate flags unsupported installed version", () => {
  const decision = evaluateUpdate(
    installed({ version: "banana" }),
    [release()],
    defaultAppSettings(NOW)
  );
  assert.equal(decision.status, "unsupported");
  assert.equal(decision.canPostpone, true);
});

test("evaluateUpdate prefers settings updateMessage over release description", () => {
  const settings = { ...defaultAppSettings(NOW), updateMessage: "Please update" };
  const decision = evaluateUpdate(installed(), [release()], settings);
  assert.equal(decision.message, "Please update");
});

test("validateReleaseInput accepts valid input and reports all errors", () => {
  assert.deepEqual(
    validateReleaseInput({
      version: "2.2.0",
      title: "Release",
      platform: "android",
      releaseChannel: "production",
      buildNumber: 3,
      downloadUrl: "https://example.com/app.apk",
      storeUrl: "https://play.google.com/store/apps/details?id=example",
      minimumSupportedVersion: "2.0.0",
    }),
    { valid: true, errors: [] }
  );

  const invalid = validateReleaseInput({
    version: "2.2",
    title: "   ",
    platform: "windows",
    releaseChannel: "nightly",
    buildNumber: 0,
    downloadUrl: "ftp://example.com/app.apk",
    storeUrl: "not-a-url",
    minimumSupportedVersion: "latest",
  });
  assert.equal(invalid.valid, false);
  assert.deepEqual(invalid.errors, [
    "invalid_version",
    "missing_title",
    "invalid_platform",
    "invalid_channel",
    "invalid_build_number",
    "invalid_download_url",
    "invalid_store_url",
    "invalid_minimum_version",
  ]);
});
