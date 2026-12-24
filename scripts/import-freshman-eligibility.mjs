import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parse } from "csv-parse/sync";

const root = resolve(import.meta.dirname, "..");

function fail(message) {
  console.error(`Freshman eligibility import failed: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { file: "", envId: "", region: "ap-shanghai", cohort: "", envFile: ".env", dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--") continue;
    if (value === "--dry-run") args.dryRun = true;
    else if (value === "--file") args.file = argv[++index] ?? "";
    else if (value === "--env-id") args.envId = argv[++index] ?? "";
    else if (value === "--region") args.region = argv[++index] ?? "";
    else if (value === "--cohort") args.cohort = argv[++index] ?? "";
    else if (value === "--env-file") args.envFile = argv[++index] ?? "";
    else if (value === "--help" || value === "-h") {
      console.log(
        "Usage: pnpm wechat:freshmen:import -- --file private/freshman-eligibility.csv [--env-id ENV] [--cohort 2026] [--env-file .env.production] [--dry-run]"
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

function asBoolean(value, fallback = true) {
  if (value === undefined || value === "") return fallback;
  if (/^(true|1|yes)$/iu.test(String(value))) return true;
  if (/^(false|0|no)$/iu.test(String(value))) return false;
  fail(`invalid active value: ${value}`);
}

const args = parseArgs(process.argv.slice(2));
const envPath = resolve(root, args.envFile || ".env");
const filePath = resolve(root, args.file || "private/freshman-eligibility.csv");
const fileEnv = readEnv(envPath);
const envId = args.envId || process.env.TARO_APP_CLOUD_ENV_ID || fileEnv.TARO_APP_CLOUD_ENV_ID;
const cohort = args.cohort || process.env.CURRENT_FRESHMAN_COHORT || fileEnv.CURRENT_FRESHMAN_COHORT;
const pepper = process.env.FRESHMAN_PHONE_HASH_PEPPER || fileEnv.FRESHMAN_PHONE_HASH_PEPPER;
const idCardPepper = process.env.FRESHMAN_ID_CARD_HASH_PEPPER || fileEnv.FRESHMAN_ID_CARD_HASH_PEPPER;
const emailPepper = process.env.CAMPUS_EMAIL_HASH_PEPPER || fileEnv.CAMPUS_EMAIL_HASH_PEPPER;

if (!existsSync(filePath)) fail(`CSV not found: ${filePath}`);
if (!cohort || !/^\d{4}$/u.test(cohort)) fail("CURRENT_FRESHMAN_COHORT must be a four-digit year");
if (!pepper || pepper.length < 24 || /replace|example|xxxx/iu.test(pepper))
  fail("FRESHMAN_PHONE_HASH_PEPPER must be a real secret of at least 24 characters");
if (!idCardPepper || idCardPepper.length < 24 || /replace|example|xxxx/iu.test(idCardPepper))
  fail("FRESHMAN_ID_CARD_HASH_PEPPER must be a real secret of at least 24 characters");
if (!emailPepper || emailPepper.length < 24 || /replace|example|xxxx/iu.test(emailPepper))
  fail("CAMPUS_EMAIL_HASH_PEPPER must be a real secret of at least 24 characters");
if (!args.dryRun && (!envId || /replace|example|xxxx/iu.test(envId)))
  fail("a real CloudBase environment ID is required");

const records = parse(readFileSync(filePath, "utf8"), {
  bom: true,
  columns: true,
  skip_empty_lines: true,
  trim: true
});
if (records.length === 0) fail("CSV contains no records");

const now = new Date().toISOString();
const seen = new Set();
const seenIdCards = new Set();
const seenStudentNumbers = new Set();

function readColumn(record, ...names) {
  for (const name of names) {
    const value = record[name];
    if (value !== undefined && String(value).trim() !== "") return value;
  }
  return "";
}

function validIdCard(value) {
  if (!/^[1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dX]$/u.test(value))
    return false;
  const year = Number(value.slice(6, 10));
  const month = Number(value.slice(10, 12));
  const day = Number(value.slice(12, 14));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return false;
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checks = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];
  const sum = weights.reduce((total, weight, position) => total + Number(value[position]) * weight, 0);
  return checks[sum % 11] === value[17];
}

const documents = records.map((record, index) => {
  const suppliedStudentNumber = String(readColumn(record, "studentNumber", "学号")).trim();
  if (suppliedStudentNumber && !/^\d{8}$/u.test(suppliedStudentNumber))
    fail(`row ${index + 2} has an invalid studentNumber`);
  const rowCohort = String(record.cohort || cohort);
  if (!/^\d{4}$/u.test(rowCohort)) fail(`row ${index + 2} has an invalid cohort`);
  if (suppliedStudentNumber && rowCohort === "2026" && !/^1261\d{4}$/u.test(suppliedStudentNumber))
    fail(`row ${index + 2} must use a 1261xxxx student number for cohort 2026`);
  const realName = String(readColumn(record, "realName", "姓名"))
    .normalize("NFKC")
    .trim();
  const nameNormalized = realName.replace(/[•·]/gu, "·").replace(/\s+/gu, "");
  if (!/^(?:[\p{Letter}·\s-]{2,30}|(?:男生|女生)?测试\d{1,3})$/u.test(realName))
    fail(`row ${index + 2} has an invalid realName`);
  const phone = String(readColumn(record, "phone", "手机号码", "手机号"))
    .normalize("NFKC")
    .replace(/[\s()-]/gu, "")
    .replace(/^\+86/u, "");
  if (phone && !/^1[3-9]\d{9}$/u.test(phone)) fail(`row ${index + 2} has an invalid mainland phone number`);
  const phoneHash = phone ? createHmac("sha256", pepper).update(`PHONE:${phone}`).digest("hex") : null;
  const idCardNumber = String(readColumn(record, "idCardNumber", "身份证号"))
    .normalize("NFKC")
    .replace(/\s+/gu, "")
    .toUpperCase();
  if (!validIdCard(idCardNumber)) fail(`row ${index + 2} has an invalid 18-digit idCardNumber`);
  const idCardHash = createHmac("sha256", idCardPepper).update(`ID_CARD:${idCardNumber}`).digest("hex");
  const rosterRecordId = `ROSTER-${rowCohort}-${idCardHash.slice(0, 16).toUpperCase()}`;
  const studentNumber = suppliedStudentNumber || rosterRecordId;
  const emailHash = suppliedStudentNumber
    ? createHmac("sha256", emailPepper).update(`${suppliedStudentNumber}@mail.sustech.edu.cn`).digest("hex")
    : null;
  if (phoneHash && seen.has(phoneHash)) fail(`row ${index + 2} duplicates an earlier phone number`);
  if (seenIdCards.has(idCardHash)) fail(`row ${index + 2} duplicates an earlier ID card number`);
  if (seenStudentNumbers.has(studentNumber)) fail(`row ${index + 2} duplicates an earlier student number`);
  if (phoneHash) seen.add(phoneHash);
  seenIdCards.add(idCardHash);
  seenStudentNumbers.add(studentNumber);
  const expiresAt = record.expiresAt ? new Date(record.expiresAt).toISOString() : null;
  const residentialCollege = String(
    readColumn(record, "residentialCollege", "迎新书院选择结果") || "致仁书院"
  ).trim();
  if (residentialCollege !== "致仁书院") fail(`row ${index + 2} residentialCollege must be 致仁书院`);
  const genderLabel = String(readColumn(record, "gender", "性别")).trim();
  if (genderLabel && !["男", "女", "MALE", "FEMALE"].includes(genderLabel))
    fail(`row ${index + 2} has an invalid gender`);
  const gender = genderLabel ? (genderLabel === "男" || genderLabel === "MALE" ? "MALE" : "FEMALE") : null;
  const idCardGender = Number(idCardNumber[16]) % 2 === 1 ? "MALE" : "FEMALE";
  if (gender && gender !== idCardGender) fail(`row ${index + 2} gender conflicts with the ID card`);
  return {
    query: { idCardHash },
    studentNumber,
    studentNumberPending: !suppliedStudentNumber,
    rosterRecordId,
    realName,
    nameNormalized,
    ...(emailHash ? { emailHash } : {}),
    idCardHash,
    idCardLast4: idCardNumber.slice(-4),
    ...(phoneHash ? { phoneHash, phoneLast4: phone.slice(-4) } : {}),
    cohort: rowCohort,
    residentialCollege,
    active: asBoolean(record.active),
    expiresAt,
    source: String(record.source || (suppliedStudentNumber ? "ADMIN_CSV" : "ADMIN_ROSTER_XLS")),
    ...(gender ? { initialRoommateAnswers: { gender } } : {}),
    importedAt: now,
    updatedAt: now
  };
});

console.log(
  `Validated ${documents.length} eligibility records for cohort ${cohort}. Raw ID card and phone numbers will not be uploaded or logged.`
);
if (args.dryRun) {
  console.log("Dry run completed; CloudBase was not modified.");
  process.exit(0);
}

const node = process.execPath;
const tcb = resolve(root, ".tools/cloudbase-cli/node_modules/@cloudbase/cli/bin/tcb");
if (!existsSync(tcb)) fail("CloudBase CLI is missing; run pnpm wechat:cloud:setup once first");

const importBatchSize = process.platform === "win32" ? 8 : 50;
for (let start = 0; start < documents.length; start += importBatchSize) {
  const chunk = documents.slice(start, start + importBatchSize);
  const databaseCommand = {
    update: "zhiren_freshman_eligibility",
    updates: chunk.map((document) => {
      const fields = Object.fromEntries(Object.entries(document).filter(([key]) => key !== "query"));
      if (document.studentNumberPending) {
        delete fields.studentNumber;
        delete fields.studentNumberPending;
      }
      return {
        q: document.query,
        u: {
          $set: fields,
          $setOnInsert: {
            studentNumber: document.studentNumber,
            studentNumberPending: document.studentNumberPending,
            boundUserId: null,
            boundAt: null,
            createdAt: now
          }
        },
        upsert: true,
        multi: false
      };
    })
  };
  const command = JSON.stringify([
    {
      TableName: "zhiren_freshman_eligibility",
      CommandType: "UPDATE",
      Command: JSON.stringify(databaseCommand)
    }
  ]);
  const result = spawnSync(
    node,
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
    {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    }
  );
  if (result.status !== 0) {
    const detail = result.error?.message || result.stderr || result.stdout || "unknown CloudBase CLI error";
    fail(`CloudBase rejected batch ${Math.floor(start / importBatchSize) + 1}: ${detail.trim()}`);
  }
}

console.log(`Imported ${documents.length} hashed eligibility records into ${envId}.`);
