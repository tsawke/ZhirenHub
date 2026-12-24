import { z } from "zod";
import {
  CONTACT_METHOD_TYPES,
  CONTACT_VISIBILITIES,
  ADMIN_IDENTITY_TYPES,
  ADMIN_PERMISSION_CODES,
  ADMIN_SYSTEM_ROLES,
  DORM_SOUND_HABITS,
  EXPORT_DATASETS,
  FILE_VISIBILITIES,
  INVITATION_STATUSES,
  MATCHING_FIELD_KEYS,
  MBTI_TYPES,
  ORG_ROLES,
  PLATFORM_ROLES,
  PROFILE_STATUSES,
  REPORT_STATUSES,
  RUNTIME_CONFIG_STATUSES,
  STUDENT_GENDERS,
  VISIBILITY_LEVELS,
  WORK_RECORD_TYPES
} from "./types";

export const platformRoleSchema = z.enum(PLATFORM_ROLES);
export const orgRoleSchema = z.enum(ORG_ROLES);
export const visibilityLevelSchema = z.enum(VISIBILITY_LEVELS);
export const fileVisibilitySchema = z.enum(FILE_VISIBILITIES);
export const invitationStatusSchema = z.enum(INVITATION_STATUSES);
export const profileStatusSchema = z.enum(PROFILE_STATUSES);
export const reportStatusSchema = z.enum(REPORT_STATUSES);
export const workRecordTypeSchema = z.enum(WORK_RECORD_TYPES);

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  q: z.string().trim().max(80).optional(),
  sort: z.string().trim().max(40).optional()
});

export const devLoginSchema = z.object({
  personaId: z.string().min(1).optional(),
  userId: z.string().min(1).optional()
});

const contactMethodSchema = z
  .object({
    type: z.enum(CONTACT_METHOD_TYPES),
    value: z.string().trim().min(1).max(120),
    label: z.string().trim().min(1).max(20).optional()
  })
  .superRefine((method, context) => {
    if (method.type === "OTHER" && !method.label) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["label"], message: "自定义联系方式需要名称" });
    }
  });

export const contactSettingsSchema = z
  .object({
    methods: z.array(contactMethodSchema).max(4).default([]),
    preferredType: z.enum(CONTACT_METHOD_TYPES).nullable().default(null),
    visibility: z.enum(CONTACT_VISIBILITIES).default("VERIFIED_FRESHMEN"),
    consentedAt: z.string().datetime().nullable().default(null)
  })
  .superRefine((settings, context) => {
    const types = settings.methods.map((method) => method.type);
    if (new Set(types).size !== types.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["methods"],
        message: "同一种联系方式只能填写一次"
      });
    }
    if (settings.methods.length > 0 && !settings.preferredType) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["preferredType"],
        message: "请选择首选联系方式"
      });
    }
    if (settings.preferredType && !types.includes(settings.preferredType)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["preferredType"],
        message: "首选方式必须已经填写"
      });
    }
  });

export const profilePatchSchema = z.object({
  intro: z.string().max(600).optional(),
  intendedMajor: z.string().max(80).optional(),
  contactSettings: contactSettingsSchema.optional()
});

export const consentSchema = z.object({
  policyKey: z.enum([
    "privacy",
    "privacy_policy",
    "user_service_agreement",
    "roommate_matching",
    "demo_data"
  ]),
  policyVersion: z.string().min(1).max(40),
  accepted: z.boolean()
});

export const timeRangeSchema = z
  .object({
    startMinute: z.number().int().min(0).max(1920),
    endMinute: z.number().int().min(0).max(1920)
  })
  .superRefine((range, context) => {
    if (range.startMinute > range.endMinute) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endMinute"],
        message: "结束时间不能早于开始时间"
      });
    }
    if (range.startMinute % 15 !== 0 || range.endMinute % 15 !== 0) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "时间必须使用 15 分钟粒度" });
    }
  });

export const tagSelectionSchema = z.object({
  optionIds: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  customTags: z.array(z.string().trim().min(1).max(20)).max(10).default([])
});

