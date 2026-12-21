import type {
  AppSettingsData,
  AppVersionRecord,
  InstalledAppInfo,
  ReleaseChannel,
  ReleasePlatform,
  UpdateDecision,
} from "./types";
import { isValidHttpUrl } from "./config-core";

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
  raw: string;
}

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;

/** Strict semantic version parser (no alphabetical comparison anywhere). */
export function parseVersion(version: string | null | undefined): ParsedVersion | null {
  if (typeof version !== "string") return null;
  const match = SEMVER_RE.exec(version.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
    raw: version.trim(),
  };
}

function comparePrerelease(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1; // release > prerelease
  if (b.length === 0) return -1;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const left = a[i];
    const right = b[i];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      const diff = Number(left) - Number(right);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (leftNumeric !== rightNumeric) {
      return leftNumeric ? -1 : 1;
    } else if (left !== right) {
      return left > right ? 1 : -1;
    }
  }
  return 0;
}

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left && !right) return 0;
  if (!left) return -1;
  if (!right) return 1;
  if (left.major !== right.major) return left.major > right.major ? 1 : -1;
  if (left.minor !== right.minor) return left.minor > right.minor ? 1 : -1;
  if (left.patch !== right.patch) return left.patch > right.patch ? 1 : -1;
  return comparePrerelease(left.prerelease, right.prerelease);
}

/** Version first, build number as tie-breaker (build numbers are numeric). */
export function compareReleaseVersions(
  a: Pick<AppVersionRecord, "version" | "buildNumber" | "releaseDate">,
  b: Pick<AppVersionRecord, "version" | "buildNumber" | "releaseDate">
): number {
  const semver = compareVersions(a.version, b.version);
  if (semver !== 0) return semver;
  const aBuild = a.buildNumber ?? 0;
  const bBuild = b.buildNumber ?? 0;
  if (aBuild !== bBuild) return aBuild > bBuild ? 1 : -1;
  const aDate = a.releaseDate?.getTime() ?? 0;
  const bDate = b.releaseDate?.getTime() ?? 0;
  return aDate === bDate ? 0 : aDate > bDate ? 1 : -1;
}

export function isVersionAtLeast(installed: string, minimum: string | null | undefined): boolean {
  if (!minimum) return true;
  return compareVersions(installed, minimum) >= 0;
}

export function isCompatibleRelease(
  release: AppVersionRecord,
  platform: InstalledAppInfo["platform"],
  channel: ReleaseChannel = "production"
): boolean {
  if (!release.isPublished) return false;
  if (release.platform !== "universal" && release.platform !== platform) return false;
  // A beta build never receives production-only releases by accident.
  if (channel === "development") return true;
  return release.releaseChannel === channel || release.releaseChannel === "production";
}

export function selectLatestCompatibleRelease(
  releases: AppVersionRecord[],
  platform: InstalledAppInfo["platform"],
  channel: ReleaseChannel = "production"
): AppVersionRecord | null {
  const compatible = releases.filter((r) => isCompatibleRelease(r, platform, channel));
  if (compatible.length === 0) return null;
  const sorted = [...compatible].sort(compareReleaseVersions);
  return sorted[sorted.length - 1] ?? null;
}

export function resolveUpdateAction(
  release: AppVersionRecord | null,
  platform: InstalledAppInfo["platform"]
): UpdateDecision["action"] {
  if (!release) return "none";
  if (isValidHttpUrl(release.storeUrl)) return "store";
  // Direct APK download is an explicit browser/download action, never an
  // automatic silent install. iOS must use the App Store.
  if (platform === "android" && isValidHttpUrl(release.downloadUrl)) return "download";
  if (platform === "web" && isValidHttpUrl(release.downloadUrl)) return "web";
  return "none";
}

/**
 * Compares the installed binary with published releases + the global policy.
 * Mandatory = release flag, global forceUpdate, or installed < minimum supported.
 */
export function evaluateUpdate(
  installed: InstalledAppInfo,
  releases: AppVersionRecord[],
  settings: AppSettingsData
): UpdateDecision {
  const latest = selectLatestCompatibleRelease(
    releases,
    installed.platform,
    installed.channel ?? "production"
  );
  const minimum = settings.minimumSupportedVersion ?? latest?.minimumSupportedVersion ?? null;

  if (!parseVersion(installed.version)) {
    return {
      status: "unsupported",
      latest,
      minimumSupportedVersion: minimum,
      currentVersion: installed.version,
      message: settings.updateMessage,
      action: resolveUpdateAction(latest, installed.platform),
      canPostpone: true,
    };
  }

  const belowMinimum = !isVersionAtLeast(installed.version, minimum);
  const newerRelease = latest ? compareVersions(latest.version, installed.version) > 0 : false;
  const newerBuild =
    latest &&
    latest.buildNumber != null &&
    installed.buildNumber != null &&
    compareVersions(latest.version, installed.version) === 0 &&
    latest.buildNumber > installed.buildNumber;

  if (!newerRelease && !newerBuild && !belowMinimum) {
    return {
      status: "up_to_date",
      latest,
      minimumSupportedVersion: minimum,
      currentVersion: installed.version,
      message: null,
      action: "none",
      canPostpone: true,
    };
  }

  const mandatory = !!(belowMinimum || settings.forceUpdate || latest?.isMandatory);

  return {
    status: mandatory ? "mandatory" : "optional",
    latest,
    minimumSupportedVersion: minimum,
    currentVersion: installed.version,
    message: settings.updateMessage ?? latest?.description ?? null,
    action: resolveUpdateAction(latest, installed.platform),
    canPostpone: !mandatory,
  };
}

export interface VersionValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateReleaseInput(input: {
  version?: string | null;
  title?: string | null;
  platform?: string | null;
  releaseChannel?: string | null;
  buildNumber?: number | null;
  downloadUrl?: string | null;
  storeUrl?: string | null;
  minimumSupportedVersion?: string | null;
}): VersionValidationResult {
  const errors: string[] = [];
  if (!input.version || !parseVersion(input.version)) errors.push("invalid_version");
  if (!input.title || input.title.trim().length === 0) errors.push("missing_title");
  const platforms: ReleasePlatform[] = ["android", "ios", "web", "universal"];
  if (!input.platform || !platforms.includes(input.platform as ReleasePlatform)) {
    errors.push("invalid_platform");
  }
  const channels: ReleaseChannel[] = ["production", "beta", "preview", "development"];
  if (input.releaseChannel && !channels.includes(input.releaseChannel as ReleaseChannel)) {
    errors.push("invalid_channel");
  }
  if (
    input.buildNumber != null &&
    (!Number.isInteger(input.buildNumber) || input.buildNumber < 1)
  ) {
    errors.push("invalid_build_number");
  }
  if (input.downloadUrl && !isValidHttpUrl(input.downloadUrl)) errors.push("invalid_download_url");
  if (input.storeUrl && !isValidHttpUrl(input.storeUrl)) errors.push("invalid_store_url");
  if (input.minimumSupportedVersion && !parseVersion(input.minimumSupportedVersion)) {
    errors.push("invalid_minimum_version");
  }
  return { valid: errors.length === 0, errors };
}
