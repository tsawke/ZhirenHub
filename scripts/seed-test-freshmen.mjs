import { createHmac, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const activationAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const demoStudentUserIds = [
  "cloud-user-lin",
  "cloud-user-chen",
  "cloud-user-wen",
  "cloud-user-zhou",
  "cloud-user-xu"
];
const demoPersonaUserIds = [...demoStudentUserIds, "cloud-user-admin"];

function fail(message) {
  console.error(`Test freshman seed failed: ${message}`);
  process.exit(1);
}

function readEnv(relativePath) {
  const path = resolve(root, relativePath);
  if (!existsSync(path)) return {};
  return Object.fromEntries(
    readFileSync(path, "utf8")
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
    region: "ap-shanghai",
    expiresInDays: 90,
    dryRun: false
  };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--") continue;
    if (value === "--dry-run") values.dryRun = true;
    else if (value === "--env-file") values.envFile = argv[++index] || "";
    else if (value === "--env-id") values.envId = argv[++index] || "";
    else if (value === "--region") values.region = argv[++index] || "";
    else if (value === "--expires-in-days") values.expiresInDays = Number(argv[++index]);
    else if (value === "--help" || value === "-h") {
      console.log(
        "Usage: pnpm wechat:test-freshmen:seed -- [--env-file .env.production] [--env-id ENV] [--expires-in-days 90] [--dry-run]"
      );
      process.exit(0);
    } else fail(`unknown option ${value}`);
  }
  return values;
}

