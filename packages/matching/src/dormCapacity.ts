import type {
  AllocationProposalGroup,
  DormAreaPreferenceSummary,
  DormCapacityMoveRecommendation,
  DormClaimAvailability,
  DormClaimControl,
  DormArrangementSnapshot,
  DormRoomOccupancy,
  DormRoomRecommendation,
  RoommateAnswers
} from "@zhiren-hub/contracts/types";

export const DEFAULT_DORM_CLAIM_CLOSED_MESSAGE = "当前不在抢宿舍时间，请等待管理员开放后再锁定。";

export const DORM_CLAIM_AREA_RULES = {
  hupan: { areaId: "hupan", areaName: "湖畔", groupSize: 4 },
  liyuan: { areaId: "liyuan", areaName: "荔园2栋", groupSize: 5 }
} as const;

type DormGroupQuotaSource = {
  areaId?: string | null;
  code?: string | null;
  groupLimit?: number | null;
  capacity?: number | null;
  enabled?: boolean | null;
  status?: string | null;
};

export function resolveDormGroupLimit(
  source: DormGroupQuotaSource | null | undefined,
  groupSize: 4 | 5
): number | null {
  if (!source) return null;
  if (Number.isInteger(source.groupLimit) && Number(source.groupLimit) >= 0)
    return Number(source.groupLimit);
  if (Number.isInteger(source.capacity) && Number(source.capacity) >= 0)
    return Math.floor(Number(source.capacity) / groupSize);
  return null;
}

export function buildDormGroupQuotaAvailability(
  sources: readonly DormGroupQuotaSource[],
  lockedGroupSizes: readonly number[],
  control: DormClaimControl,
  updatedAt = new Date().toISOString()
): DormClaimAvailability {
  let inventoryConfigured = true;
  const areas = Object.values(DORM_CLAIM_AREA_RULES).map((rule) => {
    const source = sources.find((candidate) => (candidate.areaId ?? candidate.code) === rule.areaId);
    const configuredLimit = resolveDormGroupLimit(source, rule.groupSize);
    if (configuredLimit === null) inventoryConfigured = false;
    const isOpen = source?.enabled !== false && source?.status !== "CLOSED";
    const totalRooms = isOpen ? (configuredLimit ?? 0) : 0;
    const claimedRooms = lockedGroupSizes.filter((size) => size === rule.groupSize).length;
    return {
      ...rule,
      totalRooms,
      claimedRooms,
      remainingRooms: Math.max(0, totalRooms - claimedRooms)
    };
  });
  return {
    cohort: control.cohort,
    enabled: control.enabled,
    closedMessage: control.closedMessage,
    inventoryConfigured,
    arrangementId: null,
    updatedAt,
    areas
  };
}

export function createDefaultDormClaimControl(cohort = "2026"): DormClaimControl {
  return {
    cohort,
    enabled: false,
    closedMessage: DEFAULT_DORM_CLAIM_CLOSED_MESSAGE
  };
}

export function dormClaimAreaForGroupSize(groupSize: number): "hupan" | "liyuan" {
  if (groupSize === 4) return "hupan";
  if (groupSize === 5) return "liyuan";
  throw new Error(`INVALID_DORM_CLAIM_GROUP_SIZE:${groupSize}`);
}

export function validateDormGroupMembers(members: readonly { gender?: string | null }[]): {
  gender: "MALE" | "FEMALE";
} {
  if (members.length < 2 || members.length > 5) throw new Error(`INVALID_DORM_GROUP_SIZE:${members.length}`);
  const genders = members.map((member) => member.gender).filter(Boolean);
  if (genders.length !== members.length) throw new Error("DORM_CLAIM_GENDER_REQUIRED");
  if (new Set(genders).size !== 1) throw new Error("DORM_CLAIM_MIXED_GENDER");
  if (genders[0] !== "MALE" && genders[0] !== "FEMALE") throw new Error("DORM_CLAIM_GENDER_REQUIRED");
  if (members.length === 5 && genders[0] !== "MALE") throw new Error("DORM_CLAIM_FIVE_MALE_ONLY");
  return { gender: genders[0] };
}

