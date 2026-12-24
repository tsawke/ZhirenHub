import { describe, expect, it } from "vitest";
import {
  collectUsedQuestionnaireOptionIds,
  contactSettingsSchema,
  defaultQuestionnaireDefinition,
  allocationProposalGroupPatchSchema,
  allocationProposalRequestSchema,
  featureFlagsPatchSchema,
  findRemovedUsedQuestionnaireOptions,
  freshmanIdCardVerificationSchema,
  matchingConfigurationSchema,
  normalizeContactSettings,
  normalizeContactSettingsForStorage,
  normalizeFrequencyOptionIds,
  normalizeRoommateAnswers,
  questionnaireDefinitionSchema,
  roommateProfilePutSchema
} from "../src";

describe("questionnaire v1 migration", () => {
  it("keeps the built-in questionnaire compatible with its public schema", () => {
    expect(questionnaireDefinitionSchema.parse(defaultQuestionnaireDefinition)).toEqual(
      defaultQuestionnaireDefinition
    );
  });

  it("moves old times and interests into v2 structures and drops removed fields", () => {
    const migrated = normalizeRoommateAnswers({
      college: "理学院",
      major: "数学",
      targetRoomSize: 2,
      alarmCount: 4,
      scentSensitivity: "敏感",
      weekdayWake: "07:15",
      weekdaySleep: "01:30",
      interestTags: ["阅读", "攀岩"],
      customInterests: "爵士乐",
      personalityType: "INTJ",
      smokes: false,
      acceptsSmokingRoommate: false,
      acceptsVisitors: true,
      studiesInDorm: true,
      roommateAgreementPreferences: { optionIds: ["create"], customTags: [] },
      acceptableAreas: ["hupan", "xinyuan", "创园"]
    });

    expect(migrated.weekdayWakeRange).toEqual({ startMinute: 435, endMinute: 435 });
    expect(migrated.weekdaySleepRange).toEqual({ startMinute: 1530, endMinute: 1530 });
    expect(migrated.interests?.optionIds).toContain("interest_1");
    expect(migrated.interests?.customTags).toEqual(expect.arrayContaining(["攀岩", "爵士乐"]));
    expect(migrated.mbtiType).toBe("INTJ");
    expect(migrated).not.toHaveProperty("college");
    expect(migrated).not.toHaveProperty("major");
    expect(migrated).not.toHaveProperty("targetRoomSize");
    expect(migrated).not.toHaveProperty("alarmCount");
    expect(migrated).not.toHaveProperty("scentSensitivity");
    expect(migrated).not.toHaveProperty("personalityType");
    expect(migrated).not.toHaveProperty("smokes");
    expect(migrated).not.toHaveProperty("acceptsSmokingRoommate");
    expect(migrated).not.toHaveProperty("acceptsVisitors");
    expect(migrated).not.toHaveProperty("studiesInDorm");
    expect(migrated).not.toHaveProperty("roommateAgreementPreferences");
    expect(migrated.acceptableAreas).toEqual(["hupan"]);
  });

  it("migrates a legacy email to the custom contact method", () => {
    const contacts = normalizeContactSettings(undefined, { contactEmail: "student@example.test" });
    expect(contacts).toEqual({
      methods: [{ type: "OTHER", value: "student@example.test", label: "邮箱" }],
      preferredType: "OTHER",
      visibility: "VERIFIED_FRESHMEN",
      consentedAt: null
    });
    expect(contactSettingsSchema.safeParse(contacts).success).toBe(true);
  });

  it("stores contact visibility confirmation using a server timestamp", () => {
    const stored = normalizeContactSettingsForStorage(
      {
        methods: [{ type: "WECHAT", value: "student_wechat" }],
        preferredType: "WECHAT",
        visibility: "VERIFIED_FRESHMEN",
        consentedAt: "2099-01-01T00:00:00.000Z"
      },
      undefined,
      "2026-07-26T08:00:00.000Z"
    );
    expect(stored.consentedAt).toBe("2026-07-26T08:00:00.000Z");
    expect(
      normalizeContactSettingsForStorage(
        { ...stored, visibility: "HIDDEN" },
        stored,
        "2026-07-26T09:00:00.000Z"
      ).consentedAt
    ).toBeNull();
  });

  it("keeps stable option IDs that are already referenced by student answers", () => {
    const used = collectUsedQuestionnaireOptionIds([
      normalizeRoommateAnswers({
        acceptableAreas: ["liyuan"],
        interests: { optionIds: ["interest_1"], customTags: [] }
      })
    ]);
    const next = structuredClone(defaultQuestionnaireDefinition);
    const dormAreas = next.groups.find((group) => group.key === "dormAreas")!;
    dormAreas.options = dormAreas.options.filter((option) => option.id !== "liyuan");

    expect(findRemovedUsedQuestionnaireOptions(defaultQuestionnaireDefinition, next, used)).toEqual([
      { groupKey: "dormAreas", optionId: "liyuan" }
    ]);
  });

  it("tracks scalar MBTI option IDs and normalizes lowercase legacy values", () => {
    const answer = normalizeRoommateAnswers({ personalityType: "infp" });
    expect(answer.mbtiType).toBe("INFP");
    expect(collectUsedQuestionnaireOptionIds([answer]).mbtiTypes).toEqual(["INFP"]);
  });

  it("keeps retired roommate-agreement fields out of the current questionnaire", () => {
    expect(
      defaultQuestionnaireDefinition.groups.some((group) => group.key === "roommateAgreementPreferences")
    ).toBe(false);
  });

  it("removes the contradictory never option when another frequency is selected", () => {
    expect(normalizeFrequencyOptionIds(["never", "daily", "daily"])).toEqual(["daily"]);
    expect(
      normalizeRoommateAnswers({
        sportFrequencies: { optionIds: ["never", "weekly_1_2"], customTags: [] }
      }).sportFrequencies?.optionIds
    ).toEqual(["weekly_1_2"]);
  });
});