const tags = (...optionIds) => ({ optionIds, customTags: [] });
const testStudents = [
  {
    style: "早睡安静",
    answers: {
      intro: "测试档案：偏早睡早起，重视安静和整洁。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["hupan", "liyuan"],
      areaImportance: 4,
      weekdayWakeRange: { startMinute: 405, endMinute: 450 },
      weekendWakeRange: { startMinute: 450, endMinute: 510 },
      weekdaySleepRange: { startMinute: 1350, endMinute: 1410 },
      weekendSleepRange: { startMinute: 1380, endMinute: 1440 },
      lightsOutRange: { startMinute: 1380, endMinute: 1425 },
      napHabits: tags("occasional", "quiet_needed"),
      examWeekChanges: tags("earlier_sleep", "quieter"),
      tidiness: 5,
      cleaningFrequencies: tags("daily", "rotating"),
      noiseSensitivity: 5,
      lightSensitivity: 4,
      usesHeadphones: true,
      acTemperature: 25,
      dormSoundHabit: "QUIET",
      socialEnergy: 2,
      roommateBoundary: "晚上休息后尽量保持安静。",
      interests: tags("interest_1", "interest_4", "interest_16"),
      sportFrequencies: tags("weekly_1_2"),
      gameFrequencies: tags("never"),
      studyTimes: tags("morning", "evening"),
      studyAtmospheres: tags("silent", "independent"),
      personalityTraits: tags("trait_1", "trait_5", "trait_10"),
      conflictStyles: tags("cool_down", "no_backlog")
    }
  },
  {
    style: "晚睡社交",
    answers: {
      intro: "测试档案：夜间活跃，喜欢交流，但会主动控制音量。",
      preferredAreas: ["liyuan"],
      acceptableAreas: ["liyuan", "hupan"],
      areaImportance: 3,
      weekdayWakeRange: { startMinute: 540, endMinute: 600 },
      weekendWakeRange: { startMinute: 600, endMinute: 690 },
      weekdaySleepRange: { startMinute: 1500, endMinute: 1590 },
      weekendSleepRange: { startMinute: 1560, endMinute: 1650 },
      lightsOutRange: { startMinute: 1500, endMinute: 1590 },
      napHabits: tags("none"),
      examWeekChanges: tags("later_sleep"),
      tidiness: 3,
      cleaningFrequencies: tags("weekly", "when_dirty"),
      noiseSensitivity: 2,
      lightSensitivity: 2,
      usesHeadphones: true,
      acTemperature: 23,
      dormSoundHabit: "FREQUENT",
      socialEnergy: 5,
      roommateBoundary: "需要休息时直接提醒即可。",
      interests: tags("interest_3", "interest_9", "interest_10"),
      sportFrequencies: tags("monthly"),
      gameFrequencies: tags("daily", "weekends"),
      studyTimes: tags("evening", "late_night"),
      studyAtmospheres: tags("quiet_chat", "discussion"),
      personalityTraits: tags("trait_2", "trait_4", "trait_7"),
      conflictStyles: tags("direct", "review")
    }
  },
  {
    style: "晨练运动",
    answers: {
      intro: "测试档案：习惯晨练，作息规律，公共区域随手整理。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["hupan"],
      areaImportance: 5,
      weekdayWakeRange: { startMinute: 360, endMinute: 420 },
      weekendWakeRange: { startMinute: 405, endMinute: 465 },
      weekdaySleepRange: { startMinute: 1320, endMinute: 1380 },
      weekendSleepRange: { startMinute: 1350, endMinute: 1410 },
      lightsOutRange: { startMinute: 1350, endMinute: 1395 },
      napHabits: tags("weekday"),
      examWeekChanges: tags("stable", "earlier_wake"),
      tidiness: 4,
      cleaningFrequencies: tags("weekly_2_3", "rotating"),
      noiseSensitivity: 3,
      lightSensitivity: 3,
      usesHeadphones: true,
      acTemperature: 26,
      dormSoundHabit: "CONTROLLED",
      socialEnergy: 4,
      roommateBoundary: "早晨出门会尽量放轻动作。",
      interests: tags("interest_11", "interest_14", "interest_15"),
      sportFrequencies: tags("daily"),
      gameFrequencies: tags("monthly"),
      studyTimes: tags("morning", "daytime"),
      studyAtmospheres: tags("together", "quiet_chat"),
      personalityTraits: tags("trait_2", "trait_5", "trait_8"),
      conflictStyles: tags("direct", "no_backlog")
    }
  },
  {
    style: "编程科创",
    answers: {
      intro: "测试档案：喜欢编程和科创，夜间偶尔专注工作，始终使用耳机。",
      preferredAreas: ["liyuan"],
      acceptableAreas: ["liyuan", "hupan"],
      areaImportance: 2,
      weekdayWakeRange: { startMinute: 480, endMinute: 540 },
      weekendWakeRange: { startMinute: 540, endMinute: 630 },
      weekdaySleepRange: { startMinute: 1455, endMinute: 1530 },
      weekendSleepRange: { startMinute: 1500, endMinute: 1590 },
      lightsOutRange: { startMinute: 1440, endMinute: 1500 },
      napHabits: tags("occasional"),
      examWeekChanges: tags("later_sleep", "quieter"),
      tidiness: 4,
      cleaningFrequencies: tags("weekly_2_3"),
      noiseSensitivity: 4,
      lightSensitivity: 3,
      usesHeadphones: true,
      acTemperature: 24,
      dormSoundHabit: "QUIET",
      socialEnergy: 2,
      roommateBoundary: "专注时希望减少突然打断。",
      interests: tags("interest_6", "interest_7", "interest_8"),
      sportFrequencies: tags("monthly"),
      gameFrequencies: tags("weekly_1_2"),
      studyTimes: tags("evening", "late_night"),
      studyAtmospheres: tags("silent", "white_noise", "independent"),
      personalityTraits: tags("trait_1", "trait_3", "trait_10"),
      conflictStyles: tags("text", "cool_down")
    }
  },
  {
    style: "音乐影视",
    answers: {
      intro: "测试档案：喜欢音乐和影视，愿意分享，也尊重安静时段。",
      preferredAreas: ["hupan", "liyuan"],
      acceptableAreas: ["hupan", "liyuan"],
      areaImportance: 1,
      weekdayWakeRange: { startMinute: 450, endMinute: 510 },
      weekendWakeRange: { startMinute: 510, endMinute: 600 },
      weekdaySleepRange: { startMinute: 1410, endMinute: 1485 },
      weekendSleepRange: { startMinute: 1470, endMinute: 1560 },
      lightsOutRange: { startMinute: 1425, endMinute: 1485 },
      napHabits: tags("weekend"),
      examWeekChanges: tags("stable"),
      tidiness: 3,
      cleaningFrequencies: tags("rotating", "when_dirty"),
      noiseSensitivity: 3,
      lightSensitivity: 2,
      usesHeadphones: true,
      acTemperature: 24,
      dormSoundHabit: "CONTROLLED",
      socialEnergy: 4,
      roommateBoundary: "外放前会先征求舍友意见。",
      interests: tags("interest_2", "interest_3", "interest_5"),
      sportFrequencies: tags("weekly_1_2"),
      gameFrequencies: tags("weekends"),
      studyTimes: tags("daytime", "evening"),
      studyAtmospheres: tags("quiet_chat", "white_noise"),
      personalityTraits: tags("trait_2", "trait_4", "trait_7"),
      conflictStyles: tags("direct", "cool_down")
    }
  },
  {
    style: "阅读摄影",
    answers: {
      intro: "测试档案：偏好阅读、摄影和旅行，独处需求较高。",
      preferredAreas: ["liyuan"],
      acceptableAreas: ["liyuan"],
      areaImportance: 4,
      weekdayWakeRange: { startMinute: 420, endMinute: 480 },
      weekendWakeRange: { startMinute: 480, endMinute: 570 },
      weekdaySleepRange: { startMinute: 1380, endMinute: 1440 },
      weekendSleepRange: { startMinute: 1410, endMinute: 1500 },
      lightsOutRange: { startMinute: 1395, endMinute: 1455 },
      napHabits: tags("daily", "quiet_needed"),
      examWeekChanges: tags("quieter"),
      tidiness: 4,
      cleaningFrequencies: tags("weekly", "rotating"),
      noiseSensitivity: 4,
      lightSensitivity: 5,
      usesHeadphones: true,
      acTemperature: 26,
      dormSoundHabit: "QUIET",
      socialEnergy: 1,
      roommateBoundary: "每天希望保留一段安静独处时间。",
      interests: tags("interest_1", "interest_4", "interest_17"),
      sportFrequencies: tags("monthly"),
      gameFrequencies: tags("never"),
      studyTimes: tags("morning", "after_dinner"),
      studyAtmospheres: tags("silent", "independent"),
      personalityTraits: tags("trait_1", "trait_3", "trait_6"),
      conflictStyles: tags("text", "cool_down")
    }
  },
  {
    style: "球类外向",
    answers: {
      intro: "测试档案：喜欢篮球和羽毛球，性格外向，重视轮值协作。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["hupan", "liyuan"],
      areaImportance: 3,
      weekdayWakeRange: { startMinute: 435, endMinute: 495 },
      weekendWakeRange: { startMinute: 480, endMinute: 555 },
      weekdaySleepRange: { startMinute: 1425, endMinute: 1485 },
      weekendSleepRange: { startMinute: 1440, endMinute: 1530 },
      lightsOutRange: { startMinute: 1440, endMinute: 1485 },
      napHabits: tags("occasional"),
      examWeekChanges: tags("stable", "earlier_wake"),
      tidiness: 4,
      cleaningFrequencies: tags("weekly_2_3", "rotating"),
      noiseSensitivity: 2,
      lightSensitivity: 3,
      usesHeadphones: true,
      acTemperature: 23,
      dormSoundHabit: "FREQUENT",
      socialEnergy: 5,
      roommateBoundary: "欢迎直接沟通并共同安排公共事务。",
      interests: tags("interest_11", "interest_12", "interest_13"),
      sportFrequencies: tags("weekly_3_4"),
      gameFrequencies: tags("weekly_1_2"),
      studyTimes: tags("daytime", "after_dinner"),
      studyAtmospheres: tags("discussion", "together"),
      personalityTraits: tags("trait_2", "trait_7", "trait_9"),
      conflictStyles: tags("direct", "review")
    }
  },
  {
    style: "游戏夜猫",
    answers: {
      intro: "测试档案：游戏频率较高、作息偏晚，会使用耳机并降低设备亮度。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["hupan"],
      areaImportance: 5,
      weekdayWakeRange: { startMinute: 570, endMinute: 630 },
      weekendWakeRange: { startMinute: 660, endMinute: 750 },
      weekdaySleepRange: { startMinute: 1560, endMinute: 1650 },
      weekendSleepRange: { startMinute: 1620, endMinute: 1710 },
      lightsOutRange: { startMinute: 1530, endMinute: 1620 },
      napHabits: tags("daily"),
      examWeekChanges: tags("later_sleep"),
      tidiness: 2,
      cleaningFrequencies: tags("when_dirty", "monthly"),
      noiseSensitivity: 1,
      lightSensitivity: 2,
      usesHeadphones: true,
      acTemperature: 22,
      dormSoundHabit: "CONTROLLED",
      socialEnergy: 3,
      roommateBoundary: "夜间活动不会外放声音。",
      interests: tags("interest_5", "interest_8", "interest_9"),
      sportFrequencies: tags("never"),
      gameFrequencies: tags("daily"),
      studyTimes: tags("late_night"),
      studyAtmospheres: tags("white_noise", "independent"),
      personalityTraits: tags("trait_3", "trait_4", "trait_6"),
      conflictStyles: tags("text", "no_backlog")
    }
  },
  {
    style: "细致学习",
    answers: {
      intro: "测试档案：学习安排细致，偏安静，希望规则清晰且稳定。",
      preferredAreas: ["liyuan"],
      acceptableAreas: ["liyuan", "hupan"],
      areaImportance: 2,
      weekdayWakeRange: { startMinute: 390, endMinute: 450 },
      weekendWakeRange: { startMinute: 450, endMinute: 510 },
      weekdaySleepRange: { startMinute: 1365, endMinute: 1425 },
      weekendSleepRange: { startMinute: 1395, endMinute: 1455 },
      lightsOutRange: { startMinute: 1380, endMinute: 1425 },
      napHabits: tags("weekday", "quiet_needed"),
      examWeekChanges: tags("earlier_sleep", "quieter"),
      tidiness: 5,
      cleaningFrequencies: tags("daily", "weekly_2_3"),
      noiseSensitivity: 5,
      lightSensitivity: 5,
      usesHeadphones: true,
      acTemperature: 25,
      dormSoundHabit: "QUIET",
      socialEnergy: 2,
      roommateBoundary: "公共物品和清洁安排希望提前约定。",
      interests: tags("interest_1", "interest_6", "interest_19"),
      sportFrequencies: tags("weekly_1_2"),
      gameFrequencies: tags("monthly"),
      studyTimes: tags("morning", "evening"),
      studyAtmospheres: tags("silent", "together"),
      personalityTraits: tags("trait_5", "trait_6", "trait_10"),
      conflictStyles: tags("direct", "review", "no_backlog")
    }
  },
  {
    style: "随和协调",
    answers: {
      intro: "测试档案：作息和区域都较灵活，愿意协调不同习惯。",
      preferredAreas: ["hupan", "liyuan"],
      acceptableAreas: ["hupan", "liyuan"],
      areaImportance: 1,
      weekdayWakeRange: { startMinute: 450, endMinute: 540 },
      weekendWakeRange: { startMinute: 480, endMinute: 600 },
      weekdaySleepRange: { startMinute: 1410, endMinute: 1530 },
      weekendSleepRange: { startMinute: 1440, endMinute: 1560 },
      lightsOutRange: { startMinute: 1425, endMinute: 1515 },
      napHabits: tags("occasional", "weekend"),
      examWeekChanges: tags("stable"),
      tidiness: 3,
      cleaningFrequencies: tags("rotating", "when_dirty"),
      noiseSensitivity: 3,
      lightSensitivity: 3,
      usesHeadphones: true,
      acTemperature: 24,
      dormSoundHabit: "CONTROLLED",
      socialEnergy: 4,
      roommateBoundary: "遇到差异可以一起讨论并调整。",
      interests: tags("interest_2", "interest_10", "interest_18", "interest_20"),
      sportFrequencies: tags("weekends"),
      gameFrequencies: tags("weekends"),
      studyTimes: tags("daytime", "after_dinner", "evening"),
      studyAtmospheres: tags("quiet_chat", "discussion", "together"),
      personalityTraits: tags("trait_4", "trait_7", "trait_8"),
      conflictStyles: tags("direct", "mediator", "review")
    }
  }
].map((entry, index) => ({
  ...entry,
  realName: `测试${index + 1}`,
  studentNumber: `1261${String(9001 + index).padStart(4, "0")}`,
  province: index % 3 === 0 ? "广东省" : index % 3 === 1 ? "湖南省" : "浙江省",
  gender: index % 2 === 0 ? "MALE" : "FEMALE"
}));