export function validateDormClaimMembers(
  members: readonly { gender?: string | null; acceptableAreas?: readonly string[] }[]
): { areaId: "hupan" | "liyuan"; groupSize: 4 | 5 } {
  if (members.length !== 4 && members.length !== 5)
    throw new Error(`INVALID_DORM_CLAIM_GROUP_SIZE:${members.length}`);
  validateDormGroupMembers(members);
  const areaId = dormClaimAreaForGroupSize(members.length);
  if (
    members.some(
      (member) =>
        Array.isArray(member.acceptableAreas) &&
        member.acceptableAreas.length > 0 &&
        !member.acceptableAreas.includes(areaId)
    )
  )
    throw new Error(`DORM_CLAIM_AREA_NOT_ACCEPTED:${areaId}`);
  return { areaId, groupSize: members.length } as { areaId: "hupan" | "liyuan"; groupSize: 4 | 5 };
}

export function selectFirstComeDormRoom(
  snapshot: DormArrangementSnapshot,
  areaId: "hupan" | "liyuan",
  claimedRoomIds: readonly string[]
): DormRoomOccupancy | null {
  const requiredSize = DORM_CLAIM_AREA_RULES[areaId].groupSize;
  const claimed = new Set(claimedRoomIds);
  return (
    snapshot.rooms
      .filter((room) => room.areaId === areaId && room.capacity === requiredSize && !claimed.has(room.id))
      .sort(compareRooms)[0] ?? null
  );
}

export function buildDormClaimAvailability(
  snapshot: DormArrangementSnapshot | null,
  claimedRoomIds: readonly string[],
  control: DormClaimControl,
  updatedAt = new Date().toISOString()
): DormClaimAvailability {
  const claimed = new Set(claimedRoomIds);
  const areas = Object.values(DORM_CLAIM_AREA_RULES).map((rule) => {
    const rooms =
      snapshot?.rooms.filter((room) => room.areaId === rule.areaId && room.capacity === rule.groupSize) ?? [];
    const claimedRooms = rooms.filter((room) => claimed.has(room.id)).length;
    return {
      ...rule,
      totalRooms: rooms.length,
      claimedRooms,
      remainingRooms: Math.max(0, rooms.length - claimedRooms)
    };
  });
  return {
    cohort: control.cohort,
    enabled: control.enabled,
    closedMessage: control.closedMessage,
    inventoryConfigured: Boolean(snapshot),
    arrangementId: snapshot?.id ?? null,
    updatedAt,
    areas
  };
}

export type DormCapacityOptimization = {
  rooms: DormRoomOccupancy[];
  moveRecommendations: DormCapacityMoveRecommendation[];
  summary: {
    totalCapacity: number;
    vacancyBeds: number;
    overCapacityBeds: number;
    minimumMoves: number;
    remainingVacancyBeds: number;
    remainingOverCapacityBeds: number;
    balancedAfterMoves: boolean;
  };
};

export function summarizeDormAreaPreferences(
  answers: readonly Pick<RoommateAnswers, "preferredAreas" | "acceptableAreas">[]
): DormAreaPreferenceSummary[] {
  const areaIds = new Set<string>();
  for (const answer of answers) {
    answer.preferredAreas?.forEach((areaId) => areaIds.add(areaId));
    answer.acceptableAreas?.forEach((areaId) => areaIds.add(areaId));
  }
  const answeredCount = answers.filter((answer) =>
    Boolean(answer.acceptableAreas?.length || answer.preferredAreas?.length)
  ).length;
  return [...areaIds]
    .sort((left, right) => left.localeCompare(right))
    .map((areaId) => ({
      areaId,
      preferredCount: answers.filter((answer) => answer.preferredAreas?.includes(areaId)).length,
      acceptableCount: answers.filter(
        (answer) => answer.acceptableAreas?.includes(areaId) || answer.preferredAreas?.includes(areaId)
      ).length,
      answeredCount
    }));
}

