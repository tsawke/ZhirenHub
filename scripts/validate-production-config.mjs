import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const envArg = args.find((arg) => arg.startsWith("--env="));
const envPath = envArg ? path.resolve(process.cwd(), envArg.slice("--env=".length)) : null;

function parseEnvFile(filePath) {
  const values = {};
  if (!filePath) return values;
  if (!existsSync(filePath)) {
    throw new Error(`Production env file not found: ${path.relative(process.cwd(), filePath)}`);
  }
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    value = value.replace(/^['"]|['"]$/g, "");
    values[key] = value;
  }
  return values;
}

const fileEnv = parseEnvFile(envPath);
const get = (key) => process.env[key] ?? fileEnv[key] ?? "";
const failures = [];

function requireEqual(key, expected) {
  const actual = get(key);
  if (actual !== expected) failures.push(`${key} must be ${expected}, got ${actual || "<empty>"}`);
}

function requireFalseOrEmpty(key) {
  const actual = get(key);
  if (actual && actual !== "false")
    failures.push(`${key} must be false or empty for production, got ${actual}`);
}

function requireNonPlaceholder(key) {
  const actual = get(key);
  if (!actual || /replace|your|example|xxxx|待填写|你的/.test(actual)) {
    failures.push(`${key} must be set to a real production value`);
  }
}

function requirePattern(key, pattern, description) {
  const actual = get(key);
  if (!pattern.test(actual)) failures.push(`${key} must be ${description}`);
}

function requireSecret(key) {
  requireNonPlaceholder(key);
  const actual = get(key);
  if (actual && actual.length < 24) failures.push(`${key} must contain at least 24 characters`);
}

requireEqual("NODE_ENV", "production");
requireFalseOrEmpty("DEV_AUTH_BYPASS");
requireFalseOrEmpty("ZHIRENHUB_ENABLE_DEMO_AUTH");
requireEqual("TARO_APP_DATA_SOURCE", "cloudbase");
requireNonPlaceholder("TARO_APP_CLOUD_ENV_ID");
requirePattern("TARO_APP_PRIVACY_CONTACT_EMAIL", /^[^\s@]+@[^\s@]+\.[^\s@]+$/, "a valid contact email");
requirePattern("CURRENT_FRESHMAN_COHORT", /^\d{4}$/, "a four-digit year");
requireSecret("CAMPUS_EMAIL_HASH_PEPPER");
requireSecret("FRESHMAN_PHONE_HASH_PEPPER");
requireSecret("FRESHMAN_ID_CARD_HASH_PEPPER");
if (get("ADMIN_IDENTITY_HASH_PEPPER")) requireSecret("ADMIN_IDENTITY_HASH_PEPPER");
requireSecret("OTP_HASH_SECRET");
if (get("ADMIN_TOTP_ENCRYPTION_KEY")) requireSecret("ADMIN_TOTP_ENCRYPTION_KEY");
if (get("VITE_API_BASE_URL"))
  requirePattern(
    "VITE_API_BASE_URL",
    /^https:\/\/.+\/api\/v1$/,
    "an HTTPS administration API URL ending in /api/v1"
  );
requireNonPlaceholder("ZHIRENHUB_TENCENT_SECRET_ID");
requireNonPlaceholder("ZHIRENHUB_TENCENT_SECRET_KEY");
requirePattern("TENCENT_SES_REGION", /^ap-[a-z]+$/, "a Tencent Cloud region such as ap-guangzhou");
requirePattern("TENCENT_SES_FROM", /.+@.+\..+/, "an approved sender address");
requirePattern("TENCENT_SES_TEMPLATE_ID", /^\d+$/, "an approved numeric template ID");
requirePattern(
  "ZHIRENHUB_ROOT_ADMIN_EMAIL",
  /^\d{8}@mail\.sustech\.edu\.cn$/,
  "an eight-digit SUSTech campus email used for secure mini-program root activation"
);
if (get("ZHIRENHUB_ROOT_ADMIN_WECHAT"))
  requirePattern(
    "ZHIRENHUB_ROOT_ADMIN_WECHAT",
    /^[a-z][a-z0-9_-]{5,31}$/i,
    "a 6-32 character WeChat ID beginning with a letter"
  );

if (get("WECHAT_APP_SECRET") && /replace|your|example|xxxx|待填写|你的/.test(get("WECHAT_APP_SECRET"))) {
  failures.push(
    "WECHAT_APP_SECRET is set to a placeholder; use a secret manager or leave it unset in committed files"
  );
}

if (get("NAS_GATEWAY_BASE_URL") && !/^https:\/\//.test(get("NAS_GATEWAY_BASE_URL"))) {
  failures.push("NAS_GATEWAY_BASE_URL must use https in production");
}

if (failures.length) {
  console.error("Production configuration check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Production configuration check passed.");