function createTestIdCard(index) {
  const factors = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checksums = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];
  const day = String(index + 1).padStart(2, "0");
  const sequence = String(index + 1).padStart(3, "0");
  const base = `990000200801${day}${sequence}`;
  const checksum = checksums[
    base.split("").reduce((sum, digit, position) => sum + Number(digit) * factors[position], 0) % 11
  ];
  return `${base}${checksum}`;
}

function normalizeActivationCode(code) {
  return code.trim().toUpperCase().replace(/[\s-]/gu, "");
}

function generateActivationCode() {
  let compact = "ZH26";
  for (let index = 0; index < 12; index += 1) {
    compact += activationAlphabet[randomInt(0, activationAlphabet.length)];
  }
  return compact.match(/.{1,4}/gu)?.join("-") || compact;
}

function hashActivationValue(value, secret) {
  return createHmac("sha256", secret)
    .update(`FRESHMAN_ACTIVATION:${normalizeActivationCode(value)}`)
    .digest("hex");
}

function commandEntry(tableName, commandType, command) {
  return { TableName: tableName, CommandType: commandType, Command: JSON.stringify(command) };
}

const args = parseArgs(process.argv.slice(2));
const fileEnv = readEnv(args.envFile);
const envId = args.envId || process.env.TARO_APP_CLOUD_ENV_ID || fileEnv.TARO_APP_CLOUD_ENV_ID;
const otpSecret = process.env.OTP_HASH_SECRET || fileEnv.OTP_HASH_SECRET;
const idCardPepper =
  process.env.FRESHMAN_ID_CARD_HASH_PEPPER || fileEnv.FRESHMAN_ID_CARD_HASH_PEPPER;