export const roommateAnswersSchema = z
  .object({
    nickname: z.string().min(1).max(40).optional(),
    grade: z.string().max(20).optional(),
    residentialCollege: z.string().max(80).optional(),
    province: z.string().trim().min(2).max(20).optional(),
    gender: z.enum(STUDENT_GENDERS).optional(),
    intendedMajor: z.string().max(80).optional(),
    intro: z.string().max(600).optional(),
    avatarSeed: z.string().max(40).optional(),
    preferredAreas: z.array(z.string().max(40)).max(8).optional(),
    acceptableAreas: z.array(z.string().max(40)).max(8).optional(),
    areaImportance: z.number().int().min(1).max(5).optional(),
    weekdayWakeRange: timeRangeSchema.optional(),
    weekendWakeRange: timeRangeSchema.optional(),
    weekdaySleepRange: timeRangeSchema.optional(),
    weekendSleepRange: timeRangeSchema.optional(),
    lightsOutRange: timeRangeSchema.optional(),
    napHabits: tagSelectionSchema.optional(),
    easyToWake: z.boolean().optional(),
    oftenStayUpLate: z.boolean().optional(),
    examWeekChanges: tagSelectionSchema.optional(),
    snoring: z.enum(["NO", "UNSURE", "OCCASIONAL", "OFTEN"]).optional(),
    mindsSnoring: z.boolean().optional(),
    tidiness: z.number().int().min(1).max(5).optional(),
    cleaningFrequencies: tagSelectionSchema.optional(),
    noiseSensitivity: z.number().int().min(1).max(5).optional(),
    lightSensitivity: z.number().int().min(1).max(5).optional(),
    acceptsSpeaker: z.boolean().optional(),
    usesHeadphones: z.boolean().optional(),
    acTemperature: z.number().int().min(16).max(30).optional(),
    dormSoundHabit: z.enum(DORM_SOUND_HABITS).optional(),
    socialEnergy: z.number().int().min(1).max(5).optional(),
    roommateBoundary: z.string().max(120).optional(),
    interests: tagSelectionSchema.optional(),
    sportFrequencies: tagSelectionSchema.optional(),
    gameFrequencies: tagSelectionSchema.optional(),
    willingSharedMeals: z.boolean().optional(),
    studyTimes: tagSelectionSchema.optional(),
    studyAtmospheres: tagSelectionSchema.optional(),
    mbtiType: z.enum(MBTI_TYPES).optional(),
    personalityTraits: tagSelectionSchema.optional(),
    conflictStyles: tagSelectionSchema.optional(),
    otherNotes: z.string().max(400).optional()
  })
  .strict();

export const visibilityMapSchema = z.record(visibilityLevelSchema).optional();

export const roommateProfilePutSchema = z
  .object({
    schemaVersion: z.literal(2).default(2),
    answers: roommateAnswersSchema,
    visibility: visibilityMapSchema.default({}),
    contactSettings: contactSettingsSchema.optional(),
    status: profileStatusSchema.optional()
  })
  .superRefine((profile, context) => {
    if (profile.status !== "PUBLISHED") return;
    if (!profile.answers.province) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["answers", "province"],
        message: "发布匹配档案前请选择省份"
      });
    }
    if (!profile.answers.gender) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["answers", "gender"],
        message: "发布匹配档案前请选择性别"
      });
    }
  });

export const campusEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^1261\d{4}@mail\.sustech\.edu\.cn$/, "仅支持 2026 级新生邮箱（1261xxxx@mail.sustech.edu.cn）");

export const mainlandPhoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/gu, ""))
  .pipe(z.string().regex(/^1[3-9]\d{9}$/u, "请输入有效的中国大陆手机号"));

export const studentRealNameSchema = z
  .string()
  .trim()
  .min(2, "请输入名单中的真实姓名")
  .max(30)
  .regex(/^(?:[\p{Letter}·•\s-]+|(?:男生|女生)?测试\d{1,3})$/u, "姓名格式不正确");

const idCardWeights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2] as const;
const idCardChecks = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"] as const;

function isValidMainlandIdCard(value: string): boolean {
  if (!/^[1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dX]$/u.test(value))
    return false;
  const year = Number(value.slice(6, 10));
  const month = Number(value.slice(10, 12));
  const day = Number(value.slice(12, 14));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return false;
  const sum = idCardWeights.reduce((total, weight, index) => total + Number(value[index]) * weight, 0);
  return idCardChecks[sum % 11] === value[17];
}

export const mainlandIdCardSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isValidMainlandIdCard, "请输入有效的 18 位中国大陆居民身份证号");

export const freshmanIdCardVerificationSchema = z.object({
  realName: studentRealNameSchema,
  idCardNumber: mainlandIdCardSchema
});

export const freshmanStudentNumberSchema = z
  .string()
  .trim()
  .regex(/^1261\d{4}$/u, "请输入 2026 级八位学号（1261xxxx）");

