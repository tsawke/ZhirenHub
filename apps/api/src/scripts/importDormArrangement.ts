import { PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  buildDormArrangementSnapshot,
  type DormArrangementSourceSheet
} from "../services/dormArrangementImport";

type ImportTarget = "cloudbase" | "prisma" | "both";

const repoRoot = path.resolve(import.meta.dirname, "../../../..");

function fail(message: string): never {
  console.error(`Dorm arrangement import failed: ${message}`);
  process.exit(1);
}

function parseArgs(argv: string[]) {
  const args = {
    file: "",
    envFile: ".env.production",
    envId: "",
    region: "ap-shanghai",
    cohort: "",
    databaseUrl: "",
    roomCapacity: undefined as number | undefined,
    extraHupanRooms: 0,
    extraLiyuanRooms: 0,
    target: "cloudbase" as ImportTarget,
    dryRun: false
  };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--") continue;
    if (value === "--file") args.file = argv[++index] ?? "";
    else if (value === "--env-file") args.envFile = argv[++index] ?? "";
    else if (value === "--env-id") args.envId = argv[++index] ?? "";
    else if (value === "--region") args.region = argv[++index] ?? "";
    else if (value === "--cohort") args.cohort = argv[++index] ?? "";
    else if (value === "--database-url") args.databaseUrl = argv[++index] ?? "";
    else if (value === "--room-capacity") args.roomCapacity = Number(argv[++index] ?? "4");
    else if (value === "--extra-hupan-rooms") args.extraHupanRooms = Number(argv[++index] ?? "0");
    else if (value === "--extra-liyuan-rooms") args.extraLiyuanRooms = Number(argv[++index] ?? "0");
    else if (value === "--target") {
      const target = argv[++index] as ImportTarget | undefined;
      if (!target || !["cloudbase", "prisma", "both"].includes(target))
        fail("--target must be cloudbase, prisma, or both");
      args.target = target;
    } else if (value === "--dry-run") args.dryRun = true;
    else if (value === "--help" || value === "-h") {
      console.log(
        "Usage: pnpm dorm:import -- --file <xlsx> [--env-file .env.production] " +
          "[--target cloudbase|prisma|both] [--database-url file:./dev.db] " +
          "[--room-capacity 4|5] [--extra-hupan-rooms 2] [--extra-liyuan-rooms 1] [--dry-run]"
      );
      process.exit(0);
    } else fail(`unknown option ${value}`);
  }
  if (!args.file) fail("--file is required");
  for (const [name, count] of [
    ["--extra-hupan-rooms", args.extraHupanRooms],
    ["--extra-liyuan-rooms", args.extraLiyuanRooms]
  ] as const) {
    if (!Number.isInteger(count) || count < 0 || count > 1000)
      fail(`${name} must be an integer between 0 and 1000`);
  }
  return args;
}

function readEnv(filePath: string) {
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

function cellText(cell: ExcelJS.Cell) {
  const value = cell.value;
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if ("text" in value) return String(value.text);
    if ("result" in value) return String(value.result ?? "");
    if ("richText" in value) return value.richText.map((part: { text: string }) => part.text).join("");
  }
  return String(value);
}

function sourceSheets(workbook: ExcelJS.Workbook): DormArrangementSourceSheet[] {
  return workbook.worksheets.map((worksheet) => {
    let headerRow = 0;
    let roomColumn = 0;
    let nameColumn = 0;
    for (let rowNumber = 1; rowNumber <= Math.min(worksheet.rowCount, 15); rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      let candidateRoomColumn = 0;
      let candidateNameColumn = 0;
      row.eachCell((cell, columnNumber) => {
        const value = cellText(cell).trim();
        if (value === "房号") candidateRoomColumn = columnNumber;
        if (value === "姓名") candidateNameColumn = columnNumber;
      });
      if (candidateRoomColumn && candidateNameColumn) {
        headerRow = rowNumber;
        roomColumn = candidateRoomColumn;
        nameColumn = candidateNameColumn;
        break;
      }
    }
    if (!headerRow || !roomColumn || !nameColumn)
      fail(`worksheet ${worksheet.name} must contain 房号 and 姓名 headers`);
    const rows = [];
    for (let rowNumber = headerRow + 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      rows.push({
        roomCode: cellText(row.getCell(roomColumn)).trim(),
        occupantName: cellText(row.getCell(nameColumn)).trim()
      });
    }
    return { name: worksheet.name.trim(), rows };
  });
}

function extraVerificationSheets(hupanRooms: number, liyuanRooms: number): DormArrangementSourceSheet[] {
  const rows = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, index) => ({
      roomCode: `${prefix}-${String(index + 1).padStart(3, "0")}`,
      occupantName: ""
    }));
  return [
    ...(hupanRooms > 0 ? [{ name: "湖畔验证加开", rows: rows("VERIFY-H", hupanRooms) }] : []),
    ...(liyuanRooms > 0 ? [{ name: "荔园验证加开", rows: rows("VERIFY-L", liyuanRooms) }] : [])
  ];
}

