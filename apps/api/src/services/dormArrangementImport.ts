import { dormArrangementSnapshotSchema } from "@zhiren-hub/contracts/schemas";
import type {
  DormAreaOccupancySummary,
  DormArrangementSnapshot,
  DormRoomOccupancy
} from "@zhiren-hub/contracts/types";
import { optimizeDormCapacity } from "@zhiren-hub/matching";

export type DormArrangementSourceSheet = {
  name: string;
  rows: Array<{
    roomCode: string;
    occupantName: string;
  }>;
};

const areaDefinitions = [
  { prefix: "湖畔", areaId: "hupan", areaName: "湖畔", roomCapacity: 4 },
  { prefix: "荔园", areaId: "liyuan", areaName: "荔园", roomCapacity: 5 }
] as const;

function normalizedName(value: string) {
  return value.normalize("NFKC").replace(/\s+/gu, "").trim();
}

function roomId(cohort: string, areaId: string, buildingName: string, roomCode: string) {
  const building = buildingName
    .normalize("NFKC")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-|-$/gu, "");
  return `dorm-room-${cohort}-${areaId}-${building}-${roomCode}`;
}

export function buildDormArrangementSnapshot(input: {
  cohort: string;
  sourceFileName: string;
  sourceSha256: string;
  importedAt: string;
  roomCapacity?: number;
  sheets: DormArrangementSourceSheet[];
}): DormArrangementSnapshot {
  if (!/^\d{4}$/u.test(input.cohort)) throw new Error("INVALID_DORM_COHORT");
  if (!/^[a-f0-9]{64}$/u.test(input.sourceSha256)) throw new Error("INVALID_DORM_SOURCE_HASH");
  if (
    input.roomCapacity !== undefined &&
    (!Number.isInteger(input.roomCapacity) || input.roomCapacity < 1 || input.roomCapacity > 20)
  )
    throw new Error("INVALID_DORM_ROOM_CAPACITY");

  const assignments = new Set<string>();
  let assignmentCount = 0;
  let duplicateAssignments = 0;
  const rooms = new Map<
    string,
    {
      areaId: string;
      areaName: string;
      buildingName: string;
      roomCode: string;
      capacity: number;
      baselineOccupancy: number;
    }
  >();

  for (const sheet of input.sheets) {
    const area = areaDefinitions.find((definition) => sheet.name.startsWith(definition.prefix));
    if (!area) throw new Error(`UNSUPPORTED_DORM_BUILDING:${sheet.name}`);
    for (const row of sheet.rows) {
      const occupantName = normalizedName(row.occupantName);
      const roomCode = row.roomCode.normalize("NFKC").trim();
      if (!occupantName && !roomCode) continue;
      if (!roomCode || !/^[A-Za-z0-9-]{1,40}$/u.test(roomCode)) {
        if (occupantName) throw new Error(`INVALID_DORM_ROOM_CODE:${sheet.name}`);
        continue;
      }
      const id = roomId(input.cohort, area.areaId, sheet.name, roomCode);
      const room = rooms.get(id) ?? {
        areaId: area.areaId,
        areaName: area.areaName,
        buildingName: sheet.name,
        roomCode,
        capacity: input.roomCapacity ?? area.roomCapacity,
        baselineOccupancy: 0
      };
      rooms.set(id, room);
      if (!occupantName) continue;
      const assignmentKey = `${id}\u0000${occupantName}`;
      if (assignments.has(assignmentKey)) {
        duplicateAssignments += 1;
        continue;
      }
      assignments.add(assignmentKey);
      assignmentCount += 1;
      room.baselineOccupancy += 1;
    }
  }
  if (duplicateAssignments > 0)
    throw new Error(`DUPLICATE_DORM_ASSIGNMENTS:${duplicateAssignments}`);
  if (assignmentCount === 0 || rooms.size === 0) throw new Error("EMPTY_DORM_ARRANGEMENT");

  const roomRows: DormRoomOccupancy[] = [...rooms.entries()].map(([id, room]) => ({
    id,
    cohort: input.cohort,
    ...room,
    vacancyBeds: Math.max(0, room.capacity - room.baselineOccupancy),
    overCapacityBeds: Math.max(0, room.baselineOccupancy - room.capacity)
  }));
  const optimized = optimizeDormCapacity(roomRows);
  const areaSummaryMap = new Map<string, DormAreaOccupancySummary>();
  for (const room of optimized.rooms) {
    const summary = areaSummaryMap.get(room.areaId) ?? {
      areaId: room.areaId,
      areaName: room.areaName,
      roomCount: 0,
      capacity: 0,
      baselineOccupancy: 0,
      vacancyBeds: 0,
      overCapacityBeds: 0
    };
    summary.roomCount += 1;
    summary.capacity += room.capacity;
    summary.baselineOccupancy += room.baselineOccupancy;
    summary.vacancyBeds += room.vacancyBeds;
    summary.overCapacityBeds += room.overCapacityBeds;
    areaSummaryMap.set(room.areaId, summary);
  }

  const snapshot: DormArrangementSnapshot = {
    id: `dorm-arrangement-${input.cohort}-${input.sourceSha256.slice(0, 12)}`,
    cohort: input.cohort,
    sourceFileName: input.sourceFileName,
    sourceSha256: input.sourceSha256,
    importedAt: input.importedAt,
    roomCapacity: Math.min(...optimized.rooms.map((room) => room.capacity)),
    roomCapacityRange: {
      min: Math.min(...optimized.rooms.map((room) => room.capacity)),
      max: Math.max(...optimized.rooms.map((room) => room.capacity))
    },
    assignmentCount,
    roomCount: optimized.rooms.length,
    privacyMode: "AGGREGATE_ONLY",
    rooms: optimized.rooms,
    areaSummaries: [...areaSummaryMap.values()].sort((left, right) =>
      left.areaId.localeCompare(right.areaId)
    ),
    moveRecommendations: optimized.moveRecommendations,
    summary: optimized.summary
  };
  return dormArrangementSnapshotSchema.parse(snapshot);
}