if (!envId || /replace|example|xxxx/iu.test(envId)) fail("a real CloudBase environment ID is required");
if (!otpSecret || otpSecret.length < 24 || /replace|example|xxxx/iu.test(otpSecret))
  fail("OTP_HASH_SECRET must be a real secret of at least 24 characters");
if (!idCardPepper || idCardPepper.length < 24 || /replace|example|xxxx/iu.test(idCardPepper))
  fail("FRESHMAN_ID_CARD_HASH_PEPPER must be a real secret of at least 24 characters");
if (!Number.isInteger(args.expiresInDays) || args.expiresInDays < 1 || args.expiresInDays > 180)
  fail("--expires-in-days must be an integer between 1 and 180");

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
const existingEligibility = query("zhiren_freshman_eligibility", {
  studentNumber: { $in: studentNumbers }
});
for (const record of existingEligibility) {
  if (record.isTest !== true)
    fail(`student number ${record.studentNumber} already belongs to a non-test eligibility record`);
  if (record.boundUserId) fail(`test eligibility ${record.studentNumber} is already bound to a WeChat user`);
}

if (args.dryRun) {
  console.log(`Dry run passed for ${envId}. No CloudBase data was modified.`);
  for (const student of testStudents) {
    console.log(`${student.realName}\t${student.studentNumber}\t${student.style}`);
  }
  process.exit(0);
}

