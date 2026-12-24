import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const warnings = [];

function rel(filePath) {
  return path.relative(root, filePath).replace(/\\/g, "/");
}

function readJson(relativePath) {
  const filePath = path.join(root, relativePath);
  if (!existsSync(filePath)) {
    failures.push(`${relativePath} is missing`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    failures.push(`${relativePath} is not valid JSON: ${error.message}`);
    return null;
  }
}

function requireFile(relativePath, description = "required file") {
  const filePath = path.join(root, relativePath);
  if (!existsSync(filePath)) {
    failures.push(`${description} missing: ${relativePath}`);
    return false;
  }
  if (!statSync(filePath).isFile()) {
    failures.push(`${relativePath} must be a file`);
    return false;
  }
  return true;
}

function requireDir(relativePath, description = "required directory") {
  const dirPath = path.join(root, relativePath);
  if (!existsSync(dirPath)) {
    failures.push(`${description} missing: ${relativePath}`);
    return false;
  }
  if (!statSync(dirPath).isDirectory()) {
    failures.push(`${relativePath} must be a directory`);
    return false;
  }
  return true;
}

function requireText(relativePath, expected, description) {
  const filePath = path.join(root, relativePath);
  if (!existsSync(filePath)) {
    failures.push(`${relativePath} is missing`);
    return;
  }
  const content = readFileSync(filePath, "utf8");
  if (!content.includes(expected)) failures.push(`${relativePath} must mention ${description || expected}`);
}

function sourceFiles(dirPath) {
  if (!existsSync(dirPath)) return [];
  return readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dirPath, entry.name);
    return entry.isDirectory() ? sourceFiles(entryPath) : [entryPath];
  });
}