export const freshmanEmailVerificationRequestSchema = z.object({
  realName: studentRealNameSchema,
  studentNumber: freshmanStudentNumberSchema
});

export const freshmanEmailVerificationConfirmSchema = freshmanEmailVerificationRequestSchema.extend({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/u, "请输入 6 位验证码")
});

export const freshmanActivationCodeValueSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((value) => value.replace(/[\s-]/gu, ""))
  .pipe(z.string().regex(/^ZH26[A-HJ-NP-Z2-9]{12}$/u, "请输入有效的新生激活码"));

export const freshmanActivationCodeActivateSchema = z.object({
  realName: studentRealNameSchema,
  code: freshmanActivationCodeValueSchema
});

export const adminFreshmanActivationCodeCreateSchema = z.object({
  studentNumber: freshmanStudentNumberSchema,
  realName: studentRealNameSchema,
  expiresInDays: z.coerce.number().int().min(1).max(180).default(30),
  reason: z.string().trim().min(4, "请填写生成激活码的原因").max(300)
});

export const adminFreshmanActivationCodeRevokeSchema = z.object({
  reason: z.string().trim().min(4, "请填写撤销激活码的原因").max(300)
});

export const freshmanManualReviewCreateSchema = z.object({
  realName: studentRealNameSchema,
  studentNumber: freshmanStudentNumberSchema,
  reason: z.string().trim().min(8, "请简要说明无法自助认证的原因").max(500)
});

export const freshmanManualReviewDecisionSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    reviewNote: z.string().trim().min(4, "请填写核验说明").max(500),
    confirmedOffline: z.boolean().default(false)
  })
  .superRefine((value, context) => {
    if (value.decision === "APPROVE" && !value.confirmedOffline) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmedOffline"],
        message: "批准前必须确认已核验申请人的姓名、学号和本人身份"
      });
    }
  });

export const invitationCreateSchema = z.object({
  recipientId: z.string().min(1),
  message: z.string().max(240).optional()
});

export const reportCreateSchema = z.object({
  targetUserId: z.string().min(1),
  category: z.enum(["PROFILE", "INVITATION", "MESSAGE", "OTHER"]),
  reason: z.string().min(4).max(300)
});

export const organizationCreateSchema = z.object({
  name: z.string().min(2).max(80),
  englishName: z.string().max(120).optional(),
  shortName: z.string().max(30).optional(),
  description: z.string().max(600).optional(),
  type: z.string().max(40).default("STUDENT_ORG"),
  scope: z.string().max(80).default("DEMO"),
  themeColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default("#1F6F5F")
});

export const organizationPatchSchema = organizationCreateSchema.partial();

export const memberPatchSchema = z.object({
  departmentId: z.string().nullable().optional(),
  role: orgRoleSchema.optional(),
  status: z.enum(["ACTIVE", "LEAVE", "ALUMNI", "DISABLED"]).optional(),
  internalNote: z.string().max(240).optional()
});

export const workRecordSchema = z.object({
  title: z.string().min(2).max(120),
  type: workRecordTypeSchema,
  organizationId: z.string().min(1),
  departmentId: z.string().nullable().optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  location: z.string().max(120).optional(),
  ownerId: z.string().min(1).optional(),
  participantIds: z.array(z.string()).default([]),
  summary: z.string().max(1000).optional(),
  outcome: z.string().max(1000).optional(),
  followUps: z.string().max(1000).optional(),
  visibility: z.enum(["PRIVATE", "DEPARTMENT", "ORGANIZATION", "PUBLIC"]).default("ORGANIZATION")
});

export const filePatchSchema = z.object({
  displayName: z.string().min(1).max(160).optional(),
  folderId: z.string().nullable().optional(),
  visibility: fileVisibilitySchema.optional()
});

export const adminUserStatusSchema = z.object({
  status: z.enum(["ACTIVE", "DISABLED", "DELETED"]),
  reason: z.string().trim().min(4).max(300)
});

export const reportPatchSchema = z.object({
  status: reportStatusSchema,
  moderatorNote: z.string().trim().min(4).max(400),
  action: z
    .enum(["NOTE", "HIDE_INTRO", "PAUSE_PROFILE", "WARN_USER", "BAN_DEMO_USER", "RESTORE_USER"])
    .optional()
});

export const matchingWeightsSchema = z
  .object({
    schedule: z.number().min(0),
    lifestyle: z.number().min(0),
    environment: z.number().min(0),
    dormArea: z.number().min(0),
    interests: z.number().min(0),
    academics: z.number().min(0),
    personality: z.number().min(0)
  })
  .refine(
    (value) => Object.values(value).some((weight) => weight > 0),
    "At least one weight must be positive"
  );

