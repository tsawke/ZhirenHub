import manifest from "./release-manifest.json";
import type { AppRelease } from "./types";

export const APP_VERSION = manifest.currentVersion;
export const APP_RELEASES = manifest.releases as AppRelease[];

function releaseVersionParts(version: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/u.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function validRelease(value: unknown): value is AppRelease {
  if (!value || typeof value !== "object") return false;
  const release = value as Partial<AppRelease>;
  return Boolean(
    typeof release.version === "string" &&
      releaseVersionParts(release.version) &&
      typeof release.date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/u.test(release.date) &&
      ["initial", "patch", "minor"].includes(String(release.type)) &&
      typeof release.title === "string" &&
      release.title.trim() &&
      Array.isArray(release.changes) &&
      release.changes.every((change) => typeof change === "string" && change.trim())
  );
}

function compareReleaseVersions(left: AppRelease, right: AppRelease) {
  const leftParts = releaseVersionParts(left.version) ?? [0, 0, 0];
  const rightParts = releaseVersionParts(right.version) ?? [0, 0, 0];
  for (let index = 0; index < leftParts.length; index += 1) {
    const difference = rightParts[index]! - leftParts[index]!;
    if (difference !== 0) return difference;
  }
  return right.date.localeCompare(left.date);
}

export function mergeAppReleases(
  remoteReleases: readonly unknown[],
  builtInReleases: readonly AppRelease[] = APP_RELEASES
): AppRelease[] {
  const releasesByVersion = new Map<string, AppRelease>();
  for (const release of remoteReleases) {
    if (validRelease(release)) releasesByVersion.set(release.version, release);
  }
  for (const release of builtInReleases) {
    if (validRelease(release)) releasesByVersion.set(release.version, release);
  }
  return [...releasesByVersion.values()].sort(compareReleaseVersions);
}
