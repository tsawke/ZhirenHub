import type { PrismaClient } from "@prisma/client";
import type { ExportDataset } from "@zhiren-hub/contracts";
import ExcelJS from "exceljs";
import { zipSync, strToU8 } from "fflate";
import { createHash } from "node:crypto";

type Cell = string | number | boolean | null;
type Row = Record<string, Cell>;

export type ExportBuildRequest = {
  dataset: ExportDataset;
  format: "CSV" | "XLSX" | "ZIP";
  cohort?: string;
  includeSensitive: boolean;
};

export type BuiltExport = {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  sha256: string;
};

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function neutralizeSpreadsheetValue(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "boolean") return value;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
}

function normalizeRows(rows: Array<Record<string, unknown>>): Row[] {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, neutralizeSpreadsheetValue(value)])
    )
  );
}

function csv(rows: Row[]): string {
  if (rows.length === 0) return "\uFEFF";
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value: Cell) => {
    const text = value === null ? "" : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  return `\uFEFF${[columns.map(escape).join(","), ...rows.map((row) => columns.map((key) => escape(row[key] ?? null)).join(","))].join("\r\n")}`;
}

async function collectDatasets(
  prisma: PrismaClient,
  request: ExportBuildRequest
): Promise<Record<Exclude<ExportDataset, "COMPLETE_WORKBOOK">, Row[]>> {
  const users = await prisma.user.findMany({
    where: { deletedAt: null, role: "STUDENT" },
    include: {
      adminAccount: true,
      studentIdentity: true,
      studentProfile: true,
      roommateProfile: true
    },
    orderBy: { createdAt: "asc" }
  });
  const studentUsers = users.filter((user) => !user.adminAccount);
  const filteredUsers = request.cohort
    ? studentUsers.filter(
        (user) =>
          user.studentIdentity?.cohort === request.cohort ||
          user.studentProfile?.freshmanCohort === request.cohort
      )
    : studentUsers;
  const includedUserIds = new Set(filteredUsers.map((user) => user.id));
  const invitations = (await prisma.matchInvitation.findMany({
    orderBy: { createdAt: "asc" }
  })).filter(
    (invitation) =>
      includedUserIds.has(invitation.requesterId) &&
      includedUserIds.has(invitation.recipientId)
  );
  const groups = (await prisma.roommateGroup.findMany({
    where: { deletedAt: null },
    include: { members: true },
    orderBy: { createdAt: "asc" }
  })).filter(
    (group) =>
      group.members.length > 0 &&
      group.members.every((member) => includedUserIds.has(member.userId))
  );
  const snapshots = (await prisma.matchSnapshot.findMany({
    orderBy: { createdAt: "asc" }
  })).filter(
    (snapshot) =>
      includedUserIds.has(snapshot.ownerId) &&
      includedUserIds.has(snapshot.candidateId)
  );
  const proposals = await prisma.allocationProposal.findMany({
    where: request.cohort ? { cohort: request.cohort } : undefined,
    include: { groups: { orderBy: { sortOrder: "asc" } } },
    orderBy: { createdAt: "desc" }
  });
  const published = filteredUsers.filter((user) => user.roommateProfile?.status === "PUBLISHED");
  const verified = filteredUsers.filter((user) =>
    ["VERIFIED", "DEMO_VERIFIED"].includes(user.studentProfile?.verificationStatus ?? "")
  );
  const locked = groups.filter((group) => group.status === "LOCKED");

  const students = normalizeRows(
    filteredUsers.map((user) => {
      const contacts = parseJson<Record<string, unknown>>(user.studentProfile?.contactSettingsJson, {});
      return {
        studentNumber: user.studentIdentity?.studentNumber ?? "",
        displayName: user.displayName,
        cohort: user.studentIdentity?.cohort ?? user.studentProfile?.freshmanCohort ?? "",
        accountStatus: user.status,
        verificationStatus: user.studentProfile?.verificationStatus ?? "UNVERIFIED",
        profileStatus: user.roommateProfile?.status ?? "",
        groupId: user.roommateProfile?.lockedGroupId ?? "",
        updatedAt: user.updatedAt.toISOString(),
        ...(request.includeSensitive
          ? {
              contacts: JSON.stringify(contacts),
              campusEmailMasked: user.studentIdentity?.campusEmailMasked ?? ""
            }
          : {})
      };
    })
  );

  const questionnaire = normalizeRows(
    filteredUsers.flatMap((user) => {
      const answers = parseJson<Record<string, unknown>>(user.roommateProfile?.answersJson, {});
      return Object.entries(answers)
        .filter(([key]) => request.includeSensitive || key !== "otherNotes")
        .map(([field, value]) => ({
          studentNumber: user.studentIdentity?.studentNumber ?? "",
          userId: user.id,
          field,
          value: typeof value === "string" ? value : JSON.stringify(value)
        }));
    })
  );

  const dormChoices = normalizeRows(
    filteredUsers.map((user) => {
      const answers = parseJson<Record<string, unknown>>(user.roommateProfile?.answersJson, {});
      return {
        studentNumber: user.studentIdentity?.studentNumber ?? "",
        displayName: user.displayName,
        preferredAreas: JSON.stringify(answers.preferredAreas ?? []),
        acceptableAreas: JSON.stringify(answers.acceptableAreas ?? []),
        areaImportance: answers.areaImportance ?? ""
      };
    })
  );

  return {
    SUMMARY: normalizeRows([
      { metric: "学生总数", value: filteredUsers.length },
      { metric: "已认证新生", value: verified.length },
      { metric: "已发布档案", value: published.length },
      { metric: "待处理邀请", value: invitations.filter((item) => item.status === "PENDING").length },
      { metric: "组队数量", value: groups.length },
      { metric: "已锁定四/五人组", value: locked.length },
      { metric: "尚未锁组", value: published.filter((user) => !user.roommateProfile?.lockedGroupId).length }
    ]),
    STUDENTS: students,
    QUESTIONNAIRE: questionnaire,
    DORM_CHOICES: dormChoices,
    RECOMMENDATIONS: normalizeRows(
      snapshots.map((snapshot) => ({
        ownerId: snapshot.ownerId,
        candidateId: snapshot.candidateId,
        score: snapshot.score,
        coverage: snapshot.coverage,
        configurationVersion: snapshot.configurationVersion,
        createdAt: snapshot.createdAt.toISOString()
      }))
    ),
    INVITATIONS: normalizeRows(
      invitations.map((invitation) => ({
        requesterId: invitation.requesterId,
        recipientId: invitation.recipientId,
        status: invitation.status,
        createdAt: invitation.createdAt.toISOString(),
        respondedAt: invitation.respondedAt?.toISOString() ?? ""
      }))
    ),
    GROUPS: normalizeRows(
      groups.map((group) => ({
        groupId: group.id,
        title: group.title,
        status: group.status,
        memberIds: group.members.map((member) => member.userId).join("|"),
        dormAreaId: group.dormAreaId ?? "",
        dormRoomId: group.dormRoomId ?? "",
        roomCode: group.roomCode ?? "",
        configurationVersion: group.configurationVersion ?? "",
        lockedAt: group.lockedAt?.toISOString() ?? ""
      }))
    ),
    ALLOCATION: normalizeRows(
      proposals.flatMap((proposal) =>
        proposal.groups.map((group) => {
          const recommendation = parseJson<Record<string, unknown>>(group.recommendedDormJson, {});
          return {
            proposalId: proposal.id,
            proposalStatus: proposal.status,
            configurationVersion: proposal.configurationVersion,
            dormArrangementId: proposal.dormArrangementId ?? "",
            members: group.memberIdsJson,
            averageScore: group.averageScore,
            lowestPairScore: group.lowestPairScore,
            objectiveScore: group.objectiveScore,
            recommendedDormArea: recommendation.areaName ?? "",
            recommendedBuilding: recommendation.buildingName ?? "",
            recommendedRoomCode: recommendation.roomCode ?? "",
            recommendedCapacity: recommendation.capacity ?? "",
            recommendationScore: recommendation.score ?? "",
            assignedDormArea: group.assignedDormArea ?? "",
            assignedDormRoomId: group.assignedDormRoomId ?? "",
            roomCode: group.roomCode ?? ""
          };
        })
      )
    )
  };
}