const matchingFieldRuleSchema = z.object({
  enabled: z.boolean().default(true),
  weight: z.number().min(0).max(20).default(1),
  toleranceMinutes: z.number().int().min(15).max(720).optional(),
  maxDifference: z.number().min(1).max(100).optional()
});

export const matchingConfigurationSchema = z.object({
  version: z.string().regex(/^0\.\d+\.\d+$/),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  cohort: z.string().regex(/^\d{4}$/),
  dimensionWeights: matchingWeightsSchema,
  fieldRules: z.record(z.enum(MATCHING_FIELD_KEYS), matchingFieldRuleSchema).default({}),
  hardConstraints: z.object({
    requirePublished: z.boolean().default(true),
    excludeLocked: z.boolean().default(true),
    respectBlocks: z.boolean().default(true),
    requireDormAreaIntersection: z.boolean().default(true),
    requireSameGender: z.boolean().default(true)
  }),
  recommendation: z.object({
    minimumScore: z.number().int().min(0).max(100).default(0),
    limit: z.number().int().min(1).max(100).default(20),
    minimumCoverage: z.number().min(0).max(1).default(0)
  }),
  grouping: z
    .object({
      roomSize: z.union([z.literal(4), z.literal(5)]),
      roomSizes: z
        .array(z.union([z.literal(4), z.literal(5)]))
        .min(1)
        .max(2)
        .transform((values) => [...new Set(values)])
        .default([4, 5]),
      averageScoreWeight: z.number().min(0).max(1),
      lowestPairWeight: z.number().min(0).max(1),
      minimumPairScore: z.number().int().min(0).max(100),
      candidatePoolSize: z.number().int().min(4).max(30)
    })
    .refine(
      (value) => Math.abs(value.averageScoreWeight + value.lowestPairWeight - 1) < 0.001,
      "分组目标权重之和必须为 1"
    ),
  createdAt: z.string().datetime().optional(),
  publishedAt: z.string().datetime().nullable().optional(),
  publishedBy: z.string().nullable().optional()
});

export const featureFlagsSchema = z
  .object({
    roommateMatching: z.boolean(),
    organizations: z.boolean(),
    workRecords: z.boolean(),
    files: z.boolean(),
    notifications: z.boolean()
  })
  .strict();

export const featureFlagsPatchSchema = featureFlagsSchema.partial();

const runtimeText = (maximum: number) => z.string().trim().max(maximum);

export const appRuntimeConfigurationSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().min(1).max(1_000_000),
  cohort: z.string().regex(/^\d{4}$/),
  status: z.enum(RUNTIME_CONFIG_STATUSES),
  maintenance: z.object({
    enabled: z.boolean(),
    title: runtimeText(40),
    message: runtimeText(300)
  }),
  home: z.object({
    announcementEnabled: z.boolean(),
    announcementTitle: runtimeText(60),
    announcementBody: runtimeText(500),
    matchingTitle: runtimeText(40).min(1),
    verifiedDescription: runtimeText(120).min(1),
    unverifiedDescription: runtimeText(120).min(1),
    openItems: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/u),
          title: runtimeText(60).min(1),
          description: runtimeText(160),
          enabled: z.boolean(),
          order: z.number().int().min(0).max(1000)
        })
      )
      .max(8)
      .refine((items) => new Set(items.map((item) => item.id)).size === items.length, "首页条目 ID 不能重复"),
    comingSoonTitle: runtimeText(60),
    comingSoonDescription: runtimeText(240)
  }),
  verification: z.object({
    guidance: runtimeText(300).min(1),
    idCardEnabled: z.boolean(),
    activationCodeEnabled: z.boolean(),
    campusEmailEnabled: z.boolean(),
    manualReviewEnabled: z.boolean()
  }),
  matching: z.object({
    noticeEnabled: z.boolean(),
    noticeTitle: runtimeText(60),
    noticeBody: runtimeText(500),
    profileEditingEnabled: z.boolean(),
    profilePublishingEnabled: z.boolean(),
    lobbyEnabled: z.boolean(),
    searchEnabled: z.boolean(),
    invitationsEnabled: z.boolean(),
    favoritesEnabled: z.boolean(),
    groupsEnabled: z.boolean(),
    lobbyPageSize: z.number().int().min(5).max(100),
    deadline: z.string().datetime({ offset: true }).nullable(),
    deadlineMessage: runtimeText(200)
  }),
  support: z.object({
    contactEmail: z.string().trim().email().max(160),
    helpText: runtimeText(300)
  })
});

