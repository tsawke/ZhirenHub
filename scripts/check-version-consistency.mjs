import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const manifestPath = "packages/contracts/src/release-manifest.json";
const packagePaths = [
  "package.json",
  "apps/admin/package.json",
  "apps/api/package.json",
  "apps/miniapp/package.json",
  "apps/miniapp/cloudfunctions/zhirenHubApi/package.json",
  "packages/config/package.json",
  "packages/contracts/package.json",
  "packages/design-tokens/package.json",
  "packages/matching/package.json"
];

function read(relativePath) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

const manifest = JSON.parse(read(manifestPath));
const version = read("VERSION").trim();
if (!/^0\.\d+\.\d+$/.test(version))
  failures.push(`VERSION must be a pre-release 0.x semantic version, got ${version}`);
if (manifest.currentVersion !== version)
  failures.push(`release manifest is ${manifest.currentVersion}, VERSION is ${version}`);
if (manifest.releases?.[0]?.version !== version)
  failures.push("the newest release record must match currentVersion");
if (new Set((manifest.releases || []).map((release) => release.version)).size !== manifest.releases.length)
  failures.push("release versions must be unique");

for (const relativePath of packagePaths) {
  const packageJson = JSON.parse(read(relativePath));
  if (packageJson.version !== version)
    failures.push(`${relativePath} version ${packageJson.version} does not match ${version}`);
}

if (!read("CHANGELOG.md").includes(`## [${version}]`)) failures.push(`CHANGELOG.md is missing ${version}`);
const generatedCloudFunction = "apps/miniapp/cloudfunctions/zhirenHubApi/index.js";
if (!existsSync(path.join(root, generatedCloudFunction)) || !read(generatedCloudFunction).includes(version)) {
  failures.push(`generated cloud function does not contain ${version}; run pnpm build:cloudfunction`);
}

const base = process.env.VERSION_BASE_SHA;
if (process.env.CI === "true" && base && !/^0+$/.test(base)) {
  try {
    const changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], {
      cwd: root,
      encoding: "utf8"
    })
      .split(/\r?\n/)
      .filter(Boolean)
      .map((file) => file.replace(/\\/g, "/"));
    const productChanged = changed.some((file) => /^(apps|packages|prisma|cloudbase)\//.test(file));
    const releaseFiles = new Set(["VERSION", "CHANGELOG.md", manifestPath]);
    if (productChanged) {
      for (const releaseFile of releaseFiles) {
        if (!changed.includes(releaseFile))
          failures.push(`product code changed without updating ${releaseFile}`);
      }
    }
  } catch (error) {
    failures.push(`unable to compare release files with VERSION_BASE_SHA: ${error.message}`);
  }
}

if (failures.length) {
  console.error("Version consistency check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Version consistency check passed for ZhirenHub ${version}.`);
