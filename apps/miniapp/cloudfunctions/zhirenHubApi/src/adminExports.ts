import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { strToU8, zipSync } from "fflate";
import { normalizeContactSettings, normalizeRoommateAnswers, type ExportDataset } from "@zhiren-hub/contracts";

type Document = Record<string, any>;
type Cell = string | number | boolean | null;
type Row = Record<string, Cell>;

export type CloudExportSource = {
  users: Document[];
  students: Document[];
  identities: Document[];
  profiles: Document[];
  snapshots: Document[];
  invitations: Document[];
  groups: Document[];
  proposals: Document[];
};

export type CloudExportRequest = {
  dataset: ExportDataset;
  format: "CSV" | "XLSX" | "ZIP";
  cohort: string;
  includeSensitive: boolean;
};

export type CloudBuiltExport = {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  sha256: string;
};

export function neutralizeCloudSpreadsheetValue(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "boolean") return value;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return /^[=+\-@]/u.test(text.trimStart()) ? `'${text}` : text;
}

function rows(values: Array<Record<string, unknown>>): Row[] {
  return values.map((value) =>
    Object.fromEntries(
      Object.entries(value).map(([key, cell]) => [key, neutralizeCloudSpreadsheetValue(cell)])
    )
  );
}

function dateValue(value: unknown) {
  if (!value) return "";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function csv(values: Row[]) {
  if (!values.length) return "\uFEFF";
  const columns = [...new Set(values.flatMap((row) => Object.keys(row)))];
  const escape = (value: Cell) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  return `\uFEFF${[
    columns.map(escape).join(","),
    ...values.map((row) => columns.map((column) => escape(row[column] ?? null)).join(","))
  ].join("\r\n")}`;
}

function collectDatasets(source: CloudExportSource, request: CloudExportRequest) {
  const identitiesByUserId = new Map(source.identities.map((item) => [item.userId, item]));
  const studentsByUserId = new Map(source.students.map((item) => [item.userId, item]));
  const profilesByUserId = new Map(source.profiles.map((item) => [item.userId, item]));
  const users = source.users.filter((user) => {
    if (user.role !== "STUDENT") return false;
    const identity = identitiesByUserId.get(user._id || user.id);
    const student = studentsByUserId.get(user._id || user.id);
    return identity?.cohort === request.cohort || student?.freshmanCohort === request.cohort;
  });
  const userIds = new Set(users.map((user) => user._id || user.id));
  const invitations = source.invitations.filter(
    (item) => userIds.has(item.requesterId) && userIds.has(item.recipientId)
  );
  const groups = source.groups.filter(
    (group) => Array.isArray(group.memberIds) && group.memberIds.some((id: string) => userIds.has(id))
  );
  const published = users.filter((user) => profilesByUserId.get(user._id || user.id)?.status === "PUBLISHED");
  const verified = users.filter((user) =>
    ["VERIFIED", "DEMO_VERIFIED"].includes(
      studentsByUserId.get(user._id || user.id)?.verificationStatus || ""
    )
  );

  const result: Record<string, Row[]> = {
    SUMMARY: rows([
      { metric: "学生总数", value: users.length },
      { metric: "已认证新生", value: verified.length },
      { metric: "已发布档案", value: published.length },
      { metric: "待处理邀请", value: invitations.filter((item) => item.status === "PENDING").length },
      { metric: "组建中小组", value: groups.filter((group) => group.status === "FORMING").length },
      { metric: "已锁定四/五人组", value: groups.filter((group) => group.status === "LOCKED").length },
      {
        metric: "尚未锁组",
        value: published.filter((user) => !profilesByUserId.get(user._id || user.id)?.lockedGroupId).length
      }
    ]),
    STUDENTS: rows(
      users.map((user) => {
        const userId = user._id || user.id;
        const identity = identitiesByUserId.get(userId);
        const student = studentsByUserId.get(userId);
        const profile = profilesByUserId.get(userId);
        return {
          studentNumber: identity?.studentNumber || "",
          displayName: user.displayName || "",
          cohort: identity?.cohort || student?.freshmanCohort || "",
          accountStatus: user.status || "",
          verificationStatus: student?.verificationStatus || "UNVERIFIED",
          profileStatus: profile?.status || "NONE",
          groupId: profile?.lockedGroupId || "",
          updatedAt: dateValue(user.updatedAt)
        };
      })
    ),
    QUESTIONNAIRE: rows(
      users.flatMap((user) => {
        const userId = user._id || user.id;
        const identity = identitiesByUserId.get(userId);
        const profile = profilesByUserId.get(userId);
        if (!profile) return [];
        const answers = normalizeRoommateAnswers(profile.answers);
        return Object.entries(answers)
          .filter(([field]) => field !== "otherNotes")
          .map(([field, value]) => ({
            studentNumber: identity?.studentNumber || "",
            userId,
            field,
            value: typeof value === "string" ? value : JSON.stringify(value)
          }));
      })
    ),
    DORM_CHOICES: rows(
      users.map((user) => {
        const userId = user._id || user.id;
        const identity = identitiesByUserId.get(userId);
        const profile = profilesByUserId.get(userId);
        const answers = normalizeRoommateAnswers(profile?.answers || {});
        return {
          studentNumber: identity?.studentNumber || "",
          displayName: user.displayName || "",
          preferredAreas: JSON.stringify(answers.preferredAreas || []),
          acceptableAreas: JSON.stringify(answers.acceptableAreas || []),
          areaImportance: answers.areaImportance ?? ""
        };
      })
    ),
    RECOMMENDATIONS: rows(
      source.snapshots
        .filter((item) => userIds.has(item.ownerId) && userIds.has(item.candidateId))
        .map((item) => ({
          ownerId: item.ownerId,
          candidateId: item.candidateId,
          score: item.score,
          coverage: item.coverage,
          configurationVersion: item.configurationVersion,
          createdAt: dateValue(item.createdAt)
        }))
    ),
    INVITATIONS: rows(
      invitations.map((item) => ({
        requesterId: item.requesterId,
        recipientId: item.recipientId,
        status: item.status,
        createdAt: dateValue(item.createdAt),
        respondedAt: dateValue(item.respondedAt)
      }))
    ),
    GROUPS: rows(
      groups.map((group) => ({
        groupId: group._id || group.id,
        title: group.title || "",
        status: group.status,
        memberIds: (group.memberIds || []).join("|"),
        dormAreaId: group.dormAreaId || "",
        dormRoomId: group.dormRoomId || "",
        roomCode: group.roomCode || "",
        configurationVersion: group.configurationVersion || "",
        lockedAt: dateValue(group.lockedAt)
      }))
    ),
    ALLOCATION: rows(
      source.proposals
        .filter((proposal) => !proposal.cohort || proposal.cohort === request.cohort)
        .flatMap((proposal) =>
          (proposal.groups || []).map((group: Document) => ({
            proposalId: proposal._id || proposal.id,
            proposalStatus: proposal.status,
            configurationVersion: proposal.configurationVersion,
            dormArrangementId: proposal.dormArrangementId || "",
            members: (group.memberIds || []).join("|"),
            averageScore: group.averageScore,
            lowestPairScore: group.lowestPairScore,
            objectiveScore: group.objectiveScore,
            recommendedArea: group.recommendedDorm?.areaName || "",
            recommendedBuilding: group.recommendedDorm?.buildingName || "",
            recommendedRoom: group.recommendedDorm?.roomCode || "",
            recommendedCapacity: group.recommendedDorm?.capacity || "",
            recommendationScore: group.recommendedDorm?.score || "",
            assignedDormArea: group.assignedDormArea || "",
            assignedDormRoomId: group.assignedDormRoomId || "",
            roomCode: group.roomCode || ""
          }))
        )
    )
  };

  if (request.includeSensitive) {
    result.SENSITIVE = rows(
      users.map((user) => {
        const userId = user._id || user.id;
        const identity = identitiesByUserId.get(userId);
        const student = studentsByUserId.get(userId);
        const profile = profilesByUserId.get(userId);
        const contacts = normalizeContactSettings(student?.contactSettings);
        return {
          studentNumber: identity?.studentNumber || "",
          displayName: user.displayName || "",
          contacts: JSON.stringify(contacts.methods),
          preferredContact: contacts.preferredType || "",
          remarks: String(profile?.answers?.otherNotes || "")
        };
      })
    );
  }
  return result;
}

function addWorksheet(workbook: ExcelJS.Workbook, name: string, values: Row[]) {
  const sheet = workbook.addWorksheet(name.slice(0, 31));
  const columns = [...new Set(values.flatMap((row) => Object.keys(row)))];
  sheet.columns = columns.map((key) => ({
    header: key,
    key,
    width: Math.min(42, Math.max(12, key.length + 4))
  }));
  sheet.addRows(values);
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  if (columns.length) sheet.autoFilter = { from: "A1", to: `${sheet.getColumn(columns.length).letter}1` };
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6F5F" } };
}

export async function buildCloudAdminExport(
  source: CloudExportSource,
  request: CloudExportRequest
): Promise<CloudBuiltExport> {
  if (request.includeSensitive && request.format === "CSV")
    throw new Error("SENSITIVE_CSV_REQUIRES_MULTI_FILE_FORMAT");
  const datasets = collectDatasets(source, request);
  const stamp = new Date().toISOString().slice(0, 10);
  const selectedNames =
    request.dataset === "COMPLETE_WORKBOOK"
      ? Object.keys(datasets)
      : [request.dataset, ...(request.includeSensitive ? ["SENSITIVE"] : [])];
  let buffer: Buffer;
  let filename: string;
  let mimeType: string;

  if (request.format === "CSV") {
    buffer = Buffer.from(csv(datasets[request.dataset] || []), "utf8");
    filename = `ZhirenHub-${request.dataset}-${stamp}.csv`;
    mimeType = "text/csv; charset=utf-8";
  } else if (request.format === "ZIP") {
    const files = Object.fromEntries(
      selectedNames.map((name) => [`${name}.csv`, strToU8(csv(datasets[name] || []))])
    );
    buffer = Buffer.from(zipSync(files, { level: 6 }));
    filename = `ZhirenHub-${request.dataset}-${stamp}.zip`;
    mimeType = "application/zip";
  } else {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "ZhirenHub";
    workbook.created = new Date();
    addWorksheet(
      workbook,
      "说明",
      rows([
        { item: "届别", value: request.cohort },
        { item: "生成时间", value: new Date().toISOString() },
        { item: "包含敏感信息", value: request.includeSensitive ? "是" : "否" },
        { item: "防护", value: "文本已进行 CSV/XLSX 公式注入中和" }
      ])
    );
    for (const name of selectedNames) addWorksheet(workbook, name, datasets[name] || []);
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
