import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");

function fail(message) {
  console.error(`Dorm claim test student seed failed: ${message}`);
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
  const values = { envFile: ".env.production", envId: "", region: "ap-shanghai", dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--") continue;
    if (value === "--dry-run") values.dryRun = true;
    else if (value === "--env-file") values.envFile = argv[++index] || "";
    else if (value === "--env-id") values.envId = argv[++index] || "";
    else if (value === "--region") values.region = argv[++index] || "";
    else if (value === "--help" || value === "-h") {
      console.log(
        "Usage: pnpm wechat:dorm-test-students:seed -- [--env-file .env.production] [--env-id ENV] [--dry-run]"
      );
      process.exit(0);
    } else fail(`unknown option ${value}`);
  }
  return values;
}

function createMockIdCard(day, male, month = 8) {
  const factors = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checksums = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];
  const sequence = male ? 101 + day * 2 : 200 + day * 2;
  const base = `9900002008${String(month).padStart(2, "0")}${String(day).padStart(2, "0")}${String(sequence).padStart(3, "0")}`;
  const checksum =
    checksums[
      base.split("").reduce((sum, digit, position) => sum + Number(digit) * factors[position], 0) % 11
    ];
  return `${base}${checksum}`;
}

const testStudents = [
  ...Array.from({ length: 20 }, (_, index) => ({
    realName: `男生测试${index + 1}`,
    studentNumber: `126191${String(index + 1).padStart(2, "0")}`,
    gender: "MALE",
    province: ["广东省", "湖南省", "浙江省"][index % 3],
    preferredAreas: index % 2 === 0 ? ["hupan"] : ["liyuan"],
    acceptableAreas: index % 2 === 0 ? ["hupan"] : ["liyuan"]
  })),
  ...Array.from({ length: 20 }, (_, index) => ({
    realName: `女生测试${index + 1}`,
    studentNumber: `126192${String(index + 1).padStart(2, "0")}`,
    gender: "FEMALE",
    province: ["广东省", "四川省", "江苏省", "湖北省"][index % 4],
    preferredAreas: ["hupan"],
    acceptableAreas: ["hupan"],
    identityIndex: index + 10
  })),
  ...Array.from({ length: 10 }, (_, index) => {
    const gender = index % 2 === 0 ? "MALE" : "FEMALE";
    return {
      realName: `管理员测试${index + 1}`,
      studentNumber: `126193${String(index + 1).padStart(2, "0")}`,
      gender,
      province: ["广东省", "湖南省", "四川省", "江苏省", "湖北省"][index % 5],
      preferredAreas: gender === "MALE" && index % 4 === 1 ? ["liyuan"] : ["hupan"],
      acceptableAreas: gender === "MALE" ? ["hupan", "liyuan"] : ["hupan"],
      identityIndex: index + 1,
      identityMonth: 9,
      accountKind: "ADMIN_TEST"
    };
  })
].map((student, index) => ({
  accountKind: "STUDENT_TEST",
  identityIndex: index + 1,
  identityMonth: 8,
  ...student,
  idCardNumber: createMockIdCard(
    student.identityIndex ?? index + 1,
    student.gender === "MALE",
    student.identityMonth ?? 8
  )
}));

function commandEntry(tableName, commandType, command) {
  return { TableName: tableName, CommandType: commandType, Command: JSON.stringify(command) };
}

const args = parseArgs(process.argv.slice(2));
const fileEnv = readEnv(args.envFile);
const envId = args.envId || process.env.TARO_APP_CLOUD_ENV_ID || fileEnv.TARO_APP_CLOUD_ENV_ID;
const idCardPepper = process.env.FRESHMAN_ID_CARD_HASH_PEPPER || fileEnv.FRESHMAN_ID_CARD_HASH_PEPPER;
if (!envId || /replace|example|xxxx/iu.test(envId)) fail("a real CloudBase environment ID is required");
if (!idCardPepper || idCardPepper.length < 24 || /replace|example|xxxx/iu.test(idCardPepper))
  fail("FRESHMAN_ID_CARD_HASH_PEPPER must be a real secret of at least 24 characters");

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

function query(tableName, filter, limit = 200) {
  return execute([commandEntry(tableName, "QUERY", { find: tableName, filter, limit })])[0] || [];
}