export const dormAreaPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    capacity: z.number().int().min(0).max(100_000).optional(),
    groupLimit: z.number().int().min(0).max(10_000).optional(),
    status: z.enum(["OPEN", "CLOSED"]).optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
    notes: z.string().trim().max(500).nullable().optional()
  })
  .strict();

export const dormRoomOccupancySchema = z
  .object({
    id: z.string().trim().min(1).max(180),
    cohort: z.string().regex(/^\d{4}$/),
    areaId: z.string().trim().min(1).max(60),
    areaName: z.string().trim().min(1).max(80),
    buildingName: z.string().trim().min(1).max(80),
    roomCode: z.string().trim().min(1).max(40),
    capacity: z.number().int().min(1).max(20),
    baselineOccupancy: z.number().int().min(0).max(40),
    vacancyBeds: z.number().int().min(0).max(40),
    overCapacityBeds: z.number().int().min(0).max(40)
  })
  .strict();

export const dormRoomRecommendationSchema = z
  .object({
    roomId: z.string().trim().min(1).max(180),
    areaId: z.string().trim().min(1).max(60),
    areaName: z.string().trim().min(1).max(80),
    buildingName: z.string().trim().min(1).max(80),
    roomCode: z.string().trim().min(1).max(40),
    displayRoomCode: z.string().trim().min(1).max(120),
    capacity: z.number().int().min(1).max(20),
    groupSize: z.number().int().min(1).max(20),
    spareBeds: z.number().int().min(0).max(20),
    baselineOccupancy: z.number().int().min(0).max(40),
    preferenceFit: z.enum([
      "ALL_PREFERRED",
      "ALL_ACCEPTABLE",
      "PARTIAL",
      "UNSPECIFIED",
      "OUTSIDE_PREFERENCES"
    ]),
    score: z.number().int().min(0).max(100),
    reasons: z.array(z.string().trim().min(1).max(200)).max(10),
    warnings: z.array(z.string().trim().min(1).max(200)).max(10)
  })
  .strict()
  .superRefine((recommendation, context) => {
    if (recommendation.capacity - recommendation.groupSize !== recommendation.spareBeds) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["spareBeds"],
        message: "推荐宿舍空床数与容量不一致"
      });
    }
  });

export const dormClaimControlSchema = z
  .object({
    cohort: z.string().regex(/^\d{4}$/u),
    enabled: z.boolean(),
    closedMessage: z.string().trim().min(1).max(160),
    updatedAt: z.string().datetime().optional(),
    updatedById: z.string().trim().min(1).max(180).nullable().optional()
  })
  .strict();

export const dormClaimControlPatchSchema = dormClaimControlSchema
  .pick({ enabled: true, closedMessage: true })
  .partial()
  .strict();

export const dormCapacityMoveRecommendationSchema = z
  .object({
    id: z.string().trim().min(1).max(360),
    sourceRoomId: z.string().trim().min(1).max(180),
    sourceAreaId: z.string().trim().min(1).max(60),
    sourceBuildingName: z.string().trim().min(1).max(80),
    sourceRoomCode: z.string().trim().min(1).max(40),
    destinationRoomId: z.string().trim().min(1).max(180),
    destinationAreaId: z.string().trim().min(1).max(60),
    destinationBuildingName: z.string().trim().min(1).max(80),
    destinationRoomCode: z.string().trim().min(1).max(40),
    beds: z.number().int().min(1).max(20),
    status: z.enum(["PENDING_STUDENT_SELECTION", "ASSIGNED", "COMPLETED", "CANCELLED"])
  })
  .strict();