function preferenceFit(
  group: Pick<AllocationProposalGroup, "dormPreferenceSummary">,
  areaId: string
): {
  fit: DormRoomRecommendation["preferenceFit"];
  preferredCount: number;
  acceptableCount: number;
  answeredCount: number;
} {
  const summaries = group.dormPreferenceSummary ?? [];
  const answeredCount = summaries.reduce((maximum, item) => Math.max(maximum, item.answeredCount), 0);
  const area = summaries.find((item) => item.areaId === areaId);
  const preferredCount = area?.preferredCount ?? 0;
  const acceptableCount = area?.acceptableCount ?? 0;
  if (answeredCount === 0) return { fit: "UNSPECIFIED", preferredCount, acceptableCount, answeredCount };
  if (preferredCount === answeredCount)
    return { fit: "ALL_PREFERRED", preferredCount, acceptableCount, answeredCount };
  if (acceptableCount === answeredCount)
    return { fit: "ALL_ACCEPTABLE", preferredCount, acceptableCount, answeredCount };
  if (acceptableCount > 0) return { fit: "PARTIAL", preferredCount, acceptableCount, answeredCount };
  return { fit: "OUTSIDE_PREFERENCES", preferredCount, acceptableCount, answeredCount };
}

function roomRecommendation(
  group: Pick<AllocationProposalGroup, "memberIds" | "dormPreferenceSummary"> & {
    targetSize?: number;
  },
  room: DormRoomOccupancy
): DormRoomRecommendation {
  const groupSize = group.targetSize ?? group.memberIds.length;
  const spareBeds = room.capacity - groupSize;
  const preference = preferenceFit(group, room.areaId);
  const fitScore = {
    ALL_PREFERRED: 45,
    ALL_ACCEPTABLE: 40,
    PARTIAL: 20,
    UNSPECIFIED: 30,
    OUTSIDE_PREFERENCES: 0
  }[preference.fit];
  const capacityScore = spareBeds === 0 ? 40 : Math.max(20, 32 - spareBeds * 6);
  const preferredRatio = preference.answeredCount ? preference.preferredCount / preference.answeredCount : 0;
  const occupancyScore = Math.max(0, 5 - Math.abs(room.baselineOccupancy - groupSize));
  const score = Math.max(
    0,
    Math.min(100, Math.round(fitScore + capacityScore + preferredRatio * 15 + occupancyScore))
  );
  const reasons = [
    spareBeds === 0 ? "房间容量与小组人数完全匹配" : `房间可容纳全组并保留 ${spareBeds} 个床位`,
    preference.fit === "ALL_PREFERRED"
      ? "所有已填写区域偏好的成员均将该宿舍区列为首选"
      : preference.fit === "ALL_ACCEPTABLE"
        ? "所有已填写区域偏好的成员均接受该宿舍区"
        : preference.fit === "PARTIAL"
          ? `${preference.acceptableCount}/${preference.answeredCount} 名已填写成员接受该宿舍区`
          : preference.fit === "UNSPECIFIED"
            ? "全组尚未填写宿舍区域偏好"
            : "当前可用房间中没有命中成员已填写的区域偏好"
  ];
  const warnings: string[] = [];
  if (spareBeds > 0) warnings.push(`采用后会保留 ${spareBeds} 个空床位`);
  if (preference.fit === "PARTIAL") warnings.push("该宿舍区不是所有已填写成员的共同可接受区域");
  if (preference.fit === "OUTSIDE_PREFERENCES") warnings.push("该宿舍区不在成员已填写的可接受区域中");
  if (room.baselineOccupancy !== groupSize)
    warnings.push(`安排表基线为 ${room.baselineOccupancy} 人，正式采用前需核对人员重排`);
  return {
    roomId: room.id,
    areaId: room.areaId,
    areaName: room.areaName,
    buildingName: room.buildingName,
    roomCode: room.roomCode,
    displayRoomCode: `${room.buildingName} ${room.roomCode}`,
    capacity: room.capacity,
    groupSize,
    spareBeds,
    baselineOccupancy: room.baselineOccupancy,
    preferenceFit: preference.fit,
    score,
    reasons,
    warnings
  };
}