const now = new Date();
const nowIso = now.toISOString();
const expiresAt = new Date(now.getTime() + args.expiresInDays * 24 * 60 * 60 * 1000).toISOString();
const batchId = `test-freshmen-${now
  .toISOString()
  .replace(/[^0-9]/gu, "")
  .slice(0, 14)}`;

const cleanupEntries = [
  commandEntry("zhiren_users", "DELETE", {
    delete: "zhiren_users",
    deletes: [{ q: { _id: { $in: demoStudentUserIds }, isDemo: true }, limit: 0 }]
  }),
  ...[
    "zhiren_auth_identities",
    "zhiren_student_profiles",
    "zhiren_student_identities",
    "zhiren_verification_challenges",
    "zhiren_freshman_verification_reviews",
    "zhiren_consents",
    "zhiren_roommate_profiles",
    "zhiren_notifications",
    "zhiren_organization_memberships"
  ].map((tableName) =>
    commandEntry(tableName, "DELETE", {
      delete: tableName,
      deletes: [{ q: { userId: { $in: demoPersonaUserIds }, isDemo: true }, limit: 0 }]
    })
  ),
  commandEntry("zhiren_freshman_eligibility", "DELETE", {
    delete: "zhiren_freshman_eligibility",
    deletes: [{ q: { isDemo: true }, limit: 0 }]
  }),
  commandEntry("zhiren_freshman_activation_codes", "DELETE", {
    delete: "zhiren_freshman_activation_codes",
    deletes: [{ q: { isDemo: true }, limit: 0 }]
  }),
  commandEntry("zhiren_match_snapshots", "DELETE", {
    delete: "zhiren_match_snapshots",
    deletes: [
      {
        q: {
          $or: [{ ownerId: { $in: demoPersonaUserIds } }, { candidateId: { $in: demoPersonaUserIds } }]
        },
        limit: 0
      }
    ]
  }),
  commandEntry("zhiren_match_invitations", "DELETE", {
    delete: "zhiren_match_invitations",
    deletes: [
      {
        q: {
          $or: [{ requesterId: { $in: demoPersonaUserIds } }, { recipientId: { $in: demoPersonaUserIds } }]
        },
        limit: 0
      }
    ]
  }),
  ...["zhiren_favorites", "zhiren_blocks"].map((tableName) =>
    commandEntry(tableName, "DELETE", {
      delete: tableName,
      deletes: [
        {
          q: {
            $or: [{ ownerId: { $in: demoPersonaUserIds } }, { targetId: { $in: demoPersonaUserIds } }]
          },
          limit: 0
        }
      ]
    })
  )
];
execute(cleanupEntries);