export const dormArrangementSnapshotSchema = z
  .object({
    id: z.string().trim().min(1).max(180),
    cohort: z.string().regex(/^\d{4}$/),
    sourceFileName: z.string().trim().min(1).max(180),
    sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
    importedAt: z.string().datetime(),
    roomCapacity: z.number().int().min(1).max(20),
    roomCapacityRange: z
      .object({ min: z.number().int().min(1).max(20), max: z.number().int().min(1).max(20) })
      .strict()
      .refine((range) => range.min <= range.max, "房间容量范围不正确"),
    assignmentCount: z.number().int().min(0).max(100_000),
    roomCount: z.number().int().min(0).max(100_000),
    privacyMode: z.literal("AGGREGATE_ONLY"),
    rooms: z.array(dormRoomOccupancySchema).max(100_000),
    areaSummaries: z.array(
      z
        .object({
          areaId: z.string().trim().min(1).max(60),
          areaName: z.string().trim().min(1).max(80),
          roomCount: z.number().int().min(0),
          capacity: z.number().int().min(0),
          baselineOccupancy: z.number().int().min(0),
          vacancyBeds: z.number().int().min(0),
          overCapacityBeds: z.number().int().min(0)
        })
        .strict()
    ),
    moveRecommendations: z.array(dormCapacityMoveRecommendationSchema).max(100_000),
    summary: z
      .object({
        totalCapacity: z.number().int().min(0),
        vacancyBeds: z.number().int().min(0),
        overCapacityBeds: z.number().int().min(0),
        minimumMoves: z.number().int().min(0),
        remainingVacancyBeds: z.number().int().min(0),
        remainingOverCapacityBeds: z.number().int().min(0),
        balancedAfterMoves: z.boolean()
      })
      .strict()
  })
  .strict()
  .superRefine((snapshot, context) => {
    const totals = snapshot.rooms.reduce(
      (result, room) => ({
        assignments: result.assignments + room.baselineOccupancy,
        capacity: result.capacity + room.capacity,
        vacancy: result.vacancy + room.vacancyBeds,
        overCapacity: result.overCapacity + room.overCapacityBeds
      }),
      { assignments: 0, capacity: 0, vacancy: 0, overCapacity: 0 }
    );
    const movedBeds = snapshot.moveRecommendations.reduce((sum, move) => sum + move.beds, 0);
    const expected = {
      assignmentCount: totals.assignments,
      roomCount: snapshot.rooms.length,
      totalCapacity: totals.capacity,
      vacancyBeds: totals.vacancy,
      overCapacityBeds: totals.overCapacity,
      minimumMoves: totals.overCapacity,
      remainingVacancyBeds: totals.vacancy - movedBeds,
      remainingOverCapacityBeds: totals.overCapacity - movedBeds,
      balancedAfterMoves: totals.overCapacity - movedBeds === 0
    };
    const actual = {
      assignmentCount: snapshot.assignmentCount,
      roomCount: snapshot.roomCount,
      ...snapshot.summary
    };
    for (const [key, expectedValue] of Object.entries(expected)) {
      if (actual[key as keyof typeof actual] !== expectedValue) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: key in snapshot.summary ? ["summary", key] : [key],
          message: `宿舍安排汇总字段 ${key} 与房间明细不一致`
        });
      }
    }
    if (new Set(snapshot.rooms.map((room) => room.id)).size !== snapshot.rooms.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rooms"],
        message: "宿舍房间 ID 不能重复"
      });
    }
    if (snapshot.rooms.length > 0) {
      const capacities = snapshot.rooms.map((room) => room.capacity);
      if (
        snapshot.roomCapacity !== Math.min(...capacities) ||
        snapshot.roomCapacityRange.min !== Math.min(...capacities) ||
        snapshot.roomCapacityRange.max !== Math.max(...capacities)
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["roomCapacityRange"],
          message: "宿舍容量范围与房间明细不一致"
        });
      }
    }
    const areaTotals = snapshot.areaSummaries.reduce(
      (result, area) => ({
        rooms: result.rooms + area.roomCount,
        capacity: result.capacity + area.capacity,
        assignments: result.assignments + area.baselineOccupancy,
        vacancy: result.vacancy + area.vacancyBeds,
        overCapacity: result.overCapacity + area.overCapacityBeds
      }),
      { rooms: 0, capacity: 0, assignments: 0, vacancy: 0, overCapacity: 0 }
    );
    if (
      areaTotals.rooms !== snapshot.roomCount ||
      areaTotals.capacity !== totals.capacity ||
      areaTotals.assignments !== totals.assignments ||
      areaTotals.vacancy !== totals.vacancy ||
      areaTotals.overCapacity !== totals.overCapacity
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["areaSummaries"],
        message: "宿舍区汇总与房间明细不一致"
      });
    }
  });

const questionnaireOptionSchema = z.object({
  id: z
    .string()
    .regex(/^[A-Za-z0-9_:-]+$/)
    .max(60),
  label: z.string().trim().min(1).max(60),
  ordinal: z.number().optional(),
  enabled: z.boolean(),
  retiredAt: z.string().datetime().nullable().optional()
});