const studentNumbers = testStudents.map((student) => student.studentNumber);
const existing = query("zhiren_freshman_eligibility", { studentNumber: { $in: studentNumbers } });
for (const record of existing) {
  if (record.isTest !== true)
    fail(`student number ${record.studentNumber} already belongs to a non-test eligibility record`);
  if (record.boundUserId) fail(`test eligibility ${record.studentNumber} is already bound to a WeChat user`);
}

if (args.dryRun) {
  console.log(`Dry run passed for ${envId}. No CloudBase data was modified.`);
  for (const student of testStudents)
    console.log(`${student.realName}\t${student.studentNumber}\t${student.gender}`);
  process.exit(0);
}

const now = new Date().toISOString();
const batchId = `dorm-claim-test-${now.replace(/[^0-9]/gu, "").slice(0, 14)}`;
const updates = testStudents.map((student) => ({
      q: { studentNumber: student.studentNumber },
      u: {
        $set: {
          studentNumber: student.studentNumber,
          realName: student.realName,
          nameNormalized: student.realName,
          idCardHash: createHmac("sha256", idCardPepper)
            .update(`ID_CARD:${student.idCardNumber}`)
            .digest("hex"),
          idCardLast4: student.idCardNumber.slice(-4),
          cohort: "2026",
          residentialCollege: "致仁书院",
          active: true,
          expiresAt: null,
          source: "DORM_CLAIM_TEST",
          isTest: true,
          testAccountKind: student.accountKind,
          initialRoommateAnswers: {
            province: student.province,
            gender: student.gender,
            preferredAreas: student.preferredAreas,
            acceptableAreas: student.acceptableAreas
          },
          importedAt: now,
          updatedAt: now,
          testSeedBatch: batchId
        },
        $setOnInsert: { boundUserId: null, boundAt: null, createdAt: now }
      },
      upsert: true,
      multi: false
    }));
for (let offset = 0; offset < updates.length; offset += 10) {
  execute([
    commandEntry("zhiren_freshman_eligibility", "UPDATE", {
      update: "zhiren_freshman_eligibility",
      updates: updates.slice(offset, offset + 10)
    })
  ]);
}
execute([
  commandEntry("zhiren_audit_logs", "INSERT", {
    insert: "zhiren_audit_logs",
    documents: [
      {
        _id: `audit-${batchId}`,
        actorId: "local-maintenance",
        action: "DORM_CLAIM_TEST_ROSTER_SEED",
        targetType: "FRESHMAN_ELIGIBILITY_BATCH",
        targetId: batchId,
        reason: "创建未绑定微信的男女宿舍抢占验证名单",
        metadata: { studentNumbers, count: testStudents.length },
        createdAt: now
      }
    ]
  })
]);

const verified = query("zhiren_freshman_eligibility", {
  studentNumber: { $in: studentNumbers },
  isTest: true,
  testSeedBatch: batchId
});
if (verified.length !== testStudents.length)
  fail(`post-write verification found ${verified.length}/${testStudents.length} test qualifications`);
if (verified.some((record) => record.boundUserId))
  fail("a seeded qualification unexpectedly has a WeChat binding");

const csvPath = resolve(root, "private", `${batchId}-identity-roster.csv`);
mkdirSync(dirname(csvPath), { recursive: true });
const csvCell = (value) => `"${String(value).replaceAll('"', '""')}"`;
const rows = [
  ["姓名", "学号", "测试身份证号", "性别", "省份", "宿舍区", "账号用途"],
  ...testStudents.map((student) => [
    student.realName,
    student.studentNumber,
    student.idCardNumber,
    student.gender,
    student.province,
    student.preferredAreas[0],
    student.accountKind === "ADMIN_TEST" ? "管理员资格测试" : "普通学生测试"
  ])
];
writeFileSync(csvPath, `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`, {
  encoding: "utf8",
  flag: "wx"
});

console.log(
  `Created ${testStudents.length} unbound test qualifications in ${envId}: 20 male students, 20 female students, and 10 administrator candidates.`
);
console.log(`The mock identity roster was written to ${csvPath}. This path is excluded from Git.`);