export function recommendDormRoomsForGroups(
  groups: readonly (Pick<AllocationProposalGroup, "id" | "memberIds" | "dormPreferenceSummary"> & {
    targetSize?: number;
  })[],
  rooms: readonly DormRoomOccupancy[],
  options: { reservedRoomIds?: readonly string[]; fixedClaimRules?: boolean } = {}
): Record<string, DormRoomRecommendation | null> {
  const roomIds = new Set<string>();
  for (const room of rooms) {
    if (roomIds.has(room.id)) throw new Error(`DUPLICATE_DORM_ROOM:${room.id}`);
    roomIds.add(room.id);
  }
  const groupIds = new Set<string>();
  for (const group of groups) {
    if (groupIds.has(group.id)) throw new Error(`DUPLICATE_ALLOCATION_GROUP:${group.id}`);
    groupIds.add(group.id);
  }
  const usedRooms = new Set(options.reservedRoomIds ?? []);
  const result: Record<string, DormRoomRecommendation | null> = Object.fromEntries(
    groups.map((group) => [group.id, null])
  );
  const commonAreaCount = (group: (typeof groups)[number]) => {
    const summaries = group.dormPreferenceSummary ?? [];
    const answeredCount = summaries.reduce((maximum, item) => Math.max(maximum, item.answeredCount), 0);
    if (!answeredCount) return Number.MAX_SAFE_INTEGER;
    return summaries.filter((item) => item.acceptableCount === answeredCount).length;
  };
  const orderedGroups = [...groups].sort(
    (left, right) =>
      (right.targetSize ?? right.memberIds.length) - (left.targetSize ?? left.memberIds.length) ||
      commonAreaCount(left) - commonAreaCount(right) ||
      left.id.localeCompare(right.id)
  );

  for (const group of orderedGroups) {
    const targetSize = group.targetSize ?? group.memberIds.length;
    const fixedAreaId = targetSize === 4 ? "hupan" : targetSize === 5 ? "liyuan" : null;
    const answeredAreaCount = (group.dormPreferenceSummary ?? []).reduce(
      (maximum, item) => Math.max(maximum, item.answeredCount),
      0
    );
    const fixedAreaAccepted =
      answeredAreaCount === 0 ||
      (group.dormPreferenceSummary ?? []).some(
        (item) => item.areaId === fixedAreaId && item.acceptableCount === answeredAreaCount
      );
    const recommendation = rooms
      .filter(
        (room) =>
          !usedRooms.has(room.id) &&
          (options.fixedClaimRules
            ? fixedAreaId !== null &&
              fixedAreaAccepted &&
              room.areaId === fixedAreaId &&
              room.capacity === targetSize
            : room.capacity >= targetSize)
      )
      .map((room) => roomRecommendation(group, room))
      .sort(
        (left, right) =>
          right.score - left.score ||
          left.spareBeds - right.spareBeds ||
          left.areaId.localeCompare(right.areaId) ||
          left.buildingName.localeCompare(right.buildingName, "zh-CN", { numeric: true }) ||
          left.roomCode.localeCompare(right.roomCode, "zh-CN", { numeric: true }) ||
          left.roomId.localeCompare(right.roomId)
      )[0];
    if (!recommendation) continue;
    result[group.id] = recommendation;
    usedRooms.add(recommendation.roomId);
  }
  return result;
}

