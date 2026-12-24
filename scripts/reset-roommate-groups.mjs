import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");

function fail(message) {
  console.error(`Roommate group reset failed: ${message}`);
  process.exit(1);
}

function readEnv(relativePath) {
  const filePath = resolve(root, relativePath);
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

function parseArgs(argv) {
  const values = {
    envFile: ".env.production",
    envId: "",
    confirmEnv: "",
    region: "ap-shanghai",
    dryRun: false
  };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--") continue;
    if (value === "--dry-run") values.dryRun = true;
    else if (value === "--env-file") values.envFile = argv[++index] || "";
    else if (value === "--env-id") values.envId = argv[++index] || "";
    else if (value === "--confirm-env") values.confirmEnv = argv[++index] || "";
    else if (value === "--region") values.region = argv[++index] || "";
    else if (value === "--help" || value === "-h") {
      console.log(
        "Usage: pnpm wechat:roommate-groups:reset -- [--env-file .env.production] [--env-id ENV] [--confirm-env ENV] [--dry-run]"
      );
      process.exit(0);
    } else fail(`unknown option ${value}`);
  }
  return values;
}

function commandEntry(tableName, commandType, command) {
  return { TableName: tableName, CommandType: commandType, Command: JSON.stringify(command) };
}

const args = parseArgs(process.argv.slice(2));
const fileEnv = readEnv(args.envFile);
const envId = args.envId || process.env.TARO_APP_CLOUD_ENV_ID || fileEnv.TARO_APP_CLOUD_ENV_ID;
if (!envId || /replace|example|xxxx/iu.test(envId)) fail("a real CloudBase environment ID is required");
if (!args.dryRun && args.confirmEnv !== envId) fail(`destructive reset requires --confirm-env ${envId}`);

const tcb = resolve(root, ".tools/cloudbase-cli/node_modules/@cloudbase/cli/bin/tcb");
if (!existsSync(tcb)) fail("CloudBase CLI is missing; run pnpm wechat:cloud:setup first");

function execute(entries) {
  const result = spawnSync(
    process.execPath,
    [
      tcb,
      "db",
      "nosql",
      "execute",
      "--command",
      JSON.stringify(entries),
      "--json",
      "--env-id",
      envId,
      "--region",
      args.region
    ],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  if (result.status !== 0) fail((result.stderr || result.stdout || "CloudBase command failed").trim());
  try {
    const parsed = JSON.parse(result.stdout);
    if (parsed.error) fail(parsed.error.message || "CloudBase returned an error");
    return parsed.data?.results || [];
  } catch {
    fail("CloudBase returned an unreadable response");
  }
}

function query(tableName, filter, limit = 1000) {
  return execute([commandEntry(tableName, "QUERY", { find: tableName, filter, limit })])[0] || [];
}

const groupTables = [
  "zhiren_roommate_groups",
  "zhiren_roommate_group_memberships",
  "zhiren_dorm_room_claims",
  "zhiren_allocation_proposals"
];
const before = Object.fromEntries(groupTables.map((tableName) => [tableName, query(tableName, {}).length]));
const lockedProfiles = query("zhiren_roommate_profiles", {
  $and: [{ lockedGroupId: { $exists: true } }, { lockedGroupId: { $ne: null } }]
}).length;
console.log(`Reset preview for ${envId}: ${JSON.stringify({ ...before, lockedProfiles })}`);
if (args.dryRun) {
  console.log("Dry run completed; no CloudBase data was modified.");
  process.exit(0);
}

const now = new Date().toISOString();
execute([
  ...groupTables.map((tableName) =>
    commandEntry(tableName, "DELETE", {
      delete: tableName,
      deletes: [{ q: {}, limit: 0 }]
    })
  ),
  commandEntry("zhiren_roommate_profiles", "UPDATE", {
    update: "zhiren_roommate_profiles",
    updates: [
      {
        q: { $and: [{ lockedGroupId: { $exists: true } }, { lockedGroupId: { $ne: null } }] },
        u: { $set: { lockedGroupId: null, updatedAt: now } },
        multi: true
      }
    ]
  }),
  commandEntry("zhiren_match_invitations", "UPDATE", {
    update: "zhiren_match_invitations",
    updates: [
      {
        q: { joinedGroupId: { $exists: true } },
        u: { $set: { joinedGroupId: null, updatedAt: now } },
        multi: true
      }
    ]
  }),
  commandEntry("zhiren_audit_logs", "INSERT", {
    insert: "zhiren_audit_logs",
    documents: [
      {
        _id: `audit-roommate-group-reset-${Date.now()}`,
        actorId: "local-maintenance",
        action: "ROOMMATE_GROUPS_RESET",
        targetType: "ROOMMATE_GROUPS",
        targetId: "all",
        reason: "启用 2026 届先到先得宿舍锁定前清理旧分组与占房记录",
        metadata: { before },
        createdAt: now
      }
    ]
  })
]);

for (const tableName of groupTables) {
  if (query(tableName, {}, 1).length > 0) fail(`${tableName} was not fully cleared`);
}
if (
  query(
    "zhiren_roommate_profiles",
    { $and: [{ lockedGroupId: { $exists: true } }, { lockedGroupId: { $ne: null } }] },
    1
  ).length > 0
)
  fail("some roommate profiles still reference a locked group");

console.log(`Cleared all roommate groups, memberships, claims, and proposals in ${envId}.`);
console.log("Student users, eligibility records, profiles, and the existing 测试1–10 roster were preserved.");
