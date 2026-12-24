import { describe, expect, it } from "vitest";
import {
  DEFAULT_MATCHING_FIELD_RULES,
  MATCHING_FIELD_KEYS,
  type DormArrangementSnapshot
} from "@zhiren-hub/contracts/types";
import {
  buildDormClaimAvailability,
  buildDormGroupQuotaAvailability,
  checkHardConstraints,
  circularMinuteDiff,
  createAllocationProposal,
  defaultMatchingConfiguration,
  matchGroup,
  matchProfiles,
  mbtiSimilarity,
  minutesFromTime,
  normalizeWeights,
  optimizeDormCapacity,
  recommendDormRoomsForGroups,
  selectFirstComeDormRoom,
  summarizeDormAreaPreferences,
  timeRangeSimilarity,
  validateDormClaimMembers,
  validateDormGroupMembers,
  type MatchingProfile
} from "../src";

const tags = (...optionIds: string[]) => ({ optionIds, customTags: [] });

function profile(userId: string, answers: MatchingProfile["answers"]): MatchingProfile {
  return {
    userId,
    status: "PUBLISHED",
    answers: { province: "广东省", gender: "MALE", ...answers }
  };
}

const early = profile("early", {
  acceptableAreas: ["liyuan", "hupan"],
  preferredAreas: ["liyuan"],
  weekdayWakeRange: { startMinute: 420, endMinute: 450 },
  weekendWakeRange: { startMinute: 480, endMinute: 510 },
  weekdaySleepRange: { startMinute: 1380, endMinute: 1410 },
  weekendSleepRange: { startMinute: 1410, endMinute: 1440 },
  lightsOutRange: { startMinute: 1395, endMinute: 1425 },
  napHabits: tags("occasional"),
  easyToWake: true,
  tidiness: 5,
  cleaningFrequencies: tags("weekly_2_3"),
  noiseSensitivity: 4,
  lightSensitivity: 4,
  dormSoundHabit: "CONTROLLED",
  acTemperature: 25,
  interests: tags("interest_1", "interest_3", "interest_14"),
  sportFrequencies: tags("weekly_3_4"),
  gameFrequencies: tags("monthly"),
  socialEnergy: 3,
  studyAtmospheres: tags("silent", "independent"),
  personalityTraits: tags("trait_1", "trait_6"),
  conflictStyles: tags("direct")
});

describe("time utilities", () => {
  it("parses clock times and compares cross-midnight ranges on the extended axis", () => {
    expect(minutesFromTime("23:30")).toBe(1410);
    expect(circularMinuteDiff("23:30", "00:20")).toBe(50);
    expect(
      timeRangeSimilarity({ startMinute: 1380, endMinute: 1500 }, { startMinute: 1440, endMinute: 1530 })
    ).toBeGreaterThan(0.8);
    expect(
      timeRangeSimilarity({ startMinute: 1320, endMinute: 1380 }, { startMinute: 1620, endMinute: 1680 })
    ).toBe(0);
  });
});

describe("weights", () => {
  it("normalizes the seven configurable dimensions", () => {
    const normalized = normalizeWeights({
      schedule: 3,
      lifestyle: 3,
      environment: 2,
      dormArea: 1,
      interests: 1,
      academics: 0,
      personality: 0
    });
    expect(Math.round(Object.values(normalized).reduce((sum, weight) => sum + weight, 0))).toBe(100);
    expect(normalized.schedule).toBeCloseTo(30);
  });

  it("applies versioned recommendation thresholds and field switches", () => {
    const configuration = {
      ...defaultMatchingConfiguration,
      version: "0.2.1",
      recommendation: { minimumScore: 99, limit: 1, minimumCoverage: 0 },
      fieldRules: {
        ...defaultMatchingConfiguration.fieldRules,
        interests: { enabled: false, weight: 1 }
      }
    };
    expect(
      matchProfiles(early, profile("same", { ...early.answers }), configuration)?.configurationVersion
    ).toBe("0.2.1");
  });

  it("ships an explicit administrator rule for every scored field", () => {
    expect(Object.keys(DEFAULT_MATCHING_FIELD_RULES).sort()).toEqual([...MATCHING_FIELD_KEYS].sort());
  });
});