function runTcbNosql(input: {
  commands: Array<{
    TableName: string;
    CommandType: "QUERY" | "UPDATE";
    Command: string;
  }>;
  envId: string;
  region: string;
}) {
  const tcb = path.join(repoRoot, ".tools/cloudbase-cli/node_modules/@cloudbase/cli/bin/tcb");
  if (!existsSync(tcb)) fail("CloudBase CLI is missing; run pnpm wechat:cloud:setup once first");
  if (!input.envId) fail("a CloudBase environment ID is required");
  const result = spawnSync(
    process.execPath,
    [
      tcb,
      "db",
      "nosql",
      "execute",
      "--command",
      JSON.stringify(input.commands),
      "--env-id",
      input.envId,
      "--region",
      input.region,
      "--json"
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    }
  );
  if (result.status !== 0)
    fail(`CloudBase rejected the sanitized snapshot: ${(result.stderr || result.stdout).trim()}`);
  return result.stdout.trim();
}

function expandedJsonValues(source: string) {
  const values: unknown[] = [];
  const pending: unknown[] = [];
  try {
    pending.push(JSON.parse(source));
  } catch {
    fail("CloudBase returned a non-JSON response while verifying the sanitized snapshot");
  }
  while (pending.length > 0) {
    const value = pending.pop();
    values.push(value);
    if (Array.isArray(value)) {
      pending.push(...value);
      continue;
    }
    if (value && typeof value === "object") {
      pending.push(...Object.values(value));
      continue;
    }
    if (typeof value === "string" && /^[{[]/u.test(value.trim())) {
      try {
        pending.push(JSON.parse(value));
      } catch {
        // Some response fields contain ordinary text that happens to begin with a bracket.
      }
    }
  }
  return values;
}

function cloudBaseNumber(value: unknown) {
  if (typeof value === "number") return value;
  if (!value || typeof value !== "object") return Number.NaN;
  const extendedJson = value as Record<string, unknown>;
  const serialized = extendedJson.$numberInt ?? extendedJson.$numberLong ?? extendedJson.$numberDouble;
  return typeof serialized === "string" ? Number(serialized) : Number.NaN;
}

function runCloudBaseImport(input: {
  snapshot: ReturnType<typeof buildDormArrangementSnapshot>;
  envId: string;
  region: string;
}) {
  const settingKey = `dorm.arrangement.${input.snapshot.cohort}`;
  runTcbNosql({
    envId: input.envId,
    region: input.region,
    commands: [
      {
        TableName: "zhiren_system_settings",
        CommandType: "UPDATE",
        Command: JSON.stringify({
          update: "zhiren_system_settings",
          updates: [
            {
              q: { key: settingKey },
              u: {
                $set: {
                  key: settingKey,
                  value: input.snapshot,
                  description: "管理员专用的脱敏宿舍基线安排与容量迁移建议",
                  updatedAt: new Date().toISOString()
                }
              },
              upsert: true,
              multi: false
            }
          ]
        })
      },
      {
        TableName: "zhiren_dorm_areas",
        CommandType: "UPDATE",
        Command: JSON.stringify({
          update: "zhiren_dorm_areas",
          updates: input.snapshot.areaSummaries.map((area, index) => ({
            q: { areaId: area.areaId, cohort: input.snapshot.cohort },
            u: {
              $set: {
                capacity: area.capacity,
                groupLimit: area.roomCount,
                note: `基于 ${input.snapshot.sourceFileName}：${area.roomCount} 间，房间容量按 4–5 人核定`,
                updatedAt: new Date().toISOString()
              },
              $setOnInsert: {
                areaId: area.areaId,
                name: area.areaName,
                cohort: input.snapshot.cohort,
                enabled: true,
                order: index,
                createdAt: new Date().toISOString()
              }
            },
            upsert: true,
            multi: false
          }))
        })
      }
    ]
  });

  const verification = runTcbNosql({
    envId: input.envId,
    region: input.region,
    commands: [
      {
        TableName: "zhiren_system_settings",
        CommandType: "QUERY",
        Command: JSON.stringify({
          find: "zhiren_system_settings",
          filter: { key: settingKey },
          projection: {
            _id: 0,
            "value.cohort": 1,
            "value.privacyMode": 1,
            "value.sourceSha256": 1,
            "value.assignmentCount": 1,
            "value.roomCount": 1,
            "value.summary": 1
          }
        })
      },
      {
        TableName: "zhiren_dorm_areas",
        CommandType: "QUERY",
        Command: JSON.stringify({
          find: "zhiren_dorm_areas",
          filter: { cohort: input.snapshot.cohort },
          projection: {
            _id: 0,
            areaId: 1,
            cohort: 1,
            capacity: 1,
            groupLimit: 1
          }
        })
      }
    ]
  });
  const verified = expandedJsonValues(verification).some((value) => {
    if (!value || typeof value !== "object") return false;
    const candidate = value as Record<string, unknown>;
    return (
      candidate.cohort === input.snapshot.cohort &&
      candidate.privacyMode === "AGGREGATE_ONLY" &&
      candidate.sourceSha256 === input.snapshot.sourceSha256 &&
      cloudBaseNumber(candidate.assignmentCount) === input.snapshot.assignmentCount &&
      cloudBaseNumber(candidate.roomCount) === input.snapshot.roomCount
    );
  });
  if (!verified) fail("CloudBase write verification did not return the expected aggregate snapshot");

  const verifiedAreaCapacities = new Map<string, number>();
  for (const value of expandedJsonValues(verification)) {
    if (!value || typeof value !== "object") continue;
    const candidate = value as Record<string, unknown>;
    if (
      candidate.cohort === input.snapshot.cohort &&
      typeof candidate.areaId === "string" &&
      Number.isFinite(cloudBaseNumber(candidate.capacity))
    ) {
      verifiedAreaCapacities.set(candidate.areaId, cloudBaseNumber(candidate.groupLimit));
    }
  }
  const missingArea = input.snapshot.areaSummaries.find(
    (area) => verifiedAreaCapacities.get(area.areaId) !== area.roomCount
  );
  if (missingArea) fail(`CloudBase dorm-area capacity verification failed for area ${missingArea.areaId}`);
}

async function runPrismaImport(snapshot: ReturnType<typeof buildDormArrangementSnapshot>) {
  const prisma = new PrismaClient();
  try {
    const settingKey = `dorm.arrangement.${snapshot.cohort}`;
    await prisma.$transaction([
      prisma.systemSetting.upsert({
        where: { key: settingKey },
        create: {
          id: `setting-dorm-arrangement-${snapshot.cohort}`,
          key: settingKey,
          valueJson: JSON.stringify(snapshot),
          description: "管理员专用的脱敏宿舍基线安排与容量迁移建议"
        },
        update: { valueJson: JSON.stringify(snapshot) }
      }),
      ...snapshot.areaSummaries.map((area, index) =>
        prisma.dormArea.upsert({
          where: { cohort_code: { cohort: snapshot.cohort, code: area.areaId } },
          create: {
            id: `dorm-area-${snapshot.cohort}-${area.areaId}`,
            cohort: snapshot.cohort,
            code: area.areaId,
            name: area.areaName,
            capacity: area.roomCount,
            status: "OPEN",
            sortOrder: index,
            notes: `基于 ${snapshot.sourceFileName}：${area.roomCount} 间，房间容量按 4–5 人核定`
          },
          update: {
            capacity: area.roomCount,
            notes: `基于 ${snapshot.sourceFileName}：${area.roomCount} 间，房间容量按 4–5 人核定`
          }
        })
      )
    ]);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const filePath = path.isAbsolute(args.file) ? args.file : path.resolve(repoRoot, args.file);
  const envPath = path.isAbsolute(args.envFile) ? args.envFile : path.resolve(repoRoot, args.envFile);
  if (!existsSync(filePath)) fail(`workbook not found: ${filePath}`);
  const fileEnv = readEnv(envPath);
  const cohort = args.cohort || fileEnv.CURRENT_FRESHMAN_COHORT || "2026";
  const envId = args.envId || fileEnv.TARO_APP_CLOUD_ENV_ID || "";
  const source = readFileSync(filePath);
  const importFingerprint = Buffer.concat([
    source,
    Buffer.from(`\0extra-hupan=${args.extraHupanRooms};extra-liyuan=${args.extraLiyuanRooms}`, "utf8")
  ]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(source);
  const snapshot = buildDormArrangementSnapshot({
    cohort,
    sourceFileName: path.basename(filePath),
    sourceSha256: createHash("sha256").update(importFingerprint).digest("hex"),
    importedAt: new Date().toISOString(),
    roomCapacity: args.roomCapacity,
    sheets: [
      ...sourceSheets(workbook),
      ...extraVerificationSheets(args.extraHupanRooms, args.extraLiyuanRooms)
    ]
  });

  console.log(
    [
      `Validated ${snapshot.assignmentCount} assignments across ${snapshot.roomCount} rooms.`,
      `Capacity ${snapshot.summary.totalCapacity}; vacancy ${snapshot.summary.vacancyBeds};`,
      `over-capacity ${snapshot.summary.overCapacityBeds}; minimum moves ${snapshot.summary.minimumMoves}.`,
      `Verification rooms added: 湖畔 ${args.extraHupanRooms}, 荔园 ${args.extraLiyuanRooms}.`,
      "Raw occupant names will not be uploaded or logged."
    ].join(" ")
  );
  if (args.dryRun) {
    console.log("Dry run completed; no database was modified.");
    return;
  }

  if (args.target === "cloudbase" || args.target === "both")
    runCloudBaseImport({ snapshot, envId, region: args.region });
  if (args.target === "prisma" || args.target === "both") {
    process.env.DATABASE_URL = args.databaseUrl || process.env.DATABASE_URL || "file:./dev.db";
    await runPrismaImport(snapshot);
  }
  console.log(`Imported aggregate-only dorm arrangement snapshot for cohort ${snapshot.cohort}.`);
}

void main().catch((error: unknown) => {
  const code =
    error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "";
  if (["P1003", "P2021", "P2022"].includes(code))
    fail("local database schema is missing; run pnpm db:reset before importing into Prisma");
  fail(error instanceof Error ? error.message : "unexpected import error");
});