execute([
  commandEntry("zhiren_freshman_activation_codes", "UPDATE", {
    update: "zhiren_freshman_activation_codes",
    updates: [
      {
        q: { studentNumber: { $in: studentNumbers }, isTest: true, status: "ACTIVE" },
        u: { $set: { status: "REVOKED", updatedAt: nowIso } },
        multi: true
      }
    ]
  })
]);

const eligibilityUpdates = testStudents.map((student, index) => {
  const idCardNumber = createTestIdCard(index);
  return ({
  q: { studentNumber: student.studentNumber },
  u: {
    $set: {
      studentNumber: student.studentNumber,
      realName: student.realName,
      nameNormalized: student.realName,
      idCardHash: createHmac("sha256", idCardPepper)
        .update(`ID_CARD:${idCardNumber}`)
        .digest("hex"),
      idCardLast4: idCardNumber.slice(-4),
      phoneHash: hashActivationValue(`ELIGIBILITY-${student.studentNumber}`, otpSecret),
      phoneHashPlaceholder: true,
      cohort: "2026",
      residentialCollege: "致仁书院",
      active: true,
      expiresAt: null,
      source: "ADMIN_TEST_ACTIVATION",
      isTest: true,
      testStyleLabel: student.style,
      initialRoommateAnswers: {
        ...student.answers,
        province: student.province,
        gender: student.gender
      },
      importedAt: nowIso,
      updatedAt: nowIso,
      testSeedBatch: batchId
    },
    $setOnInsert: { boundUserId: null, boundAt: null, createdAt: nowIso }
  },
  upsert: true,
  multi: false
  });
});
execute([
  commandEntry("zhiren_freshman_eligibility", "UPDATE", {
    update: "zhiren_freshman_eligibility",
    updates: eligibilityUpdates
  })
]);

const eligibilityRows = query("zhiren_freshman_eligibility", {
  studentNumber: { $in: studentNumbers },
  isTest: true
});
const eligibilityByStudentNumber = new Map(eligibilityRows.map((record) => [record.studentNumber, record]));
if (eligibilityByStudentNumber.size !== testStudents.length)
  fail("CloudBase did not persist all ten test eligibility records");