describe("profile matching", () => {
  it("scores very similar profiles highly", () => {
    const result = matchProfiles(early, profile("similar", { ...early.answers }));
    expect(result?.score).toBeGreaterThanOrEqual(95);
    expect(result?.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it("scores wake sensitivity instead of collecting an unused answer", () => {
    const fieldRules = Object.fromEntries(
      MATCHING_FIELD_KEYS.map((key) => [key, { enabled: key === "easyToWake", weight: 1 }])
    );
    const result = matchProfiles(
      profile("light-sleeper", { easyToWake: true }),
      profile("deep-sleeper", { easyToWake: false }),
      {
        ...defaultMatchingConfiguration,
        fieldRules,
        dimensionWeights: {
          schedule: 100,
          lifestyle: 0,
          environment: 0,
          dormArea: 0,
          interests: 0,
          academics: 0,
          personality: 0
        }
      }
    );
    expect(result?.dimensions.find((dimension) => dimension.key === "schedule")).toMatchObject({
      score: 35,
      usedFields: 1,
      possibleFields: 1
    });
  });

  it("ignores retired smoking fields and treats dorm area as a scored preference by default", () => {
    const legacy = profile("legacy", {
      ...early.answers,
      ...({ smokes: true, acceptsSmokingRoommate: true } as Record<string, unknown>)
    });
    expect(checkHardConstraints(early, legacy)).toEqual([]);
    expect(matchProfiles(early, legacy)).not.toBeNull();
    const otherArea = profile("other-area", { ...early.answers, acceptableAreas: ["remote"] });
    expect(checkHardConstraints(early, otherArea)).not.toContain("可接受宿舍区没有交集");
    expect(matchProfiles(early, otherArea)).not.toBeNull();
    expect(
      checkHardConstraints(early, otherArea, {
        ...defaultMatchingConfiguration,
        hardConstraints: {
          ...defaultMatchingConfiguration.hardConstraints,
          requireDormAreaIntersection: true
        }
      })
    ).toContain("可接受宿舍区没有交集");
  });

  it("detects schedule and directional sound conflicts", () => {
    const night = profile("night", {
      ...early.answers,
      weekdaySleepRange: { startMinute: 1620, endMinute: 1680 },
      weekendSleepRange: { startMinute: 1680, endMinute: 1740 },
      dormSoundHabit: "LOUD",
      noiseSensitivity: 1
    });
    const result = matchProfiles(early, night);
    expect(result?.score).toBeLessThan(90);
    expect(result?.conflicts).toContain("工作日睡觉时间区间差异较大");
    expect(result?.conflicts).toContain("你对声音较敏感，对方宿舍聊天或语音频率较高");
  });

  it("does not punish missing fields and marks low coverage", () => {
    const sparse = profile("sparse", { acceptableAreas: ["liyuan"] });
    const result = matchProfiles(early, sparse);
    expect(result?.coverageLevel).toBe("LOW");
    expect(result?.coverageNotice).toBe("信息不足，结果仅供参考");
  });

  it("excludes unanswered optional fields instead of treating them as zero", () => {
    const left = profile("sparse-left", { acceptableAreas: ["liyuan"], tidiness: 5 });
    const right = profile("sparse-right", { acceptableAreas: ["liyuan"], tidiness: 5 });
    const result = matchProfiles(left, right);
    expect(result?.score).toBe(100);
    expect(result?.coverageLevel).toBe("LOW");
    expect(result?.dimensions.find((dimension) => dimension.key === "lifestyle")).toMatchObject({
      score: 100,
      usedFields: 1
    });
  });

  it("uses MBTI as a modest optional personality signal", () => {
    expect(mbtiSimilarity("INTJ", "INTJ")).toBe(1);
    expect(mbtiSimilarity("INTJ", "INFJ")).toBeCloseTo(0.85);
    expect(mbtiSimilarity("INTJ", "ESFP")).toBeCloseTo(0.4);
    expect(mbtiSimilarity("INTJ", undefined)).toBeUndefined();

    const fieldRules = Object.fromEntries(
      MATCHING_FIELD_KEYS.map((key) => [key, { enabled: key === "mbtiType", weight: 1 }])
    );
    const result = matchProfiles(
      profile("mbti-left", { mbtiType: "INTJ" }),
      profile("mbti-right", { mbtiType: "INFJ" }),
      {
        ...defaultMatchingConfiguration,
        fieldRules,
        dimensionWeights: {
          schedule: 0,
          lifestyle: 0,
          environment: 0,
          dormArea: 0,
          interests: 0,
          academics: 0,
          personality: 100
        }
      }
    );
    expect(result?.score).toBe(85);
    expect(result?.dimensions.find((dimension) => dimension.key === "personality")).toMatchObject({
      score: 85,
      usedFields: 1,
      possibleFields: 1
    });
  });

  it("keeps province affinity low and neutral when origins differ", () => {
    const fieldRules = Object.fromEntries(
      MATCHING_FIELD_KEYS.map((key) => [key, { enabled: key === "province", weight: 1 }])
    );
    const configuration = {
      ...defaultMatchingConfiguration,
      fieldRules,
      dimensionWeights: {
        schedule: 0,
        lifestyle: 0,
        environment: 0,
        dormArea: 0,
        interests: 100,
        academics: 0,
        personality: 0
      }
    };
    expect(
      matchProfiles(profile("same-origin-a", {}), profile("same-origin-b", {}), configuration)?.score
    ).toBe(100);
    expect(
      matchProfiles(
        profile("different-origin-a", { province: "广东省" }),
        profile("different-origin-b", { province: "江苏省" }),
        configuration
      )?.score
    ).toBe(65);
  });

  it("rejects mixed-gender recommendations and groups", () => {
    const female = profile("female", { ...early.answers, gender: "FEMALE" });
    expect(checkHardConstraints(early, female)).toContain("不同性别不能组成舍友小组");
    expect(matchProfiles(early, female)).toBeNull();
    expect(matchGroup([early, female]).pairResults[0]?.result).toBeNull();
    expect(
      matchProfiles(early, female, {
        ...defaultMatchingConfiguration,
        hardConstraints: {
          ...defaultMatchingConfiguration.hardConstraints,
          requireSameGender: false
        }
      })
    ).toBeNull();
  });

  it("keeps sensitive notes outside the matching surface", () => {
    const base = matchProfiles(early, profile("plain", { ...early.answers }));
    const withSensitiveData = matchProfiles(
      early,
      profile("sensitive", {
        ...early.answers,
        ...({ accessibilityNeeds: ["private"] } as Record<string, unknown>)
      } as MatchingProfile["answers"])
    );
    expect(withSensitiveData?.score).toBe(base?.score);
  });

  it("allows progressive groups of two to five and treats four or five as lockable", () => {
    const similar = profile("similar", { ...early.answers });
    const third = profile("third", { ...early.answers });
    const recruiting = matchGroup([early, similar, third]);
    expect(recruiting.warnings).toContain("还差 1 人即可锁定，也可继续组至 5 人");
    const full = matchGroup([early, similar, third, profile("fourth", { ...early.answers })]);
    expect(full.warnings.some((warning) => warning.includes("即可锁定"))).toBe(false);
    const five = matchGroup([
      early,
      similar,
      third,
      profile("fourth", { ...early.answers }),
      profile("fifth", { ...early.answers })
    ]);
    expect(five.warnings.some((warning) => warning.includes("人数需要"))).toBe(false);
  });

  it("creates deterministic mixed four/five-person drafts without avoidable remainders", () => {
    const profiles = Array.from({ length: 9 }, (_, index) =>
      profile(`student-${index + 1}`, { ...early.answers })
    );
    const first = createAllocationProposal(profiles, defaultMatchingConfiguration, {
      id: "proposal-test",
      createdAt: "2026-07-23T00:00:00.000Z"
    });
    const second = createAllocationProposal(profiles, defaultMatchingConfiguration, {
      id: "proposal-test",
      createdAt: "2026-07-23T00:00:00.000Z"
    });
    expect(first.groups).toHaveLength(2);
    expect(first.groups.map((group) => group.memberIds.length).sort()).toEqual([4, 5]);
    expect(first.unassignedUserIds).toHaveLength(0);
    expect(first).toEqual(second);
    expect(first.status).toBe("DRAFT");
  });

  it("creates five-person allocation drafts when the published configuration requests five", () => {
    const profiles = Array.from({ length: 11 }, (_, index) =>
      profile(`five-room-${index + 1}`, { ...early.answers })
    );
    const proposal = createAllocationProposal(profiles, {
      ...defaultMatchingConfiguration,
      grouping: { ...defaultMatchingConfiguration.grouping, roomSize: 5, roomSizes: [5] }
    });
    expect(proposal.groups).toHaveLength(2);
    expect(proposal.groups.every((group) => group.memberIds.length === 5)).toBe(true);
    expect(proposal.unassignedUserIds).toHaveLength(1);
  });

  it("preserves a locked five-person group when automatic drafts target four", () => {
    const profiles = Array.from({ length: 9 }, (_, index) =>
      profile(`mixed-room-${index + 1}`, { ...early.answers })
    );
    const proposal = createAllocationProposal(profiles, defaultMatchingConfiguration, {
      lockedGroups: [["mixed-room-1", "mixed-room-2", "mixed-room-3", "mixed-room-4", "mixed-room-5"]]
    });
    expect(proposal.groups.map((group) => group.memberIds.length)).toEqual([5, 4]);
    expect(proposal.unassignedUserIds).toHaveLength(0);
  });

  it("never assigns a student twice when locked group constraints overlap", () => {
    const profiles = Array.from({ length: 8 }, (_, index) =>
      profile(`locked-${index + 1}`, { ...early.answers })
    );
    const proposal = createAllocationProposal(profiles, defaultMatchingConfiguration, {
      lockedGroups: [
        ["locked-1", "locked-2", "locked-3", "locked-4"],
        ["locked-4", "locked-5", "locked-6", "locked-7"]
      ],
      createdAt: "2026-07-26T00:00:00.000Z"
    });
    const assigned = proposal.groups.flatMap((group) => group.memberIds);
    expect(new Set(assigned).size).toBe(assigned.length);
  });

  it("balances the 2026 baseline to fixed four-person rooms with eight moves", () => {
    const room = (
      id: string,
      areaId: string,
      buildingName: string,
      roomCode: string,
      baselineOccupancy: number
    ) => ({
      id,
      cohort: "2026",
      areaId,
      areaName: areaId === "hupan" ? "湖畔" : "荔园",
      buildingName,
      roomCode,
      capacity: 4,
      baselineOccupancy,
      vacancyBeds: 0,
      overCapacityBeds: 0
    });
    const rooms = [
      room("hupan-421", "hupan", "湖畔1栋", "421", 1),
      room("hupan-504", "hupan", "湖畔1栋", "504", 1),
      room("hupan-616", "hupan", "湖畔1栋", "616", 2),
      ...["203", "204", "205", "209", "210", "211", "212", "213"].map((code) =>
        room(`liyuan-${code}`, "liyuan", "荔园2栋", code, 5)
      )
    ];

    const result = optimizeDormCapacity(rooms);

    expect(result.summary).toEqual({
      totalCapacity: 44,
      vacancyBeds: 8,
      overCapacityBeds: 8,
      minimumMoves: 8,
      remainingVacancyBeds: 0,
      remainingOverCapacityBeds: 0,
      balancedAfterMoves: true
    });
    expect(result.moveRecommendations.reduce((sum, move) => sum + move.beds, 0)).toBe(8);
    expect(
      result.moveRecommendations.every(
        (move) => move.sourceAreaId === "liyuan" && move.destinationAreaId === "hupan"
      )
    ).toBe(true);
  });

  it("treats spare beds as balanced when no room remains over capacity", () => {
    const result = optimizeDormCapacity([
      {
        id: "underfilled",
        cohort: "2026",
        areaId: "hupan",
        areaName: "湖畔",
        buildingName: "湖畔1栋",
        roomCode: "101",
        capacity: 4,
        baselineOccupancy: 2,
        vacancyBeds: 2,
        overCapacityBeds: 0
      }
    ]);

    expect(result.summary).toMatchObject({
      vacancyBeds: 2,
      overCapacityBeds: 0,
      minimumMoves: 0,
      remainingVacancyBeds: 2,
      remainingOverCapacityBeds: 0,
      balancedAfterMoves: true
    });
  });

  it("reports every required move when total capacity cannot absorb all overflow", () => {
    const result = optimizeDormCapacity([
      {
        id: "overfilled",
        cohort: "2026",
        areaId: "liyuan",
        areaName: "荔园2栋",
        buildingName: "荔园2栋",
        roomCode: "201",
        capacity: 4,
        baselineOccupancy: 6,
        vacancyBeds: 0,
        overCapacityBeds: 2
      },
      {
        id: "one-slot",
        cohort: "2026",
        areaId: "hupan",
        areaName: "湖畔",
        buildingName: "湖畔1栋",
        roomCode: "101",
        capacity: 4,
        baselineOccupancy: 3,
        vacancyBeds: 1,
        overCapacityBeds: 0
      }
    ]);

    expect(result.summary).toMatchObject({
      minimumMoves: 2,
      remainingVacancyBeds: 0,
      remainingOverCapacityBeds: 1,
      balancedAfterMoves: false
    });
    expect(result.moveRecommendations.reduce((sum, move) => sum + move.beds, 0)).toBe(1);
  });

  it("recommends unique concrete rooms by group size and shared area preference", () => {
    const recommendations = recommendDormRoomsForGroups(
      [
        {
          id: "five-person-group",
          memberIds: ["a", "b", "c", "d", "e"],
          dormPreferenceSummary: summarizeDormAreaPreferences(
            Array.from({ length: 5 }, () => ({ preferredAreas: ["liyuan"], acceptableAreas: ["liyuan"] }))
          )
        },
        {
          id: "four-person-group",
          memberIds: ["f", "g", "h", "i"],
          dormPreferenceSummary: summarizeDormAreaPreferences(
            Array.from({ length: 4 }, () => ({ preferredAreas: ["hupan"], acceptableAreas: ["hupan"] }))
          )
        }
      ],
      [
        {
          id: "hupan-421",
          cohort: "2026",
          areaId: "hupan",
          areaName: "湖畔",
          buildingName: "湖畔1栋",
          roomCode: "421",
          capacity: 4,
          baselineOccupancy: 4,
          vacancyBeds: 0,
          overCapacityBeds: 0
        },
        {
          id: "liyuan-203",
          cohort: "2026",
          areaId: "liyuan",
          areaName: "荔园",
          buildingName: "荔园2栋",
          roomCode: "203",
          capacity: 5,
          baselineOccupancy: 5,
          vacancyBeds: 0,
          overCapacityBeds: 0
        }
      ]
    );

    expect(recommendations["five-person-group"]).toMatchObject({
      roomId: "liyuan-203",
      displayRoomCode: "荔园2栋 203",
      preferenceFit: "ALL_PREFERRED",
      spareBeds: 0
    });
    expect(recommendations["four-person-group"]).toMatchObject({
      roomId: "hupan-421",
      displayRoomCode: "湖畔1栋 421",
      preferenceFit: "ALL_PREFERRED",
      spareBeds: 0
    });
  });

  it("does not reuse a reserved room and warns when only a larger room is available", () => {
    const rooms = [
      {
        id: "hupan-421",
        cohort: "2026",
        areaId: "hupan",
        areaName: "湖畔",
        buildingName: "湖畔1栋",
        roomCode: "421",
        capacity: 4,
        baselineOccupancy: 4,
        vacancyBeds: 0,
        overCapacityBeds: 0
      },
      {
        id: "liyuan-203",
        cohort: "2026",
        areaId: "liyuan",
        areaName: "荔园2栋",
        buildingName: "荔园2栋",
        roomCode: "203",
        capacity: 5,
        baselineOccupancy: 5,
        vacancyBeds: 0,
        overCapacityBeds: 0
      }
    ];
    const recommendations = recommendDormRoomsForGroups(
      [{ id: "group", memberIds: ["a", "b", "c", "d"], dormPreferenceSummary: [] }],
      rooms,
      { reservedRoomIds: ["hupan-421"] }
    );

    expect(recommendations.group).toMatchObject({ roomId: "liyuan-203", spareBeds: 1 });
    expect(recommendations.group?.warnings).toContain("采用后会保留 1 个空床位");
  });

  it("treats a preferred dorm area as acceptable when the broader list is omitted", () => {
    expect(
      summarizeDormAreaPreferences([
        { preferredAreas: ["hupan"] },
        { preferredAreas: ["hupan"], acceptableAreas: [] }
      ])
    ).toEqual([
      {
        areaId: "hupan",
        preferredCount: 2,
        acceptableCount: 2,
        answeredCount: 2
      }
    ]);
  });

  it("applies fixed four-person lake and five-person lychee claim rules", () => {
    expect(() => validateDormGroupMembers([{ gender: "MALE" }, { gender: "FEMALE" }])).toThrow(
      "DORM_CLAIM_MIXED_GENDER"
    );
    expect(
      validateDormClaimMembers(
        Array.from({ length: 4 }, () => ({ gender: "FEMALE", acceptableAreas: ["hupan"] }))
      )
    ).toEqual({ areaId: "hupan", groupSize: 4 });
    expect(
      validateDormClaimMembers(
        Array.from({ length: 5 }, () => ({ gender: "MALE", acceptableAreas: ["liyuan"] }))
      )
    ).toEqual({ areaId: "liyuan", groupSize: 5 });
    expect(() =>
      validateDormClaimMembers(
        Array.from({ length: 5 }, () => ({ gender: "FEMALE", acceptableAreas: ["hupan"] }))
      )
    ).toThrow("DORM_CLAIM_FIVE_MALE_ONLY");
  });

  it("selects the first unclaimed room and reports remaining rooms", () => {
    const rooms = [
      {
        id: "hupan-101",
        cohort: "2026",
        areaId: "hupan",
        areaName: "湖畔",
        buildingName: "湖畔1栋",
        roomCode: "101",
        capacity: 4,
        baselineOccupancy: 4,
        vacancyBeds: 0,
        overCapacityBeds: 0
      },
      {
        id: "hupan-102",
        cohort: "2026",
        areaId: "hupan",
        areaName: "湖畔",
        buildingName: "湖畔1栋",
        roomCode: "102",
        capacity: 4,
        baselineOccupancy: 0,
        vacancyBeds: 4,
        overCapacityBeds: 0
      },
      {
        id: "liyuan-201",
        cohort: "2026",
        areaId: "liyuan",
        areaName: "荔园2栋",
        buildingName: "荔园2栋",
        roomCode: "201",
        capacity: 5,
        baselineOccupancy: 5,
        vacancyBeds: 0,
        overCapacityBeds: 0
      }
    ];
    const snapshot: DormArrangementSnapshot = {
      id: "arrangement-2026",
      cohort: "2026",
      sourceFileName: "test.xlsx",
      sourceSha256: "a".repeat(64),
      importedAt: "2026-08-04T00:00:00.000Z",
      roomCapacity: 4,
      roomCapacityRange: { min: 4, max: 5 },
      assignmentCount: 9,
      roomCount: rooms.length,
      privacyMode: "AGGREGATE_ONLY",
      rooms,
      areaSummaries: [],
      moveRecommendations: [],
      summary: {
        totalCapacity: 13,
        vacancyBeds: 4,
        overCapacityBeds: 0,
        minimumMoves: 0,
        remainingVacancyBeds: 4,
        remainingOverCapacityBeds: 0,
        balancedAfterMoves: true
      }
    };

    expect(selectFirstComeDormRoom(snapshot, "hupan", ["hupan-101"])?.id).toBe("hupan-102");
    expect(
      recommendDormRoomsForGroups(
        [
          {
            id: "fixed-four",
            memberIds: ["a", "b", "c", "d"],
            dormPreferenceSummary: []
          },
          {
            id: "fixed-five",
            memberIds: ["e", "f", "g", "h", "i"],
            dormPreferenceSummary: []
          }
        ],
        snapshot.rooms,
        { fixedClaimRules: true }
      )
    ).toMatchObject({
      "fixed-four": { areaId: "hupan", capacity: 4 },
      "fixed-five": { areaId: "liyuan", capacity: 5 }
    });
    expect(
      buildDormClaimAvailability(
        snapshot,
        ["hupan-101"],
        { cohort: "2026", enabled: true, closedMessage: "开放中" },
        "2026-08-04T00:00:00.000Z"
      ).areas
    ).toEqual([
      {
        areaId: "hupan",
        areaName: "湖畔",
        groupSize: 4,
        totalRooms: 2,
        claimedRooms: 1,
        remainingRooms: 1
      },
      {
        areaId: "liyuan",
        areaName: "荔园2栋",
        groupSize: 5,
        totalRooms: 1,
        claimedRooms: 0,
        remainingRooms: 1
      }
    ]);

    expect(
      buildDormGroupQuotaAvailability(
        [
          { areaId: "hupan", groupLimit: 3, enabled: true },
          { areaId: "liyuan", groupLimit: 2, enabled: true }
        ],
        [4, 4, 5],
        { cohort: "2026", enabled: true, closedMessage: "开放中" },
        "2026-08-04T00:00:00.000Z"
      ).areas
    ).toEqual([
      {
        areaId: "hupan",
        areaName: "湖畔",
        groupSize: 4,
        totalRooms: 3,
        claimedRooms: 2,
        remainingRooms: 1
      },
      {
        areaId: "liyuan",
        areaName: "荔园2栋",
        groupSize: 5,
        totalRooms: 2,
        claimedRooms: 1,
        remainingRooms: 1
      }
    ]);
  });
});