export const questionnaireDefinitionSchema = z
  .object({
    version: z.string().regex(/^0\.\d+\.\d+$/),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
    cohort: z.string().regex(/^\d{4}$/),
    groups: z
      .array(
        z.object({
          key: z.string().regex(/^[A-Za-z0-9_]+$/),
          label: z.string().trim().min(1).max(60),
          order: z.number().int().min(0),
          allowCustom: z.boolean(),
          options: z.array(questionnaireOptionSchema).max(100)
        })
      )
      .max(30),
    createdAt: z.string().datetime().optional(),
    publishedAt: z.string().datetime().nullable().optional()
  })
  .superRefine((definition, context) => {
    const groupKeys = new Set<string>();
    definition.groups.forEach((group, groupIndex) => {
      if (groupKeys.has(group.key)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["groups", groupIndex, "key"],
          message: "问卷分组 key 不得重复"
        });
      }
      groupKeys.add(group.key);
      const optionIds = new Set<string>();
      group.options.forEach((option, optionIndex) => {
        if (optionIds.has(option.id)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["groups", groupIndex, "options", optionIndex, "id"],
            message: "同一问卷分组内的选项 ID 不得重复"
          });
        }
        optionIds.add(option.id);
        if (option.retiredAt && option.enabled) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["groups", groupIndex, "options", optionIndex, "enabled"],
            message: "已退役选项不能继续启用"
          });
        }
      });
    });
  });

export const adminRoleSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(2).max(60),
  systemRole: z.enum(ADMIN_SYSTEM_ROLES).optional(),
  permissions: z.array(z.enum(ADMIN_PERMISSION_CODES)).max(ADMIN_PERMISSION_CODES.length),
  immutable: z.boolean().default(false)
});

export const adminLoginSchema = z.object({
  username: z.string().trim().toLowerCase().min(3).max(60),
  password: z.string().min(12).max(200),
  totpCode: z.string().regex(/^\d{6}$/)
});

export const adminReauthSchema = z.object({
  password: z.string().min(12).max(200),
  totpCode: z.string().regex(/^\d{6}$/)
});

export const adminDemoLoginSchema = z.object({
  username: z.string().trim().toLowerCase().min(3).max(60)
});

export const adminAccountCreateSchema = z
  .object({
    identifierType: z.enum(ADMIN_IDENTITY_TYPES),
    identifier: z.string().trim().min(3).max(120),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9._-]{3,60}$/, "管理员用户名格式不正确"),
    displayName: z.string().trim().min(1).max(40),
    initialPassword: z
      .string()
      .min(12)
      .max(200)
      .refine((value) => /[a-z]/iu.test(value) && /\d/u.test(value), "初始密码至少包含一个字母和一个数字"),
    roleIds: z.array(z.string().min(1)).min(1).max(5),
    reason: z.string().trim().min(4).max(300)
  })
  .superRefine((value, context) => {
    if (
      value.identifierType === "CAMPUS_EMAIL" &&
      !/^\d{8}@mail\.sustech\.edu\.cn$/u.test(value.identifier.toLowerCase())
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identifier"],
        message: "请输入八位学号的南科大校园邮箱"
      });
    }
    if (value.identifierType === "WECHAT" && !/^[a-z][a-z0-9_-]{5,31}$/iu.test(value.identifier)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identifier"],
        message: "微信号应为 6 至 32 位，并以字母开头"
      });
    }
  });

const miniappAdminIdentitySchema = z
  .object({
    identifierType: z.enum(ADMIN_IDENTITY_TYPES),
    identifier: z.string().trim().min(3).max(120)
  })
  .superRefine((value, context) => {
    if (
      value.identifierType === "CAMPUS_EMAIL" &&
      !/^\d{8}@mail\.sustech\.edu\.cn$/u.test(value.identifier.toLowerCase())
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identifier"],
        message: "请输入八位学号的南科大校园邮箱"
      });
    }
    if (value.identifierType === "WECHAT" && !/^[a-z][a-z0-9_-]{5,31}$/iu.test(value.identifier)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identifier"],
        message: "微信号应为 6 至 32 位，并以字母开头"
      });
    }
  });

export const miniappAdminBootstrapRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^\d{8}@mail\.sustech\.edu\.cn$/u)
});

export const miniappAdminBootstrapConfirmSchema = miniappAdminBootstrapRequestSchema.extend({
  code: z.string().regex(/^\d{6}$/u)
});

export const miniappAdminInvitationCreateSchema = miniappAdminIdentitySchema.and(
  z.object({
    displayName: z.string().trim().min(1).max(40),
    roleIds: z.array(z.string().min(1)).min(1).max(5),
    reason: z.string().trim().min(4).max(300)
  })
);