describe("questionnaire v2 validation", () => {
  it("accepts 15-minute ranges and rejects removed v1 fields", () => {
    expect(
      roommateProfilePutSchema.safeParse({
        schemaVersion: 2,
        answers: { weekdaySleepRange: { startMinute: 1380, endMinute: 1530 } },
        visibility: {}
      }).success
    ).toBe(true);
    expect(
      roommateProfilePutSchema.safeParse({
        schemaVersion: 2,
        answers: { alarmCount: 3 },
        visibility: {}
      }).success
    ).toBe(false);
    expect(
      roommateProfilePutSchema.safeParse({
        schemaVersion: 2,
        answers: { mbtiType: "INTJ" },
        visibility: {}
      }).success
    ).toBe(true);
    expect(
      roommateProfilePutSchema.safeParse({
        schemaVersion: 2,
        answers: { mbtiType: "XXXX" },
        visibility: {}
      }).success
    ).toBe(false);
  });

  it("accepts a roster name and a checksum-valid mainland ID card", () => {
    expect(
      freshmanIdCardVerificationSchema.safeParse({
        realName: "张同学",
        idCardNumber: "990000200801010010"
      }).success
    ).toBe(true);
    expect(
      freshmanIdCardVerificationSchema.safeParse({
        realName: "张同学",
        idCardNumber: "990000200801010011"
      }).success
    ).toBe(false);
    expect(
      freshmanIdCardVerificationSchema.safeParse({ realName: "张", idCardNumber: "123" }).success
    ).toBe(false);
  });

  it("rejects contradictory allocation constraints and non-boolean feature flags", () => {
    expect(
      allocationProposalRequestSchema.safeParse({
        cohort: "2026",
        lockedGroups: [
          ["a", "b", "c", "d"],
          ["d", "e", "f", "g"]
        ],
        pinnedPairs: [["a", "b"]],
        forbiddenPairs: [["b", "a"]]
      }).success
    ).toBe(false);
    expect(featureFlagsPatchSchema.safeParse({ files: "false" }).success).toBe(false);
    expect(
      allocationProposalGroupPatchSchema.safeParse({
        memberIds: ["a", "b", "c", "c"]
      }).success
    ).toBe(false);
    expect(allocationProposalGroupPatchSchema.safeParse({}).success).toBe(false);
  });

  it("rejects unknown matching fields instead of accepting inert administrator input", () => {
    expect(
      matchingConfigurationSchema.safeParse({
        version: "0.4.1",
        status: "DRAFT",
        cohort: "2026",
        dimensionWeights: {
          schedule: 30,
          lifestyle: 25,
          environment: 15,
          dormArea: 8,
          interests: 10,
          academics: 7,
          personality: 5
        },
        fieldRules: { arbitraryFormula: { enabled: true, weight: 1 } },
        hardConstraints: {
          requirePublished: true,
          excludeLocked: true,
          respectBlocks: true,
          requireDormAreaIntersection: false
        },
        recommendation: { minimumScore: 0, limit: 20, minimumCoverage: 0 },
        grouping: {
          roomSize: 4,
          averageScoreWeight: 0.7,
          lowestPairWeight: 0.3,
          minimumPairScore: 50,
          candidatePoolSize: 12
        }
      }).success
    ).toBe(false);
  });
});