function addWorksheet(workbook: ExcelJS.Workbook, name: string, rows: Row[]): void {
  const sheet = workbook.addWorksheet(name.slice(0, 31));
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  sheet.columns = columns.map((key) => ({ header: key, key, width: Math.min(42, Math.max(12, key.length + 4)) }));
  sheet.addRows(rows);
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = columns.length ? { from: "A1", to: `${sheet.getColumn(columns.length).letter}1` } : undefined;
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6F5F" } };
}

export async function buildAdminExport(
  prisma: PrismaClient,
  request: ExportBuildRequest
): Promise<BuiltExport> {
  const datasets = await collectDatasets(prisma, request);
  const stamp = new Date().toISOString().slice(0, 10);
  let buffer: Buffer;
  let filename: string;
  let mimeType: string;

  if (request.format === "CSV") {
    const dataset = request.dataset === "COMPLETE_WORKBOOK" ? "SUMMARY" : request.dataset;
    buffer = Buffer.from(csv(datasets[dataset]), "utf8");
    filename = `ZhirenHub-${dataset}-${stamp}.csv`;
    mimeType = "text/csv; charset=utf-8";
  } else if (request.format === "ZIP") {
    const files = Object.fromEntries(
      Object.entries(datasets).map(([name, rows]) => [`${name}.csv`, strToU8(csv(rows))])
    );
    buffer = Buffer.from(zipSync(files, { level: 6 }));
    filename = `ZhirenHub-CSV-${stamp}.zip`;
    mimeType = "application/zip";
  } else {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "ZhirenHub";
    workbook.created = new Date();
    const selected =
      request.dataset === "COMPLETE_WORKBOOK"
        ? Object.entries(datasets)
        : [[request.dataset, datasets[request.dataset]]] as Array<[string, Row[]]>;
    for (const [name, rows] of selected) addWorksheet(workbook, name, rows);
    buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    filename = `ZhirenHub-${request.dataset}-${stamp}.xlsx`;
    mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }

  return {
    buffer,
    filename,
    mimeType,
    sha256: createHash("sha256").update(buffer).digest("hex")
  };
}
