import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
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

function write(relativePath, value) {
  writeFileSync(path.join(root, relativePath), value, "utf8");
}

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] || fallback : fallback;
}

const bump = process.argv[2];
if (!["patch", "minor"].includes(bump)) {
  console.error('Usage: pnpm release:bump patch|minor --title "标题" --change "更新内容"');
  process.exit(1);
}

const manifest = JSON.parse(read(manifestPath));
const [major, minor, patch] = manifest.currentVersion.split(".").map(Number);
if (major !== 0) throw new Error("ZhirenHub must stay on 0.x before formal launch");
const nextVersion = bump === "patch" ? `0.${minor}.${patch + 1}` : `0.${minor + 1}.0`;
const shanghaiDateParts = Object.fromEntries(
  new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  })
    .formatToParts(new Date())
    .map(({ type, value }) => [type, value])
);
const today = `${shanghaiDateParts.year}-${shanghaiDateParts.month}-${shanghaiDateParts.day}`;
const title = argument("title", bump === "patch" ? "小版本更新" : "功能更新");
const change = argument("change", "更新产品功能与稳定性。");

manifest.currentVersion = nextVersion;
manifest.releases.unshift({ version: nextVersion, date: today, type: bump, title, changes: [change] });
write(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
write("VERSION", `${nextVersion}\n`);

for (const relativePath of packagePaths) {
  const packageJson = JSON.parse(read(relativePath));
  packageJson.version = nextVersion;
  write(relativePath, `${JSON.stringify(packageJson, null, 2)}\n`);
}

const changelog = read("CHANGELOG.md");
const insertion = `## [${nextVersion}] - ${today}\n\n### Changed\n\n- ${change}\n\n`;
const firstRelease = changelog.indexOf("## [");
write(
  "CHANGELOG.md",
  firstRelease >= 0
    ? `${changelog.slice(0, firstRelease)}${insertion}${changelog.slice(firstRelease)}`
    : `${changelog}\n${insertion}`
);

console.log(`Bumped ZhirenHub from ${manifest.releases[1]?.version || "unknown"} to ${nextVersion}.`);
console.log(
  "Edit the generated release notes if needed, then run pnpm build:cloudfunction && pnpm version:check."
);