function validateWechatModalButtonLabels() {
  const sourceRoot = path.join(root, "apps/miniapp/src");
  for (const filePath of sourceFiles(sourceRoot)) {
    if (!/\.(?:ts|tsx)$/.test(filePath)) continue;
    const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      const propertyIndex = line.indexOf("confirmText:");
      if (propertyIndex === -1) return;
      const assignment = line.slice(propertyIndex + "confirmText:".length);
      for (const match of assignment.matchAll(/(["'`])([^"'`]*)\1/g)) {
        const label = match[2];
        if (Array.from(label).length > 4) {
          failures.push(
            `${rel(filePath)}:${index + 1} showModal confirmText must not exceed 4 characters: ${label}`
          );
        }
      }
    });
  }
}

function parseEnvFile(relativePath) {
  const filePath = path.join(root, relativePath);
  if (!existsSync(filePath)) return null;
  const values = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    values[key] = trimmed
      .slice(index + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
  }
  return values;
}

function isPlaceholder(value = "") {
  return !value || /replace|your|example|xxxx|待填写|你的/.test(value);
}

const projectConfig = readJson("apps/miniapp/project.config.json");
if (projectConfig) {
  if (projectConfig.miniprogramRoot !== "dist/weapp/") {
    failures.push(
      `apps/miniapp/project.config.json miniprogramRoot must be dist/weapp/, got ${projectConfig.miniprogramRoot || "<empty>"}`
    );
  }
  if (projectConfig.cloudfunctionRoot !== "cloudfunctions/") {
    failures.push(
      `apps/miniapp/project.config.json cloudfunctionRoot must be cloudfunctions/, got ${projectConfig.cloudfunctionRoot || "<empty>"}`
    );
  }
  if (projectConfig.compileType !== "miniprogram") {
    failures.push(`apps/miniapp/project.config.json compileType must be miniprogram`);
  }
  if (!projectConfig.appid || projectConfig.appid === "touristappid") {
    warnings.push(
      "apps/miniapp/project.config.json uses touristappid; replace it with the real AppID in WeChat Developer Tools before uploading."
    );
  }
}

const rootProjectConfig = readJson("project.config.json");
if (rootProjectConfig) {
  if (rootProjectConfig.miniprogramRoot !== "apps/miniapp/dist/weapp/") {
    failures.push(
      `root project.config.json miniprogramRoot must be apps/miniapp/dist/weapp/ so importing D:\\workspace\\ZhirenHub works, got ${
        rootProjectConfig.miniprogramRoot || "<empty>"
      }`
    );
  }
  if (rootProjectConfig.cloudfunctionRoot !== "apps/miniapp/cloudfunctions/") {
    failures.push(
      `root project.config.json cloudfunctionRoot must be apps/miniapp/cloudfunctions/, got ${rootProjectConfig.cloudfunctionRoot || "<empty>"}`
    );
  }
  if (rootProjectConfig.compileType !== "miniprogram") {
    failures.push("root project.config.json compileType must be miniprogram");
  }
  if (!rootProjectConfig.appid || rootProjectConfig.appid === "touristappid") {
    warnings.push(
      "root project.config.json uses touristappid; replace it with the real AppID in WeChat Developer Tools before uploading."
    );
  }
}

requireDir("apps/miniapp/dist/weapp", "WeApp build output");
requireFile("apps/miniapp/dist/weapp/app.json", "WeApp app config");
requireFile("apps/miniapp/dist/weapp/app.js", "WeApp app bundle");
requireDir("apps/miniapp/cloudfunctions/zhirenHubApi", "CloudBase function directory");
requireFile("apps/miniapp/cloudfunctions/zhirenHubApi/index.js", "CloudBase function entry");

const cloudFunctionPackage = readJson("apps/miniapp/cloudfunctions/zhirenHubApi/package.json");
if (cloudFunctionPackage) {
  if (cloudFunctionPackage.main !== "index.js")
    failures.push("zhirenHubApi package.json main must be index.js");
  if (!cloudFunctionPackage.dependencies || !cloudFunctionPackage.dependencies["wx-server-sdk"]) {
    failures.push("zhirenHubApi package.json must depend on wx-server-sdk");
  }
}

const manifest = readJson("cloudbase/collections.manifest.json");
if (manifest) {
  const names = new Set((manifest.collections || []).map((item) => item.name));
  for (const name of [
    "zhiren_users",
    "zhiren_auth_identities",
    "zhiren_student_profiles",
    "zhiren_student_identities",
    "zhiren_freshman_activation_codes",
    "zhiren_freshman_verification_reviews",
    "zhiren_roommate_profiles",
    "zhiren_match_snapshots",
    "zhiren_questionnaire_configs",
    "zhiren_matching_configs",
    "zhiren_dorm_areas",
    "zhiren_allocation_proposals",
    "zhiren_admin_accounts",
    "zhiren_admin_sessions",
    "zhiren_admin_roles",
    "zhiren_admin_role_bindings",
    "zhiren_admin_change_snapshots",
    "zhiren_export_jobs",
    "zhiren_organizations",
    "zhiren_work_records",
    "zhiren_files"
  ]) {
    if (!names.has(name)) failures.push(`cloudbase/collections.manifest.json must include ${name}`);
  }
}

requireText("apps/miniapp/config/index.ts", "TARO_APP_DATA_SOURCE", "TARO_APP_DATA_SOURCE");
requireText("apps/miniapp/config/index.ts", "TARO_APP_CLOUD_ENV_ID", "TARO_APP_CLOUD_ENV_ID");
requireText("apps/miniapp/src/services/cloudbase.ts", "Taro.cloud.init", "Taro.cloud.init");
requireText("apps/miniapp/src/app.tsx", "initCloudBase", "initCloudBase");
requireText("apps/miniapp/src/services/api.ts", "Taro.cloud.callFunction", "Taro.cloud.callFunction");
requireText("apps/miniapp/src/services/api.ts", "zhirenHubApi", "zhirenHubApi");
requireText(
  "apps/miniapp/src/services/api.ts",
  "/me/freshman-verification/activation-code",
  "student freshman activation-code API"
);
requireText("apps/miniapp/cloudfunctions/zhirenHubApi/index.js", "/auth/cloud-login", "/auth/cloud-login");
requireText("apps/miniapp/cloudfunctions/zhirenHubApi/index.js", "cloud.getWXContext", "cloud.getWXContext");
requireText(
  "apps/miniapp/cloudfunctions/zhirenHubApi/index.js",
  "/me/freshman-verification/activation-code",
  "CloudBase student freshman activation-code API"
);

const miniappAdminModules = [
  "index",
  "analytics",
  "students",
  "verification-reviews",
  "freshman-codes",
  "configuration",
  "allocation",
  "access",
  "operations",
  "activate"
];
requireText("apps/miniapp/src/app.config.ts", 'root: "subpackages/admin"', "administrator subpackage root");
for (const moduleName of miniappAdminModules) {
  const pagePath = `subpackages/admin/${moduleName}/index`;
  requireFile(`apps/miniapp/src/${pagePath}.tsx`, `mini program administrator page ${moduleName}`);
  requireText("apps/miniapp/src/app.config.ts", `"${moduleName}/index"`, `administrator route ${pagePath}`);
}
for (const route of [
  "/admin/access",
  "/admin/dashboard",
  "/admin/analytics",
  "/admin/students",
  "/admin/freshman-activation-codes",
  "/admin/freshman-verification-reviews",
  "/admin/questionnaires",
  "/admin/matching-configs",
  "/admin/dorm-areas",
  "/admin/dorm-arrangement",
  "/admin/dorm-availability",
  "/admin/dorm-claim-control",
  "/admin/roommate-groups",
  "/admin/allocation-proposals",
  "/admin/roles",
  "/admin/accounts",
  "/admin/feature-flags",
  "/admin/exports",
  "/admin/reports",
  "/admin/audit-logs"
]) {
  requireText("apps/miniapp/src/services/api.ts", route, `mini program administrator API ${route}`);
  requireText(
    "apps/miniapp/cloudfunctions/zhirenHubApi/index.js",
    route,
    `CloudBase administrator API ${route}`
  );
}
requireText("docs/WECHAT_CLOUDBASE_SETUP.md", "姓名与身份证名单认证", "当前开放的新生认证方式");
requireText("docs/WECHAT_CONSOLE_OPERATIONS.md", "小程序助手", "小程序助手");
requireText("docs/CLOUDBASE_SMOKE_TESTS.md", "真机登录验收", "CloudBase smoke test");
requireText("docs/LAUNCH_CHECKLIST.md", "CLOUDBASE_SMOKE_TESTS.md", "CloudBase smoke test checklist");
requireText("README.md", "docs/WECHAT_CLOUDBASE_SETUP.md", "WeChat setup doc link");
validateWechatModalButtonLabels();

for (const relativePath of [
  "scripts/deploy-wechat-cloudfunctions.sh",
  "scripts/deploy-wechat-cloudfunctions.ps1",
  "cloudbase/database.permissions.example.json",
  "docs/WECHAT_PRIVACY_SUBMISSION_DRAFT.md"
]) {
  requireFile(relativePath);
}

const localEnv = parseEnvFile(".env");
if (!localEnv) {
  warnings.push(
    "No root .env file found. Copy .env.example to .env and set TARO_APP_CLOUD_ENV_ID before rebuilding for CloudBase preview."
  );
} else {
  if (localEnv.TARO_APP_DATA_SOURCE && localEnv.TARO_APP_DATA_SOURCE !== "cloudbase") {
    warnings.push(
      `.env TARO_APP_DATA_SOURCE is ${localEnv.TARO_APP_DATA_SOURCE}; use cloudbase for WeChat CloudBase preview.`
    );
  }
  if (isPlaceholder(localEnv.TARO_APP_CLOUD_ENV_ID)) {
    warnings.push(
      ".env TARO_APP_CLOUD_ENV_ID is empty or still a placeholder; set it to your CloudBase environment ID and rerun pnpm build:weapp."
    );
  }
}

if (warnings.length) {
  console.log("WeChat release preflight warnings:");
  for (const warning of warnings) console.log(`- ${warning}`);
}

if (failures.length) {
  console.error("WeChat release preflight failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `WeChat release preflight passed for repository root and ${rel(path.join(root, "apps/miniapp"))}.`
);