export const miniappAdminInvitationActivateSchema = miniappAdminIdentitySchema.and(
  z.object({ code: z.string().regex(/^\d{6}$/u) })
);

export const adminQualificationCodeActivateSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z2-9]{10,20}$/u, "管理员资格码格式不正确")
});

export const adminRoleCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  permissions: z.array(z.enum(ADMIN_PERMISSION_CODES)).max(ADMIN_PERMISSION_CODES.length)
});

export const adminRoleBindingSchema = z.object({
  accountId: z.string().min(1),
  roleIds: z.array(z.string().min(1)).min(1).max(10),
  reason: z.string().trim().min(4).max(300)
});

export const adminStudentPatchSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  accountStatus: z.enum(["ACTIVE", "DISABLED", "DELETED"]).optional(),
  verificationStatus: z.enum(["UNVERIFIED", "PENDING", "VERIFIED", "EXPIRED", "DEMO_VERIFIED"]).optional(),
  cohort: z
    .string()
    .regex(/^\d{4}$/)
    .nullable()
    .optional(),
  studentNumber: z
    .string()
    .regex(/^\d{8}$/)
    .nullable()
    .optional(),
  profileStatus: profileStatusSchema.optional(),
  answers: roommateAnswersSchema.optional(),
  contactSettings: contactSettingsSchema.optional(),
  reason: z.string().trim().min(4).max(300)
});

export const allocationProposalRequestSchema = z
  .object({
    cohort: z.string().regex(/^\d{4}$/),
    lockedGroups: z
      .array(z.array(z.string().min(1)).min(4).max(5))
      .max(200)
      .default([]),
    pinnedPairs: z
      .array(z.tuple([z.string().min(1), z.string().min(1)]))
      .max(200)
      .default([]),
    forbiddenPairs: z
      .array(z.tuple([z.string().min(1), z.string().min(1)]))
      .max(500)
      .default([])
  })
  .superRefine((request, context) => {
    const lockedMembers = request.lockedGroups.flat();
    if (new Set(lockedMembers).size !== lockedMembers.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lockedGroups"],
        message: "同一学生不能出现在多个锁定组中"
      });
    }

    const normalizedPair = ([left, right]: [string, string]) => [left, right].sort().join("::");
    const pinned = new Set<string>();
    request.pinnedPairs.forEach((pair, index) => {
      if (pair[0] === pair[1]) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["pinnedPairs", index],
          message: "指定搭档不能是同一学生"
        });
      }
      const key = normalizedPair(pair);
      if (pinned.has(key)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["pinnedPairs", index],
          message: "指定搭档不能重复"
        });
      }
      pinned.add(key);
    });

    const forbidden = new Set<string>();
    request.forbiddenPairs.forEach((pair, index) => {
      if (pair[0] === pair[1]) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["forbiddenPairs", index],
          message: "禁止搭档不能是同一学生"
        });
      }
      const key = normalizedPair(pair);
      if (forbidden.has(key)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["forbiddenPairs", index],
          message: "禁止搭档不能重复"
        });
      }
      if (pinned.has(key)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["forbiddenPairs", index],
          message: "同一对学生不能同时指定和禁止搭档"
        });
      }
      forbidden.add(key);
    });
  });

export const allocationProposalGroupPatchSchema = z
  .object({
    memberIds: z
      .array(z.string().trim().min(1).max(120))
      .min(4)
      .max(5)
      .refine((memberIds) => new Set(memberIds).size === memberIds.length, {
        message: "每个分组必须包含四或五名不同学生"
      })
      .optional(),
    assignedDormArea: z.string().trim().min(1).max(120).nullable().optional(),
    assignedDormRoomId: z.string().trim().min(1).max(180).nullable().optional(),
    roomCode: z
      .string()
      .trim()
      .max(80)
      .transform((value) => value || null)
      .nullable()
      .optional(),
    reason: z.string().trim().min(4).max(200).optional()
  })
  .strict()
  .refine(
    (value) =>
      value.memberIds !== undefined ||
      value.assignedDormArea !== undefined ||
      value.assignedDormRoomId !== undefined ||
      value.roomCode !== undefined,
    { message: "至少提供一项需要修改的分组信息" }
  );

export const exportJobRequestSchema = z.object({
  dataset: z.enum(EXPORT_DATASETS),
  format: z.enum(["CSV", "XLSX", "ZIP"]),
  cohort: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
  includeSensitive: z.boolean().default(false),
  purpose: z.string().trim().min(4).max(200)
});