function compareRooms(left: DormRoomOccupancy, right: DormRoomOccupancy) {
  return (
    left.areaId.localeCompare(right.areaId, "zh-CN") ||
    left.buildingName.localeCompare(right.buildingName, "zh-CN", { numeric: true }) ||
    left.roomCode.localeCompare(right.roomCode, "zh-CN", { numeric: true }) ||
    left.id.localeCompare(right.id)
  );
}

function relocationDistance(source: DormRoomOccupancy, destination: DormRoomOccupancy) {
  if (source.areaId === destination.areaId && source.buildingName === destination.buildingName) return 0;
  if (source.areaId === destination.areaId) return 1;
  return 2;
}

export function optimizeDormCapacity(inputRooms: readonly DormRoomOccupancy[]): DormCapacityOptimization {
  const seen = new Set<string>();
  const rooms = inputRooms
    .map((room) => {
      if (seen.has(room.id)) throw new Error(`DUPLICATE_DORM_ROOM:${room.id}`);
      seen.add(room.id);
      if (!Number.isInteger(room.capacity) || room.capacity < 1)
        throw new Error(`INVALID_DORM_CAPACITY:${room.id}`);
      if (!Number.isInteger(room.baselineOccupancy) || room.baselineOccupancy < 0)
        throw new Error(`INVALID_DORM_OCCUPANCY:${room.id}`);
      return {
        ...room,
        vacancyBeds: Math.max(0, room.capacity - room.baselineOccupancy),
        overCapacityBeds: Math.max(0, room.baselineOccupancy - room.capacity)
      };
    })
    .sort(compareRooms);

  const vacancyBeds = rooms.reduce((total, room) => total + room.vacancyBeds, 0);
  const overCapacityBeds = rooms.reduce((total, room) => total + room.overCapacityBeds, 0);
  const destinationState = rooms
    .filter((room) => room.vacancyBeds > 0)
    .map((room) => ({ room, remaining: room.vacancyBeds, incoming: 0 }));
  const sources = rooms
    .filter((room) => room.overCapacityBeds > 0)
    .flatMap((room) => Array.from({ length: room.overCapacityBeds }, () => room));
  const moves = new Map<string, DormCapacityMoveRecommendation>();
  let movedBeds = 0;

  for (const source of sources) {
    const destination = destinationState
      .filter((candidate) => candidate.remaining > 0 && candidate.room.id !== source.id)
      .sort(
        (left, right) =>
          relocationDistance(source, left.room) - relocationDistance(source, right.room) ||
          right.room.baselineOccupancy + right.incoming - (left.room.baselineOccupancy + left.incoming) ||
          compareRooms(left.room, right.room)
      )[0];
    if (!destination) break;
    destination.remaining -= 1;
    destination.incoming += 1;
    movedBeds += 1;

    const key = `${source.id}::${destination.room.id}`;
    const existing = moves.get(key);
    if (existing) {
      existing.beds += 1;
      continue;
    }
    moves.set(key, {
      id: `move:${key}`,
      sourceRoomId: source.id,
      sourceAreaId: source.areaId,
      sourceBuildingName: source.buildingName,
      sourceRoomCode: source.roomCode,
      destinationRoomId: destination.room.id,
      destinationAreaId: destination.room.areaId,
      destinationBuildingName: destination.room.buildingName,
      destinationRoomCode: destination.room.roomCode,
      beds: 1,
      status: "PENDING_STUDENT_SELECTION"
    });
  }

  const remainingVacancyBeds = vacancyBeds - movedBeds;
  const remainingOverCapacityBeds = overCapacityBeds - movedBeds;
  return {
    rooms,
    moveRecommendations: [...moves.values()],
    summary: {
      totalCapacity: rooms.reduce((total, room) => total + room.capacity, 0),
      vacancyBeds,
      overCapacityBeds,
      minimumMoves: overCapacityBeds,
      remainingVacancyBeds,
      remainingOverCapacityBeds,
      balancedAfterMoves: remainingOverCapacityBeds === 0
    }
  };
}