const issuedCodes = testStudents.map((student, index) => {
  const activationCode = generateActivationCode();
  const eligibility = eligibilityByStudentNumber.get(student.studentNumber);
  return {
    activationCode,
    document: {
      _id: `freshman-activation-test-${student.studentNumber}-${Date.now()}-${index + 1}`,
      eligibilityId: eligibility._id,
      studentNumber: student.studentNumber,
      realName: student.realName,
      nameNormalized: student.realName,
      cohort: "2026",
      codeHash: hashActivationValue(activationCode, otpSecret),
      status: "ACTIVE",
      maxUses: 1,
      useCount: 0,
      expiresAt,
      usedAt: null,
      usedByUserId: null,
      createdById: "local-maintenance",
      reason: "多用户交互与匹配测试",
      isTest: true,
      testSeedBatch: batchId,
      createdAt: nowIso,
      updatedAt: nowIso
    }
  };
});

const duplicateHashes = query("zhiren_freshman_activation_codes", {
  codeHash: { $in: issuedCodes.map((entry) => entry.document.codeHash) }
});
if (duplicateHashes.length > 0) fail("generated activation code collision; rerun the command");

execute([
  commandEntry("zhiren_freshman_activation_codes", "INSERT", {
    insert: "zhiren_freshman_activation_codes",
    documents: issuedCodes.map((entry) => entry.document)
  }),
  commandEntry("zhiren_audit_logs", "INSERT", {
    insert: "zhiren_audit_logs",
    documents: [
      {
        _id: `audit-${batchId}`,
        actorId: "local-maintenance",
        action: "TEST_FRESHMEN_SEED",
        targetType: "FRESHMAN_ELIGIBILITY_BATCH",
        targetId: batchId,
        reason: "清理旧 Demo 学生并创建十个一次性测试资格",
        metadata: { studentNumbers, count: testStudents.length, expiresAt },
        createdAt: nowIso
      }
    ]
  })
]);

const codesPath = resolve(root, "private", `${batchId}-activation-codes.csv`);
mkdirSync(dirname(codesPath), { recursive: true });
const csvCell = (value) => `"${String(value).replaceAll('"', '""')}"`;
const csvRows = [
  ["姓名", "学号", "测试身份证号", "性别", "省份", "档案风格", "一次性新生激活码", "有效期"],
  ...issuedCodes.map((entry, index) => [
    testStudents[index].realName,
    testStudents[index].studentNumber,
    createTestIdCard(index),
    testStudents[index].gender,
    testStudents[index].province,
    testStudents[index].style,
    entry.activationCode,
    expiresAt
  ])
];
writeFileSync(codesPath, `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`, {
  encoding: "utf8",
  flag: "wx"
});

const [verifiedEligibility, verifiedCodes, remainingDemoProfiles, remainingDemoUsers] = [
  query("zhiren_freshman_eligibility", { studentNumber: { $in: studentNumbers }, isTest: true }),
  query("zhiren_freshman_activation_codes", {
    studentNumber: { $in: studentNumbers },
    isTest: true,
    status: "ACTIVE",
    testSeedBatch: batchId
  }),
  query("zhiren_roommate_profiles", { userId: { $in: demoPersonaUserIds }, isDemo: true }),
  query("zhiren_users", { _id: { $in: demoStudentUserIds }, isDemo: true })
];
if (verifiedEligibility.length !== 10 || verifiedCodes.length !== 10)
  fail("post-write verification did not find exactly ten active test qualifications and codes");
if (remainingDemoProfiles.length > 0 || remainingDemoUsers.length > 0)
  fail("old Demo student cleanup was incomplete");

console.log(`Created 10 one-time test freshman codes in ${envId}. Codes expire at ${expiresAt}.`);
console.log(`A local copy was written to ${codesPath}. This path is excluded from Git.`);
console.log("Plaintext codes:");
for (const [index, entry] of issuedCodes.entries()) {
  const student = testStudents[index];
  console.log(`${student.realName}\t${student.studentNumber}\t${student.style}\t${entry.activationCode}`);
}
