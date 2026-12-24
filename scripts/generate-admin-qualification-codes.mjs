import { createHmac, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const allowedRoles = [
  "SUPER_ADMIN",
  "MATCHING_ADMIN",
  "STUDENT_ADMIN",
  "ANALYST",
  "READ_ONLY_ADMIN",
  "AUDITOR"
];
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function fail(message) {
  console.error(`Admin qualification code generation failed: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = {
    count: 4,
    roles: [...allowedRoles],
    envId: "",
    region: "ap-shanghai",
    envFile: ".env.production",
    expiresDays: 180,
    dryRun: false
  };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--") continue;
    if (value === "--count") args.count = Number(argv[++index] || "4");
    else if (value === "--roles") args.roles = String(argv[++index] || "").split(",").filter(Boolean);
    else if (value === "--env-id") args.envId = argv[++index] || "";
    else if (value === "--region") args.region = argv[++index] || "";
    else if (value === "--env-file") args.envFile = argv[++index] || "";
    else if (value === "--expires-days") args.expiresDays = Number(argv[++index] || "180");
    else if (value === "--dry-run") args.dryRun = true;
    else if (value === "--help" || value === "-h") {
      console.log(
        "Usage: pnpm admin:codes:generate -- --count 4 [--roles MATCHING_ADMIN,STUDENT_ADMIN,ANALYST,AUDITOR] [--env-file .env.production] [--dry-run]"
      );
      process.exit(0);
    } else fail(`unknown option ${value}`);
  }
  return args;
}

function readEnv(filePath) {
  if (!existsSync(filePath)) return {};
  return Object.fromEntries(
    readFileSync(filePath, "utf8")
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const separator = line.indexOf("=");
        return [
          line.slice(0, separator),
          line
            .slice(separator + 1)
            .trim()
            .replace(/^(['"])(.*)\1$/u, "$2")
        ];
      })
  );
}

function generateCode() {
  return Array.from({ length: 12 }, () => alphabet[randomInt(0, alphabet.length)]).join("");
}

function csvValue(value) {
  const text = String(value ?? "");
  return /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const args = parseArgs(process.argv.slice(2));
if (!Number.isInteger(args.count) || args.count < 1 || args.count > 50) fail("--count must be 1 to 50");
if (!Number.isFinite(args.expiresDays) || args.expiresDays < 1 || args.expiresDays > 730)
  fail("--expires-days must be 1 to 730");
if (!args.roles.length || args.roles.some((role) => !allowedRoles.includes(role)))
  fail(`--roles may only contain ${allowedRoles.join(",")}`);

const envPath = resolve(root, args.envFile);
const fileEnv = readEnv(envPath);
const envId = args.envId || process.env.TARO_APP_CLOUD_ENV_ID || fileEnv.TARO_APP_CLOUD_ENV_ID;
const secret = process.env.OTP_HASH_SECRET || fileEnv.OTP_HASH_SECRET;
if (!secret || secret.length < 24 || /replace|example|xxxx/iu.test(secret))
  fail("OTP_HASH_SECRET must be a real secret of at least 24 characters");
if (!args.dryRun && (!envId || /replace|example|xxxx/iu.test(envId)))
  fail("a real CloudBase environment ID is required");

const createdAt = new Date();
const expiresAt = new Date(createdAt.getTime() + args.expiresDays * 24 * 60 * 60 * 1000);
const documents = Array.from({ length: args.count }, (_, index) => {
  const code = generateCode();
  const systemRole = args.roles[index % args.roles.length];
  return {
    code,
    codeHash: createHmac("sha256", secret)
      .update(`ADMIN_QUALIFICATION:${code}`)
      .digest("hex"),
    label: `${systemRole} 资格管理员 ${index + 1}`,
    systemRole,
    status: "ACTIVE",
    maxUses: 1,
    useCount: 0,
    expiresAt: expiresAt.toISOString(),
    usedAt: null,
    usedByUserId: null,
    createdAt: createdAt.toISOString(),
    updatedAt: createdAt.toISOString()
  };
});

const privateDirectory = resolve(root, "private");
mkdirSync(privateDirectory, { recursive: true });
const timestamp = createdAt.toISOString().replace(/[:.]/gu, "-");
const outputPath = resolve(privateDirectory, `admin-qualification-codes-${timestamp}.csv`);
const csv = [
  ["code", "label", "systemRole", "expiresAt"],
  ...documents.map((document) => [
    document.code,
    document.label,
    document.systemRole,
    document.expiresAt
  ])
]
  .map((row) => row.map(csvValue).join(","))
  .join("\n");
writeFileSync(outputPath, `${csv}\n`, "utf8");

if (!args.dryRun) {
  const tcb = resolve(root, ".tools/cloudbase-cli/node_modules/@cloudbase/cli/bin/tcb");
  if (!existsSync(tcb)) fail("CloudBase CLI is missing; run pnpm wechat:cloud:setup once first");
  const command = JSON.stringify([
    {
      TableName: "zhiren_admin_qualification_codes",
      CommandType: "UPDATE",
      Command: JSON.stringify({
        update: "zhiren_admin_qualification_codes",
        updates: documents.map(({ code: _code, ...document }) => ({
          q: { codeHash: document.codeHash },
          u: { $set: document },
          upsert: true,
          multi: false
        }))
      })
    }
  ]);
  const result = spawnSync(
    process.execPath,
    [
      tcb,
      "db",
      "nosql",
      "execute",
      "--command",
      command,
      "--env-id",
      envId,
      "--region",
      args.region,
      "--json"
    ],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  if (result.status !== 0)
    fail(`CloudBase rejected qualification codes: ${(result.stderr || result.stdout).trim()}`);
}

console.log(
  `${documents.length} administrator qualification codes were ${args.dryRun ? "generated" : "stored in CloudBase"}. Plaintext codes are only in ${outputPath}.`
);
