declare const require: (name: string) => any;

const cloud = require("wx-server-sdk");
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  APP_RELEASES,
  ADMIN_PERMISSION_CODES,
  ADMIN_SYSTEM_ROLE_PERMISSIONS,
  allocationProposalGroupPatchSchema,
  allocationProposalRequestSchema,
  EXPORT_DATASETS,
  appRuntimeConfigurationSchema,
  adminFreshmanActivationCodeCreateSchema,
  adminFreshmanActivationCodeRevokeSchema,
  adminStudentPatchSchema,
  adminRoleBindingSchema,
  adminRoleCreateSchema,
  adminQualificationCodeActivateSchema,
  collectUsedQuestionnaireOptionIds,
  consentSchema,
  createDefaultRuntimeConfiguration,
  defaultQuestionnaireDefinition,
  defaultVisibility,
  dormArrangementSnapshotSchema,
  dormClaimControlPatchSchema,
  dormClaimControlSchema,
  filterRoommateProfile,
  findRemovedUsedQuestionnaireOptions,
  freshmanActivationCodeActivateSchema,
  freshmanEmailVerificationConfirmSchema,
  freshmanEmailVerificationRequestSchema,
  freshmanIdCardVerificationSchema,
  freshmanManualReviewCreateSchema,
  freshmanManualReviewDecisionSchema,
  invitationCreateSchema,
  matchingConfigurationSchema,
  PRIVACY_POLICY_VERSION,
  mergeAppReleases,
  miniappAdminBootstrapConfirmSchema,
  miniappAdminBootstrapRequestSchema,
  miniappAdminInvitationActivateSchema,
  miniappAdminInvitationCreateSchema,
  normalizeContactSettings,
  normalizeContactSettingsForStorage,
  normalizeRuntimeConfiguration,
  normalizeRoommateAnswers,
  profilePatchSchema,
  questionnaireDefinitionSchema,
  reportCreateSchema,
  reportPatchSchema,
  roommateProfilePutSchema,
  USER_SERVICE_AGREEMENT_VERSION,
  type AdminPermissionCode,
  type AdminRole,
  type AppRuntimeConfiguration,
  type DormArrangementSnapshot,
  type DormClaimAvailability,
  type DormClaimControl,
  type ExportDataset,
  type FreshmanVerificationMethod,
  type MatchingConfiguration,
  type MiniappAdminAccess,
  type PublicRoommateProfile,
  type QuestionnaireDefinition,
  type RelationshipState
} from "@zhiren-hub/contracts";
import {
  buildDormGroupQuotaAvailability,
  createAllocationProposal,
  createDefaultDormClaimControl,
  defaultMatchingConfiguration,
  matchGroup,
  matchProfiles,
  rankProfiles,
  recommendDormRoomsForGroups,
  resolveDormGroupLimit,
  summarizeDormAreaPreferences,
  validateDormClaimMembers,
  validateDormGroupMembers,
  type MatchingProfile
} from "@zhiren-hub/matching";
import { buildCloudAdminExport } from "./adminExports";
import {
  createOtpMailProvider,
  generateFreshmanActivationCode,
  generateOtp,
  hashCampusEmail,
  hashFreshmanActivationCode,
  hashIdCard,
  hashPhone,
  hashQualificationCode,
  hashOtp,
  maskCampusEmail,
  normalizeStudentName,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_MS,
  OTP_TTL_MS,
  verifyOtp
} from "../../../../api/src/services/freshmanVerification";

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

type Document = Record<string, any>;
type Event = { method?: string; path?: string; data?: any; token?: string };

const ENABLE_DEMO_AUTH = process.env.ZHIRENHUB_ENABLE_DEMO_AUTH === "true";
const CURRENT_COHORT = process.env.CURRENT_FRESHMAN_COHORT || "2026";
const CONFIGURED_EMAIL_PEPPER = process.env.CAMPUS_EMAIL_HASH_PEPPER || "";
const CONFIGURED_PHONE_PEPPER = process.env.FRESHMAN_PHONE_HASH_PEPPER || "";
const CONFIGURED_ID_CARD_PEPPER = process.env.FRESHMAN_ID_CARD_HASH_PEPPER || "";
const CONFIGURED_OTP_SECRET = process.env.OTP_HASH_SECRET || "";
const EMAIL_PEPPER =
  CONFIGURED_EMAIL_PEPPER || (ENABLE_DEMO_AUTH ? "zhirenhub-cloud-prototype-email-pepper" : "");
const PHONE_PEPPER =
  CONFIGURED_PHONE_PEPPER || (ENABLE_DEMO_AUTH ? "zhirenhub-cloud-prototype-phone-pepper" : "");
const ID_CARD_PEPPER =
  CONFIGURED_ID_CARD_PEPPER || (ENABLE_DEMO_AUTH ? "zhirenhub-cloud-prototype-id-card-pepper" : "");
const OTP_SECRET = CONFIGURED_OTP_SECRET || (ENABLE_DEMO_AUTH ? "zhirenhub-cloud-prototype-otp-secret" : "");
const ADMIN_IDENTITY_PEPPER =
  process.env.ADMIN_IDENTITY_HASH_PEPPER ||
  EMAIL_PEPPER ||
  (ENABLE_DEMO_AUTH ? "zhirenhub-cloud-prototype-admin-identity" : "");
const ROOT_ADMIN_EMAIL_HASH = process.env.ZHIRENHUB_ROOT_ADMIN_EMAIL_HASH || "";
const ROOT_ADMIN_WECHAT_HASH = process.env.ZHIRENHUB_ROOT_ADMIN_WECHAT_HASH || "";
const REAL_AUTH_PROVIDER = "WECHAT_OPENID";
const ADMIN_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const C = {
  users: "zhiren_users",
  identities: "zhiren_auth_identities",
  students: "zhiren_student_profiles",
  studentIdentities: "zhiren_student_identities",
  eligibility: "zhiren_freshman_eligibility",
  freshmanActivationCodes: "zhiren_freshman_activation_codes",
  challenges: "zhiren_verification_challenges",
  verificationReviews: "zhiren_freshman_verification_reviews",
  consents: "zhiren_consents",
  profiles: "zhiren_roommate_profiles",
  matchSnapshots: "zhiren_match_snapshots",
  invitations: "zhiren_match_invitations",
  favorites: "zhiren_favorites",
  blocks: "zhiren_blocks",
  groups: "zhiren_roommate_groups",
  groupMemberships: "zhiren_roommate_group_memberships",
  dormRoomClaims: "zhiren_dorm_room_claims",
  matchingConfigs: "zhiren_matching_configs",
  questionnaireConfigs: "zhiren_questionnaire_configs",
  dormAreas: "zhiren_dorm_areas",
  allocationProposals: "zhiren_allocation_proposals",
  adminAccounts: "zhiren_admin_accounts",
  adminRoles: "zhiren_admin_roles",
  adminRoleBindings: "zhiren_admin_role_bindings",
  adminQualificationCodes: "zhiren_admin_qualification_codes",
  auditLogs: "zhiren_audit_logs",
  exportJobs: "zhiren_export_jobs",
  organizations: "zhiren_organizations",
  workRecords: "zhiren_work_records",
  files: "zhiren_files",
  notifications: "zhiren_notifications",
  reports: "zhiren_reports",
  releases: "zhiren_app_releases",
  systemSettings: "zhiren_system_settings"
} as const;

const otpHashSecretConfigured = ENABLE_DEMO_AUTH || CONFIGURED_OTP_SECRET.length >= 24;
const idCardRosterConfigured = ENABLE_DEMO_AUTH || CONFIGURED_ID_CARD_PEPPER.length >= 24;
const campusEmailVerificationConfigured =
  ENABLE_DEMO_AUTH ||
  (CONFIGURED_EMAIL_PEPPER.length >= 24 &&
    CONFIGURED_OTP_SECRET.length >= 24 &&
    CONFIGURED_EMAIL_PEPPER !== CONFIGURED_OTP_SECRET);
const otpMail =
  otpHashSecretConfigured && campusEmailVerificationConfigured
    ? createOtpMailProvider({
        production: !ENABLE_DEMO_AUTH,
        secretId: process.env.ZHIRENHUB_TENCENT_SECRET_ID || "",
        secretKey: process.env.ZHIRENHUB_TENCENT_SECRET_KEY || "",
        region: process.env.TENCENT_SES_REGION || "ap-guangzhou",
        from: process.env.TENCENT_SES_FROM || "",
        templateId: process.env.TENCENT_SES_TEMPLATE_ID || "",
        subject: process.env.TENCENT_SES_SUBJECT || "致仁Hub 验证码"
      })
    : null;

const personas = [
  {
    id: "ordinary-student-1",
    label: "普通学生",
    displayName: "测试1",
    role: "STUDENT",
    userId: "cloud-user-lin"
  },
  {
    id: "ordinary-student-2",
    label: "普通学生",
    displayName: "测试2",
    role: "STUDENT",
    userId: "cloud-user-chen"
  },
  {
    id: "ordinary-student-3",
    label: "普通学生",
    displayName: "测试3",
    role: "STUDENT",
    userId: "cloud-user-wen"
  },
  {
    id: "department-lead",
    label: "学生组织部长",
    displayName: "测试4",
    role: "STUDENT",
    userId: "cloud-user-zhou"
  },
  {
    id: "org-owner",
    label: "学生组织负责人",
    displayName: "测试5",
    role: "STUDENT",
    userId: "cloud-user-xu"
  },
  {
    id: "platform-admin",
    label: "平台管理员",
    displayName: "Demo Admin",
    role: "PLATFORM_ADMIN",
    userId: "cloud-user-admin"
  }
];

const tags = (...optionIds: string[]) => ({ optionIds, customTags: [] });
const DEMO_SEED_REVISION = 11;
const LEGACY_DEMO_DOCUMENT_IDS = new Set([
  ...personas.map((persona) => persona.userId),
  ...personas.map((persona) => `demo-consent-${persona.userId}`),
  ...personas.map((_, index) => `demo-eligibility-${index + 1}`),
  "cloud-org-union",
  "cloud-work-1",
  "cloud-file-1"
]);
const demoProfiles = [
  {
    userId: "cloud-user-lin",
    nickname: "测试1",
    answers: {
      nickname: "测试1",
      grade: CURRENT_COHORT,
      residentialCollege: "致仁书院",
      intro: "早睡早起，偏安静学习型。当前展示内容为原型演示数据。",
      preferredAreas: ["liyuan"],
      acceptableAreas: ["liyuan", "hupan"],
      weekdayWakeRange: { startMinute: 420, endMinute: 450 },
      weekdaySleepRange: { startMinute: 1380, endMinute: 1410 },
      tidiness: 5,
      noiseSensitivity: 4,
      acTemperature: 25,
      dormSoundHabit: "CONTROLLED" as const,
      interests: tags("interest_1", "interest_3", "interest_14"),
      studyAtmospheres: tags("silent", "independent")
    }
  },
  {
    userId: "cloud-user-chen",
    nickname: "测试2",
    answers: {
      nickname: "测试2",
      grade: CURRENT_COHORT,
      residentialCollege: "致仁书院",
      intro: "夜间效率更高，会使用耳机并控制音量。当前展示内容为原型演示数据。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["hupan"],
      weekdayWakeRange: { startMinute: 555, endMinute: 600 },
      weekdaySleepRange: { startMinute: 1500, endMinute: 1560 },
      tidiness: 3,
      noiseSensitivity: 2,
      acTemperature: 23,
      dormSoundHabit: "FREQUENT" as const,
      interests: tags("interest_9", "interest_7", "interest_11"),
      studyAtmospheres: tags("discussion", "independent")
    }
  },
  {
    userId: "cloud-user-wen",
    nickname: "测试3",
    answers: {
      nickname: "测试3",
      grade: CURRENT_COHORT,
      residentialCollege: "致仁书院",
      intro: "尊重彼此作息，公共事务会及时沟通。当前展示内容为原型演示数据。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["liyuan", "hupan"],
      weekdayWakeRange: { startMinute: 480, endMinute: 525 },
      weekdaySleepRange: { startMinute: 1440, endMinute: 1500 },
      tidiness: 4,
      noiseSensitivity: 3,
      acTemperature: 24,
      dormSoundHabit: "CONTROLLED" as const,
      interests: tags("interest_2", "interest_7", "interest_14"),
      studyAtmospheres: tags("silent", "discussion")
    }
  },
  {
    userId: "cloud-user-zhou",
    nickname: "测试4",
    answers: {
      nickname: "测试4",
      grade: CURRENT_COHORT,
      residentialCollege: "致仁书院",
      intro: "重视沟通，也愿意共同维护公共空间。当前展示内容为原型演示数据。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["hupan", "liyuan"],
      weekdayWakeRange: { startMinute: 450, endMinute: 480 },
      weekdaySleepRange: { startMinute: 1410, endMinute: 1455 },
      tidiness: 4,
      noiseSensitivity: 3,
      acTemperature: 24,
      dormSoundHabit: "CONTROLLED" as const,
      interests: { optionIds: ["interest_18", "interest_20"], customTags: ["辩论"] }
    }
  },
  {
    userId: "cloud-user-xu",
    nickname: "测试5",
    answers: {
      nickname: "测试5",
      grade: CURRENT_COHORT,
      residentialCollege: "致仁书院",
      intro: "作息规律，愿意提前沟通公共空间安排。当前展示内容为原型演示数据。",
      preferredAreas: ["liyuan"],
      acceptableAreas: ["liyuan", "hupan"],
      weekdayWakeRange: { startMinute: 465, endMinute: 495 },
      weekdaySleepRange: { startMinute: 1425, endMinute: 1470 },
      tidiness: 4,
      noiseSensitivity: 3,
      acTemperature: 26,
      dormSoundHabit: "QUIET" as const,
      interests: tags("interest_3", "interest_8", "interest_16"),
      communicationStyles: tags("direct", "calm")
    }
  }
];

class ApiFailure extends Error {
  constructor(
    public code: string,
    message: string,
    public details: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

function ok(data: unknown, meta?: Record<string, unknown>) {
  return { data, ...(meta ? { meta } : {}) };
}

function error(code: string, message: string, details: Record<string, unknown> = {}) {
  return { error: { code, message, details } };
}

function id(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeId(value: unknown) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
}

function isoTimestamp(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function profileUserText(answers: Document, contactSettings: Document): string[] {
  const values: unknown[] = [
    answers.intendedMajor,
    answers.intro,
    answers.roommateBoundary,
    answers.otherNotes
  ];
  for (const key of [
    "interests",
    "sportFrequencies",
    "gameFrequencies",
    "studyTimes",
    "studyAtmospheres",
    "personalityTraits",
    "conflictStyles"
  ]) {
    const selection = answers[key];
    if (selection && Array.isArray(selection.customTags)) values.push(...selection.customTags);
  }
  for (const method of Array.isArray(contactSettings.methods) ? contactSettings.methods : []) {
    if (method?.type === "OTHER") values.push(method.label);
  }
  return values.filter((value): value is string => typeof value === "string");
}

async function assertSafeUserText(openid: string, values: unknown[]) {
  const content = [...new Set(values)]
    .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    .map((value) => value.trim())
    .join("\n")
    .slice(0, 2_000);
  if (!content) return;

  const check = cloud.openapi?.security?.msgSecCheck;
  if (typeof check !== "function") {
    if (ENABLE_DEMO_AUTH) return;
    throw new ApiFailure("SERVICE_NOT_CONFIGURED", "内容安全检查暂不可用，请稍后重试");
  }

  try {
    const result = await check({
      content,
      version: 2,
      scene: 2,
      openid
    });
    const suggestion = String(result?.result?.suggest || "").toLowerCase();
    if (Number(result?.errCode || 0) === 87014 || ["risky", "review"].includes(suggestion)) {
      throw new ApiFailure("CONTENT_REJECTED", "内容未通过安全检查，请修改后重试");
    }
    if (Number(result?.errCode || 0) !== 0) {
      throw new ApiFailure("CONTENT_CHECK_FAILED", "内容安全检查暂时不可用，请稍后重试");
    }
  } catch (cause) {
    if (cause instanceof ApiFailure) throw cause;
    throw new ApiFailure("CONTENT_CHECK_FAILED", "内容安全检查暂时不可用，请稍后重试");
  }
}

function withoutId(document: Document) {
  const { _id, ...data } = document;
  return data;
}

async function setDoc(collection: string, documentId: string, data: Document) {
  await db
    .collection(collection)
    .doc(documentId)
    .set({ data: withoutId(data) });
}

async function patchDoc(collection: string, documentId: string, data: Document) {
  await db
    .collection(collection)
    .doc(documentId)
    .update({ data: withoutId(data) });
}

async function conditionalPatchDocs(collection: string, query: Document, data: Document): Promise<number> {
  const result = await db
    .collection(collection)
    .where(query)
    .update({ data: withoutId(data) });
  return Number(result?.stats?.updated ?? result?.updated ?? 0);
}

async function removeDoc(collection: string, documentId: string) {
  await db.collection(collection).doc(documentId).remove();
}

async function getDoc(collection: string, documentId: string): Promise<Document | null> {
  return db
    .collection(collection)
    .doc(documentId)
    .get()
    .then((result: any) => result.data)
    .catch(() => null);
}

async function getTransactionDoc(transaction: any, collection: string, documentId: string) {
  return transaction
    .collection(collection)
    .doc(documentId)
    .get()
    .then((result: any) => result.data)
    .catch(() => null);
}

const QUERY_BATCH_SIZE = 100;
const QUERY_MAX_DOCUMENTS = 10_000;

async function collectQuery(query: any): Promise<Document[]> {
  const documents: Document[] = [];
  for (let offset = 0; offset < QUERY_MAX_DOCUMENTS; offset += QUERY_BATCH_SIZE) {
    let pageQuery = query.limit(QUERY_BATCH_SIZE);
    if (offset > 0) pageQuery = pageQuery.skip(offset);
    const result = await pageQuery.get();
    const page = result.data || [];
    documents.push(...page);
    if (page.length < QUERY_BATCH_SIZE) return documents;
  }
  throw new ApiFailure("INTERNAL_ERROR", `集合查询超过安全上限 ${QUERY_MAX_DOCUMENTS}，请增加服务端筛选条件`);
}

async function allDocs(collection: string): Promise<Document[]> {
  return collectQuery(db.collection(collection));
}

async function exactDocs(collection: string, query: Document): Promise<Document[]> {
  return collectQuery(db.collection(collection).where(query));
}

async function findIdentity(provider: string, providerUserId: string) {
  const rows = await exactDocs(C.identities, { provider, providerUserId });
  return rows[0] || null;
}

async function upsertDemoDocument(collection: string, documentId: string, document: Document) {
  const existing = await getDoc(collection, documentId);
  if (!existing) {
    await setDoc(collection, documentId, document);
    return;
  }
  if (existing.isDemo !== true && !LEGACY_DEMO_DOCUMENT_IDS.has(documentId)) return;

  const { createdAt, ...updates } = document;
  await patchDoc(collection, documentId, {
    ...updates,
    ...(!existing.createdAt && createdAt ? { createdAt } : {})
  });
}

async function seedDefaultDocument(
  collection: string,
  query: Document,
  preferredDocumentId: string,
  document: Document
) {
  const existing = (await exactDocs(collection, query))[0];
  if (!existing) {
    await upsertDemoDocument(collection, preferredDocumentId, document);
    return;
  }
  if (existing.isDemo === true || LEGACY_DEMO_DOCUMENT_IDS.has(existing._id)) {
    await upsertDemoDocument(collection, existing._id, document);
  }
}

async function seedMissingDocument(
  collection: string,
  query: Document,
  preferredDocumentId: string,
  document: Document
) {
  if ((await exactDocs(collection, query))[0] || (await getDoc(collection, preferredDocumentId))) return;
  await setDoc(collection, preferredDocumentId, document);
}

async function ensureDemoSeed() {
  if (!ENABLE_DEMO_AUTH) return;
  const version = APP_RELEASES[0]?.version || "0.0.1";
  const markerId = `demo-seed-${normalizeId(version)}-r${DEMO_SEED_REVISION}`;
  if (await getDoc(C.systemSettings, markerId)) return;

  await Promise.all(
    personas.flatMap((persona, index) => {
      const now = new Date();
      const email = `${12610001 + index}@mail.sustech.edu.cn`;
      const phone = `1380000${String(index + 1).padStart(4, "0")}`;
      return [
        upsertDemoDocument(C.users, persona.userId, {
          displayName: persona.displayName,
          role: persona.role,
          demoLabel: persona.id,
          status: "ACTIVE",
          isDemo: true,
          createdAt: now,
          updatedAt: now
        }),
        upsertDemoDocument(C.students, persona.userId, {
          userId: persona.userId,
          grade: CURRENT_COHORT,
          province: "广东省",
          gender: "MALE",
          residentialCollege: "致仁书院",
          realName: persona.displayName,
          verificationStatus: "DEMO_VERIFIED",
          phoneLast4: phone.slice(-4),
          verificationMethod: "DEMO",
          freshmanCohort: CURRENT_COHORT,
          verifiedAt: now,
          contactSettings: {
            methods: [
              { type: "WECHAT", value: `demo_${persona.userId.replace("cloud-user-", "")}` },
              { type: "QQ", value: `20${String(index + 1).padStart(7, "0")}` }
            ],
            preferredType: "WECHAT",
            visibility: "VERIFIED_FRESHMEN",
            consentedAt: now.toISOString()
          },
          isDemo: true,
          createdAt: now,
          updatedAt: now
        }),
        upsertDemoDocument(C.studentIdentities, `demo-identity-${persona.userId}`, {
          userId: persona.userId,
          studentNumber: String(12610001 + index),
          realName: persona.displayName,
          emailHash: hashCampusEmail(email, EMAIL_PEPPER),
          phoneHash: hashPhone(phone, PHONE_PEPPER),
          phoneLast4: phone.slice(-4),
          cohort: CURRENT_COHORT,
          verificationMethod: "DEMO",
          verificationStatus: "VERIFIED",
          accountStatus: "ACTIVE",
          verifiedAt: now,
          isDemo: true,
          createdAt: now,
          updatedAt: now
        }),
        upsertDemoDocument(C.consents, `demo-consent-${persona.userId}`, {
          userId: persona.userId,
          policyKey: "roommate_matching",
          policyVersion: "0.5.0",
          acceptedAt: now,
          revokedAt: null,
          isDemo: true,
          createdAt: now
        }),
        upsertDemoDocument(C.consents, `demo-consent-service-${persona.userId}`, {
          userId: persona.userId,
          policyKey: "user_service_agreement",
          policyVersion: USER_SERVICE_AGREEMENT_VERSION,
          acceptedAt: now,
          revokedAt: null,
          isDemo: true,
          createdAt: now
        }),
        upsertDemoDocument(C.consents, `demo-consent-privacy-${persona.userId}`, {
          userId: persona.userId,
          policyKey: "privacy_policy",
          policyVersion: PRIVACY_POLICY_VERSION,
          acceptedAt: now,
          revokedAt: null,
          isDemo: true,
          createdAt: now
        }),
        upsertDemoDocument(C.eligibility, `demo-eligibility-${index + 1}`, {
          emailHash: hashCampusEmail(email, EMAIL_PEPPER),
          studentNumber: String(12610001 + index),
          realName: persona.displayName,
          nameNormalized: normalizeStudentName(persona.displayName),
          phoneHash: hashPhone(phone, PHONE_PEPPER),
          phoneLast4: phone.slice(-4),
          cohort: CURRENT_COHORT,
          residentialCollege: "致仁书院",
          active: true,
          isDemo: true,
          importedAt: now
        })
      ];
    })
  );

  await Promise.all(
    demoProfiles.map((profile) =>
      upsertDemoDocument(C.profiles, profile.userId, {
        userId: profile.userId,
        status: "PUBLISHED",
        schemaVersion: 2,
        nickname: profile.nickname,
        answers: { province: "广东省", gender: "MALE", ...profile.answers },
        visibility: defaultVisibility,
        isDemo: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        publishedAt: new Date()
      })
    )
  );

  await Promise.all([
    upsertDemoDocument(C.organizations, "cloud-org-union", {
      name: "致仁书院学生会",
      description: "Demo 组织，不代表真实官方信息。",
      recruitmentStatus: "OPEN",
      isDemo: true
    }),
    upsertDemoDocument(C.workRecords, "cloud-work-1", {
      title: "Demo 例会记录",
      type: "MEETING",
      organizationId: "cloud-org-union",
      summary: "当前展示内容为原型演示数据。",
      isDemo: true,
      createdAt: new Date()
    }),
    upsertDemoDocument(C.files, "cloud-file-1", {
      displayName: "CloudBase Demo 文件.pdf",
      size: 20480,
      storageProvider: "CLOUD_STORAGE_STUB",
      visibility: "ORGANIZATION",
      isDemo: true,
      createdAt: new Date()
    }),
    seedDefaultDocument(
      C.matchingConfigs,
      { version: defaultMatchingConfiguration.version, cohort: CURRENT_COHORT },
      `matching-config-${normalizeId(defaultMatchingConfiguration.version)}`,
      {
        ...defaultMatchingConfiguration,
        cohort: CURRENT_COHORT,
        status: "PUBLISHED",
        createdById: "cloud-user-admin",
        publishedById: "cloud-user-admin",
        createdAt: new Date(),
        publishedAt: new Date(),
        isDemo: true
      }
    ),
    seedDefaultDocument(
      C.questionnaireConfigs,
      { version: defaultQuestionnaireDefinition.version, cohort: CURRENT_COHORT },
      `questionnaire-config-${normalizeId(defaultQuestionnaireDefinition.version)}`,
      {
        ...defaultQuestionnaireDefinition,
        cohort: CURRENT_COHORT,
        status: "PUBLISHED",
        createdById: "cloud-user-admin",
        publishedById: "cloud-user-admin",
        createdAt: new Date(),
        publishedAt: new Date(),
        isDemo: true
      }
    ),
    ...Object.entries(ADMIN_SYSTEM_ROLE_PERMISSIONS).map(([role, permissions]) =>
      seedDefaultDocument(C.adminRoles, { systemRole: role }, `system-role-${role.toLowerCase()}`, {
        name: role,
        systemRole: role,
        permissions,
        isSystem: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        isDemo: true
      })
    ),
    upsertDemoDocument(C.adminAccounts, "demo-admin-account", {
      userId: "cloud-user-admin",
      displayName: "Demo Admin",
      identityType: "WECHAT",
      identityHash: hashAdminIdentifier("WECHAT", "demo_admin"),
      identityMasked: "de***in",
      status: "ACTIVE",
      isRoot: true,
      activatedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      isDemo: true
    }),
    upsertDemoDocument(C.adminRoleBindings, "demo-admin-super-binding", {
      accountId: "demo-admin-account",
      roleId: "system-role-super_admin",
      createdAt: new Date(),
      isDemo: true
    }),
    ...[
      ["hupan", "湖畔", 208, 52],
      ["liyuan", "荔园2栋", 45, 9]
    ].map(([areaId, name, capacity, groupLimit], order) =>
      seedMissingDocument(C.dormAreas, { areaId, cohort: CURRENT_COHORT }, `dorm-area-${areaId}`, {
        areaId,
        name,
        cohort: CURRENT_COHORT,
        capacity,
        groupLimit,
        enabled: true,
        order,
        note: "四人寝与五人寝组数上限可由小程序管理员动态调整。",
        createdAt: new Date(),
        updatedAt: new Date(),
        isDemo: true
      })
    ),
    seedDefaultDocument(C.systemSettings, { key: "feature-flags" }, "feature-flags", {
      key: "feature-flags",
      roommateMatching: true,
      organizations: false,
      files: false,
      workRecords: false,
      notifications: false,
      updatedAt: new Date(),
      isDemo: true
    }),
    seedDefaultDocument(C.systemSettings, { key: "runtime-config-1" }, "runtime-config-1", {
      ...createDefaultRuntimeConfiguration(CURRENT_COHORT),
      key: "runtime-config-1",
      createdById: "cloud-user-admin",
      publishedById: "cloud-user-admin",
      createdAt: new Date(),
      publishedAt: new Date(),
      updatedAt: new Date(),
      isDemo: true
    })
  ]);
  await setDoc(C.systemSettings, markerId, { key: markerId, version, completedAt: new Date(), isDemo: true });
}

async function buildCloudActor(userId: string) {
  const user = await getDoc(C.users, userId);
  if (!user || user.status !== "ACTIVE") return null;
  return {
    id: user._id || user.id || userId,
    displayName: user.displayName || "致仁同学",
    platformRole: user.role || user.platformRole || "STUDENT",
    memberships: []
  };
}

async function getOrCreateWechatActor(wxContext: Document, profile: Document = {}) {
  const openid = wxContext?.OPENID;
  if (!openid)
    throw new ApiFailure("AUTH_NOT_CONFIGURED", "无法获取微信 OpenID，请确认云环境与 AppID 已配置");
  const safeOpenid = normalizeId(openid);
  const existingIdentity = await findIdentity(REAL_AUTH_PROVIDER, openid);
  if (existingIdentity) {
    const actor = await buildCloudActor(existingIdentity.userId);
    if (!actor) throw new ApiFailure("FORBIDDEN", "账号已被停用，请联系管理员");
    return actor;
  }

  const userId = `wx-user-${safeOpenid}`;
  const now = new Date();
  await setDoc(C.users, userId, {
    displayName: profile.displayName || `致仁同学${safeOpenid.slice(-4)}`,
    role: "STUDENT",
    status: "ACTIVE",
    isDemo: false,
    avatarSeed: safeOpenid.slice(-12),
    createdAt: now,
    updatedAt: now
  });
  await setDoc(C.identities, `identity-wechat-openid-${safeOpenid}`, {
    userId,
    provider: REAL_AUTH_PROVIDER,
    providerUserId: openid,
    unionId: wxContext.UNIONID || "",
    appId: wxContext.APPID || "",
    boundAt: now,
    createdAt: now
  });
  await setDoc(C.students, userId, {
    userId,
    residentialCollege: "致仁书院",
    verificationStatus: "UNVERIFIED",
    contactSettings: {
      methods: [],
      preferredType: null,
      visibility: "VERIFIED_FRESHMEN",
      consentedAt: null
    },
    createdAt: now,
    updatedAt: now
  });
  return buildCloudActor(userId);
}

async function actorFromToken(token: string, wxContext: Document) {
  if (!token) return null;
  if (token.startsWith("cloud:")) {
    const userId = token.slice(6);
    if (!wxContext?.OPENID || !userId) return null;
    const identity = await findIdentity(REAL_AUTH_PROVIDER, wxContext.OPENID);
    if (!identity || identity.userId !== userId) return null;
    return buildCloudActor(userId);
  }
  if (!ENABLE_DEMO_AUTH || !token.startsWith("dev:")) return null;
  const persona = personas.find((item) => item.userId === token.slice(4));
  return persona
    ? { id: persona.userId, displayName: persona.displayName, platformRole: persona.role, memberships: [] }
    : null;
}

function isCurrentFreshman(student: Document | null, identity: Document | null) {
  if (!student || !identity) return false;
  const profileIsVerified =
    student.verificationStatus === "VERIFIED" ||
    (student.verificationStatus === "DEMO_VERIFIED" && ENABLE_DEMO_AUTH);
  const identityStatus = identity.status || identity.accountStatus;
  const verificationMethod = identity.verificationMethod || student.verificationMethod;
  const methodIsAllowed =
    ["ID_CARD", "WECHAT_PHONE", "CAMPUS_EMAIL", "ACTIVATION_CODE", "ADMIN_REVIEW", "ROSTER_PHONE"].includes(
      verificationMethod
    ) ||
    (verificationMethod === "DEMO" && ENABLE_DEMO_AUTH);
  return Boolean(
    profileIsVerified &&
      methodIsAllowed &&
      student.freshmanCohort === CURRENT_COHORT &&
      identity.verificationStatus === "VERIFIED" &&
      identity.cohort === CURRENT_COHORT &&
      identityStatus === "ACTIVE" &&
      identity.verifiedAt
  );
}

async function getStudentIdentity(userId: string) {
  return (await exactDocs(C.studentIdentities, { userId }))[0] || null;
}

async function isEligibleFreshmanUser(userId: string) {
  const [user, student, identity] = await Promise.all([
    getDoc(C.users, userId),
    getDoc(C.students, userId),
    getStudentIdentity(userId)
  ]);
  return Boolean(user?.status === "ACTIVE" && isCurrentFreshman(student, identity));
}

async function requireFreshman(userId: string) {
  const [user, student, identity] = await Promise.all([
    getDoc(C.users, userId),
    getDoc(C.students, userId),
    getStudentIdentity(userId)
  ]);
  if (user?.status !== "ACTIVE" || !isCurrentFreshman(student, identity))
    throw new ApiFailure("VERIFICATION_REQUIRED", "请先完成当届本科新生认证");
  return student!;
}

async function requireConsent(userId: string) {
  const rows = await exactDocs(C.consents, { userId, policyKey: "roommate_matching" });
  if (!rows.some((row) => row.acceptedAt && !row.revokedAt))
    throw new ApiFailure("FORBIDDEN", "请先阅读并同意舍友匹配规则");
}

async function requireIdentityPolicyConsents(userId: string) {
  const rows = await exactDocs(C.consents, { userId });
  const hasCurrentServiceConsent = rows.some(
    (row) =>
      row.policyKey === "user_service_agreement" &&
      row.policyVersion === USER_SERVICE_AGREEMENT_VERSION &&
      row.acceptedAt &&
      !row.revokedAt
  );
  const hasCurrentPrivacyConsent = rows.some(
    (row) =>
      row.policyKey === "privacy_policy" &&
      row.policyVersion === PRIVACY_POLICY_VERSION &&
      row.acceptedAt &&
      !row.revokedAt
  );
  if (!hasCurrentServiceConsent || !hasCurrentPrivacyConsent)
    throw new ApiFailure("FORBIDDEN", "请先阅读并同意用户服务协议和隐私保护指引");
}

async function getPublishedMatchingConfiguration(): Promise<MatchingConfiguration> {
  const rows = (await allDocs(C.matchingConfigs))
    .filter((row) => row.status === "PUBLISHED" && row.cohort === CURRENT_COHORT)
    .sort(
      (a, b) => +new Date(b.publishedAt || b.updatedAt || 0) - +new Date(a.publishedAt || a.updatedAt || 0)
    );
  for (const row of rows) {
    const parsed = matchingConfigurationSchema.safeParse(row);
    if (parsed.success) return parsed.data;
  }
  return { ...defaultMatchingConfiguration, cohort: CURRENT_COHORT };
}

async function getDormArrangementSnapshot(cohort = CURRENT_COHORT): Promise<DormArrangementSnapshot | null> {
  const setting = (await exactDocs(C.systemSettings, { key: `dorm.arrangement.${cohort}` }))[0];
  const parsed = dormArrangementSnapshotSchema.safeParse(setting?.value);
  return parsed.success ? parsed.data : null;
}

function dormClaimControlDocumentId(cohort = CURRENT_COHORT) {
  return `dorm-claim-control-${cohort}`;
}

function dormRoomClaimDocumentId(roomId: string) {
  return `dorm-claim-${createHash("sha256").update(roomId).digest("hex").slice(0, 40)}`;
}

function dormQuotaSlotId(areaId: "hupan" | "liyuan", slot: number, cohort = CURRENT_COHORT) {
  return `quota:${cohort}:${areaId}:${slot}`;
}

function parseDormClaimControlDocument(document: Document | null | undefined) {
  return dormClaimControlSchema.safeParse(
    document
      ? {
          cohort: document.cohort,
          enabled: document.enabled,
          closedMessage: document.closedMessage,
          ...(document.updatedAt ? { updatedAt: new Date(document.updatedAt).toISOString() } : {}),
          ...(document.updatedById ? { updatedById: document.updatedById } : {})
        }
      : null
  );
}

async function getDormClaimControl(cohort = CURRENT_COHORT): Promise<DormClaimControl> {
  const document = await getDoc(C.systemSettings, dormClaimControlDocumentId(cohort));
  const parsed = parseDormClaimControlDocument(document);
  return parsed.success ? parsed.data : createDefaultDormClaimControl(cohort);
}

async function getDormClaimAvailability(cohort = CURRENT_COHORT): Promise<DormClaimAvailability> {
  const [areas, control, groups] = await Promise.all([
    allDocs(C.dormAreas),
    getDormClaimControl(cohort),
    allDocs(C.groups)
  ]);
  return buildDormGroupQuotaAvailability(
    areas
      .filter((area) => !area.cohort || area.cohort === cohort)
      .map((area) => ({
        areaId: area.areaId,
        groupLimit: area.groupLimit,
        capacity: area.capacity,
        enabled: area.enabled,
        status: area.status
      })),
    groups
      .filter((group) => !group.deletedAt && group.status === "LOCKED")
      .map((group) => (Array.isArray(group.memberIds) ? group.memberIds.length : 0)),
    control
  );
}

function dormClaimValidationMessage(error: unknown) {
  const code = error instanceof Error ? error.message : String(error);
  if (code === "DORM_CLAIM_GENDER_REQUIRED") return "所有成员都需要先完善性别信息";
  if (code === "DORM_CLAIM_MIXED_GENDER") return "同一舍友小组只能由同性同学组成";
  if (code === "DORM_CLAIM_FIVE_MALE_ONLY") return "荔园2栋五人寝仅允许全体男生组队";
  if (code === "DORM_CLAIM_AREA_NOT_ACCEPTED:hupan")
    return "四人小组将进入湖畔，请先确认所有成员均选择或接受湖畔";
  if (code === "DORM_CLAIM_AREA_NOT_ACCEPTED:liyuan")
    return "五人小组将进入荔园2栋，请先确认所有成员均选择或接受荔园2栋";
  return "当前小组不符合抢宿舍规则";
}

function dormClaimMembersFromDocuments(profiles: Document[], students: Document[]) {
  const studentsByUserId = new Map(students.map((student) => [student.userId || student._id, student]));
  return profiles.map((profile) => {
    const answers = normalizeRoommateAnswers(profile.answers || {});
    const student = studentsByUserId.get(profile.userId);
    return {
      gender: student?.gender || answers.gender || null,
      acceptableAreas: answers.acceptableAreas || []
    };
  });
}

async function getPublishedQuestionnaire() {
  const rows = (await allDocs(C.questionnaireConfigs))
    .filter((row) => row.status === "PUBLISHED" && row.cohort === CURRENT_COHORT)
    .sort(
      (a, b) => +new Date(b.publishedAt || b.updatedAt || 0) - +new Date(a.publishedAt || a.updatedAt || 0)
    );
  return rows[0] || { ...defaultQuestionnaireDefinition, cohort: CURRENT_COHORT };
}

async function getFeatureFlags() {
  const document = await getDoc(C.systemSettings, "feature-flags");
  return {
    roommateMatching: document?.roommateMatching !== false && document?.matching !== false,
    organizations: document?.organizations === true,
    files: document?.files === true,
    workRecords: document?.workRecords === true,
    notifications: document?.notifications === true
  };
}

async function runtimeConfigurationDocuments() {
  return (await allDocs(C.systemSettings))
    .filter((row) => typeof row.key === "string" && row.key.startsWith("runtime-config-"))
    .sort((left, right) => Number(right.revision || 0) - Number(left.revision || 0));
}

function parseRuntimeConfiguration(value: Document): AppRuntimeConfiguration | null {
  const parsed = appRuntimeConfigurationSchema.safeParse(
    normalizeRuntimeConfiguration(value as Partial<AppRuntimeConfiguration>, CURRENT_COHORT)
  );
  return parsed.success ? parsed.data : null;
}

async function getPublishedRuntimeConfiguration(): Promise<AppRuntimeConfiguration> {
  const documents = await runtimeConfigurationDocuments();
  for (const document of documents) {
    if (document.status !== "PUBLISHED" || document.cohort !== CURRENT_COHORT) continue;
    const parsed = parseRuntimeConfiguration(document);
    if (parsed) return parsed;
  }
  const fallback = createDefaultRuntimeConfiguration(CURRENT_COHORT);
  if (documents.length === 0) {
    await setDoc(C.systemSettings, "runtime-config-1", {
      ...fallback,
      key: "runtime-config-1",
      createdById: "system",
      publishedById: "system",
      createdAt: new Date(),
      publishedAt: new Date(),
      updatedAt: new Date()
    });
  }
  return fallback;
}

function requireRuntimeEnabled(enabled: boolean, message: string) {
  if (!enabled) throw new ApiFailure("FEATURE_DISABLED", message);
}

function requireRuntimeOperation(
  configuration: AppRuntimeConfiguration,
  enabled: boolean,
  disabledMessage: string
) {
  requireRuntimeEnabled(
    !configuration.maintenance.enabled,
    configuration.maintenance.message || "系统正在维护，请稍后再试"
  );
  requireRuntimeEnabled(enabled, disabledMessage);
}

function requireMatchingRuntimeOperation(
  configuration: AppRuntimeConfiguration,
  enabled: boolean,
  disabledMessage: string
) {
  requireRuntimeOperation(configuration, enabled, disabledMessage);
  if (!configuration.matching.deadline) return;
  const deadline = Date.parse(configuration.matching.deadline);
  requireRuntimeEnabled(
    !Number.isFinite(deadline) || deadline > Date.now(),
    configuration.matching.deadlineMessage || "本轮舍友匹配已截止"
  );
}

async function hasBlockBetween(a: string, b: string) {
  const rows = await allDocs(C.blocks);
  return rows.some(
    (row) => (row.ownerId === a && row.targetId === b) || (row.ownerId === b && row.targetId === a)
  );
}

function normalizeAdminIdentifier(type: "CAMPUS_EMAIL" | "WECHAT", value: string) {
  const normalized = String(value || "")
    .trim()
    .toLocaleLowerCase();
  return type === "CAMPUS_EMAIL" ? normalized : normalized.replace(/^wxid:/u, "");
}

function hashAdminIdentifier(type: "CAMPUS_EMAIL" | "WECHAT", value: string) {
  if (ADMIN_IDENTITY_PEPPER.length < 24) return "";
  return createHmac("sha256", ADMIN_IDENTITY_PEPPER)
    .update(`${type}:${normalizeAdminIdentifier(type, value)}`)
    .digest("hex");
}

function maskAdminIdentifier(type: "CAMPUS_EMAIL" | "WECHAT", value: string) {
  const normalized = normalizeAdminIdentifier(type, value);
  if (type === "CAMPUS_EMAIL") {
    const [local = "", domain = ""] = normalized.split("@");
    return `${local.slice(0, 2)}****${local.slice(-2)}@${domain}`;
  }
  return normalized.length <= 4
    ? `${normalized.slice(0, 1)}***`
    : `${normalized.slice(0, 2)}***${normalized.slice(-2)}`;
}

function hashEquals(left: string, right: string) {
  if (!left || !right) return false;
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function adminAccountHasIdentity(account: Document, identityHash: string) {
  if (account.identityHash === identityHash) return true;
  if (
    Array.isArray(account.identityHashes) &&
    account.identityHashes.some((candidate: unknown) => candidate === identityHash)
  )
    return true;
  return account.isRoot === true && hashEquals(identityHash, ROOT_ADMIN_WECHAT_HASH);
}

function normalizedAdminRole(document: Document): AdminRole {
  return {
    id: document._id || document.id,
    name: document.name || document.systemRole || "管理员角色",
    ...(document.systemRole ? { systemRole: document.systemRole } : {}),
    permissions: (Array.isArray(document.permissions) ? document.permissions : []).filter(
      (permission: string): permission is AdminPermissionCode =>
        (ADMIN_PERMISSION_CODES as readonly string[]).includes(permission)
    ),
    immutable: document.isSystem === true || document.immutable === true,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt
  };
}

async function rootAdminAccount() {
  return (
    (await allDocs(C.adminAccounts)).find(
      (account) => account.isRoot === true && account.status === "ACTIVE" && account.userId
    ) || null
  );
}

async function resolveAdminAccess(actor: Document): Promise<MiniappAdminAccess> {
  const qualificationAvailable = (await allDocs(C.adminQualificationCodes)).some(
    (code) =>
      code.status === "ACTIVE" &&
      Number(code.useCount || 0) < Number(code.maxUses || 1) &&
      (!code.expiresAt || +new Date(code.expiresAt) > Date.now())
  );
  const bootstrapAvailable = Boolean(
    !(await rootAdminAccount()) && ROOT_ADMIN_EMAIL_HASH && ADMIN_IDENTITY_PEPPER.length >= 24 && otpMail
  );
  const account = (await exactDocs(C.adminAccounts, { userId: actor.id })).find(
    (item) => item.status === "ACTIVE"
  );
  if (!account && ENABLE_DEMO_AUTH && actor.platformRole === "PLATFORM_ADMIN") {
    const role: AdminRole = {
      id: "demo-platform-admin",
      name: "超级管理员",
      systemRole: "SUPER_ADMIN",
      permissions: [...ADMIN_SYSTEM_ROLE_PERMISSIONS.SUPER_ADMIN],
      immutable: true
    };
    return {
      isAdmin: true,
      isRoot: true,
      bootstrapAvailable,
      qualificationAvailable,
      accountId: "demo-platform-admin",
      displayName: actor.displayName,
      roles: [role],
      permissions: [...role.permissions]
    };
  }
  if (!account)
    return {
      isAdmin: false,
      isRoot: false,
      bootstrapAvailable,
      qualificationAvailable,
      roles: [],
      permissions: []
    };
  const [bindings, roleDocuments] = await Promise.all([
    exactDocs(C.adminRoleBindings, { accountId: account._id }),
    allDocs(C.adminRoles)
  ]);
  const roleIds = new Set(bindings.map((binding) => binding.roleId));
  const roles = roleDocuments.filter((role) => roleIds.has(role._id || role.id)).map(normalizedAdminRole);
  const permissions = [...new Set(roles.flatMap((role) => role.permissions))] as AdminPermissionCode[];
  return {
    isAdmin: permissions.length > 0,
    isRoot: account.isRoot === true,
    bootstrapAvailable,
    qualificationAvailable,
    accountId: account._id,
    displayName: account.displayName || actor.displayName,
    roles,
    permissions
  };
}

async function requireAdminPermission(actor: Document, permission: AdminPermissionCode) {
  const access = await resolveAdminAccess(actor);
  if (!access.isAdmin || !access.permissions.includes(permission))
    throw new ApiFailure("FORBIDDEN", "你没有执行此管理操作的权限");
  return access;
}

async function requireRootAdmin(actor: Document) {
  const access = await requireAdminPermission(actor, "admin:roles:write");
  const isSuperAdmin = access.roles.some((role) => role.systemRole === "SUPER_ADMIN");
  if (!access.isRoot && !isSuperAdmin) throw new ApiFailure("FORBIDDEN", "只有最高管理员可以管理管理员账号");
  return access;
}

function adminPermissionFor(path: string, method: string): AdminPermissionCode | null {
  if (path === "/admin/dashboard") return "admin:dashboard:read";
  if (path === "/admin/analytics") return "admin:analytics:read";
  if (path.startsWith("/admin/freshman-verification-reviews"))
    return method === "GET" ? "admin:students:read" : "admin:students:write";
  if (path.startsWith("/admin/freshman-activation-codes"))
    return method === "GET" ? "admin:students:read" : "admin:students:write";
  if (path.startsWith("/admin/students"))
    return method === "GET" ? "admin:students:read" : "admin:students:write";
  if (path.startsWith("/admin/questionnaires"))
    return method === "GET" ? "admin:questionnaires:read" : "admin:questionnaires:write";
  if (path.startsWith("/admin/matching-configs"))
    return method === "GET" ? "admin:matching:read" : "admin:matching:write";
  if (path.startsWith("/admin/runtime-configs"))
    return method === "GET" ? "admin:matching:read" : "admin:matching:write";
  if (
    path.startsWith("/admin/dorm-") ||
    path.startsWith("/admin/allocation-proposals") ||
    path.startsWith("/admin/roommate-groups")
  )
    return method === "GET" ? "admin:allocation:read" : "admin:allocation:write";
  if (path.startsWith("/admin/roles") || path.startsWith("/admin/accounts"))
    return method === "GET" ? "admin:roles:read" : "admin:roles:write";
  if (path === "/admin/feature-flags")
    return method === "GET" ? "admin:matching:read" : "admin:matching:write";
  if (path.startsWith("/admin/exports")) return "admin:exports:create";
  if (path.startsWith("/admin/reports"))
    return method === "GET" ? "admin:reports:read" : "admin:reports:write";
  if (path === "/admin/audit" || path === "/admin/audit-logs") return "admin:audit:read";
  return null;
}

async function presentMiniappAdminAccount(account: Document) {
  const [bindings, roleDocuments] = await Promise.all([
    exactDocs(C.adminRoleBindings, { accountId: account._id }),
    allDocs(C.adminRoles)
  ]);
  const roleIds = new Set(bindings.map((binding) => binding.roleId));
  return {
    id: account._id,
    userId: account.userId || null,
    displayName: account.displayName || "管理员",
    identityType: account.identityType,
    identityMasked: account.identityMasked,
    status: account.status,
    isRoot: account.isRoot === true,
    roles: roleDocuments.filter((role) => roleIds.has(role._id || role.id)).map(normalizedAdminRole),
    invitationExpiresAt: account.invitationExpiresAt || null,
    activatedAt: account.activatedAt || null,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt
  };
}

async function ensureSystemAdminRoles() {
  const existing = await allDocs(C.adminRoles);
  for (const [systemRole, permissions] of Object.entries(ADMIN_SYSTEM_ROLE_PERMISSIONS)) {
    const current = existing.find((role) => role.systemRole === systemRole);
    if (current) {
      await patchDoc(C.adminRoles, current._id, {
        name: current.name || systemRole,
        permissions,
        isSystem: true,
        updatedAt: new Date()
      });
      continue;
    }
    await setDoc(C.adminRoles, `system-role-${systemRole.toLowerCase()}`, {
      name: systemRole,
      systemRole,
      permissions,
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date()
    });
  }
}

async function ensureCloudQuestionnaireRetainsUsedOptions(definition: QuestionnaireDefinition) {
  const current = (await allDocs(C.questionnaireConfigs))
    .filter((item) => item.cohort === definition.cohort && item.status === "PUBLISHED")
    .sort((left, right) => +new Date(right.publishedAt || 0) - +new Date(left.publishedAt || 0))[0];
  const parsedCurrent = questionnaireDefinitionSchema.safeParse(current);
  if (!parsedCurrent.success) return;
  const answers = (await allDocs(C.profiles))
    .filter((profile) => !profile.deletedAt && profile.status !== "DELETED")
    .map((profile) => normalizeRoommateAnswers(profile.answers));
  const used = collectUsedQuestionnaireOptionIds(answers);
  const removed = findRemovedUsedQuestionnaireOptions(parsedCurrent.data, definition, used);
  if (removed.length)
    throw new ApiFailure("VALIDATION_ERROR", "已被学生选择的选项不能删除，请将选项设为退役", {
      removed
    });
  for (const currentGroup of parsedCurrent.data.groups) {
    const nextGroup = definition.groups.find((group) => group.key === currentGroup.key);
    for (const retired of currentGroup.options.filter((option) => Boolean(option.retiredAt))) {
      if (nextGroup?.options.find((option) => option.id === retired.id)?.enabled)
        throw new ApiFailure("VALIDATION_ERROR", "已经发布退役的选项不能重新启用", {
          groupKey: currentGroup.key,
          optionId: retired.id
        });
    }
  }
}

async function writeAudit(
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  reason: string,
  before: unknown,
  after: unknown
) {
  const auditId = id("audit");
  await setDoc(C.auditLogs, auditId, {
    actorId,
    action,
    targetType,
    targetId,
    reason: String(reason || "").slice(0, 300),
    before,
    after,
    createdAt: new Date()
  });
}

async function processCloudExportJob(actor: Document, job: Document) {
  const exportId = job._id || job.id;
  if (!exportId) throw new ApiFailure("NOT_FOUND", "导出任务不存在");
  if (job.requestedById !== actor.id) throw new ApiFailure("FORBIDDEN", "只能处理由当前管理员创建的导出任务");
  if (!["QUEUED", "FAILED"].includes(job.status))
    throw new ApiFailure("CONFLICT", "该导出任务当前不能重复生成");
  await patchDoc(C.exportJobs, exportId, {
    status: "PROCESSING",
    startedAt: new Date(),
    failureCode: null,
    updatedAt: new Date()
  });
  try {
    const [users, students, identities, profiles, snapshots, invitations, groups, proposals] =
      await Promise.all([
        allDocs(C.users),
        allDocs(C.students),
        allDocs(C.studentIdentities),
        allDocs(C.profiles),
        allDocs(C.matchSnapshots),
        allDocs(C.invitations),
        allDocs(C.groups),
        allDocs(C.allocationProposals)
      ]);
    const cohort = String(job.filters?.cohort || CURRENT_COHORT);
    const built = await buildCloudAdminExport(
      { users, students, identities, profiles, snapshots, invitations, groups, proposals },
      {
        dataset: job.dataset,
        format: job.format,
        cohort,
        includeSensitive: job.includeSensitive === true
      }
    );
    const cloudPath = `admin-exports/${cohort}/${exportId}/${built.filename}`;
    const uploaded = await cloud.uploadFile({ cloudPath, fileContent: built.buffer });
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await patchDoc(C.exportJobs, exportId, {
      status: "READY",
      fileId: uploaded.fileID,
      filename: built.filename,
      mimeType: built.mimeType,
      sha256: built.sha256,
      sizeBytes: built.buffer.byteLength,
      expiresAt,
      completedAt: new Date(),
      updatedAt: new Date()
    });
    await writeAudit(
      actor.id,
      job.includeSensitive ? "SENSITIVE_EXPORT_CREATE" : "EXPORT_CREATE",
      "EXPORT_JOB",
      exportId,
      job.purpose,
      null,
      {
        dataset: job.dataset,
        format: job.format,
        cohort,
        sha256: built.sha256,
        sizeBytes: built.buffer.byteLength
      }
    );
    return (await getDoc(C.exportJobs, exportId))!;
  } catch (error) {
    await patchDoc(C.exportJobs, exportId, {
      status: "FAILED",
      failureCode: error instanceof Error ? error.message.slice(0, 80) : "EXPORT_FAILED",
      updatedAt: new Date()
    });
    throw new ApiFailure("SERVICE_NOT_CONFIGURED", "导出文件生成失败，请稍后重试");
  }
}

function presentVerificationReview(review: Document | null) {
  if (!review) return undefined;
  return {
    id: review._id || review.id,
    status: review.status,
    studentNumber: review.studentNumber,
    realName: review.realName,
    reason: review.reason,
    reviewNote: review.reviewNote || undefined,
    submittedAt: review.createdAt,
    reviewedAt: review.reviewedAt || undefined
  };
}

async function latestVerificationReview(userId: string) {
  return (
    (await exactDocs(C.verificationReviews, { userId })).sort(
      (left, right) => +new Date(right.createdAt || 0) - +new Date(left.createdAt || 0)
    )[0] || null
  );
}

async function activeEligibilityByStudent(studentNumber: string, realName: string) {
  const nameNormalized = normalizeStudentName(realName);
  return (
    (await exactDocs(C.eligibility, { studentNumber })).find(
      (item) => eligibilityMatchesStudent(item, studentNumber, nameNormalized) && eligibilityIsActive(item)
    ) || null
  );
}

function eligibilityMatchesStudent(eligibility: Document, studentNumber: string, nameNormalized: string) {
  const eligibilityName =
    eligibility.nameNormalized || normalizeStudentName(String(eligibility.realName || ""));
  return eligibility.studentNumber === studentNumber && eligibilityName === nameNormalized;
}

function eligibilityIsActive(eligibility: Document) {
  return (
    eligibility.cohort === CURRENT_COHORT &&
    eligibility.active !== false &&
    (!eligibility.expiresAt || +new Date(eligibility.expiresAt) > Date.now())
  );
}

function resolveReviewEligibility(review: Document, eligibilityRows: Document[]) {
  const nameNormalized = review.nameNormalized || normalizeStudentName(String(review.realName || ""));
  const matchingRows = eligibilityRows.filter((eligibility) =>
    eligibilityMatchesStudent(eligibility, review.studentNumber, nameNormalized)
  );
  return (
    matchingRows.find(eligibilityIsActive) ||
    matchingRows.find((eligibility) => eligibility._id === review.eligibilityId) ||
    matchingRows.find((eligibility) => eligibility.cohort === CURRENT_COHORT) ||
    matchingRows[0] ||
    null
  );
}

async function prepareManualReviewEligibility(review: Document) {
  const activeEligibility = await activeEligibilityByStudent(review.studentNumber, review.realName);
  if (activeEligibility) {
    return {
      eligibility: activeEligibility,
      manualOverride: false,
      previousState: null,
      rollback: async () => undefined
    };
  }

  const existingEligibility =
    (
      await exactDocs(C.eligibility, {
        studentNumber: review.studentNumber
      })
    )[0] || null;
  if (existingEligibility?.boundUserId && existingEligibility.boundUserId !== review.userId) {
    throw new ApiFailure("CONFLICT", "该学号的新生资格已绑定其他微信，不能人工覆盖");
  }

  const now = new Date();
  const eligibilityId = existingEligibility?._id || id("eligibility-admin-review");
  const nameNormalized = normalizeStudentName(String(review.realName || ""));
  const sameStudentName = existingEligibility?.nameNormalized === nameNormalized;
  const eligibility = {
    ...(existingEligibility || {}),
    _id: eligibilityId,
    studentNumber: review.studentNumber,
    realName: review.realName,
    nameNormalized,
    cohort: CURRENT_COHORT,
    residentialCollege: "致仁书院",
    active: true,
    expiresAt: null,
    boundUserId: existingEligibility?.boundUserId || null,
    boundAt: existingEligibility?.boundAt || null,
    source: "ADMIN_REVIEW",
    importedAt: existingEligibility?.importedAt || now,
    createdAt: existingEligibility?.createdAt || now,
    updatedAt: now
  };
  if (existingEligibility && !sameStudentName) {
    eligibility.emailHash = null;
    eligibility.phoneHash = null;
    eligibility.phoneLast4 = null;
  }

  if (existingEligibility) await patchDoc(C.eligibility, eligibilityId, eligibility);
  else await setDoc(C.eligibility, eligibilityId, eligibility);

  return {
    eligibility,
    manualOverride: true,
    previousState: existingEligibility
      ? {
          active: existingEligibility.active,
          cohort: existingEligibility.cohort,
          source: existingEligibility.source,
          expiresAt: existingEligibility.expiresAt || null
        }
      : null,
    rollback: async () => {
      if (existingEligibility) await setDoc(C.eligibility, eligibilityId, existingEligibility);
      else await removeDoc(C.eligibility, eligibilityId);
    }
  };
}

async function seedInitialRoommateProfile(userId: string, eligibility: Document) {
  const preset = eligibility.initialRoommateAnswers;
  if (!preset || typeof preset !== "object" || Array.isArray(preset) || (await getDoc(C.profiles, userId)))
    return;

  const answers = normalizeRoommateAnswers({
    ...preset,
    nickname: eligibility.realName,
    grade: CURRENT_COHORT,
    residentialCollege: "致仁书院"
  });
  const parsed = roommateProfilePutSchema.safeParse({
    schemaVersion: 2,
    answers,
    visibility: defaultVisibility,
    status: "DRAFT"
  });
  if (!parsed.success) return;

  const now = new Date();
  await setDoc(C.profiles, userId, {
    userId,
    status: "DRAFT",
    schemaVersion: 2,
    nickname: eligibility.realName,
    answers: parsed.data.answers,
    visibility: { ...defaultVisibility, ...parsed.data.visibility },
    ...(eligibility.isTest === true ? { isTest: true } : {}),
    createdAt: now,
    updatedAt: now
  });
}

async function bindFreshmanEligibility(
  userId: string,
  eligibility: Document,
  verificationMethod: FreshmanVerificationMethod,
  campusEmail?: string
) {
  const studentNumber = String(eligibility.studentNumber || "");
  const idCardHash = String(eligibility.idCardHash || "");
  const phoneHash = String(eligibility.phoneHash || "");
  if (!studentNumber || !eligibility._id)
    throw new ApiFailure("VERIFICATION_FAILED", "新生资格记录不完整，请联系管理员");

  const identities = await allDocs(C.studentIdentities);
  const currentIdentity = identities.find((item) => item.userId === userId);
  const collision = identities.some(
    (item) =>
      item.userId !== userId &&
      (item.studentNumber === studentNumber ||
        (idCardHash && item.idCardHash === idCardHash) ||
        (phoneHash && item.phoneHash === phoneHash))
  );
  if (
    collision ||
    (currentIdentity?.studentNumber && currentIdentity.studentNumber !== studentNumber) ||
    (eligibility.boundUserId && eligibility.boundUserId !== userId)
  ) {
    throw new ApiFailure("VERIFICATION_FAILED", "该新生资格已绑定其他微信，请联系管理员处理");
  }

  let claimed = false;
  if (!eligibility.boundUserId) {
    const claimCount = await conditionalPatchDocs(
      C.eligibility,
      { _id: eligibility._id, boundUserId: null },
      { boundUserId: userId, boundAt: new Date(), updatedAt: new Date() }
    );
    if (claimCount !== 1) throw new ApiFailure("VERIFICATION_FAILED", "该新生资格已被绑定，请联系管理员处理");
    claimed = true;
  }

  const normalizedEmail = campusEmail?.trim().toLocaleLowerCase();
  const campusEmailHash = normalizedEmail ? hashCampusEmail(normalizedEmail, EMAIL_PEPPER) : undefined;
  const campusEmailMasked = normalizedEmail ? maskCampusEmail(normalizedEmail) : undefined;
  const verifiedAt = new Date();
  try {
    await patchDoc(C.students, userId, {
      grade: CURRENT_COHORT,
      residentialCollege: "致仁书院",
      realName: eligibility.realName,
      verificationStatus: "VERIFIED",
      ...(eligibility.phoneLast4 ? { phoneLast4: eligibility.phoneLast4 } : {}),
      ...(campusEmailHash ? { campusEmailHash, campusEmailMasked } : {}),
      verificationMethod,
      freshmanCohort: CURRENT_COHORT,
      verifiedAt,
      updatedAt: verifiedAt
    });
    await setDoc(C.studentIdentities, `student-identity-${normalizeId(userId)}`, {
      userId,
      studentNumber,
      realName: eligibility.realName,
      nameNormalized: eligibility.nameNormalized,
      ...(idCardHash ? { idCardHash } : {}),
      ...(eligibility.idCardLast4 ? { idCardLast4: eligibility.idCardLast4 } : {}),
      ...(phoneHash ? { phoneHash } : {}),
      ...(eligibility.phoneLast4 ? { phoneLast4: eligibility.phoneLast4 } : {}),
      ...(campusEmailHash ? { campusEmailHash, campusEmailMasked, emailHash: campusEmailHash } : {}),
      cohort: CURRENT_COHORT,
      verificationMethod,
      verificationStatus: "VERIFIED",
      accountStatus: "ACTIVE",
      status: "ACTIVE",
      verifiedAt,
      createdAt: currentIdentity?.createdAt || verifiedAt,
      updatedAt: verifiedAt
    });
    await patchDoc(C.users, userId, { displayName: eligibility.realName, updatedAt: verifiedAt });
  } catch (caught) {
    if (claimed) {
      await conditionalPatchDocs(
        C.eligibility,
        { _id: eligibility._id, boundUserId: userId },
        { boundUserId: null, boundAt: null, updatedAt: new Date() }
      ).catch(() => undefined);
    }
    throw caught;
  }

  await seedInitialRoommateProfile(userId, eligibility).catch(() => undefined);

  await writeAudit(userId, "FRESHMAN_VERIFIED", "STUDENT_IDENTITY", userId, verificationMethod, null, {
    studentNumber,
    cohort: CURRENT_COHORT,
    verificationMethod
  });
}

function verificationSummary(
  student: Document | null,
  identity: Document | null,
  user: Document | null,
  review: Document | null = null,
  runtimeConfiguration = createDefaultRuntimeConfiguration(CURRENT_COHORT)
) {
  const eligible = user?.status === "ACTIVE" && isCurrentFreshman(student, identity);
  const status = eligible
    ? student?.verificationStatus || "VERIFIED"
    : ["PENDING", "REVIEWING"].includes(review?.status)
      ? "PENDING"
      : student?.verificationStatus || "UNVERIFIED";
  return {
    status,
    eligible,
    currentCohort: CURRENT_COHORT,
    verifiedCohort: student?.freshmanCohort,
    realName: identity?.realName || student?.realName,
    maskedIdCard: identity?.idCardLast4 ? `**************${identity.idCardLast4}` : undefined,
    maskedPhone: student?.phoneLast4 ? `*******${student.phoneLast4}` : undefined,
    maskedEmail: student?.campusEmailMasked,
    verificationMethod: identity?.verificationMethod || student?.verificationMethod,
    availableMethods: {
      idCard: idCardRosterConfigured && runtimeConfiguration.verification.idCardEnabled,
      campusEmail: Boolean(otpMail) && runtimeConfiguration.verification.campusEmailEnabled,
      activationCode: otpHashSecretConfigured && runtimeConfiguration.verification.activationCodeEnabled,
      manualReview: runtimeConfiguration.verification.manualReviewEnabled
    },
    review: presentVerificationReview(review),
    verifiedAt: student?.verifiedAt,
    ...(student?.verificationStatus === "VERIFIED" && !eligible
      ? { message: "认证身份记录不完整或已停用，请联系管理员" }
      : {})
  };
}

async function publicProfile(
  document: Document,
  relationship: RelationshipState = {},
  hydrated: { student?: Document | null; user?: Document | null } = {}
) {
  const student = Object.prototype.hasOwnProperty.call(hydrated, "student")
    ? hydrated.student || null
    : await getDoc(C.students, document.userId);
  const user = Object.prototype.hasOwnProperty.call(hydrated, "user")
    ? hydrated.user || null
    : await getDoc(C.users, document.userId);
  const profile: PublicRoommateProfile = {
    userId: document.userId,
    status: document.status,
    schemaVersion: 2,
    answers: normalizeRoommateAnswers(document.answers),
    visibility: document.visibility || {},
    contactSettings: student ? normalizeContactSettings(student.contactSettings) : undefined,
    isDemo: Boolean(user?.isDemo)
  };
  return filterRoommateProfile(profile, relationship);
}

async function matchingProfiles(
  documents: Document[],
  relevantBlocks?: Document[]
): Promise<MatchingProfile[]> {
  const blocks = relevantBlocks ?? (await allDocs(C.blocks));
  return documents.map((document) => ({
    userId: document.userId,
    status: document.status,
    lockedGroupId: document.lockedGroupId || null,
    blockedUserIds: blocks
      .filter((block) => block.ownerId === document.userId)
      .map((block) => block.targetId),
    answers: normalizeRoommateAnswers(document.answers)
  }));
}

async function availableAcceptedInvitation(firstUserId: string, secondUserId: string) {
  const [forward, reverse] = await Promise.all([
    exactDocs(C.invitations, {
      requesterId: firstUserId,
      recipientId: secondUserId,
      status: "ACCEPTED"
    }),
    exactDocs(C.invitations, {
      requesterId: secondUserId,
      recipientId: firstUserId,
      status: "ACCEPTED"
    })
  ]);
  return (
    [...forward, ...reverse]
      .filter((invitation) => !invitation.joinedGroupId)
      .sort((left, right) => +new Date(right.respondedAt || 0) - +new Date(left.respondedAt || 0))[0] || null
  );
}

async function presentRoommateGroup(group: Document, viewerId?: string) {
  const memberIds = Array.isArray(group.memberIds) ? group.memberIds : [];
  const [documents, users, identities, students, memberships, configuration] = await Promise.all([
    Promise.all(memberIds.map((memberId: string) => getDoc(C.profiles, memberId))),
    Promise.all(memberIds.map((memberId: string) => getDoc(C.users, memberId))),
    Promise.all(memberIds.map((memberId: string) => getStudentIdentity(memberId))),
    Promise.all(memberIds.map((memberId: string) => getDoc(C.students, memberId))),
    Promise.all(memberIds.map((memberId: string) => getDoc(C.groupMemberships, normalizeId(memberId)))),
    getPublishedMatchingConfiguration()
  ]);
  const displayConfiguration = {
    ...configuration,
    hardConstraints: {
      ...configuration.hardConstraints,
      excludeLocked: false
    }
  };
  const validDocuments = documents.filter(Boolean) as Document[];
  const confirmationCount = memberships.filter((membership) => membership?.lockConfirmedAt).length;
  const currentMembership = memberships[memberIds.indexOf(viewerId || "")];
  const priorityAt = isoTimestamp(group.lockedAt);
  return {
    group: {
      ...group,
      id: group._id,
      lockedAt: priorityAt,
      members: memberIds.map((userId: string, index: number) => {
        const memberAnswers = normalizeRoommateAnswers(documents[index]?.answers || {});
        return {
          userId,
          role: "MEMBER",
          displayName: users[index]?.displayName || userId,
          realName:
            identities[index]?.realName || students[index]?.realName || users[index]?.displayName || userId,
          studentNumber: identities[index]?.studentNumber || null,
          maskedPhone: identities[index]?.phoneLast4 ? `*******${identities[index].phoneLast4}` : null,
          province: students[index]?.province || memberAnswers.province || null,
          gender: students[index]?.gender || memberAnswers.gender || null,
          mbtiType: memberAnswers.mbtiType || null,
          intendedMajor: memberAnswers.intendedMajor || null,
          preferredAreas: memberAnswers.preferredAreas || [],
          acceptableAreas: memberAnswers.acceptableAreas || [],
          profileStatus: documents[index]?.status || "NONE",
          profileUpdatedAt: documents[index]?.updatedAt || null,
          joinedAt: memberships[index]?.joinedAt || memberships[index]?.createdAt || null,
          lockConfirmedAt: isoTimestamp(memberships[index]?.lockConfirmedAt)
        };
      })
    },
    lockReceipt:
      group.status === "LOCKED" && priorityAt
        ? {
            groupId: group._id,
            dormAreaId: group.dormAreaId,
            priorityAt
          }
        : null,
    groupMatch:
      validDocuments.length >= 2
        ? matchGroup(await matchingProfiles(validDocuments), displayConfiguration)
        : null,
    remainingSeats: group.status === "FORMING" ? Math.max(0, 5 - memberIds.length) : 0,
    lockConfirmationCount: confirmationCount,
    lockRequiredCount: memberIds.length,
    allMembersConfirmed: confirmationCount === memberIds.length && memberIds.length > 0,
    currentMemberConfirmed: Boolean(currentMembership?.lockConfirmedAt),
    canLock:
      [4, 5].includes(memberIds.length) &&
      group.status === "FORMING" &&
      Boolean(viewerId && memberIds.includes(viewerId)) &&
      !currentMembership?.lockConfirmedAt
  };
}

async function createNotification(
  userId: string,
  type: string,
  title: string,
  body: string,
  linkId?: string
) {
  const notificationId = id("notification");
  await setDoc(C.notifications, notificationId, {
    userId,
    type,
    title,
    body,
    linkType: linkId ? "roommate-invitation" : null,
    linkId: linkId || null,
    readAt: null,
    createdAt: new Date()
  });
}

async function route(event: Event, wxContext: Document) {
  const method = event.method || "GET";
  const path = event.path || "/";
  const data = event.data || {};

  if (path === "/auth/personas") {
    return ENABLE_DEMO_AUTH
      ? ok(personas, { demoOnly: true })
      : ok([], { demoOnly: false, productionLogin: "/auth/cloud-login" });
  }
  if (path === "/auth/dev-login" && method === "POST") {
    if (!ENABLE_DEMO_AUTH) throw new ApiFailure("AUTH_NOT_CONFIGURED", "该登录方式不可用");
    const persona = personas.find((item) => item.id === data.personaId) || personas[0]!;
    return ok({
      token: `dev:${persona.userId}`,
      user: {
        id: persona.userId,
        displayName: persona.displayName,
        platformRole: persona.role,
        memberships: []
      },
      personas
    });
  }
  if (path === "/auth/cloud-login" && method === "POST") {
    const suppliedConsents =
      data.policyConsents && typeof data.policyConsents === "object" ? data.policyConsents : {};
    const hasCurrentExplicitConsent =
      suppliedConsents.userServiceAgreementVersion === USER_SERVICE_AGREEMENT_VERSION &&
      suppliedConsents.privacyPolicyVersion === PRIVACY_POLICY_VERSION;
    if (!hasCurrentExplicitConsent) {
      const identity = wxContext.OPENID ? await findIdentity(REAL_AUTH_PROVIDER, wxContext.OPENID) : null;
      const existingActor = identity ? await buildCloudActor(identity.userId) : null;
      if (!existingActor)
        throw new ApiFailure(
          "POLICY_CONSENT_REQUIRED",
          "请更新小程序并明确同意当前用户服务协议和隐私保护指引后再登录"
        );
      return ok({
        token: `cloud:${existingActor.id}`,
        user: existingActor,
        onboarding: {
          policyConsentRequired: true,
          message: "协议已更新，请在当前版本明确同意后继续使用认证和匹配功能。"
        }
      });
    }
    const actor = await getOrCreateWechatActor(wxContext, data.profile || {});
    const acceptedAt = new Date();
    await Promise.all([
      setDoc(C.consents, `identity-service-${normalizeId(actor!.id)}`, {
        userId: actor!.id,
        policyKey: "user_service_agreement",
        policyVersion: USER_SERVICE_AGREEMENT_VERSION,
        acceptedAt,
        revokedAt: null,
        consentSource: "CLIENT_EXPLICIT",
        createdAt: acceptedAt,
        updatedAt: acceptedAt
      }),
      setDoc(C.consents, `identity-privacy-${normalizeId(actor!.id)}`, {
        userId: actor!.id,
        policyKey: "privacy_policy",
        policyVersion: PRIVACY_POLICY_VERSION,
        acceptedAt,
        revokedAt: null,
        consentSource: "CLIENT_EXPLICIT",
        createdAt: acceptedAt,
        updatedAt: acceptedAt
      })
    ]);
    return ok({
      token: `cloud:${actor!.id}`,
      user: actor,
      onboarding: { campusIdentity: "NOT_BOUND", message: "已识别微信身份，请继续完成当届新生认证。" }
    });
  }
  if (path === "/app/releases") {
    const cloudReleases = await allDocs(C.releases);
    return ok(mergeAppReleases(cloudReleases));
  }
  if (path === "/app/config" || path === "/app/runtime-config") {
    const runtime = await getPublishedRuntimeConfiguration();
    if (path === "/app/runtime-config") return ok(runtime);
    return ok({
      version: APP_RELEASES[0]?.version || "0.0.1",
      currentCohort: CURRENT_COHORT,
      features: await getFeatureFlags(),
      runtime,
      verificationMethods: {
        idCard: runtime.verification.idCardEnabled && idCardRosterConfigured,
        campusEmail: runtime.verification.campusEmailEnabled && Boolean(otpMail),
        activationCode: runtime.verification.activationCodeEnabled && otpHashSecretConfigured,
        manualReview: runtime.verification.manualReviewEnabled
      }
    });
  }
  if (path === "/app/questionnaire") return ok(await getPublishedQuestionnaire());

  const actor = await actorFromToken(event.token || "", wxContext);
  if (!actor) throw new ApiFailure("UNAUTHORIZED", "请先登录");

  if (path === "/auth/logout") return ok({ ok: true });
  if (path === "/me") {
    const [user, student] = await Promise.all([getDoc(C.users, actor.id), getDoc(C.students, actor.id)]);
    return ok({
      user: {
        id: actor.id,
        displayName: user?.displayName || actor.displayName,
        role: actor.platformRole,
        status: "ACTIVE",
        isDemo: Boolean(user?.isDemo)
      },
      actor,
      studentProfile: student
        ? {
            grade: student.grade,
            residentialCollege: student.residentialCollege,
            realName: student.realName,
            intendedMajor: student.intendedMajor,
            intro: student.intro,
            verificationStatus: student.verificationStatus,
            freshmanCohort: student.freshmanCohort,
            maskedPhone: student.phoneLast4 ? `*******${student.phoneLast4}` : undefined,
            campusEmailMasked: student.campusEmailMasked,
            verificationMethod: student.verificationMethod,
            verifiedAt: student.verifiedAt,
            contactSettings: normalizeContactSettings(student.contactSettings)
          }
        : null,
      memberships: []
    });
  }
  if (path === "/me/profile" && method === "PATCH") {
    const parsed = profilePatchSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "资料字段校验失败", { issues: parsed.error.issues });
    const body = parsed.data;
    const student = await getDoc(C.students, actor.id);
    const profile = await getDoc(C.profiles, actor.id);
    const previousContacts = normalizeContactSettings(student?.contactSettings);
    const contactSettings = body.contactSettings
      ? normalizeContactSettingsForStorage(body.contactSettings, previousContacts)
      : previousContacts;
    const moderationAnswers = normalizeRoommateAnswers({
      ...(profile?.answers || {}),
      ...(body.intro !== undefined ? { intro: body.intro } : {}),
      ...(body.intendedMajor !== undefined ? { intendedMajor: body.intendedMajor } : {})
    });
    await assertSafeUserText(wxContext.OPENID || "", profileUserText(moderationAnswers, contactSettings));
    if (student) {
      await patchDoc(C.students, actor.id, {
        intro: body.intro !== undefined ? body.intro : student.intro || "",
        intendedMajor: body.intendedMajor !== undefined ? body.intendedMajor : student.intendedMajor || "",
        residentialCollege: "致仁书院",
        contactSettings,
        updatedAt: new Date()
      });
    }
    if (profile) {
      const displayName = student?.realName || actor.displayName;
      const answers = normalizeRoommateAnswers({
        ...profile.answers,
        nickname: displayName,
        residentialCollege: "致仁书院",
        ...(body.intro !== undefined ? { intro: body.intro } : {}),
        ...(body.intendedMajor !== undefined ? { intendedMajor: body.intendedMajor } : {})
      });
      await patchDoc(C.profiles, actor.id, {
        nickname: displayName,
        answers,
        updatedAt: new Date()
      });
    }
    return ok({ ok: true });
  }
  if (path === "/me/consents" && method === "GET")
    return ok(
      (await exactDocs(C.consents, { userId: actor.id })).sort(
        (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)
      )
    );
  if (path === "/me/consents" && method === "POST") {
    const parsed = consentSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "协议同意记录格式不正确", {
        issues: parsed.error.issues
      });
    const existing = (await exactDocs(C.consents, { userId: actor.id, policyKey: parsed.data.policyKey }))[0];
    const consentId = existing?._id || id("consent");
    const accepted = parsed.data.accepted;
    const document = {
      userId: actor.id,
      policyKey: parsed.data.policyKey,
      policyVersion: parsed.data.policyVersion,
      acceptedAt: accepted ? new Date() : null,
      revokedAt: accepted ? null : new Date(),
      createdAt: existing?.createdAt || new Date(),
      updatedAt: new Date()
    };
    await setDoc(C.consents, consentId, document);
    return ok({ _id: consentId, ...document });
  }
  if (path === "/me/account-deletion-request" && method === "POST") {
    const existing = (
      await exactDocs(C.reports, {
        reporterId: actor.id,
        targetUserId: actor.id,
        category: "ACCOUNT_DELETION",
        status: "PENDING"
      })
    )[0];
    if (existing) return ok({ id: existing._id, status: "PENDING" });
    const requestId = id("account-deletion");
    await setDoc(C.reports, requestId, {
      reporterId: actor.id,
      targetUserId: actor.id,
      category: "ACCOUNT_DELETION",
      reason: "用户主动提交账号及关联数据删除请求",
      status: "PENDING",
      createdAt: new Date(),
      updatedAt: new Date()
    });
    await writeAudit(
      actor.id,
      "ACCOUNT_DELETION_REQUEST",
      "USER",
      actor.id,
      "用户主动提交账号删除请求",
      null,
      { requestId, status: "PENDING" }
    );
    return ok({ id: requestId, status: "PENDING" });
  }

  if (path === "/me/freshman-verification" && method === "GET") {
    const [student, identity, user, review, runtimeConfiguration] = await Promise.all([
      getDoc(C.students, actor.id),
      getStudentIdentity(actor.id),
      getDoc(C.users, actor.id),
      latestVerificationReview(actor.id),
      getPublishedRuntimeConfiguration()
    ]);
    return ok(verificationSummary(student, identity, user, review, runtimeConfiguration));
  }
  if (path === "/me/freshman-verification/id-card" && method === "POST") {
    const runtimeConfiguration = await getPublishedRuntimeConfiguration();
    requireRuntimeOperation(
      runtimeConfiguration,
      runtimeConfiguration.verification.idCardEnabled,
      "身份证认证当前已暂停，请使用其他认证方式"
    );
    const parsed = freshmanIdCardVerificationSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "请填写真实姓名和有效身份证号", {
        issues: parsed.error.issues
      });
    await requireIdentityPolicyConsents(actor.id);
    if (!idCardRosterConfigured) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "身份证认证服务尚未配置");
    const idCardHash = hashIdCard(parsed.data.idCardNumber, ID_CARD_PEPPER);
    const realNameNormalized = normalizeStudentName(parsed.data.realName);
    const eligibility = (await exactDocs(C.eligibility, { idCardHash })).find(
      (item) =>
        item.nameNormalized === realNameNormalized &&
        item.cohort === CURRENT_COHORT &&
        item.active !== false &&
        (!item.expiresAt || +new Date(item.expiresAt) > Date.now())
    );
    if (!eligibility) throw new ApiFailure("VERIFICATION_FAILED", "姓名或身份证号与当届新生名单不匹配");
    await bindFreshmanEligibility(actor.id, eligibility, "ID_CARD");
    await writeAudit(
      actor.id,
      "FRESHMAN_ID_CARD_VERIFIED",
      "STUDENT_IDENTITY",
      actor.id,
      "身份证名单认证",
      null,
      { studentNumber: eligibility.studentNumber }
    );
    const [student, identity, user] = await Promise.all([
      getDoc(C.students, actor.id),
      getStudentIdentity(actor.id),
      getDoc(C.users, actor.id)
    ]);
    return ok(verificationSummary(student, identity, user));
  }
  if (path === "/me/freshman-verification/email/request-code" && method === "POST") {
    const runtimeConfiguration = await getPublishedRuntimeConfiguration();
    requireRuntimeOperation(
      runtimeConfiguration,
      runtimeConfiguration.verification.campusEmailEnabled,
      "校园邮箱认证当前已暂停，请使用其他认证方式"
    );
    const parsed = freshmanEmailVerificationRequestSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "请输入名单中的姓名和 2026 级学号", {
        issues: parsed.error.issues
      });
    await requireIdentityPolicyConsents(actor.id);
    if (!otpMail) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "校园邮箱认证暂不可用，请改用其他认证方式");

    const campusEmail = `${parsed.data.studentNumber}@mail.sustech.edu.cn`;
    const emailHash = hashCampusEmail(campusEmail, EMAIL_PEPPER);
    const realNameNormalized = normalizeStudentName(parsed.data.realName);
    const now = Date.now();
    const related = [
      ...(await exactDocs(C.challenges, { purpose: "FRESHMAN_EMAIL", userId: actor.id })),
      ...(await exactDocs(C.challenges, { purpose: "FRESHMAN_EMAIL", emailHash }))
    ].filter((item, index, rows) => rows.findIndex((row) => row._id === item._id) === index);
    if (related.some((item) => now - +new Date(item.createdAt) < OTP_RESEND_MS)) {
      throw new ApiFailure("RATE_LIMITED", "验证码发送过于频繁，请稍后再试", {
        retryAfterSeconds: 60
      });
    }
    if (related.filter((item) => now - +new Date(item.createdAt) < 60 * 60 * 1000).length >= 5)
      throw new ApiFailure("RATE_LIMITED", "验证码请求次数过多，请一小时后再试");

    const challengeId = id("email-challenge");
    const code = generateOtp();
    const eligibility = await activeEligibilityByStudent(parsed.data.studentNumber, parsed.data.realName);
    await setDoc(C.challenges, challengeId, {
      purpose: "FRESHMAN_EMAIL",
      userId: actor.id,
      emailHash,
      emailMasked: maskCampusEmail(campusEmail),
      studentNumber: parsed.data.studentNumber,
      realNameNormalized,
      cohort: CURRENT_COHORT,
      codeHash: hashOtp(challengeId, code, OTP_SECRET),
      attemptCount: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      createdAt: new Date(),
      sentAt: new Date(),
      expiresAt: new Date(now + OTP_TTL_MS),
      consumedAt: null
    });
    if (eligibility) {
      try {
        await otpMail.sendCode(campusEmail, code);
      } catch {
        await removeDoc(C.challenges, challengeId).catch(() => undefined);
        throw new ApiFailure("SERVICE_NOT_CONFIGURED", "校园邮箱验证码暂时无法发送，请稍后重试");
      }
    }
    return ok({
      accepted: true,
      maskedEmail: maskCampusEmail(campusEmail),
      expiresInSeconds: OTP_TTL_MS / 1000,
      resendAfterSeconds: OTP_RESEND_MS / 1000,
      ...(ENABLE_DEMO_AUTH ? { testCode: code } : {})
    });
  }
  if (path === "/me/freshman-verification/email/confirm" && method === "POST") {
    const runtimeConfiguration = await getPublishedRuntimeConfiguration();
    requireRuntimeOperation(
      runtimeConfiguration,
      runtimeConfiguration.verification.campusEmailEnabled,
      "校园邮箱认证当前已暂停，请使用其他认证方式"
    );
    const parsed = freshmanEmailVerificationConfirmSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "校园邮箱验证码格式不正确", {
        issues: parsed.error.issues
      });
    await requireIdentityPolicyConsents(actor.id);
    const campusEmail = `${parsed.data.studentNumber}@mail.sustech.edu.cn`;
    const emailHash = hashCampusEmail(campusEmail, EMAIL_PEPPER);
    const realNameNormalized = normalizeStudentName(parsed.data.realName);
    const challenges = (
      await exactDocs(C.challenges, {
        purpose: "FRESHMAN_EMAIL",
        userId: actor.id,
        emailHash,
        studentNumber: parsed.data.studentNumber,
        realNameNormalized,
        consumedAt: null
      })
    ).sort((left, right) => +new Date(right.createdAt) - +new Date(left.createdAt));
    const challenge = challenges[0];
    if (!challenge) throw new ApiFailure("OTP_INVALID", "验证码无效或已使用");
    if (+new Date(challenge.expiresAt) <= Date.now())
      throw new ApiFailure("OTP_EXPIRED", "验证码已过期，请重新获取");
    if (challenge.attemptCount >= challenge.maxAttempts)
      throw new ApiFailure("RATE_LIMITED", "验证码尝试次数已用完");
    const nextAttemptCount = Number(challenge.attemptCount || 0) + 1;
    const attemptUpdated = await conditionalPatchDocs(
      C.challenges,
      { _id: challenge._id, consumedAt: null, attemptCount: Number(challenge.attemptCount || 0) },
      { attemptCount: nextAttemptCount, updatedAt: new Date() }
    );
    if (attemptUpdated !== 1) throw new ApiFailure("CONFLICT", "验证码状态已更新，请重试");
    const eligibility = await activeEligibilityByStudent(parsed.data.studentNumber, parsed.data.realName);
    if (!verifyOtp(challenge._id, parsed.data.code, challenge.codeHash, OTP_SECRET) || !eligibility)
      throw new ApiFailure("OTP_INVALID", "验证码无效或新生资格尚未生效");
    const consumed = await conditionalPatchDocs(
      C.challenges,
      { _id: challenge._id, consumedAt: null, attemptCount: nextAttemptCount },
      { consumedAt: new Date(), updatedAt: new Date() }
    );
    if (consumed !== 1) throw new ApiFailure("OTP_INVALID", "验证码无效或已使用");
    await bindFreshmanEligibility(actor.id, eligibility, "CAMPUS_EMAIL", campusEmail);
    const [student, identity, user] = await Promise.all([
      getDoc(C.students, actor.id),
      getStudentIdentity(actor.id),
      getDoc(C.users, actor.id)
    ]);
    return ok(verificationSummary(student, identity, user));
  }
  if (path === "/me/freshman-verification/activation-code" && method === "POST") {
    const runtimeConfiguration = await getPublishedRuntimeConfiguration();
    requireRuntimeOperation(
      runtimeConfiguration,
      runtimeConfiguration.verification.activationCodeEnabled,
      "新生激活码认证当前已暂停，请使用其他认证方式"
    );
    const parsed = freshmanActivationCodeActivateSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "请输入真实姓名和有效的新生激活码", {
        issues: parsed.error.issues
      });
    await requireIdentityPolicyConsents(actor.id);
    if (!otpHashSecretConfigured)
      throw new ApiFailure("SERVICE_NOT_CONFIGURED", "新生激活码认证暂不可用，请改用其他认证方式");
    const codeHash = hashFreshmanActivationCode(parsed.data.code, OTP_SECRET);
    const activation = (await exactDocs(C.freshmanActivationCodes, { codeHash }))[0];
    const currentUseCount = Number(activation?.useCount || 0);
    if (
      !activation ||
      activation.status !== "ACTIVE" ||
      currentUseCount >= Number(activation.maxUses || 1) ||
      activation.cohort !== CURRENT_COHORT ||
      activation.nameNormalized !== normalizeStudentName(parsed.data.realName)
    ) {
      throw new ApiFailure("ACTIVATION_CODE_INVALID", "激活码无效、已使用或与姓名不一致");
    }
    if (activation.expiresAt && +new Date(activation.expiresAt) <= Date.now()) {
      await conditionalPatchDocs(
        C.freshmanActivationCodes,
        { _id: activation._id, status: "ACTIVE", useCount: currentUseCount },
        { status: "EXPIRED", updatedAt: new Date() }
      );
      throw new ApiFailure("ACTIVATION_CODE_EXPIRED", "激活码已过期，请联系管理员重新生成");
    }
    const eligibility = await getDoc(C.eligibility, activation.eligibilityId);
    if (
      !eligibility ||
      eligibility.studentNumber !== activation.studentNumber ||
      eligibility.nameNormalized !== activation.nameNormalized ||
      eligibility.cohort !== CURRENT_COHORT ||
      eligibility.active === false ||
      (eligibility.expiresAt && +new Date(eligibility.expiresAt) <= Date.now())
    ) {
      throw new ApiFailure("ACTIVATION_CODE_INVALID", "激活码对应的新生资格无效，请联系管理员");
    }
    const claimedAt = new Date();
    const claimed = await conditionalPatchDocs(
      C.freshmanActivationCodes,
      { _id: activation._id, status: "ACTIVE", useCount: currentUseCount },
      {
        status: "USED",
        useCount: currentUseCount + 1,
        usedAt: claimedAt,
        usedByUserId: actor.id,
        updatedAt: claimedAt
      }
    );
    if (claimed !== 1) throw new ApiFailure("ACTIVATION_CODE_INVALID", "激活码已被使用，请联系管理员");
    try {
      await bindFreshmanEligibility(actor.id, eligibility, "ACTIVATION_CODE");
    } catch (caught) {
      await conditionalPatchDocs(
        C.freshmanActivationCodes,
        { _id: activation._id, status: "USED", usedByUserId: actor.id },
        {
          status: "ACTIVE",
          useCount: currentUseCount,
          usedAt: null,
          usedByUserId: null,
          updatedAt: new Date()
        }
      ).catch(() => undefined);
      throw caught;
    }
    await writeAudit(
      actor.id,
      "FRESHMAN_ACTIVATION_CODE_VERIFIED",
      "STUDENT_IDENTITY",
      actor.id,
      "新生激活码认证",
      null,
      { studentNumber: activation.studentNumber, activationCodeId: activation._id }
    );
    const [student, identity, user] = await Promise.all([
      getDoc(C.students, actor.id),
      getStudentIdentity(actor.id),
      getDoc(C.users, actor.id)
    ]);
    return ok(verificationSummary(student, identity, user));
  }
  if (path === "/me/freshman-verification/manual-review" && method === "POST") {
    const runtimeConfiguration = await getPublishedRuntimeConfiguration();
    requireRuntimeOperation(
      runtimeConfiguration,
      runtimeConfiguration.verification.manualReviewEnabled,
      "人工复核申请当前已暂停，请使用其他认证方式"
    );
    const parsed = freshmanManualReviewCreateSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "人工复核申请信息不完整", {
        issues: parsed.error.issues
      });
    await requireIdentityPolicyConsents(actor.id);
    if (await isEligibleFreshmanUser(actor.id)) {
      const [student, identity, user] = await Promise.all([
        getDoc(C.students, actor.id),
        getStudentIdentity(actor.id),
        getDoc(C.users, actor.id)
      ]);
      return ok(verificationSummary(student, identity, user));
    }
    const pending = (await exactDocs(C.verificationReviews, { userId: actor.id })).find((review) =>
      ["PENDING", "REVIEWING"].includes(review.status)
    );
    if (pending) return ok(presentVerificationReview(pending));
    const eligibility = await activeEligibilityByStudent(parsed.data.studentNumber, parsed.data.realName);
    const reviewId = id("freshman-review");
    const review = {
      userId: actor.id,
      eligibilityId: eligibility?._id || null,
      studentNumber: parsed.data.studentNumber,
      realName: parsed.data.realName,
      nameNormalized: normalizeStudentName(parsed.data.realName),
      reason: parsed.data.reason,
      status: "PENDING",
      reviewedById: null,
      reviewNote: null,
      reviewedAt: null,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    await setDoc(C.verificationReviews, reviewId, review);
    await writeAudit(
      actor.id,
      "FRESHMAN_REVIEW_REQUEST",
      "FRESHMAN_VERIFICATION_REVIEW",
      reviewId,
      "用户申请人工复核",
      null,
      { studentNumber: parsed.data.studentNumber, status: "PENDING" }
    );
    return ok(presentVerificationReview({ _id: reviewId, ...review }));
  }
  if (
    path.startsWith("/roommate/") &&
    !(await getFeatureFlags()).roommateMatching &&
    actor.platformRole !== "PLATFORM_ADMIN"
  )
    throw new ApiFailure("FEATURE_DISABLED", "舍友匹配功能暂未开放");

  const roommateRuntime = path.startsWith("/roommate/") ? await getPublishedRuntimeConfiguration() : null;

  if (path === "/roommate/profile" && method === "GET") {
    const profile = await getDoc(C.profiles, actor.id);
    return ok(
      profile && !profile.deletedAt && profile.status !== "DELETED"
        ? await publicProfile(profile, { isSelf: true })
        : null
    );
  }
  if (path === "/roommate/profile" && method === "PUT") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.profileEditingEnabled,
      "匹配档案编辑暂未开放"
    );
    const student = await requireFreshman(actor.id);
    const parsed = roommateProfilePutSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "档案字段校验失败", { issues: parsed.error.issues });
    if (parsed.data.status && !["DRAFT", "PUBLISHED"].includes(parsed.data.status))
      throw new ApiFailure("BAD_REQUEST", "档案保存仅支持草稿或发布状态；暂停和删除请使用对应操作");
    const realName = student.realName || actor.displayName;
    const normalizedAnswers = normalizeRoommateAnswers({
      ...parsed.data.answers,
      nickname: realName,
      grade: student.freshmanCohort || CURRENT_COHORT,
      residentialCollege: "致仁书院"
    });
    const answers =
      normalizedAnswers.gender === "FEMALE"
        ? { ...normalizedAnswers, preferredAreas: ["hupan"], acceptableAreas: ["hupan"] }
        : normalizedAnswers;
    const previous = await getDoc(C.profiles, actor.id);
    if (previous?.lockedGroupId) throw new ApiFailure("CONFLICT", "已锁定小组的匹配档案不能由成员自行修改");
    const previousContacts = normalizeContactSettings(student.contactSettings);
    const contactSettings = parsed.data.contactSettings
      ? normalizeContactSettingsForStorage(parsed.data.contactSettings, previousContacts)
      : previousContacts;
    await assertSafeUserText(wxContext.OPENID || "", profileUserText(answers, contactSettings));
    const nextStatus = parsed.data.status || previous?.status || "DRAFT";
    if (nextStatus === "PUBLISHED") {
      requireMatchingRuntimeOperation(
        roommateRuntime!,
        roommateRuntime!.matching.profilePublishingEnabled,
        "匹配档案发布暂未开放"
      );
      await requireConsent(actor.id);
    }
    await setDoc(C.profiles, actor.id, {
      userId: actor.id,
      status: nextStatus,
      schemaVersion: 2,
      nickname: realName,
      answers,
      visibility: parsed.data.visibility,
      lockedGroupId: previous?.lockedGroupId || null,
      createdAt: previous?.createdAt || new Date(),
      updatedAt: new Date(),
      publishedAt:
        nextStatus === "PUBLISHED"
          ? new Date()
          : nextStatus === "DRAFT"
            ? null
            : previous?.publishedAt || null
    });
    await patchDoc(C.students, actor.id, {
      residentialCollege: "致仁书院",
      ...(answers.province ? { province: answers.province } : {}),
      ...(answers.gender ? { gender: answers.gender } : {}),
      intendedMajor:
        parsed.data.answers.intendedMajor !== undefined
          ? answers.intendedMajor || ""
          : student.intendedMajor || "",
      intro: parsed.data.answers.intro !== undefined ? answers.intro || "" : student.intro || "",
      contactSettings: parsed.data.contactSettings ? contactSettings : student.contactSettings,
      updatedAt: new Date()
    });
    return ok(await publicProfile((await getDoc(C.profiles, actor.id))!, { isSelf: true }));
  }
  if (path === "/roommate/profile/publish" && method === "POST") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.profilePublishingEnabled,
      "匹配档案发布暂未开放"
    );
    await requireFreshman(actor.id);
    await requireConsent(actor.id);
    const profile = await getDoc(C.profiles, actor.id);
    if (!profile || profile.deletedAt || profile.status === "DELETED")
      throw new ApiFailure("NOT_FOUND", "请先填写匹配档案");
    if (profile.lockedGroupId) throw new ApiFailure("CONFLICT", "已锁定小组的匹配档案不能重复发布");
    const answers = normalizeRoommateAnswers(profile.answers);
    if (!answers.province || !answers.gender)
      throw new ApiFailure("VALIDATION_ERROR", "发布前请完善省份和性别");
    await patchDoc(C.profiles, actor.id, {
      status: "PUBLISHED",
      publishedAt: new Date(),
      updatedAt: new Date()
    });
    return ok(await publicProfile((await getDoc(C.profiles, actor.id))!, { isSelf: true }));
  }
  if (path === "/roommate/profile/pause" && method === "POST") {
    const profile = await getDoc(C.profiles, actor.id);
    if (!profile || profile.deletedAt || profile.status === "DELETED")
      throw new ApiFailure("NOT_FOUND", "匹配档案不存在");
    await patchDoc(C.profiles, actor.id, { status: "PAUSED", updatedAt: new Date() });
    return ok(await publicProfile((await getDoc(C.profiles, actor.id))!, { isSelf: true }));
  }
  if (path === "/roommate/profile" && method === "DELETE") {
    const profile = await getDoc(C.profiles, actor.id);
    if (!profile || profile.deletedAt || profile.status === "DELETED") return ok({ ok: true });
    await patchDoc(C.profiles, actor.id, { status: "DELETED", deletedAt: new Date(), updatedAt: new Date() });
    return ok({ ok: true });
  }

  if ((path === "/roommate/recommendations" || path === "/roommate/lobby") && method === "GET") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.lobbyEnabled,
      "匹配大厅暂未开放"
    );
    const viewerStudent = await requireFreshman(actor.id);
    await requireConsent(actor.id);
    const [profileDocuments, students, identities, users, outgoingBlocks, incomingBlocks] = await Promise.all(
      [
        exactDocs(C.profiles, { status: "PUBLISHED" }),
        exactDocs(C.students, { freshmanCohort: CURRENT_COHORT }),
        exactDocs(C.studentIdentities, { cohort: CURRENT_COHORT }),
        exactDocs(C.users, { status: "ACTIVE" }),
        exactDocs(C.blocks, { ownerId: actor.id }),
        exactDocs(C.blocks, { targetId: actor.id })
      ]
    );
    const published = profileDocuments.filter((item) => !item.deletedAt);
    const studentByUserId = new Map(students.map((student) => [student.userId, student]));
    const identityByUserId = new Map(identities.map((identity) => [identity.userId, identity]));
    const userById = new Map(users.map((user) => [user._id || user.id, user]));
    const candidates = published.map((document) => ({
      document,
      student: studentByUserId.get(document.userId) || null,
      identity: identityByUserId.get(document.userId) || null,
      user: userById.get(document.userId) || null
    }));
    const eligibleCandidates = candidates.filter(
      (entry) => isCurrentFreshman(entry.student, entry.identity) && entry.user?.status === "ACTIVE"
    );
    const documents = eligibleCandidates.map((entry) => entry.document);
    const studentsById = new Map(eligibleCandidates.map((entry) => [entry.document.userId, entry.student!]));
    const usersById = new Map(eligibleCandidates.map((entry) => [entry.document.userId, entry.user!]));
    const profiles = await matchingProfiles(documents, [...outgoingBlocks, ...incomingBlocks]);
    const owner = profiles.find((profile) => profile.userId === actor.id);
    if (!owner || owner.lockedGroupId || !owner.answers.gender)
      return ok({ items: [], nextCursor: null, hasMore: false, total: 0 });
    const recruitableProfiles = profiles.filter(
      (profile) =>
        profile.userId === actor.id ||
        (!profile.lockedGroupId && profile.answers.gender === owner.answers.gender)
    );
    const configuration = await getPublishedMatchingConfiguration();
    const ranked = rankProfiles(owner, recruitableProfiles, configuration);
    const offset = Math.max(0, Number.parseInt(String(data.cursor || "0"), 10) || 0);
    const configuredLimit = roommateRuntime!.matching.lobbyPageSize;
    const limit = Math.min(
      100,
      Math.max(5, Number.parseInt(String(data.limit || configuredLimit), 10) || configuredLimit)
    );
    const results = ranked.slice(offset, offset + limit);
    const byId = new Map(documents.map((document) => [document.userId, document]));
    const items = await Promise.all(
      results.map(async (result) => {
        const document = byId.get(result.candidateId)!;
        const targetStudent = studentsById.get(result.candidateId)!;
        const user = usersById.get(result.candidateId);
        await setDoc(
          C.matchSnapshots,
          `match-${normalizeId(actor.id)}__${normalizeId(result.candidateId)}__${normalizeId(configuration.version)}`,
          {
            ownerId: actor.id,
            candidateId: result.candidateId,
            score: result.score,
            coverage: result.coverage,
            reasons: result.reasons,
            conflicts: result.conflicts,
            dimensions: result.dimensions,
            configurationVersion: configuration.version,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        );
        return {
          ...result,
          candidate: await publicProfile(
            document,
            {
              viewerIsVerifiedFreshman: true,
              viewerCohort: viewerStudent.freshmanCohort,
              targetCohort: targetStudent.freshmanCohort,
              blocked: false,
              contactView: "PREVIEW"
            },
            { student: targetStudent, user }
          ),
          displayName:
            targetStudent.realName ||
            identityByUserId.get(result.candidateId)?.realName ||
            user?.displayName ||
            document.nickname
        };
      })
    );
    const nextOffset = offset + items.length;
    return ok({
      items,
      nextCursor: nextOffset < ranked.length ? String(nextOffset) : null,
      hasMore: nextOffset < ranked.length,
      total: ranked.length
    });
  }
  if (
    (path.startsWith("/roommate/recommendations/") || path.startsWith("/roommate/lobby/")) &&
    method === "GET"
  ) {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.lobbyEnabled,
      "匹配大厅暂未开放"
    );
    const viewerStudent = await requireFreshman(actor.id);
    await requireConsent(actor.id);
    const candidateId = path.split("/").pop()!;
    const [targetStudent, targetIdentity, targetUser] = await Promise.all([
      getDoc(C.students, candidateId),
      getStudentIdentity(candidateId),
      getDoc(C.users, candidateId)
    ]);
    if (!isCurrentFreshman(targetStudent, targetIdentity) || targetUser?.status !== "ACTIVE")
      throw new ApiFailure("NOT_FOUND", "该档案当前不可查看");
    const blocked = await hasBlockBetween(actor.id, candidateId);
    if (blocked) throw new ApiFailure("NOT_FOUND", "该档案当前不可查看");
    const documents = [await getDoc(C.profiles, actor.id), await getDoc(C.profiles, candidateId)].filter(
      Boolean
    ) as Document[];
    if (documents.length !== 2) throw new ApiFailure("NOT_FOUND", "匹配档案不存在");
    const profiles = await matchingProfiles(documents);
    const ownerProfile = profiles.find((profile) => profile.userId === actor.id);
    const candidateProfile = profiles.find((profile) => profile.userId === candidateId);
    if (
      !ownerProfile ||
      !candidateProfile ||
      ownerProfile.status !== "PUBLISHED" ||
      candidateProfile.status !== "PUBLISHED" ||
      ownerProfile.lockedGroupId ||
      candidateProfile.lockedGroupId ||
      !ownerProfile.answers.gender ||
      ownerProfile.answers.gender !== candidateProfile.answers.gender
    )
      throw new ApiFailure("NOT_FOUND", "该候选人当前不在匹配大厅中");
    const configuration = await getPublishedMatchingConfiguration();
    const result = matchProfiles(ownerProfile, candidateProfile, configuration);
    if (!result) throw new ApiFailure("NOT_FOUND", "该候选人不满足硬性匹配条件");
    await setDoc(
      C.matchSnapshots,
      `match-${normalizeId(actor.id)}__${normalizeId(candidateId)}__${normalizeId(configuration.version)}`,
      {
        ownerId: actor.id,
        candidateId,
        score: result.score,
        coverage: result.coverage,
        reasons: result.reasons,
        conflicts: result.conflicts,
        dimensions: result.dimensions,
        configurationVersion: configuration.version,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    );
    return ok({
      ...result,
      candidate: await publicProfile(documents[1]!, {
        viewerIsVerifiedFreshman: true,
        viewerCohort: viewerStudent.freshmanCohort,
        targetCohort: targetStudent!.freshmanCohort,
        blocked,
        contactView: "DETAIL"
      }),
      displayName:
        targetIdentity?.realName ||
        targetStudent?.realName ||
        targetUser?.displayName ||
        documents[1]!.nickname,
      privacyNotice: "仅向有效的同届认证新生展示；首选联系方式已优先排列。"
    });
  }

  if (path === "/roommate/students/search" && method === "GET") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.searchEnabled,
      "定向搜索暂未开放"
    );
    const viewerStudent = await requireFreshman(actor.id);
    await requireConsent(actor.id);
    const rawQuery = String(data.q || "").trim();
    const normalizedPhone = rawQuery.replace(/[\s()-]/gu, "").replace(/^\+86/u, "");
    const phoneQuery = /^1[3-9]\d{9}$/u.test(normalizedPhone);
    const normalizedName = normalizeStudentName(rawQuery);
    if (!phoneQuery && (normalizedName.length < 2 || normalizedName.length > 30))
      throw new ApiFailure("BAD_REQUEST", "请输入完整姓名或 11 位手机号");
    const expectedPhoneHash = phoneQuery ? hashPhone(normalizedPhone, PHONE_PEPPER) : "";
    const [identities, students, users, profiles] = await Promise.all([
      allDocs(C.studentIdentities),
      allDocs(C.students),
      allDocs(C.users),
      allDocs(C.profiles)
    ]);
    const studentByUserId = new Map(students.map((student) => [student.userId, student]));
    const userById = new Map(users.map((user) => [user._id || user.id, user]));
    const profileByUserId = new Map(profiles.map((profile) => [profile.userId, profile]));
    const results = [];
    for (const identity of identities) {
      if (identity.userId === actor.id) continue;
      const matches = phoneQuery
        ? identity.phoneHash === expectedPhoneHash
        : normalizeStudentName(identity.realName || "") === normalizedName;
      if (!matches) continue;
      const student = studentByUserId.get(identity.userId) || null;
      const user = userById.get(identity.userId) || null;
      const profile = profileByUserId.get(identity.userId) || null;
      if (
        !isCurrentFreshman(student, identity) ||
        user?.status !== "ACTIVE" ||
        profile?.status !== "PUBLISHED" ||
        profile.deletedAt ||
        (await hasBlockBetween(actor.id, identity.userId))
      )
        continue;
      results.push({
        userId: identity.userId,
        displayName: identity.realName || student?.realName || user?.displayName || "致仁同学",
        maskedPhone: identity.phoneLast4 ? `*******${identity.phoneLast4}` : "未提供",
        profileStatus: profile.status,
        canViewProfile: true,
        province: student?.province || profile.answers?.province || null,
        gender: student?.gender || profile.answers?.gender || null,
        canInvite:
          !profile.lockedGroupId &&
          Boolean(viewerStudent.gender) &&
          viewerStudent.gender === (student?.gender || profile.answers?.gender)
      });
      if (results.length >= 20) break;
    }
    return ok(results);
  }

  if (path === "/roommate/favorites" && method === "GET") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.favoritesEnabled,
      "收藏功能暂未开放"
    );
    const viewerStudent = await requireFreshman(actor.id);
    await requireConsent(actor.id);
    const favorites = (await exactDocs(C.favorites, { ownerId: actor.id })).sort(
      (left, right) => +new Date(right.createdAt || 0) - +new Date(left.createdAt || 0)
    );
    const visible = [];
    for (const favorite of favorites) {
      const targetId = favorite.targetId;
      const [profile, student, identity, user] = await Promise.all([
        getDoc(C.profiles, targetId),
        getDoc(C.students, targetId),
        getStudentIdentity(targetId),
        getDoc(C.users, targetId)
      ]);
      if (
        !profile ||
        profile.status !== "PUBLISHED" ||
        profile.deletedAt ||
        user?.status !== "ACTIVE" ||
        !isCurrentFreshman(student, identity) ||
        (await hasBlockBetween(actor.id, targetId))
      )
        continue;
      visible.push({
        id: favorite._id,
        targetId,
        createdAt: favorite.createdAt,
        displayName: user.displayName || profile.nickname,
        candidate: await publicProfile(profile, {
          viewerIsVerifiedFreshman: true,
          viewerCohort: viewerStudent.freshmanCohort,
          targetCohort: student!.freshmanCohort,
          contactView: "PREVIEW"
        })
      });
    }
    return ok(visible);
  }
  if (path.startsWith("/roommate/favorites/")) {
    await requireFreshman(actor.id);
    const targetId = path.split("/").pop()!;
    const documentId = `${normalizeId(actor.id)}__${normalizeId(targetId)}`;
    if (targetId === actor.id) throw new ApiFailure("BAD_REQUEST", "不能收藏自己");
    if (method === "DELETE") {
      await removeDoc(C.favorites, documentId).catch(() => undefined);
    } else if (method === "POST") {
      requireMatchingRuntimeOperation(
        roommateRuntime!,
        roommateRuntime!.matching.favoritesEnabled,
        "收藏功能暂未开放"
      );
      const profile = await getDoc(C.profiles, targetId);
      if (!(await isEligibleFreshmanUser(targetId)) || !profile || profile.status !== "PUBLISHED")
        throw new ApiFailure("NOT_FOUND", "该匹配档案当前不可收藏");
      if (await hasBlockBetween(actor.id, targetId))
        throw new ApiFailure("FORBIDDEN", "任一方已选择不再匹配，无法收藏");
      await setDoc(C.favorites, documentId, {
        ownerId: actor.id,
        targetId,
        createdAt: new Date()
      });
    } else throw new ApiFailure("NOT_FOUND", "请求路径不存在");
    return ok({ ok: true });
  }
  if (path === "/roommate/blocks" && method === "GET") {
    const blocks = (await exactDocs(C.blocks, { ownerId: actor.id })).sort(
      (left, right) => +new Date(right.createdAt || 0) - +new Date(left.createdAt || 0)
    );
    return ok(
      await Promise.all(
        blocks.map(async (block) => {
          const target = await getDoc(C.users, block.targetId);
          return {
            id: block._id,
            targetId: block.targetId,
            displayName: target?.displayName || "已设为不再匹配的同学",
            targetStatus: target?.status || "UNKNOWN",
            createdAt: block.createdAt
          };
        })
      )
    );
  }
  if (path.startsWith("/roommate/blocks/")) {
    const targetId = path.split("/").pop()!;
    const documentId = `${normalizeId(actor.id)}__${normalizeId(targetId)}`;
    if (targetId === actor.id) throw new ApiFailure("BAD_REQUEST", "不能将自己设为不再匹配");
    if (method === "DELETE") {
      await removeDoc(C.blocks, documentId).catch(() => undefined);
    } else if (method === "POST") {
      if (!(await getDoc(C.users, targetId))) throw new ApiFailure("NOT_FOUND", "用户不存在");
      await setDoc(C.blocks, documentId, {
        ownerId: actor.id,
        targetId,
        createdAt: new Date()
      });
      await Promise.all([
        removeDoc(C.favorites, `${normalizeId(actor.id)}__${normalizeId(targetId)}`).catch(() => undefined),
        removeDoc(C.favorites, `${normalizeId(targetId)}__${normalizeId(actor.id)}`).catch(() => undefined)
      ]);
      const invitations = (await allDocs(C.invitations)).filter(
        (invitation) =>
          invitation.status === "PENDING" &&
          ((invitation.requesterId === actor.id && invitation.recipientId === targetId) ||
            (invitation.requesterId === targetId && invitation.recipientId === actor.id))
      );
      for (const invitation of invitations)
        await patchDoc(C.invitations, invitation._id, {
          status: "WITHDRAWN",
          respondedAt: new Date(),
          updatedAt: new Date()
        });
    } else throw new ApiFailure("NOT_FOUND", "请求路径不存在");
    return ok({ ok: true });
  }

  if (path === "/roommate/invitations" && method === "POST") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.invitationsEnabled,
      "舍友邀请暂未开放"
    );
    await requireFreshman(actor.id);
    await requireConsent(actor.id);
    const parsed = invitationCreateSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "邀请信息校验失败", {
        issues: parsed.error.issues
      });
    if (parsed.data.recipientId === actor.id) throw new ApiFailure("BAD_REQUEST", "不能邀请自己");
    const requesterProfile = await getDoc(C.profiles, actor.id);
    if (!requesterProfile || requesterProfile.status !== "PUBLISHED")
      throw new ApiFailure("BAD_REQUEST", "请先发布自己的匹配档案");
    if (requesterProfile.lockedGroupId)
      throw new ApiFailure("BAD_REQUEST", "你已加入锁定小组，不能继续发送邀请");
    if (await hasBlockBetween(actor.id, parsed.data.recipientId))
      throw new ApiFailure("FORBIDDEN", "当前无法向该用户发送邀请");
    if (!(await isEligibleFreshmanUser(parsed.data.recipientId)))
      throw new ApiFailure("BAD_REQUEST", "对方当前不具备舍友匹配资格");
    const recipientProfile = await getDoc(C.profiles, parsed.data.recipientId);
    if (!recipientProfile || recipientProfile.status !== "PUBLISHED")
      throw new ApiFailure("BAD_REQUEST", "对方尚未发布匹配档案");
    const requesterGender = normalizeRoommateAnswers(requesterProfile.answers).gender;
    const recipientGender = normalizeRoommateAnswers(recipientProfile.answers).gender;
    if (!requesterGender || !recipientGender || requesterGender !== recipientGender)
      throw new ApiFailure("BAD_REQUEST", "仅同性同学可以发送组队邀请");
    if (recipientProfile.lockedGroupId)
      throw new ApiFailure("BAD_REQUEST", "对方已加入锁定小组，暂时无法接受邀请");
    const duplicate = (await allDocs(C.invitations)).some(
      (invitation) =>
        invitation.status === "PENDING" &&
        ((invitation.requesterId === actor.id && invitation.recipientId === parsed.data.recipientId) ||
          (invitation.requesterId === parsed.data.recipientId && invitation.recipientId === actor.id))
    );
    if (duplicate) throw new ApiFailure("CONFLICT", "双方已有待处理邀请");
    await assertSafeUserText(wxContext.OPENID || "", [parsed.data.message]);
    const invitationId = id("invite");
    const document = {
      requesterId: actor.id,
      recipientId: parsed.data.recipientId,
      status: "PENDING",
      message: parsed.data.message || "",
      createdAt: new Date(),
      updatedAt: new Date()
    };
    await setDoc(C.invitations, invitationId, document);
    await createNotification(
      parsed.data.recipientId,
      "ROOMMATE_INVITATION",
      "新的舍友邀请",
      `${actor.displayName} 向你发送了舍友邀请。`,
      invitationId
    );
    return ok({ _id: invitationId, id: invitationId, ...document });
  }
  if (path === "/roommate/invitations" && method === "GET") {
    const rows = (await allDocs(C.invitations)).filter(
      (item) => item.requesterId === actor.id || item.recipientId === actor.id
    );
    return ok(
      await Promise.all(
        rows
          .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
          .map(async (row) => {
            const [
              requester,
              recipient,
              requesterIdentity,
              recipientIdentity,
              requesterProfile,
              recipientProfile
            ] = await Promise.all([
              getDoc(C.users, row.requesterId),
              getDoc(C.users, row.recipientId),
              getStudentIdentity(row.requesterId),
              getStudentIdentity(row.recipientId),
              getDoc(C.profiles, row.requesterId),
              getDoc(C.profiles, row.recipientId)
            ]);
            return {
              ...row,
              id: row._id,
              requester: {
                ...requester,
                realName: requesterIdentity?.realName || requester?.displayName,
                profileStatus: requesterProfile?.status || null,
                canViewProfile: requesterProfile?.status === "PUBLISHED"
              },
              recipient: {
                ...recipient,
                realName: recipientIdentity?.realName || recipient?.displayName,
                profileStatus: recipientProfile?.status || null,
                canViewProfile: recipientProfile?.status === "PUBLISHED"
              }
            };
          })
      )
    );
  }
  if (/^\/roommate\/invitations\/[^/]+\/(accept|reject|withdraw)$/.test(path) && method === "POST") {
    const [, , , invitationId, action] = path.split("/");
    const invitation = await getDoc(C.invitations, invitationId!);
    if (!invitation) throw new ApiFailure("NOT_FOUND", "邀请不存在");
    if (invitation.status !== "PENDING") throw new ApiFailure("CONFLICT", "该邀请已经处理，不能重复操作");
    const nextStatus = action === "accept" ? "ACCEPTED" : action === "reject" ? "REJECTED" : "WITHDRAWN";
    if (nextStatus === "ACCEPTED")
      requireMatchingRuntimeOperation(
        roommateRuntime!,
        roommateRuntime!.matching.invitationsEnabled,
        "舍友邀请暂未开放"
      );
    if (nextStatus === "WITHDRAWN") {
      if (invitation.requesterId !== actor.id) throw new ApiFailure("FORBIDDEN", "只有发起人可以撤回邀请");
    } else {
      await requireFreshman(actor.id);
      if (invitation.recipientId !== actor.id) throw new ApiFailure("FORBIDDEN", "只有接收人可以处理邀请");
    }
    if (nextStatus === "ACCEPTED") {
      const [requesterProfile, recipientProfile, requesterEligible, recipientEligible] = await Promise.all([
        getDoc(C.profiles, invitation.requesterId),
        getDoc(C.profiles, invitation.recipientId),
        isEligibleFreshmanUser(invitation.requesterId),
        isEligibleFreshmanUser(invitation.recipientId)
      ]);
      if (
        !requesterEligible ||
        !recipientEligible ||
        !requesterProfile ||
        !recipientProfile ||
        requesterProfile.status !== "PUBLISHED" ||
        recipientProfile.status !== "PUBLISHED"
      )
        throw new ApiFailure("BAD_REQUEST", "双方需要保持有效的新生资格和已发布档案");
      if (requesterProfile.lockedGroupId || recipientProfile.lockedGroupId)
        throw new ApiFailure("BAD_REQUEST", "已有一方加入锁定小组，该邀请不能再接受");
      const requesterGender = normalizeRoommateAnswers(requesterProfile.answers).gender;
      const recipientGender = normalizeRoommateAnswers(recipientProfile.answers).gender;
      if (!requesterGender || !recipientGender || requesterGender !== recipientGender)
        throw new ApiFailure("BAD_REQUEST", "仅同性同学可以接受组队邀请");
      if (await hasBlockBetween(invitation.requesterId, invitation.recipientId))
        throw new ApiFailure("FORBIDDEN", "任一方已选择不再匹配，该邀请不能再接受");
    }
    await patchDoc(C.invitations, invitationId!, {
      status: nextStatus,
      respondedAt: new Date(),
      updatedAt: new Date()
    });
    await createNotification(
      nextStatus === "WITHDRAWN" ? invitation.recipientId : invitation.requesterId,
      `INVITATION_${nextStatus}`,
      `舍友邀请${nextStatus === "ACCEPTED" ? "已接受" : nextStatus === "REJECTED" ? "已拒绝" : "已撤回"}`,
      "请进入匹配页查看详情。",
      invitationId
    );
    return ok({ ...invitation, id: invitationId, status: nextStatus });
  }

  if (path === "/roommate/dorm-availability" && method === "GET") {
    await requireFreshman(actor.id);
    await requireConsent(actor.id);
    return ok(await getDormClaimAvailability());
  }

  if (path === "/roommate/groups" && method === "GET") {
    const groups = (await allDocs(C.groups))
      .filter(
        (group) =>
          !group.deletedAt &&
          ["FORMING", "LOCKED"].includes(group.status) &&
          group.memberIds?.includes(actor.id)
      )
      .sort((left, right) => +new Date(right.updatedAt || 0) - +new Date(left.updatedAt || 0));
    return ok(await Promise.all(groups.map((group) => presentRoommateGroup(group, actor.id))));
  }
  if (path === "/roommate/groups" && method === "POST") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.groupsEnabled,
      "组队功能暂未开放"
    );
    await requireFreshman(actor.id);
    await requireConsent(actor.id);
    const memberIds = [...new Set([actor.id, ...(Array.isArray(data.memberIds) ? data.memberIds : [])])];
    if (memberIds.length < 2 || memberIds.length > 5)
      throw new ApiFailure("BAD_REQUEST", "舍友小组人数需要在 2 至 5 人之间");
    const eligibility = await Promise.all(memberIds.map(isEligibleFreshmanUser));
    if (!eligibility.every(Boolean)) throw new ApiFailure("BAD_REQUEST", "所有成员都需要完成当届新生认证");
    const documents = (await allDocs(C.profiles)).filter(
      (item) => memberIds.includes(item.userId) && item.status === "PUBLISHED"
    );
    if (documents.length !== memberIds.length)
      throw new ApiFailure("BAD_REQUEST", "所有成员都需要先发布匹配档案");
    const activeGroup = (await allDocs(C.groups)).find(
      (group) =>
        !group.deletedAt &&
        ["FORMING", "LOCKED"].includes(group.status) &&
        group.memberIds?.some((memberId: string) => memberIds.includes(memberId))
    );
    if (activeGroup) throw new ApiFailure("CONFLICT", "有成员已经加入其他活动小组");
    const invitedUserIds = memberIds.filter((memberId) => memberId !== actor.id);
    const acceptedInvitations = await Promise.all(
      invitedUserIds.map((memberId) => availableAcceptedInvitation(actor.id, memberId))
    );
    if (acceptedInvitations.some((invitation) => !invitation))
      throw new ApiFailure("INVITATION_REQUIRED", "只有已明确接受舍友邀请的同学才能加入小组");
    const students = (await Promise.all(memberIds.map((memberId) => getDoc(C.students, memberId)))).filter(
      Boolean
    ) as Document[];
    try {
      validateDormGroupMembers(dormClaimMembersFromDocuments(documents, students));
    } catch (caught) {
      throw new ApiFailure("BAD_REQUEST", dormClaimValidationMessage(caught));
    }
    const configuration = await getPublishedMatchingConfiguration();
    const groupMatch = matchGroup(await matchingProfiles(documents), configuration);
    if (groupMatch.pairResults.some((pair) => !pair.result))
      throw new ApiFailure("BAD_REQUEST", "小组成员之间存在宿舍区、不再匹配关系或其他硬性冲突");
    const title =
      typeof data.title === "string" && data.title.trim() ? data.title.trim().slice(0, 60) : "舍友小组";
    await assertSafeUserText(wxContext.OPENID || "", [title]);
    const groupId = id("group");
    const group = {
      title,
      status: "FORMING",
      createdById: actor.id,
      memberIds,
      configurationVersion: configuration.version,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    await db.runTransaction(async (transaction: any) => {
      const currentProfiles: Document[] = [];
      const currentStudents: Document[] = [];
      for (const memberId of memberIds) {
        const claim = await getTransactionDoc(transaction, C.groupMemberships, normalizeId(memberId));
        if (claim) throw new ApiFailure("CONFLICT", "有成员已经加入其他活动小组，请刷新后重试");
        const [currentProfile, currentStudent] = await Promise.all([
          getTransactionDoc(transaction, C.profiles, memberId),
          getTransactionDoc(transaction, C.students, memberId)
        ]);
        if (!currentProfile || currentProfile.status !== "PUBLISHED" || currentProfile.deletedAt)
          throw new ApiFailure("CONFLICT", "成员档案状态已经变化，请刷新后重试");
        currentProfiles.push(currentProfile);
        if (currentStudent) currentStudents.push(currentStudent);
      }
      try {
        validateDormGroupMembers(dormClaimMembersFromDocuments(currentProfiles, currentStudents));
      } catch (caught) {
        throw new ApiFailure("BAD_REQUEST", dormClaimValidationMessage(caught));
      }
      for (const invitation of acceptedInvitations) {
        const current = await getTransactionDoc(transaction, C.invitations, invitation!._id);
        if (!current || current.status !== "ACCEPTED" || current.joinedGroupId)
          throw new ApiFailure("CONFLICT", "邀请状态已经变化，请刷新后重试");
      }
      await transaction
        .collection(C.groups)
        .doc(groupId)
        .set({ data: withoutId(group) });
      for (const memberId of memberIds)
        await transaction
          .collection(C.groupMemberships)
          .doc(normalizeId(memberId))
          .set({
            data: {
              userId: memberId,
              groupId,
              status: "ACTIVE",
              role: "MEMBER",
              lockConfirmedAt: null,
              createdAt: new Date(),
              updatedAt: new Date()
            }
          });
      for (const invitation of acceptedInvitations)
        await transaction
          .collection(C.invitations)
          .doc(invitation!._id)
          .update({
            data: { joinedGroupId: groupId, updatedAt: new Date() }
          });
    });
    return ok(await presentRoommateGroup({ _id: groupId, ...group }, actor.id));
  }
  if (/^\/roommate\/groups\/[^/]+$/.test(path) && method === "GET") {
    const groupId = path.split("/").pop()!;
    const group = await getDoc(C.groups, groupId);
    if (!group) throw new ApiFailure("NOT_FOUND", "小组不存在");
    if (!group.memberIds?.includes(actor.id) && actor.platformRole !== "PLATFORM_ADMIN")
      throw new ApiFailure("FORBIDDEN", "你不是该小组成员");
    return ok(await presentRoommateGroup(group, actor.id));
  }
  if (/^\/roommate\/groups\/[^/]+\/members$/.test(path) && method === "POST") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.groupsEnabled,
      "组队功能暂未开放"
    );
    await requireFreshman(actor.id);
    const groupId = path.split("/")[3]!;
    const group = await getDoc(C.groups, groupId);
    if (!group) throw new ApiFailure("NOT_FOUND", "小组不存在");
    if (!group.memberIds?.includes(actor.id)) throw new ApiFailure("FORBIDDEN", "你不是该小组成员");
    if (group.status === "LOCKED") throw new ApiFailure("BAD_REQUEST", "锁定小组不能添加成员");
    if (group.memberIds.length >= 5) throw new ApiFailure("BAD_REQUEST", "舍友小组已满 5 人");
    if (!data.userId || group.memberIds.includes(data.userId))
      throw new ApiFailure("BAD_REQUEST", "成员已经在小组中");
    if (!(await isEligibleFreshmanUser(data.userId)))
      throw new ApiFailure("BAD_REQUEST", "该成员尚未完成当届新生认证");
    const activeGroup = (await allDocs(C.groups)).find(
      (candidate) =>
        candidate._id !== groupId &&
        !candidate.deletedAt &&
        ["FORMING", "LOCKED"].includes(candidate.status) &&
        candidate.memberIds?.includes(data.userId)
    );
    if (activeGroup) throw new ApiFailure("CONFLICT", "该成员已经加入其他活动小组");
    const acceptedInvitation = await availableAcceptedInvitation(actor.id, data.userId);
    if (!acceptedInvitation) throw new ApiFailure("INVITATION_REQUIRED", "对方需要先明确接受你的舍友邀请");
    const profile = await getDoc(C.profiles, data.userId);
    if (!profile || profile.status !== "PUBLISHED")
      throw new ApiFailure("BAD_REQUEST", "该成员尚未发布匹配档案");
    const memberIds = [...group.memberIds, data.userId];
    const documents = await Promise.all(memberIds.map((memberId: string) => getDoc(C.profiles, memberId)));
    if (documents.some((document) => !document || document.status !== "PUBLISHED" || document.deletedAt))
      throw new ApiFailure("BAD_REQUEST", "小组中有成员的匹配档案已失效");
    const students = (await Promise.all(memberIds.map((memberId) => getDoc(C.students, memberId)))).filter(
      Boolean
    ) as Document[];
    try {
      validateDormGroupMembers(dormClaimMembersFromDocuments(documents as Document[], students));
    } catch (caught) {
      throw new ApiFailure("BAD_REQUEST", dormClaimValidationMessage(caught));
    }
    const configuration = await getPublishedMatchingConfiguration();
    const groupMatch = matchGroup(await matchingProfiles(documents as Document[]), configuration);
    if (groupMatch.pairResults.some((pair) => !pair.result))
      throw new ApiFailure("BAD_REQUEST", "该成员与小组存在宿舍区、不再匹配关系或其他硬性冲突");
    await db.runTransaction(async (transaction: any) => {
      const [currentGroup, membershipClaim, currentInvitation] = await Promise.all([
        getTransactionDoc(transaction, C.groups, groupId),
        getTransactionDoc(transaction, C.groupMemberships, normalizeId(data.userId)),
        getTransactionDoc(transaction, C.invitations, acceptedInvitation._id)
      ]);
      if (!currentGroup || currentGroup.status !== "FORMING" || !currentGroup.memberIds?.includes(actor.id))
        throw new ApiFailure("CONFLICT", "小组状态已经变化，请刷新后重试");
      if (membershipClaim) throw new ApiFailure("CONFLICT", "该成员已经加入其他活动小组");
      if (!currentInvitation || currentInvitation.status !== "ACCEPTED" || currentInvitation.joinedGroupId)
        throw new ApiFailure("CONFLICT", "邀请状态已经变化，请刷新后重试");
      const currentMemberIds = Array.isArray(currentGroup.memberIds) ? currentGroup.memberIds : [];
      if (currentMemberIds.length >= 5 || currentMemberIds.includes(data.userId))
        throw new ApiFailure("CONFLICT", "小组成员已经变化，请刷新后重试");
      const nextMemberIds = [...currentMemberIds, data.userId];
      const currentProfiles: Document[] = [];
      const currentStudents: Document[] = [];
      for (const memberId of nextMemberIds) {
        const [currentProfile, currentStudent] = await Promise.all([
          getTransactionDoc(transaction, C.profiles, memberId),
          getTransactionDoc(transaction, C.students, memberId)
        ]);
        if (!currentProfile || currentProfile.status !== "PUBLISHED" || currentProfile.deletedAt)
          throw new ApiFailure("CONFLICT", "成员档案状态已经变化，请刷新后重试");
        currentProfiles.push(currentProfile);
        if (currentStudent) currentStudents.push(currentStudent);
      }
      try {
        validateDormGroupMembers(dormClaimMembersFromDocuments(currentProfiles, currentStudents));
      } catch (caught) {
        throw new ApiFailure("BAD_REQUEST", dormClaimValidationMessage(caught));
      }
      await transaction
        .collection(C.groups)
        .doc(groupId)
        .update({
          data: { memberIds: nextMemberIds, updatedAt: new Date() }
        });
      for (const memberId of currentMemberIds) {
        const claim = await getTransactionDoc(transaction, C.groupMemberships, normalizeId(memberId));
        if (claim?.groupId === groupId)
          await transaction
            .collection(C.groupMemberships)
            .doc(normalizeId(memberId))
            .update({
              data: { role: "MEMBER", lockConfirmedAt: null, updatedAt: new Date() }
            });
      }
      await transaction
        .collection(C.groupMemberships)
        .doc(normalizeId(data.userId))
        .set({
          data: {
            userId: data.userId,
            groupId,
            status: "ACTIVE",
            role: "MEMBER",
            lockConfirmedAt: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });
      await transaction
        .collection(C.invitations)
        .doc(acceptedInvitation._id)
        .update({
          data: { joinedGroupId: groupId, updatedAt: new Date() }
        });
    });
    return ok(await presentRoommateGroup((await getDoc(C.groups, groupId))!, actor.id));
  }
  if (/^\/roommate\/groups\/[^/]+\/lock$/.test(path) && method === "POST") {
    requireMatchingRuntimeOperation(
      roommateRuntime!,
      roommateRuntime!.matching.groupsEnabled,
      "组队功能暂未开放"
    );
    await requireFreshman(actor.id);
    const groupId = path.split("/")[3]!;
    const group = await getDoc(C.groups, groupId);
    if (!group) throw new ApiFailure("NOT_FOUND", "小组不存在");
    if (!group.memberIds?.includes(actor.id)) throw new ApiFailure("FORBIDDEN", "你不是该小组成员");
    if (group.status === "LOCKED") return ok(await presentRoommateGroup(group, actor.id));
    if (![4, 5].includes(group.memberIds.length))
      throw new ApiFailure(
        "BAD_REQUEST",
        `小组达到 4 或 5 人后才能锁定，当前还差 ${Math.max(0, 4 - group.memberIds.length)} 人`
      );
    const [profiles, students, eligibility, claimControl, dormAreas, lockedGroups] = await Promise.all([
      Promise.all(group.memberIds.map((memberId: string) => getDoc(C.profiles, memberId))),
      Promise.all(group.memberIds.map((memberId: string) => getDoc(C.students, memberId))),
      Promise.all(group.memberIds.map((memberId: string) => isEligibleFreshmanUser(memberId))),
      getDormClaimControl(),
      allDocs(C.dormAreas),
      allDocs(C.groups)
    ]);
    if (!claimControl.enabled) throw new ApiFailure("DORM_CLAIM_CLOSED", claimControl.closedMessage);
    if (!eligibility.every(Boolean)) throw new ApiFailure("BAD_REQUEST", "所有成员都需要保持当届新生资格");
    if (profiles.some((profile) => !profile || profile.status !== "PUBLISHED" || profile.deletedAt))
      throw new ApiFailure("BAD_REQUEST", "所有成员都需要保持档案发布状态");
    if (profiles.some((profile) => profile?.lockedGroupId))
      throw new ApiFailure("BAD_REQUEST", "有成员已经加入其他锁定小组");
    let claimRule: ReturnType<typeof validateDormClaimMembers>;
    try {
      claimRule = validateDormClaimMembers(
        dormClaimMembersFromDocuments(profiles as Document[], students.filter(Boolean) as Document[])
      );
    } catch (caught) {
      throw new ApiFailure("BAD_REQUEST", dormClaimValidationMessage(caught));
    }
    const claimArea = dormAreas.find(
      (area) =>
        area.areaId === claimRule.areaId &&
        (!area.cohort || area.cohort === CURRENT_COHORT) &&
        area.enabled !== false &&
        area.status !== "CLOSED"
    );
    const groupLimit = resolveDormGroupLimit(claimArea, claimRule.groupSize);
    if (!claimArea || groupLimit === null)
      throw new ApiFailure("DORM_INVENTORY_MISSING", "寝室类型名额尚未配置，请联系管理员");
    const lockedSameSize = lockedGroups.filter(
      (candidate) =>
        !candidate.deletedAt &&
        candidate.status === "LOCKED" &&
        Array.isArray(candidate.memberIds) &&
        candidate.memberIds.length === claimRule.groupSize
    );
    if (lockedSameSize.length >= groupLimit)
      throw new ApiFailure(
        "DORM_FULL",
        `${claimRule.areaId === "hupan" ? "湖畔四人寝" : "荔园2栋五人寝"}名额已满`
      );
    const legacyLockedCount = lockedSameSize.filter(
      (candidate) => !String(candidate.dormRoomId || "").startsWith(`quota:${CURRENT_COHORT}:`)
    ).length;
    const configuration = await getPublishedMatchingConfiguration();
    const groupMatch = matchGroup(await matchingProfiles(profiles as Document[]), configuration);
    if (groupMatch.pairResults.some((pair) => !pair.result))
      throw new ApiFailure("BAD_REQUEST", "小组当前存在宿舍区、不再匹配关系或其他硬性冲突，不能锁定");
    await db.runTransaction(async (transaction: any) => {
      const currentGroup = await getTransactionDoc(transaction, C.groups, groupId);
      if (!currentGroup || currentGroup.status !== "FORMING" || !currentGroup.memberIds?.includes(actor.id))
        throw new ApiFailure("CONFLICT", "小组状态已经变化，请刷新后重试");
      const currentControlDocument = await getTransactionDoc(
        transaction,
        C.systemSettings,
        dormClaimControlDocumentId()
      );
      const currentControlParsed = parseDormClaimControlDocument(currentControlDocument);
      const currentControl = currentControlParsed.success
        ? currentControlParsed.data
        : createDefaultDormClaimControl(CURRENT_COHORT);
      if (!currentControl.enabled) throw new ApiFailure("DORM_CLAIM_CLOSED", currentControl.closedMessage);
      const currentMemberIds = Array.isArray(currentGroup.memberIds) ? currentGroup.memberIds : [];
      if (
        currentMemberIds.length !== group.memberIds.length ||
        currentMemberIds.some((memberId: string) => !group.memberIds.includes(memberId))
      )
        throw new ApiFailure("CONFLICT", "小组成员已经变化，请刷新后重试");
      const claims: Document[] = [];
      for (const memberId of currentMemberIds) {
        const claim = await getTransactionDoc(transaction, C.groupMemberships, normalizeId(memberId));
        if (claim && (claim.groupId !== groupId || claim.status !== "ACTIVE"))
          throw new ApiFailure("CONFLICT", "成员的小组状态已经变化，请刷新后重试");
        if (!claim) {
          const createdClaim = {
            userId: memberId,
            groupId,
            status: "ACTIVE",
            role: "MEMBER",
            lockConfirmedAt: memberId === actor.id ? new Date() : null,
            createdAt: new Date(),
            updatedAt: new Date()
          };
          await transaction.collection(C.groupMemberships).doc(normalizeId(memberId)).set({
            data: createdClaim
          });
          claims.push(createdClaim);
        } else {
          claims.push(claim);
        }
      }
      const actorClaim = claims.find((claim) => claim.userId === actor.id)!;
      if (!actorClaim.lockConfirmedAt)
        await transaction
          .collection(C.groupMemberships)
          .doc(normalizeId(actor.id))
          .update({
            data: { role: "MEMBER", lockConfirmedAt: new Date(), updatedAt: new Date() }
          });
      const allConfirmed = claims.every(
        (claim) => claim.userId === actor.id || Boolean(claim.lockConfirmedAt)
      );
      if (!allConfirmed) return;

      const lockedAt = new Date();
      const currentProfiles: Document[] = [];
      const currentStudents: Document[] = [];
      for (const memberId of currentMemberIds) {
        const [currentProfile, currentStudent] = await Promise.all([
          getTransactionDoc(transaction, C.profiles, memberId),
          getTransactionDoc(transaction, C.students, memberId)
        ]);
        if (!currentProfile || currentProfile.status !== "PUBLISHED" || currentProfile.lockedGroupId)
          throw new ApiFailure("CONFLICT", "成员档案状态已经变化，请刷新后重试");
        currentProfiles.push(currentProfile);
        if (currentStudent) currentStudents.push(currentStudent);
      }
      let currentClaimRule: ReturnType<typeof validateDormClaimMembers>;
      try {
        currentClaimRule = validateDormClaimMembers(
          dormClaimMembersFromDocuments(currentProfiles, currentStudents)
        );
      } catch (caught) {
        throw new ApiFailure("BAD_REQUEST", dormClaimValidationMessage(caught));
      }
      const currentArea = await getTransactionDoc(transaction, C.dormAreas, claimArea._id);
      const currentGroupLimit = resolveDormGroupLimit(currentArea, currentClaimRule.groupSize);
      if (
        !currentArea ||
        currentArea.enabled === false ||
        currentArea.status === "CLOSED" ||
        currentGroupLimit === null
      )
        throw new ApiFailure("DORM_INVENTORY_MISSING", "寝室类型名额尚未配置或已关闭");
      let claimedQuotaSlot: string | null = null;
      for (let slot = legacyLockedCount + 1; slot <= currentGroupLimit; slot += 1) {
        const candidate = dormQuotaSlotId(currentClaimRule.areaId, slot);
        const existingClaim = await getTransactionDoc(
          transaction,
          C.dormRoomClaims,
          dormRoomClaimDocumentId(candidate)
        );
        if (!existingClaim || existingClaim.status === "RELEASED") {
          claimedQuotaSlot = candidate;
          break;
        }
      }
      if (!claimedQuotaSlot)
        throw new ApiFailure(
          "DORM_FULL",
          `${currentClaimRule.areaId === "hupan" ? "湖畔四人寝" : "荔园2栋五人寝"}名额已满`
        );
      await transaction
        .collection(C.dormRoomClaims)
        .doc(dormRoomClaimDocumentId(claimedQuotaSlot))
        .set({
          data: {
            cohort: CURRENT_COHORT,
            roomId: claimedQuotaSlot,
            areaId: currentClaimRule.areaId,
            groupId,
            status: "CLAIMED",
            claimedAt: lockedAt,
            updatedAt: lockedAt
          }
        });
      for (const memberId of currentMemberIds) {
        await transaction
          .collection(C.profiles)
          .doc(memberId)
          .update({
            data: { lockedGroupId: groupId, updatedAt: lockedAt }
          });
        await transaction
          .collection(C.groupMemberships)
          .doc(normalizeId(memberId))
          .update({
            data: { status: "LOCKED", role: "MEMBER", updatedAt: lockedAt }
          });
      }
      await transaction
        .collection(C.groups)
        .doc(groupId)
        .update({
          data: {
            status: "LOCKED",
            lockedAt,
            dormAreaId: currentClaimRule.areaId,
            dormRoomId: claimedQuotaSlot,
            roomCode: null,
            updatedAt: lockedAt
          }
        });
    });
    return ok(await presentRoommateGroup((await getDoc(C.groups, groupId))!, actor.id));
  }
  if (/^\/roommate\/groups\/[^/]+\/members\/[^/]+$/.test(path) && method === "DELETE") {
    await requireFreshman(actor.id);
    const [, , , groupId, , userId] = path.split("/");
    const group = await getDoc(C.groups, groupId!);
    if (!group) throw new ApiFailure("NOT_FOUND", "小组不存在");
    if (group.status === "LOCKED") throw new ApiFailure("BAD_REQUEST", "锁定小组不能退出");
    if (!group.memberIds?.includes(userId)) throw new ApiFailure("NOT_FOUND", "该用户不在小组中");
    if (actor.id !== userId) throw new ApiFailure("FORBIDDEN", "成员只能主动退出自己的小组");
    const joinedInvitations = await exactDocs(C.invitations, { joinedGroupId: groupId });
    const result = await db.runTransaction(async (transaction: any) => {
      const currentGroup = await getTransactionDoc(transaction, C.groups, groupId!);
      if (!currentGroup || currentGroup.status !== "FORMING")
        throw new ApiFailure("CONFLICT", "小组状态已经变化，请刷新后重试");
      if (!currentGroup.memberIds?.includes(userId))
        throw new ApiFailure("CONFLICT", "成员状态已经变化，请刷新后重试");
      if (actor.id !== userId) throw new ApiFailure("FORBIDDEN", "成员只能主动退出自己的小组");
      const remaining = currentGroup.memberIds.filter((memberId: string) => memberId !== userId);
      const invitationsToRelease =
        remaining.length < 2
          ? joinedInvitations
          : joinedInvitations.filter(
              (invitation) =>
                invitation.requesterId === userId || invitation.recipientId === userId
            );
      for (const invitation of invitationsToRelease) {
        const currentInvitation = await getTransactionDoc(transaction, C.invitations, invitation._id);
        if (currentInvitation?.status === "ACCEPTED" && currentInvitation.joinedGroupId === groupId)
          await transaction
            .collection(C.invitations)
            .doc(invitation._id)
            .update({ data: { joinedGroupId: null, updatedAt: new Date() } });
      }
      const removedClaim = await getTransactionDoc(transaction, C.groupMemberships, normalizeId(userId!));
      if (removedClaim?.groupId === groupId)
        await transaction.collection(C.groupMemberships).doc(normalizeId(userId!)).remove();
      if (remaining.length < 2) {
        for (const memberId of remaining) {
          const claim = await getTransactionDoc(transaction, C.groupMemberships, normalizeId(memberId));
          if (claim?.groupId === groupId)
            await transaction.collection(C.groupMemberships).doc(normalizeId(memberId)).remove();
        }
        await transaction
          .collection(C.groups)
          .doc(groupId!)
          .update({
            data: {
              memberIds: [],
              status: "DISBANDED",
              deletedAt: new Date(),
              updatedAt: new Date()
            }
          });
      } else {
        for (const memberId of remaining) {
          const claim = await getTransactionDoc(transaction, C.groupMemberships, normalizeId(memberId));
          if (claim?.groupId === groupId)
            await transaction
              .collection(C.groupMemberships)
              .doc(normalizeId(memberId))
              .update({
                data: { role: "MEMBER", lockConfirmedAt: null, updatedAt: new Date() }
              });
        }
        await transaction
          .collection(C.groups)
          .doc(groupId!)
          .update({
            data: {
              memberIds: remaining,
              updatedAt: new Date()
            }
          });
      }
      return {
        ok: true,
        disbanded: remaining.length < 2,
        lockConfirmationsReset: remaining.length >= 2
      };
    });
    return ok(result);
  }

  if (path === "/roommate/reports" && method === "POST") {
    const parsed = reportCreateSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "举报信息校验失败", {
        issues: parsed.error.issues
      });
    if (parsed.data.targetUserId === actor.id) throw new ApiFailure("BAD_REQUEST", "不能举报自己");
    if (!(await getDoc(C.users, parsed.data.targetUserId))) throw new ApiFailure("NOT_FOUND", "用户不存在");
    await assertSafeUserText(wxContext.OPENID || "", [parsed.data.reason]);
    const reportId = id("report");
    await setDoc(C.reports, reportId, {
      reporterId: actor.id,
      targetUserId: parsed.data.targetUserId,
      category: parsed.data.category,
      reason: parsed.data.reason,
      status: "PENDING",
      createdAt: new Date()
    });
    return ok({ id: reportId, status: "PENDING" });
  }

  if (path === "/admin/access" && method === "GET") return ok(await resolveAdminAccess(actor));

  if (path === "/admin/bootstrap/request-code" && method === "POST") {
    const parsed = miniappAdminBootstrapRequestSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "最高管理员校园邮箱格式不正确", {
        issues: parsed.error.issues
      });
    if (!otpMail || ADMIN_IDENTITY_PEPPER.length < 24 || !ROOT_ADMIN_EMAIL_HASH)
      throw new ApiFailure("SERVICE_NOT_CONFIGURED", "管理员身份验证暂不可用");
    if (await rootAdminAccount()) throw new ApiFailure("CONFLICT", "最高管理员已经完成绑定");
    const identityHash = hashAdminIdentifier("CAMPUS_EMAIL", parsed.data.email);
    if (!hashEquals(identityHash, ROOT_ADMIN_EMAIL_HASH))
      return ok({ accepted: true, expiresInSeconds: OTP_TTL_MS / 1000 });
    const now = Date.now();
    const related = (await allDocs(C.challenges)).filter(
      (challenge) =>
        challenge.purpose === "ADMIN_BOOTSTRAP" &&
        (challenge.userId === actor.id || challenge.identityHash === identityHash)
    );
    if (related.some((challenge) => now - +new Date(challenge.createdAt) < OTP_RESEND_MS))
      throw new ApiFailure("RATE_LIMITED", "验证码发送过于频繁，请稍后再试", {
        retryAfterSeconds: 60
      });
    const challengeId = id("admin-bootstrap");
    const code = generateOtp();
    try {
      await otpMail.sendCode(parsed.data.email, code);
    } catch {
      throw new ApiFailure("SERVICE_NOT_CONFIGURED", "管理员验证码邮件暂时无法发送");
    }
    await setDoc(C.challenges, challengeId, {
      purpose: "ADMIN_BOOTSTRAP",
      userId: actor.id,
      identityType: "CAMPUS_EMAIL",
      identityHash,
      identityMasked: maskAdminIdentifier("CAMPUS_EMAIL", parsed.data.email),
      codeHash: hashOtp(challengeId, code, OTP_SECRET),
      attemptCount: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      createdAt: new Date(),
      sentAt: new Date(),
      expiresAt: new Date(now + OTP_TTL_MS),
      consumedAt: null
    });
    return ok({
      accepted: true,
      expiresInSeconds: OTP_TTL_MS / 1000,
      resendAfterSeconds: OTP_RESEND_MS / 1000,
      ...(ENABLE_DEMO_AUTH ? { testCode: code } : {})
    });
  }

  if (path === "/admin/bootstrap/confirm" && method === "POST") {
    const parsed = miniappAdminBootstrapConfirmSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "管理员验证码格式不正确", {
        issues: parsed.error.issues
      });
    if (await rootAdminAccount()) throw new ApiFailure("CONFLICT", "最高管理员已经完成绑定");
    const identityHash = hashAdminIdentifier("CAMPUS_EMAIL", parsed.data.email);
    const challenge = (await allDocs(C.challenges))
      .filter(
        (item) =>
          item.purpose === "ADMIN_BOOTSTRAP" &&
          item.userId === actor.id &&
          item.identityHash === identityHash &&
          !item.consumedAt
      )
      .sort((left, right) => +new Date(right.createdAt) - +new Date(left.createdAt))[0];
    if (!challenge || !hashEquals(identityHash, ROOT_ADMIN_EMAIL_HASH))
      throw new ApiFailure("OTP_INVALID", "验证码无效或管理员身份未配置");
    if (+new Date(challenge.expiresAt) <= Date.now())
      throw new ApiFailure("OTP_EXPIRED", "验证码已过期，请重新获取");
    if (challenge.attemptCount >= challenge.maxAttempts)
      throw new ApiFailure("RATE_LIMITED", "验证码尝试次数已用完");
    await patchDoc(C.challenges, challenge._id, {
      attemptCount: challenge.attemptCount + 1,
      updatedAt: new Date()
    });
    if (!verifyOtp(challenge._id, parsed.data.code, challenge.codeHash, OTP_SECRET))
      throw new ApiFailure("OTP_INVALID", "验证码无效或管理员身份未配置");
    await ensureSystemAdminRoles();
    const superRole = (await allDocs(C.adminRoles)).find((role) => role.systemRole === "SUPER_ADMIN");
    if (!superRole) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "超级管理员角色尚未初始化");
    const accountId = `admin-account-${normalizeId(actor.id)}`;
    await setDoc(C.adminAccounts, accountId, {
      userId: actor.id,
      displayName: actor.displayName || "最高管理员",
      identityType: "CAMPUS_EMAIL",
      identityHash,
      identityHashes: [identityHash, ROOT_ADMIN_WECHAT_HASH].filter(Boolean),
      identityMasked: challenge.identityMasked,
      status: "ACTIVE",
      isRoot: true,
      activatedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date()
    });
    await setDoc(C.adminRoleBindings, `admin-binding-${normalizeId(accountId)}-super`, {
      accountId,
      roleId: superRole._id,
      createdAt: new Date()
    });
    await setDoc(C.systemSettings, "admin-root-account", {
      key: "admin.rootAccountId",
      accountId,
      updatedAt: new Date()
    });
    await patchDoc(C.challenges, challenge._id, { consumedAt: new Date(), updatedAt: new Date() });
    await writeAudit(
      actor.id,
      "ADMIN_ROOT_ACTIVATE",
      "ADMIN_ACCOUNT",
      accountId,
      "最高管理员完成微信绑定",
      null,
      { accountId, identityMasked: challenge.identityMasked, isRoot: true }
    );
    return ok(await resolveAdminAccess(actor));
  }

  if (path === "/admin/activate" && method === "POST") {
    const parsed = miniappAdminInvitationActivateSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "管理员激活信息格式不正确", {
        issues: parsed.error.issues
      });
    const identityHash = hashAdminIdentifier(parsed.data.identifierType, parsed.data.identifier);
    const account = (await allDocs(C.adminAccounts)).find(
      (item) => adminAccountHasIdentity(item, identityHash) && item.status === "INVITED"
    );
    if (!account) throw new ApiFailure("OTP_INVALID", "激活码无效或邀请已失效");
    if (+new Date(account.invitationExpiresAt || 0) <= Date.now())
      throw new ApiFailure("OTP_EXPIRED", "管理员邀请已过期，请联系最高管理员重新创建");
    if (Number(account.invitationAttempts || 0) >= OTP_MAX_ATTEMPTS)
      throw new ApiFailure("RATE_LIMITED", "激活码尝试次数已用完");
    await patchDoc(C.adminAccounts, account._id, {
      invitationAttempts: Number(account.invitationAttempts || 0) + 1,
      updatedAt: new Date()
    });
    if (!verifyOtp(account._id, parsed.data.code, account.invitationCodeHash, OTP_SECRET))
      throw new ApiFailure("OTP_INVALID", "激活码无效或邀请已失效");
    const existing = (await exactDocs(C.adminAccounts, { userId: actor.id })).find(
      (item) => item.status === "ACTIVE" && item._id !== account._id
    );
    if (existing) throw new ApiFailure("CONFLICT", "当前微信已经绑定其他管理员账号");
    await patchDoc(C.adminAccounts, account._id, {
      userId: actor.id,
      status: "ACTIVE",
      invitationCodeHash: null,
      activatedAt: new Date(),
      updatedAt: new Date()
    });
    await writeAudit(
      actor.id,
      "ADMIN_INVITATION_ACTIVATE",
      "ADMIN_ACCOUNT",
      account._id,
      "管理员邀请完成微信绑定",
      { status: "INVITED", identityMasked: account.identityMasked },
      { status: "ACTIVE", identityMasked: account.identityMasked }
    );
    return ok(await resolveAdminAccess(actor));
  }

  if (path === "/admin/qualification/activate" && method === "POST") {
    const parsed = adminQualificationCodeActivateSchema.safeParse(data);
    if (!parsed.success)
      throw new ApiFailure("VALIDATION_ERROR", "管理员资格码格式不正确", {
        issues: parsed.error.issues
      });
    if (OTP_SECRET.length < 24) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "管理员资格码验证暂不可用");
    await requireFreshman(actor.id);
    const existing = (await exactDocs(C.adminAccounts, { userId: actor.id })).find(
      (account) => account.status === "ACTIVE"
    );
    if (existing) throw new ApiFailure("CONFLICT", "当前微信已经绑定管理员身份");
    const codeHash = hashQualificationCode(parsed.data.code, OTP_SECRET);
    const qualification = (await exactDocs(C.adminQualificationCodes, { codeHash }))[0];
    if (
      !qualification ||
      qualification.status !== "ACTIVE" ||
      Number(qualification.useCount || 0) >= Number(qualification.maxUses || 1)
    )
      throw new ApiFailure("OTP_INVALID", "管理员资格码无效或已经使用");
    if (qualification.expiresAt && +new Date(qualification.expiresAt) <= Date.now()) {
      await patchDoc(C.adminQualificationCodes, qualification._id, {
        status: "EXPIRED",
        updatedAt: new Date()
      });
      throw new ApiFailure("OTP_EXPIRED", "管理员资格码已经过期");
    }
    const systemRole = String(qualification.systemRole || "");
    if (!systemRole || !(systemRole in ADMIN_SYSTEM_ROLE_PERMISSIONS))
      throw new ApiFailure("FORBIDDEN", "该资格码的权限配置不安全，已拒绝激活");
    await ensureSystemAdminRoles();
    const role = (await allDocs(C.adminRoles)).find((item) => item.systemRole === systemRole);
    if (!role) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "管理员角色尚未初始化");
    const accountId = `admin-account-${normalizeId(actor.id)}`;
    const previousUseCount = Number(qualification.useCount || 0);
    const nextUseCount = previousUseCount + 1;
    const nextCodeStatus = nextUseCount >= Number(qualification.maxUses || 1) ? "USED" : "ACTIVE";
    const claimed = await conditionalPatchDocs(
      C.adminQualificationCodes,
      { _id: qualification._id, status: "ACTIVE", useCount: previousUseCount },
      {
        useCount: nextUseCount,
        status: nextCodeStatus,
        usedAt: new Date(),
        usedByUserId: actor.id,
        updatedAt: new Date()
      }
    );
    if (claimed !== 1) throw new ApiFailure("CONFLICT", "管理员资格码已被使用，请更换资格码");
    await setDoc(C.adminAccounts, accountId, {
      userId: actor.id,
      displayName: qualification.label || actor.displayName || "管理员",
      identityType: "WECHAT",
      identityHash: hashAdminIdentifier("WECHAT", actor.id),
      identityMasked: "当前微信",
      status: "ACTIVE",
      isRoot: false,
      qualificationCodeId: qualification._id,
      activatedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date()
    });
    await setDoc(C.adminRoleBindings, `admin-binding-${normalizeId(accountId)}-${normalizeId(role._id)}`, {
      accountId,
      roleId: role._id,
      createdAt: new Date()
    });
    await writeAudit(
      actor.id,
      "ADMIN_QUALIFICATION_ACTIVATE",
      "ADMIN_ACCOUNT",
      accountId,
      "管理员资格码完成微信绑定",
      null,
      { accountId, systemRole, isRoot: false }
    );
    return ok(await resolveAdminAccess(actor));
  }

  if (path.startsWith("/admin/")) {
    const requiredPermission = adminPermissionFor(path, method);
    if (!requiredPermission) throw new ApiFailure("NOT_FOUND", "管理接口不存在");
    await requireAdminPermission(actor, requiredPermission);

    if (path === "/admin/dashboard" || path === "/admin/analytics") {
      const [
        users,
        students,
        identities,
        profiles,
        invitations,
        groups,
        dormAreas,
        reports,
        verificationReviews,
        eligibility,
        matchSnapshots
      ] = await Promise.all([
        allDocs(C.users),
        allDocs(C.students),
        allDocs(C.studentIdentities),
        allDocs(C.profiles),
        allDocs(C.invitations),
        allDocs(C.groups),
        allDocs(C.dormAreas),
        allDocs(C.reports),
        allDocs(C.verificationReviews),
        allDocs(C.eligibility),
        allDocs(C.matchSnapshots)
      ]);
      const identitiesByUserId = new Map(identities.map((identity) => [identity.userId, identity]));
      const usersById = new Map(users.map((user) => [user._id || user.id, user]));
      const eligibleIds = new Set(
        students
          .filter(
            (student) =>
              usersById.get(student.userId)?.status === "ACTIVE" &&
              isCurrentFreshman(student, identitiesByUserId.get(student.userId) || null)
          )
          .map((student) => student.userId)
      );
      const published = profiles.filter(
        (profile) => profile.status === "PUBLISHED" && eligibleIds.has(profile.userId)
      );
      const lockedMemberIds = new Set(
        groups.filter((group) => group.status === "LOCKED").flatMap((group) => group.memberIds || [])
      );
      const dormDemand = new Map<string, { preferred: number; acceptable: number }>();
      for (const profile of published) {
        const answers = normalizeRoommateAnswers(profile.answers);
        for (const area of answers.preferredAreas || []) {
          const current = dormDemand.get(area) || { preferred: 0, acceptable: 0 };
          current.preferred += 1;
          dormDemand.set(area, current);
        }
        for (const area of answers.acceptableAreas || []) {
          const current = dormDemand.get(area) || { preferred: 0, acceptable: 0 };
          current.acceptable += 1;
          dormDemand.set(area, current);
        }
      }
      const dashboard = {
        totalUsers: users.length,
        activeUsers: users.filter((user) => user.status === "ACTIVE").length,
        verifiedFreshmen: eligibleIds.size,
        roommateProfiles: profiles.filter((profile) => profile.status !== "DELETED").length,
        publishedProfiles: published.length,
        draftProfiles: profiles.filter((profile) => profile.status === "DRAFT").length,
        pendingReports: reports.filter((report) => report.status === "PENDING").length,
        pendingVerificationReviews: verificationReviews.filter((review) => review.status === "PENDING")
          .length,
        pendingInvitations: invitations.filter((invitation) => invitation.status === "PENDING").length,
        formingGroups: groups.filter((group) => group.status === "FORMING").length,
        lockedGroups: groups.filter((group) => group.status === "LOCKED").length,
        ungroupedStudents: published.filter((profile) => !lockedMemberIds.has(profile.userId)).length,
        dormDemand: dormAreas
          .filter((area) => !area.cohort || area.cohort === CURRENT_COHORT)
          .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
          .map((area) => ({
            areaId: area.areaId,
            name: area.name,
            demand: dormDemand.get(area.areaId)?.preferred || 0,
            acceptableDemand: dormDemand.get(area.areaId)?.acceptable || 0,
            capacity: area.capacity || 0,
            gap: (area.capacity || 0) - (dormDemand.get(area.areaId)?.preferred || 0)
          }))
      };
      if (path === "/admin/dashboard") return ok(dashboard);

      const cohortProfiles = profiles.filter((profile) => {
        if (profile.status === "DELETED" || profile.deletedAt) return false;
        const identity = identitiesByUserId.get(profile.userId);
        const student = students.find((item) => item.userId === profile.userId);
        return identity?.cohort === CURRENT_COHORT || student?.freshmanCohort === CURRENT_COHORT;
      });
      const optionDistributions = new Map<string, Map<string, number>>();
      const timeFields = [
        "weekdayWakeRange",
        "weekendWakeRange",
        "weekdaySleepRange",
        "weekendSleepRange",
        "lightsOutRange"
      ];
      const rangeValues = new Map<string, Array<{ startMinute: number; endMinute: number }>>();
      const temperatures: number[] = [];
      for (const profile of cohortProfiles) {
        const answers = normalizeRoommateAnswers(profile.answers);
        for (const [field, value] of Object.entries(answers)) {
          const distribution = optionDistributions.get(field) || new Map<string, number>();
          const options =
            typeof value === "string" && ["province", "gender", "mbtiType"].includes(field)
              ? [value]
              : value && typeof value === "object" && "optionIds" in value
                ? [
                    ...((value as { optionIds?: string[] }).optionIds || []),
                    ...((value as { customTags?: string[] }).customTags || []).map((tag) => `自定义:${tag}`)
                  ]
                : [];
          for (const option of options) distribution.set(option, (distribution.get(option) || 0) + 1);
          if (options.length > 0) optionDistributions.set(field, distribution);
        }
        for (const field of timeFields) {
          const range = answers[field as keyof typeof answers] as
            | { startMinute?: number; endMinute?: number }
            | undefined;
          if (typeof range?.startMinute !== "number" || typeof range.endMinute !== "number") continue;
          const values = rangeValues.get(field) || [];
          values.push({ startMinute: range.startMinute, endMinute: range.endMinute });
          rangeValues.set(field, values);
        }
        if (typeof answers.acTemperature === "number") temperatures.push(answers.acTemperature);
      }
      const scoreBuckets = [
        { label: "0-59", minimum: 0, maximum: 59 },
        { label: "60-69", minimum: 60, maximum: 69 },
        { label: "70-79", minimum: 70, maximum: 79 },
        { label: "80-89", minimum: 80, maximum: 89 },
        { label: "90-100", minimum: 90, maximum: 100 }
      ];
      return ok({
        cohort: CURRENT_COHORT,
        funnel: {
          eligible: eligibility.filter((item) => item.cohort === CURRENT_COHORT && item.active !== false)
            .length,
          verified: eligibleIds.size,
          draft: cohortProfiles.filter((profile) => profile.status === "DRAFT").length,
          published: published.length,
          pendingInvitations: dashboard.pendingInvitations,
          formingGroups: dashboard.formingGroups,
          lockedGroups: dashboard.lockedGroups,
          ungroupedStudents: dashboard.ungroupedStudents
        },
        dormDemand: dashboard.dormDemand.map((area) => ({
          ...area,
          preferredCount: area.demand,
          acceptableCount: area.acceptableDemand,
          capacityGap: area.gap
        })),
        optionDistributions: Object.fromEntries(
          [...optionDistributions].map(([field, values]) => [field, Object.fromEntries(values)])
        ),
        rangeSummaries: Object.fromEntries(
          [...rangeValues].map(([field, values]) => [
            field,
            {
              count: values.length,
              averageStartMinute: Math.round(
                values.reduce((sum, value) => sum + value.startMinute, 0) / values.length
              ),
              averageEndMinute: Math.round(
                values.reduce((sum, value) => sum + value.endMinute, 0) / values.length
              )
            }
          ])
        ),
        temperatureSummary: temperatures.length
          ? {
              count: temperatures.length,
              minimum: Math.min(...temperatures),
              maximum: Math.max(...temperatures),
              average:
                Math.round((temperatures.reduce((sum, value) => sum + value, 0) / temperatures.length) * 10) /
                10
            }
          : { count: 0, minimum: null, maximum: null, average: null },
        recommendationScoreDistribution: scoreBuckets.map((bucket) => ({
          label: bucket.label,
          count: matchSnapshots.filter(
            (snapshot) => Number(snapshot.score) >= bucket.minimum && Number(snapshot.score) <= bucket.maximum
          ).length
        }))
      });
    }

    if (path === "/admin/freshman-activation-codes" && method === "GET") {
      const requestedStatus = String(data?.status || "ALL").toUpperCase();
      const rows = (await allDocs(C.freshmanActivationCodes))
        .filter((row) => row.cohort === CURRENT_COHORT)
        .map((row) => {
          const status =
            row.status === "ACTIVE" && row.expiresAt && +new Date(row.expiresAt) <= Date.now()
              ? "EXPIRED"
              : row.status;
          const { codeHash: _codeHash, ...safeRow } = row;
          return { ...safeRow, id: row._id, status };
        })
        .filter((row) => requestedStatus === "ALL" || row.status === requestedStatus)
        .sort((left, right) => +new Date(right.createdAt || 0) - +new Date(left.createdAt || 0))
        .slice(0, 200);
      return ok(rows);
    }

    if (path === "/admin/freshman-activation-codes" && method === "POST") {
      const parsed = adminFreshmanActivationCodeCreateSchema.safeParse(data);
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "新生激活码信息不完整", {
          issues: parsed.error.issues
        });
      if (!otpHashSecretConfigured) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "新生激活码管理暂不可用");
      const nameNormalized = normalizeStudentName(parsed.data.realName);
      const existingRows = await exactDocs(C.eligibility, {
        studentNumber: parsed.data.studentNumber
      });
      let eligibility = existingRows[0] || null;
      if (eligibility && eligibility.nameNormalized !== nameNormalized)
        throw new ApiFailure("CONFLICT", "该学号已对应其他姓名，请先核对新生名单");
      if (eligibility?.boundUserId)
        throw new ApiFailure("CONFLICT", "该新生资格已经绑定微信，不能再次生成激活码");
      if (!eligibility) {
        const eligibilityId = `freshman-eligibility-${parsed.data.studentNumber}`;
        const createdAt = new Date();
        eligibility = {
          _id: eligibilityId,
          studentNumber: parsed.data.studentNumber,
          realName: parsed.data.realName,
          nameNormalized,
          phoneHash: hashFreshmanActivationCode(`ELIGIBILITY-${parsed.data.studentNumber}`, OTP_SECRET),
          phoneHashPlaceholder: true,
          cohort: CURRENT_COHORT,
          residentialCollege: "致仁书院",
          active: true,
          expiresAt: null,
          boundUserId: null,
          boundAt: null,
          source: "ADMIN_ACTIVATION_CODE",
          importedAt: createdAt,
          createdAt,
          updatedAt: createdAt
        };
        await setDoc(C.eligibility, eligibilityId, eligibility);
      } else {
        await patchDoc(C.eligibility, eligibility._id, {
          active: true,
          expiresAt: null,
          realName: parsed.data.realName,
          nameNormalized,
          updatedAt: new Date()
        });
        eligibility = await getDoc(C.eligibility, eligibility._id);
      }

      for (const existingCode of await exactDocs(C.freshmanActivationCodes, {
        eligibilityId: eligibility._id,
        status: "ACTIVE"
      })) {
        await patchDoc(C.freshmanActivationCodes, existingCode._id, {
          status: "REVOKED",
          updatedAt: new Date()
        });
      }
      let activationCode = generateFreshmanActivationCode();
      let codeHash = hashFreshmanActivationCode(activationCode, OTP_SECRET);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if ((await exactDocs(C.freshmanActivationCodes, { codeHash })).length === 0) break;
        activationCode = generateFreshmanActivationCode();
        codeHash = hashFreshmanActivationCode(activationCode, OTP_SECRET);
      }
      if ((await exactDocs(C.freshmanActivationCodes, { codeHash })).length > 0)
        throw new ApiFailure("CONFLICT", "激活码生成冲突，请重试");
      const codeId = id("freshman-activation");
      const now = new Date();
      const record = {
        eligibilityId: eligibility._id,
        studentNumber: eligibility.studentNumber,
        realName: eligibility.realName,
        nameNormalized: eligibility.nameNormalized,
        cohort: CURRENT_COHORT,
        codeHash,
        status: "ACTIVE",
        maxUses: 1,
        useCount: 0,
        expiresAt: new Date(now.getTime() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000),
        usedAt: null,
        usedByUserId: null,
        createdById: actor.id,
        reason: parsed.data.reason,
        createdAt: now,
        updatedAt: now
      };
      await setDoc(C.freshmanActivationCodes, codeId, record);
      await writeAudit(
        actor.id,
        "FRESHMAN_ACTIVATION_CODE_CREATE",
        "FRESHMAN_ACTIVATION_CODE",
        codeId,
        parsed.data.reason,
        null,
        { studentNumber: record.studentNumber, expiresAt: record.expiresAt }
      );
      const { codeHash: _codeHash, ...safeRecord } = record;
      return ok({ record: { id: codeId, ...safeRecord }, activationCode });
    }

    if (/^\/admin\/freshman-activation-codes\/[^/]+\/revoke$/.test(path) && method === "POST") {
      const codeId = path.split("/")[3];
      const parsed = adminFreshmanActivationCodeRevokeSchema.safeParse(data);
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "请填写撤销原因", {
          issues: parsed.error.issues
        });
      const revoked = await conditionalPatchDocs(
        C.freshmanActivationCodes,
        { _id: codeId, status: "ACTIVE" },
        { status: "REVOKED", updatedAt: new Date() }
      );
      if (revoked !== 1) throw new ApiFailure("CONFLICT", "激活码不存在、已使用或已经撤销");
      await writeAudit(
        actor.id,
        "FRESHMAN_ACTIVATION_CODE_REVOKE",
        "FRESHMAN_ACTIVATION_CODE",
        codeId,
        parsed.data.reason,
        { status: "ACTIVE" },
        { status: "REVOKED" }
      );
      return ok({ ok: true });
    }

    if (path === "/admin/freshman-verification-reviews" && method === "GET") {
      const requestedStatus = String(data?.status || "PENDING").toUpperCase();
      const reviews = (await allDocs(C.verificationReviews))
        .filter((review) => requestedStatus === "ALL" || review.status === requestedStatus)
        .sort((left, right) => +new Date(right.createdAt || 0) - +new Date(left.createdAt || 0));
      const [eligibilityRows, users] = await Promise.all([allDocs(C.eligibility), allDocs(C.users)]);
      const eligibilityByStudentNumber = new Map<string, Document[]>();
      for (const eligibility of eligibilityRows) {
        const rows = eligibilityByStudentNumber.get(eligibility.studentNumber) || [];
        rows.push(eligibility);
        eligibilityByStudentNumber.set(eligibility.studentNumber, rows);
      }
      const usersById = new Map(users.map((row) => [row._id || row.id, row]));
      return ok(
        reviews.map((review) => {
          const eligibility = resolveReviewEligibility(
            review,
            eligibilityByStudentNumber.get(review.studentNumber) || []
          );
          return {
            ...presentVerificationReview(review),
            userId: review.userId,
            userDisplayName: usersById.get(review.userId)?.displayName || review.realName,
            eligibilityMatched: Boolean(eligibility),
            eligibilityActive: Boolean(eligibility && eligibilityIsActive(eligibility)),
            eligibilityBound: Boolean(eligibility?.boundUserId && eligibility.boundUserId !== review.userId),
            reviewedById: review.reviewedById || undefined
          };
        })
      );
    }

    if (/^\/admin\/freshman-verification-reviews\/[^/]+$/.test(path) && method === "POST") {
      const reviewId = path.split("/")[3];
      const parsed = freshmanManualReviewDecisionSchema.safeParse(data);
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "人工复核决定信息不完整", {
          issues: parsed.error.issues
        });
      const review = await getDoc(C.verificationReviews, reviewId);
      if (!review || review.status !== "PENDING") throw new ApiFailure("CONFLICT", "该人工复核申请已被处理");
      let manualOverride = false;
      let approvedEligibilityId: string | null = null;
      let eligibilityPreviousState: Document | null = null;

      if (parsed.data.decision === "REJECT") {
        const rejected = await conditionalPatchDocs(
          C.verificationReviews,
          { _id: reviewId, status: "PENDING" },
          {
            status: "REJECTED",
            reviewedById: actor.id,
            reviewNote: parsed.data.reviewNote,
            reviewedAt: new Date(),
            updatedAt: new Date()
          }
        );
        if (rejected !== 1) throw new ApiFailure("CONFLICT", "该人工复核申请已被其他管理员处理");
      } else {
        const claimed = await conditionalPatchDocs(
          C.verificationReviews,
          { _id: reviewId, status: "PENDING" },
          {
            status: "REVIEWING",
            reviewedById: actor.id,
            updatedAt: new Date()
          }
        );
        if (claimed !== 1) throw new ApiFailure("CONFLICT", "该人工复核申请已被其他管理员处理");
        let rollbackEligibility = async () => undefined;
        try {
          const prepared = await prepareManualReviewEligibility(review);
          const eligibility = prepared.eligibility;
          manualOverride = prepared.manualOverride;
          eligibilityPreviousState = prepared.previousState;
          approvedEligibilityId = eligibility._id;
          rollbackEligibility = prepared.rollback;
          await bindFreshmanEligibility(review.userId, eligibility, "ADMIN_REVIEW");
          await patchDoc(C.verificationReviews, reviewId, {
            status: "APPROVED",
            eligibilityId: eligibility._id,
            reviewedById: actor.id,
            reviewNote: parsed.data.reviewNote,
            reviewedAt: new Date(),
            updatedAt: new Date()
          });
        } catch (caught) {
          await rollbackEligibility().catch(() => undefined);
          await conditionalPatchDocs(
            C.verificationReviews,
            { _id: reviewId, status: "REVIEWING", reviewedById: actor.id },
            { status: "PENDING", reviewedById: null, updatedAt: new Date() }
          ).catch(() => undefined);
          throw caught;
        }
      }

      const notificationId = id("notification");
      await setDoc(C.notifications, notificationId, {
        userId: review.userId,
        type: "FRESHMAN_VERIFICATION_REVIEW",
        title: parsed.data.decision === "APPROVE" ? "新生身份复核已通过" : "新生身份复核未通过",
        body:
          parsed.data.decision === "APPROVE"
            ? "你已完成当届新生认证，可以继续填写并发布匹配档案。"
            : `管理员说明：${parsed.data.reviewNote}`,
        linkType: "FRESHMAN_VERIFICATION",
        linkId: reviewId,
        createdAt: new Date(),
        readAt: null
      });
      await writeAudit(
        actor.id,
        parsed.data.decision === "APPROVE" ? "FRESHMAN_REVIEW_APPROVE" : "FRESHMAN_REVIEW_REJECT",
        "FRESHMAN_VERIFICATION_REVIEW",
        reviewId,
        parsed.data.reviewNote,
        { status: "PENDING" },
        {
          status: parsed.data.decision === "APPROVE" ? "APPROVED" : "REJECTED",
          ...(parsed.data.decision === "APPROVE"
            ? {
                eligibilityId: approvedEligibilityId,
                manualOverride,
                eligibilityPreviousState
              }
            : {})
        }
      );
      return ok(presentVerificationReview(await getDoc(C.verificationReviews, reviewId)));
    }

    if (path === "/admin/students" && method === "GET") {
      const [identities, users, students, profiles, groups] = await Promise.all([
        allDocs(C.studentIdentities),
        allDocs(C.users),
        allDocs(C.students),
        allDocs(C.profiles),
        allDocs(C.groups)
      ]);
      const query = String(data.query || "")
        .trim()
        .toLowerCase();
      const cohort = String(data.cohort || "");
      const verificationStatus = String(data.verificationStatus || "");
      const profileStatus = String(data.profileStatus || "");
      const groupStatus = String(data.groupStatus || "");
      const offset = Math.max(0, Math.floor(Number(data.offset) || 0));
      const limit = Math.min(100, Math.max(1, Math.floor(Number(data.limit) || 40)));
      const rows = identities
        .filter((identity) => !cohort || identity.cohort === cohort)
        .map((identity) => {
          const user = users.find((item) => (item._id || item.id) === identity.userId);
          if (!user || user.role !== "STUDENT") return null;
          const student = students.find((item) => item.userId === identity.userId);
          const profile = profiles.find((item) => item.userId === identity.userId);
          const group = groups.find((item) => item.memberIds?.includes(identity.userId));
          return {
            userId: identity.userId,
            studentNumber: identity.studentNumber,
            displayName: identity.realName || student?.realName || user?.displayName || "致仁同学",
            province: student?.province || profile?.answers?.province || null,
            gender: student?.gender || profile?.answers?.gender || null,
            cohort: identity.cohort,
            verificationStatus: student?.verificationStatus || identity.verificationStatus,
            accountStatus: user?.status || identity.accountStatus,
            profileStatus: profile?.status || "NONE",
            groupStatus: group?.status || "UNGROUPED",
            groupId: group?._id,
            residentialCollege: student?.residentialCollege,
            preferredAreas: normalizeRoommateAnswers(profile?.answers).preferredAreas || [],
            verifiedAt: student?.verifiedAt
          };
        })
        .filter(Boolean)
        .filter(
          (row) =>
            !query ||
            String(row!.studentNumber).toLowerCase().includes(query) ||
            String(row!.displayName).toLowerCase().includes(query)
        )
        .filter((row) => !verificationStatus || row!.verificationStatus === verificationStatus)
        .filter((row) => !profileStatus || row!.profileStatus === profileStatus)
        .filter((row) => !groupStatus || row!.groupStatus === groupStatus)
        .sort((left, right) =>
          String(left!.studentNumber || "").localeCompare(String(right!.studentNumber || ""), "zh-CN")
        );
      return ok(rows.slice(offset, offset + limit), { total: rows.length, offset, limit });
    }

    if (/^\/admin\/students\/[^/]+$/.test(path)) {
      const userId = path.split("/")[3]!;
      const [user, student, profile] = await Promise.all([
        getDoc(C.users, userId),
        getDoc(C.students, userId),
        getDoc(C.profiles, userId)
      ]);
      const identity = (await exactDocs(C.studentIdentities, { userId }))[0] || null;
      if (!user || !student || user.role !== "STUDENT") throw new ApiFailure("NOT_FOUND", "学生不存在");
      if (method === "GET") {
        await requireAdminPermission(actor, "admin:students:sensitive:read");
        return ok({
          user,
          identity: identity
            ? {
                studentNumber: identity.studentNumber,
                realName: identity.realName,
                cohort: identity.cohort,
                verificationMethod: identity.verificationMethod,
                status: identity.status,
                phoneLast4: identity.phoneLast4 || null,
                idCardLast4: identity.idCardLast4 || null,
                verifiedAt: identity.verifiedAt || null
              }
            : null,
          student,
          profile
        });
      }
      if (method === "PATCH") {
        const parsed = adminStudentPatchSchema.safeParse(data);
        if (!parsed.success)
          throw new ApiFailure("VALIDATION_ERROR", "学生资料修改内容不正确", {
            issues: parsed.error.issues
          });
        const patch = parsed.data;
        if (patch.studentNumber === null)
          throw new ApiFailure("BAD_REQUEST", "不能直接清除学号，请停用资格或将认证设为已过期");
        if (patch.verificationStatus === "DEMO_VERIFIED" && !ENABLE_DEMO_AUTH)
          throw new ApiFailure("BAD_REQUEST", "不能为正式学生设置测试认证状态");

        const changingStudentNumber =
          Boolean(patch.studentNumber) && patch.studentNumber !== identity?.studentNumber;
        const eligibility = changingStudentNumber
          ? (await exactDocs(C.eligibility, { studentNumber: patch.studentNumber })).find(
              (item) =>
                item.active !== false &&
                (!item.expiresAt || +new Date(item.expiresAt) > Date.now()) &&
                item.cohort === (patch.cohort || CURRENT_COHORT)
            )
          : null;
        if (changingStudentNumber && !eligibility)
          throw new ApiFailure("BAD_REQUEST", "该学号不在当前有效的新生名单中，不能绑定");
        if (eligibility?.boundUserId && eligibility.boundUserId !== userId)
          throw new ApiFailure("CONFLICT", "该学号已经绑定其他微信账号");
        if (patch.studentNumber) {
          const collision = (
            await exactDocs(C.studentIdentities, { studentNumber: patch.studentNumber })
          ).find((item) => item.userId !== userId);
          if (collision) throw new ApiFailure("CONFLICT", "该学号已经绑定其他学生账号");
        }

        const before = { user, identity, student, profile };
        const nextCohort =
          patch.cohort === undefined ? identity?.cohort || student.freshmanCohort || null : patch.cohort;
        const nextAccountStatus = patch.accountStatus || user.status || "ACTIVE";
        const nextVerificationStatus =
          patch.cohort === null && patch.verificationStatus === undefined
            ? "EXPIRED"
            : patch.verificationStatus || student.verificationStatus || "UNVERIFIED";
        if (
          ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus) &&
          (!nextCohort || nextAccountStatus !== "ACTIVE" || (!identity && !patch.studentNumber))
        )
          throw new ApiFailure("BAD_REQUEST", "设置已认证状态前必须绑定有效学号、届别并启用账号");

        const currentContacts = normalizeContactSettings(student.contactSettings);
        const nextContacts = patch.contactSettings
          ? normalizeContactSettingsForStorage(patch.contactSettings, currentContacts)
          : currentContacts;
        if (patch.profileStatus === "PUBLISHED") {
          if (!["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus))
            throw new ApiFailure("BAD_REQUEST", "只有已认证学生的匹配档案可以发布");
          const publishAnswers = patch.answers
            ? normalizeRoommateAnswers(patch.answers)
            : normalizeRoommateAnswers(profile?.answers);
          if (!publishAnswers.province || !publishAnswers.gender)
            throw new ApiFailure("BAD_REQUEST", "发布档案前必须填写省份和性别");
        }

        if (patch.accountStatus || patch.displayName)
          await patchDoc(C.users, userId, {
            ...(patch.accountStatus ? { status: patch.accountStatus } : {}),
            ...(patch.displayName ? { displayName: patch.displayName } : {}),
            updatedAt: new Date()
          });
        if (
          patch.verificationStatus !== undefined ||
          patch.cohort !== undefined ||
          patch.contactSettings !== undefined ||
          patch.answers !== undefined
        )
          await patchDoc(C.students, userId, {
            verificationStatus: nextVerificationStatus,
            freshmanCohort: nextCohort,
            ...(patch.answers?.province ? { province: patch.answers.province } : {}),
            ...(patch.answers?.gender ? { gender: patch.answers.gender } : {}),
            ...(patch.contactSettings ? { contactSettings: nextContacts } : {}),
            ...(["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? { verifiedAt: student.verifiedAt || new Date() }
              : {}),
            updatedAt: new Date()
          });
        if (patch.profileStatus || patch.answers) {
          if (!profile) throw new ApiFailure("BAD_REQUEST", "该学生尚未创建匹配档案");
          const nextProfile = {
            ...profile,
            ...(patch.profileStatus ? { status: patch.profileStatus } : {}),
            ...(patch.answers
              ? {
                  answers: {
                    ...normalizeRoommateAnswers(patch.answers),
                    residentialCollege: "致仁书院"
                  }
                }
              : {}),
            updatedAt: new Date()
          };
          await setDoc(C.profiles, userId, nextProfile);
        }
        if (patch.studentNumber) {
          const identityId = identity?._id || `student-identity-${normalizeId(userId)}`;
          if (changingStudentNumber && identity?.studentNumber) {
            for (const previousEligibility of await exactDocs(C.eligibility, {
              studentNumber: identity.studentNumber
            })) {
              if (previousEligibility.boundUserId === userId)
                await patchDoc(C.eligibility, previousEligibility._id, {
                  boundUserId: null,
                  boundAt: null,
                  updatedAt: new Date()
                });
            }
          }
          await setDoc(C.studentIdentities, identityId, {
            ...(identity || {}),
            userId,
            studentNumber: patch.studentNumber,
            realName: eligibility?.realName || identity?.realName || student.realName || user.displayName,
            campusEmailHash: eligibility?.emailHash || identity?.campusEmailHash || null,
            idCardHash: eligibility?.idCardHash || identity?.idCardHash || null,
            idCardLast4: eligibility?.idCardLast4 || identity?.idCardLast4 || null,
            phoneHash: eligibility?.phoneHash || identity?.phoneHash || null,
            phoneLast4: eligibility?.phoneLast4 || identity?.phoneLast4 || null,
            cohort: nextCohort || CURRENT_COHORT,
            verificationMethod: eligibility?.idCardHash
              ? "ID_CARD"
              : eligibility
                ? "ADMIN_REVIEW"
                : identity?.verificationMethod,
            verificationStatus: nextVerificationStatus,
            status: nextAccountStatus === "ACTIVE" && patch.cohort !== null ? "ACTIVE" : "DISABLED",
            verifiedAt: ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? identity?.verifiedAt || new Date()
              : identity?.verifiedAt || null,
            createdAt: identity?.createdAt || new Date(),
            updatedAt: new Date()
          });
          if (eligibility?._id)
            await patchDoc(C.eligibility, eligibility._id, {
              boundUserId: userId,
              boundAt: new Date(),
              updatedAt: new Date()
            });
        } else if (identity && (patch.cohort !== undefined || patch.accountStatus !== undefined)) {
          await patchDoc(C.studentIdentities, identity._id, {
            ...(typeof patch.cohort === "string" ? { cohort: patch.cohort } : {}),
            status: nextAccountStatus === "ACTIVE" && patch.cohort !== null ? "ACTIVE" : "DISABLED",
            verificationStatus: nextVerificationStatus,
            updatedAt: new Date()
          });
        }
        const after = {
          user: await getDoc(C.users, userId),
          identity: (await exactDocs(C.studentIdentities, { userId }))[0] || null,
          student: await getDoc(C.students, userId),
          profile: await getDoc(C.profiles, userId)
        };
        await writeAudit(
          actor.id,
          "STUDENT_UPDATE",
          "STUDENT",
          userId,
          patch.reason,
          {
            displayName: before.user.displayName,
            accountStatus: before.user.status,
            verificationStatus: before.student.verificationStatus,
            cohort: before.identity?.cohort || before.student.freshmanCohort,
            profileStatus: before.profile?.status || null
          },
          {
            displayName: after.user?.displayName,
            accountStatus: after.user?.status,
            verificationStatus: after.student?.verificationStatus,
            cohort: after.identity?.cohort || after.student?.freshmanCohort,
            profileStatus: after.profile?.status || null
          }
        );
        await createNotification(
          userId,
          "ADMIN_PROFILE_UPDATE",
          "档案已由管理员更新",
          `更新原因：${patch.reason.slice(0, 120)}`
        );
        return ok(after);
      }
    }

    if (path === "/admin/runtime-configs" && method === "GET") {
      await getPublishedRuntimeConfiguration();
      return ok(await runtimeConfigurationDocuments());
    }
    if (path === "/admin/runtime-configs" && method === "POST") {
      const published = await getPublishedRuntimeConfiguration();
      const existing = await runtimeConfigurationDocuments();
      const revision = Math.max(0, ...existing.map((item) => Number(item.revision || 0))) + 1;
      const candidate = normalizeRuntimeConfiguration(
        (data.configuration || data || published) as Partial<AppRuntimeConfiguration>,
        CURRENT_COHORT
      );
      const parsed = appRuntimeConfigurationSchema.safeParse({
        ...candidate,
        schemaVersion: 1,
        revision,
        cohort: CURRENT_COHORT,
        status: "DRAFT"
      });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "运行配置校验失败", {
          issues: parsed.error.issues
        });
      const configId = `runtime-config-${revision}`;
      const document = {
        ...parsed.data,
        key: configId,
        createdById: actor.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await setDoc(C.systemSettings, configId, document);
      await writeAudit(
        actor.id,
        "RUNTIME_CONFIG_CREATE",
        "SYSTEM_SETTING",
        configId,
        String(data.reason || "创建运行配置草稿").slice(0, 300),
        null,
        parsed.data
      );
      return ok({ id: configId, ...document });
    }
    if (/^\/admin\/runtime-configs\/[^/]+$/.test(path) && method === "PUT") {
      const configId = path.split("/")[3]!;
      const existing = await getDoc(C.systemSettings, configId);
      if (!existing || !String(existing.key || "").startsWith("runtime-config-"))
        throw new ApiFailure("NOT_FOUND", "运行配置不存在");
      if (existing.status !== "DRAFT") throw new ApiFailure("CONFLICT", "只有草稿状态的运行配置可以编辑");
      const candidate = normalizeRuntimeConfiguration(
        (data.configuration || data) as Partial<AppRuntimeConfiguration>,
        CURRENT_COHORT
      );
      const parsed = appRuntimeConfigurationSchema.safeParse({
        ...candidate,
        schemaVersion: 1,
        revision: Number(existing.revision),
        cohort: CURRENT_COHORT,
        status: "DRAFT"
      });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "运行配置校验失败", {
          issues: parsed.error.issues
        });
      const next = {
        ...existing,
        ...parsed.data,
        key: configId,
        updatedAt: new Date()
      };
      await setDoc(C.systemSettings, configId, next);
      await writeAudit(
        actor.id,
        "RUNTIME_CONFIG_UPDATE",
        "SYSTEM_SETTING",
        configId,
        String(data.reason || "更新运行配置草稿").slice(0, 300),
        parseRuntimeConfiguration(existing),
        parsed.data
      );
      return ok({ id: configId, ...next });
    }
    if (/^\/admin\/runtime-configs\/[^/]+\/(publish|rollback)$/.test(path) && method === "POST") {
      const [, , , configId, action] = path.split("/");
      const selected = await getDoc(C.systemSettings, configId!);
      if (!selected || !String(selected.key || "").startsWith("runtime-config-"))
        throw new ApiFailure("NOT_FOUND", "运行配置不存在");
      const parsed = parseRuntimeConfiguration(selected);
      if (!parsed) throw new ApiFailure("VALIDATION_ERROR", "运行配置内容无效，不能发布");
      if (action === "rollback" && selected.status !== "ARCHIVED")
        throw new ApiFailure("CONFLICT", "只能回滚到历史运行配置");
      const documents = await runtimeConfigurationDocuments();
      for (const document of documents) {
        if (
          document._id !== configId &&
          document.cohort === CURRENT_COHORT &&
          document.status === "PUBLISHED"
        )
          await patchDoc(C.systemSettings, document._id, {
            status: "ARCHIVED",
            archivedAt: new Date(),
            updatedAt: new Date()
          });
      }
      await patchDoc(C.systemSettings, configId!, {
        status: "PUBLISHED",
        publishedById: actor.id,
        publishedAt: new Date(),
        archivedAt: null,
        updatedAt: new Date()
      });
      await writeAudit(
        actor.id,
        action === "rollback" ? "RUNTIME_CONFIG_ROLLBACK" : "RUNTIME_CONFIG_PUBLISH",
        "SYSTEM_SETTING",
        configId!,
        String(data.reason || (action === "rollback" ? "回滚运行配置" : "发布运行配置")).slice(0, 300),
        null,
        { revision: parsed.revision, action }
      );
      return ok(await getDoc(C.systemSettings, configId!));
    }

    if (path === "/admin/matching-configs" && method === "GET")
      return ok(
        (await allDocs(C.matchingConfigs)).sort(
          (a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0)
        )
      );
    if (path === "/admin/matching-configs" && method === "POST") {
      const parsed = matchingConfigurationSchema.safeParse({
        ...(data.configuration || data),
        status: "DRAFT",
        cohort: data.cohort || data.configuration?.cohort || CURRENT_COHORT
      });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "匹配配置校验失败", {
          issues: parsed.error.issues
        });
      const configId = id("matching-config");
      const document = {
        ...parsed.data,
        status: "DRAFT",
        createdById: actor.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await setDoc(C.matchingConfigs, configId, document);
      return ok({ id: configId, ...document });
    }
    if (path === "/admin/matching-configs/preview" && method === "POST") {
      const parsed = matchingConfigurationSchema.safeParse({
        ...(data.configuration || data),
        status: "DRAFT",
        cohort: data.cohort || data.configuration?.cohort || CURRENT_COHORT
      });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "匹配配置校验失败", {
          issues: parsed.error.issues
        });
      const documents = (await allDocs(C.profiles))
        .filter((profile) => profile.status === "PUBLISHED" && !profile.deletedAt)
        .slice(0, 80);
      const eligibleDocuments: Document[] = [];
      for (const document of documents)
        if (await isEligibleFreshmanUser(document.userId)) eligibleDocuments.push(document);
      const profiles = await matchingProfiles(eligibleDocuments);
      const scores: number[] = [];
      let excludedPairs = 0;
      for (let left = 0; left < profiles.length; left += 1) {
        for (let right = left + 1; right < profiles.length; right += 1) {
          const result = matchProfiles(profiles[left]!, profiles[right]!, parsed.data);
          if (result) scores.push(result.score);
          else excludedPairs += 1;
        }
      }
      return ok({
        sampleStudents: profiles.length,
        compatiblePairs: scores.length,
        excludedPairs,
        averageScore: scores.length
          ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
          : null,
        minimumScore: scores.length ? Math.min(...scores) : null,
        maximumScore: scores.length ? Math.max(...scores) : null
      });
    }
    if (/^\/admin\/matching-configs\/[^/]+$/.test(path) && method === "PUT") {
      const configId = path.split("/")[3]!;
      const selected = await getDoc(C.matchingConfigs, configId);
      if (!selected) throw new ApiFailure("NOT_FOUND", "匹配配置不存在");
      if (selected.status !== "DRAFT") throw new ApiFailure("BAD_REQUEST", "只有草稿配置可以编辑");
      const parsed = matchingConfigurationSchema.safeParse({
        ...(data.configuration || data),
        version: selected.version,
        cohort: selected.cohort,
        status: "DRAFT"
      });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "匹配配置校验失败", {
          issues: parsed.error.issues
        });
      await setDoc(C.matchingConfigs, configId, {
        ...selected,
        ...parsed.data,
        status: "DRAFT",
        updatedById: actor.id,
        updatedAt: new Date()
      });
      await writeAudit(
        actor.id,
        "MATCHING_CONFIG_UPDATE",
        "MATCHING_CONFIG",
        configId,
        data.reason || "更新匹配配置草稿",
        { version: selected.version, status: selected.status },
        { version: parsed.data.version, status: "DRAFT" }
      );
      return ok(await getDoc(C.matchingConfigs, configId));
    }
    if (/^\/admin\/matching-configs\/[^/]+\/(publish|rollback)$/.test(path) && method === "POST") {
      const configId = path.split("/")[3]!;
      const selected = await getDoc(C.matchingConfigs, configId);
      if (!selected) throw new ApiFailure("NOT_FOUND", "匹配配置不存在");
      const current = (await allDocs(C.matchingConfigs)).filter(
        (config) => config.status === "PUBLISHED" && config.cohort === selected.cohort
      );
      for (const config of current)
        if (config._id !== configId)
          await patchDoc(C.matchingConfigs, config._id, {
            status: "ARCHIVED",
            retiredAt: new Date(),
            updatedAt: new Date()
          });
      await patchDoc(C.matchingConfigs, configId, {
        status: "PUBLISHED",
        publishedById: actor.id,
        publishedAt: new Date(),
        updatedAt: new Date()
      });
      await writeAudit(
        actor.id,
        path.endsWith("/rollback") ? "MATCHING_CONFIG_ROLLBACK" : "MATCHING_CONFIG_PUBLISH",
        "MATCHING_CONFIG",
        configId,
        data.reason || "发布匹配配置",
        current,
        selected
      );
      return ok(await getDoc(C.matchingConfigs, configId));
    }

    if (path === "/admin/questionnaires" && method === "GET")
      return ok(
        (await allDocs(C.questionnaireConfigs)).sort(
          (a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0)
        )
      );
    if (path === "/admin/questionnaires" && method === "POST") {
      const questionnaireId = id("questionnaire");
      const parsed = questionnaireDefinitionSchema.safeParse({
        ...(data.definition || data),
        status: "DRAFT",
        cohort: data.cohort || data.definition?.cohort || CURRENT_COHORT
      });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "问卷配置校验失败", {
          issues: parsed.error.issues
        });
      await ensureCloudQuestionnaireRetainsUsedOptions(parsed.data);
      const document = {
        ...parsed.data,
        createdById: actor.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await setDoc(C.questionnaireConfigs, questionnaireId, document);
      return ok({ id: questionnaireId, ...document });
    }
    if (/^\/admin\/questionnaires\/[^/]+$/.test(path) && method === "PUT") {
      const questionnaireId = path.split("/")[3]!;
      const selected = await getDoc(C.questionnaireConfigs, questionnaireId);
      if (!selected) throw new ApiFailure("NOT_FOUND", "问卷配置不存在");
      if (selected.status !== "DRAFT") throw new ApiFailure("BAD_REQUEST", "只有草稿问卷可以编辑");
      const parsed = questionnaireDefinitionSchema.safeParse({
        ...(data.definition || data),
        version: selected.version,
        cohort: selected.cohort,
        status: "DRAFT"
      });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "问卷配置校验失败", {
          issues: parsed.error.issues
        });
      await ensureCloudQuestionnaireRetainsUsedOptions(parsed.data);
      await setDoc(C.questionnaireConfigs, questionnaireId, {
        ...selected,
        ...parsed.data,
        status: "DRAFT",
        updatedById: actor.id,
        updatedAt: new Date()
      });
      await writeAudit(
        actor.id,
        "QUESTIONNAIRE_UPDATE",
        "QUESTIONNAIRE",
        questionnaireId,
        data.reason || "更新问卷草稿",
        { version: selected.version, status: selected.status },
        { version: parsed.data.version, status: "DRAFT" }
      );
      return ok(await getDoc(C.questionnaireConfigs, questionnaireId));
    }
    if (/^\/admin\/questionnaires\/[^/]+\/publish$/.test(path) && method === "POST") {
      const questionnaireId = path.split("/")[3]!;
      const selected = await getDoc(C.questionnaireConfigs, questionnaireId);
      if (!selected) throw new ApiFailure("NOT_FOUND", "问卷配置不存在");
      const parsed = questionnaireDefinitionSchema.safeParse(selected);
      if (!parsed.success) throw new ApiFailure("VALIDATION_ERROR", "问卷配置校验失败");
      await ensureCloudQuestionnaireRetainsUsedOptions(parsed.data);
      const current = (await allDocs(C.questionnaireConfigs)).filter(
        (definition) => definition.status === "PUBLISHED" && definition.cohort === selected.cohort
      );
      for (const definition of current)
        if (definition._id !== questionnaireId)
          await patchDoc(C.questionnaireConfigs, definition._id, {
            status: "ARCHIVED",
            updatedAt: new Date()
          });
      await patchDoc(C.questionnaireConfigs, questionnaireId, {
        status: "PUBLISHED",
        publishedById: actor.id,
        publishedAt: new Date(),
        updatedAt: new Date()
      });
      await writeAudit(
        actor.id,
        "QUESTIONNAIRE_PUBLISH",
        "QUESTIONNAIRE",
        questionnaireId,
        data.reason || "发布问卷配置",
        current,
        selected
      );
      return ok(await getDoc(C.questionnaireConfigs, questionnaireId));
    }

    if (path === "/admin/roommate-groups" && method === "GET") {
      const groups = (await allDocs(C.groups))
        .filter((group) => !group.deletedAt)
        .sort((left, right) => +new Date(right.updatedAt || 0) - +new Date(left.updatedAt || 0))
        .slice(0, 200);
      const [presentedGroups, availability] = await Promise.all([
        Promise.all(groups.map((group) => presentRoommateGroup(group))),
        getDormClaimAvailability()
      ]);
      return ok(
        presentedGroups.map((groupResult) => ({
          ...groupResult,
          recommendedDorm: null,
          recommendedDormType: (() => {
            const memberCount = groupResult.group.members.length;
            const areaId = memberCount === 5 ? "liyuan" : "hupan";
            return availability.areas.find((area) => area.areaId === areaId) ?? null;
          })(),
          dormArrangementId: null,
          dormRecommendationStatus: groupResult.group.status === "LOCKED" ? "ASSIGNED" : "TYPE_QUOTA_ONLY"
        }))
      );
    }

    if (/^\/admin\/roommate-groups\/[^/]+\/unlock$/.test(path) && method === "POST") {
      const groupId = path.split("/")[3]!;
      const reason = String(data.reason || "").trim();
      if (reason.length < 4 || reason.length > 200)
        throw new ApiFailure("VALIDATION_ERROR", "请输入 4 至 200 字的解锁原因");
      const group = await getDoc(C.groups, groupId);
      if (!group || group.deletedAt) throw new ApiFailure("NOT_FOUND", "小组不存在");
      if (group.status !== "LOCKED") throw new ApiFailure("BAD_REQUEST", "仅已锁定的小组可以解除锁定");
      await db.runTransaction(async (transaction: any) => {
        const currentGroup = await getTransactionDoc(transaction, C.groups, groupId);
        if (!currentGroup || currentGroup.status !== "LOCKED")
          throw new ApiFailure("CONFLICT", "小组状态已经变化，请刷新后重试");
        const memberIds = Array.isArray(currentGroup.memberIds) ? currentGroup.memberIds : [];
        if (currentGroup.dormRoomId) {
          const roomClaimId = dormRoomClaimDocumentId(currentGroup.dormRoomId);
          const roomClaim = await getTransactionDoc(transaction, C.dormRoomClaims, roomClaimId);
          if (roomClaim?.groupId === groupId)
            await transaction.collection(C.dormRoomClaims).doc(roomClaimId).remove();
        }
        await transaction
          .collection(C.groups)
          .doc(groupId)
          .update({
            data: {
              status: "FORMING",
              lockedAt: null,
              dormAreaId: null,
              dormRoomId: null,
              roomCode: null,
              updatedAt: new Date()
            }
          });
        for (const memberId of memberIds) {
          const claim = await getTransactionDoc(transaction, C.groupMemberships, normalizeId(memberId));
          if (claim?.groupId === groupId)
            await transaction
              .collection(C.groupMemberships)
              .doc(normalizeId(memberId))
              .update({
                data: {
                  status: "ACTIVE",
                  role: "MEMBER",
                  lockConfirmedAt: null,
                  updatedAt: new Date()
                }
              });
          const profile = await getTransactionDoc(transaction, C.profiles, memberId);
          if (profile?.lockedGroupId === groupId)
            await transaction
              .collection(C.profiles)
              .doc(memberId)
              .update({
                data: { lockedGroupId: null, updatedAt: new Date() }
              });
        }
      });
      await writeAudit(
        actor.id,
        "ROOMMATE_GROUP_ADMIN_UNLOCK",
        "ROOMMATE_GROUP",
        groupId,
        reason,
        { status: "LOCKED" },
        { status: "FORMING" }
      );
      return ok(await presentRoommateGroup((await getDoc(C.groups, groupId))!));
    }

    if (path === "/admin/dorm-areas" && method === "GET")
      return ok(
        (await allDocs(C.dormAreas))
          .filter(
            (area) =>
              (!area.cohort || area.cohort === CURRENT_COHORT) &&
              (area.areaId === "hupan" || area.areaId === "liyuan")
          )
          .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
          .map((area) => ({
            ...area,
            name: area.areaId === "hupan" ? "湖畔" : area.areaId === "liyuan" ? "荔园2栋" : area.name,
            groupLimit: resolveDormGroupLimit(area, area.areaId === "liyuan" ? 5 : 4) ?? 0
          }))
      );
    if (path === "/admin/dorm-arrangement" && method === "GET") {
      const cohort = String(data.cohort || CURRENT_COHORT);
      return ok(await getDormArrangementSnapshot(cohort));
    }
    if (path === "/admin/dorm-availability" && method === "GET") {
      const cohort = String(data.cohort || CURRENT_COHORT);
      return ok(await getDormClaimAvailability(cohort));
    }
    if (path === "/admin/dorm-claim-control" && method === "GET") {
      const cohort = String(data.cohort || CURRENT_COHORT);
      return ok(await getDormClaimControl(cohort));
    }
    if (path === "/admin/dorm-claim-control" && method === "PUT") {
      const parsed = dormClaimControlPatchSchema.safeParse(data);
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "抢宿舍开关配置校验失败", {
          issues: parsed.error.issues
        });
      const current = await getDormClaimControl();
      const next = dormClaimControlSchema.parse({
        ...current,
        ...parsed.data,
        updatedAt: new Date().toISOString(),
        updatedById: actor.id
      });
      await setDoc(C.systemSettings, dormClaimControlDocumentId(), {
        ...next,
        key: `dorm.claim.control.${CURRENT_COHORT}`,
        description: "抢宿舍即时开关"
      });
      await writeAudit(
        actor.id,
        "DORM_CLAIM_CONTROL_UPDATE",
        "SYSTEM_SETTING",
        dormClaimControlDocumentId(),
        next.enabled ? "开放抢宿舍" : "关闭抢宿舍",
        { enabled: current.enabled },
        { enabled: next.enabled }
      );
      return ok(next);
    }
    if (/^\/admin\/dorm-areas\/[^/]+$/.test(path) && ["PATCH", "PUT"].includes(method)) {
      const areaDocumentId = path.split("/")[3]!;
      const previous = await getDoc(C.dormAreas, areaDocumentId);
      if (!previous) throw new ApiFailure("NOT_FOUND", "宿舍区不存在");
      const groupSize = previous.areaId === "hupan" ? 4 : previous.areaId === "liyuan" ? 5 : null;
      const currentLimit = groupSize ? (resolveDormGroupLimit(previous, groupSize) ?? 0) : 0;
      const nextGroupLimit = Number.isFinite(Number(data.groupLimit))
        ? Math.max(0, Math.floor(Number(data.groupLimit)))
        : currentLimit;
      if (groupSize) {
        const lockedCount = (await allDocs(C.groups)).filter(
          (group) =>
            !group.deletedAt &&
            group.status === "LOCKED" &&
            Array.isArray(group.memberIds) &&
            group.memberIds.length === groupSize
        ).length;
        if (nextGroupLimit < lockedCount)
          throw new ApiFailure("BAD_REQUEST", `上限不能低于当前已锁定的 ${lockedCount} 个${groupSize}人小组`);
      }
      const next = {
        name: previous.areaId === "hupan" ? "湖畔" : previous.areaId === "liyuan" ? "荔园2栋" : previous.name,
        enabled:
          data.status !== undefined
            ? data.status === "OPEN"
            : data.enabled !== undefined
              ? data.enabled
              : previous.enabled,
        capacity: groupSize
          ? nextGroupLimit * groupSize
          : Number.isFinite(Number(data.capacity))
            ? Math.max(0, Number(data.capacity))
            : previous.capacity,
        groupLimit: nextGroupLimit,
        order: Number.isFinite(Number(data.sortOrder ?? data.order))
          ? Number(data.sortOrder ?? data.order)
          : previous.order,
        note: String(data.notes ?? data.note ?? previous.note ?? "").slice(0, 300),
        isDemo: false,
        updatedAt: new Date()
      };
      await patchDoc(C.dormAreas, areaDocumentId, next);
      await writeAudit(
        actor.id,
        "DORM_AREA_UPDATE",
        "DORM_AREA",
        areaDocumentId,
        data.reason || "更新宿舍区配置",
        previous,
        next
      );
      return ok(await getDoc(C.dormAreas, areaDocumentId));
    }

    if (path === "/admin/allocation-proposals" && method === "GET") {
      const [proposals, identities, users, students, profiles] = await Promise.all([
        allDocs(C.allocationProposals),
        allDocs(C.studentIdentities),
        allDocs(C.users),
        allDocs(C.students),
        allDocs(C.profiles)
      ]);
      const identityByUserId = new Map(identities.map((item) => [item.userId, item]));
      const userById = new Map(users.map((item) => [item._id, item]));
      const studentByUserId = new Map(students.map((item) => [item.userId || item._id, item]));
      const profileByUserId = new Map(profiles.map((item) => [item.userId || item._id, item]));
      const memberSummary = (userId: string) => {
        const identity = identityByUserId.get(userId);
        const user = userById.get(userId);
        const student = studentByUserId.get(userId);
        const answers = normalizeRoommateAnswers(profileByUserId.get(userId)?.answers || {});
        return {
          userId,
          studentNumber: identity?.studentNumber || null,
          realName: identity?.realName || student?.realName || user?.displayName || userId,
          maskedPhone: identity?.phoneLast4 ? `*******${identity.phoneLast4}` : null,
          province: student?.province || answers.province || null,
          gender: student?.gender || answers.gender || null,
          mbtiType: answers.mbtiType || null,
          intendedMajor: answers.intendedMajor || null,
          preferredAreas: answers.preferredAreas || [],
          acceptableAreas: answers.acceptableAreas || []
        };
      };
      return ok(
        proposals
          .sort((a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0))
          .map((proposal) => {
            const groups = (proposal.groups || []).map((group: Document) => {
              const members = (group.memberIds || []).map(memberSummary);
              return {
                ...group,
                dormPreferenceSummary:
                  group.dormPreferenceSummary ||
                  summarizeDormAreaPreferences(
                    members.map((member: Document) => ({
                      preferredAreas: member.preferredAreas,
                      acceptableAreas: member.acceptableAreas
                    }))
                  ),
                members
              };
            });
            return {
              ...proposal,
              groups,
              unassignedMembers: (proposal.unassignedUserIds || []).map(memberSummary)
            };
          })
      );
    }
    if (path === "/admin/allocation-proposals" && method === "POST") {
      const parsedRequest = allocationProposalRequestSchema.safeParse({
        cohort: data.cohort || CURRENT_COHORT,
        lockedGroups: data.lockedGroups || [],
        pinnedPairs: data.pinnedPairs || [],
        forbiddenPairs: data.forbiddenPairs || []
      });
      if (!parsedRequest.success)
        throw new ApiFailure("VALIDATION_ERROR", "分组草案约束不正确", {
          issues: parsedRequest.error.issues
        });
      const requestBody = parsedRequest.data;
      if (requestBody.cohort !== CURRENT_COHORT)
        throw new ApiFailure("BAD_REQUEST", "只能为当前届新生生成分组草案");
      const configuration = await getPublishedMatchingConfiguration();
      const documents = (await allDocs(C.profiles)).filter(
        (profile) => profile.status === "PUBLISHED" && !profile.deletedAt
      );
      const eligibleDocuments: Document[] = [];
      for (const document of documents)
        if (await isEligibleFreshmanUser(document.userId)) eligibleDocuments.push(document);
      const profiles = await matchingProfiles(eligibleDocuments);
      const eligibleIds = new Set(profiles.map((profile) => profile.userId));
      const constrainedIds = new Set([
        ...requestBody.lockedGroups.flat(),
        ...requestBody.pinnedPairs.flat(),
        ...requestBody.forbiddenPairs.flat()
      ]);
      const unknownIds = [...constrainedIds].filter((userId) => !eligibleIds.has(userId));
      if (unknownIds.length)
        throw new ApiFailure("BAD_REQUEST", "分寝约束包含不属于当前届有效候选池的学生", {
          userIds: unknownIds.slice(0, 20)
        });
      const lockedGroupDocuments = (await allDocs(C.groups)).filter(
        (group) => !group.deletedAt && group.status === "LOCKED"
      );
      const lockedGroups = [
        ...lockedGroupDocuments.map((group) => group.memberIds || []),
        ...requestBody.lockedGroups
      ];
      const proposalId = id("allocation");
      const proposal = createAllocationProposal(profiles, configuration, {
        id: proposalId,
        lockedGroups,
        pinnedPairs: requestBody.pinnedPairs,
        forbiddenPairs: requestBody.forbiddenPairs
      });
      const recommendedGroups = proposal.groups.map((group) => ({
        ...group,
        recommendedDorm: null
      }));
      const storedProposal = {
        ...proposal,
        dormArrangementId: null,
        groups: recommendedGroups,
        createdById: actor.id,
        note: String(data.note || "").slice(0, 300),
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await setDoc(C.allocationProposals, proposalId, {
        ...storedProposal
      });
      return ok({ ...storedProposal, id: proposalId });
    }
    if (/^\/admin\/allocation-proposals\/[^/]+\/groups\/[^/]+$/.test(path) && method === "PATCH") {
      const [, , , proposalId, , groupId] = path.split("/");
      const parsedPatch = allocationProposalGroupPatchSchema.safeParse(data);
      if (!parsedPatch.success)
        throw new ApiFailure("VALIDATION_ERROR", "分组调整内容不正确", {
          issues: parsedPatch.error.issues
        });
      const body = parsedPatch.data;
      if (body.assignedDormRoomId || body.roomCode?.trim())
        throw new ApiFailure("BAD_REQUEST", "当前仅按四人寝或五人寝名额管理，不支持指定具体房号");
      const proposal = await getDoc(C.allocationProposals, proposalId!);
      if (!proposal) throw new ApiFailure("NOT_FOUND", "分组草案不存在");
      if (proposal.status !== "DRAFT") throw new ApiFailure("BAD_REQUEST", "只有草案可以调整");
      const groupIndex = (proposal.groups || []).findIndex((group: Document) => group.id === groupId);
      if (groupIndex < 0) throw new ApiFailure("NOT_FOUND", "草案分组不存在");
      const configurationDocument = (await allDocs(C.matchingConfigs)).find(
        (config) =>
          config.version === proposal.configurationVersion &&
          config.cohort === (proposal.cohort || CURRENT_COHORT)
      );
      const parsedConfiguration = matchingConfigurationSchema.safeParse(configurationDocument);
      const configuration = parsedConfiguration.success
        ? parsedConfiguration.data
        : await getPublishedMatchingConfiguration();
      const existingGroups = [...(proposal.groups || [])];
      let nextGroup = { ...existingGroups[groupIndex] };
      let arrangement: DormArrangementSnapshot | null | undefined;
      if (body.memberIds) {
        const memberIds = body.memberIds;
        const otherMemberIds = new Set(
          existingGroups
            .filter((_: Document, index: number) => index !== groupIndex)
            .flatMap((group: Document) => group.memberIds || [])
        );
        if (memberIds.some((memberId) => otherMemberIds.has(memberId)))
          throw new ApiFailure("CONFLICT", "同一学生不能出现在多个分组");
        const documents = await Promise.all(memberIds.map((memberId) => getDoc(C.profiles, memberId)));
        if (
          documents.some(
            (profile) =>
              !profile || profile.status !== "PUBLISHED" || profile.deletedAt || profile.lockedGroupId
          )
        )
          throw new ApiFailure("BAD_REQUEST", "分组中存在失效、未发布或已锁组的学生档案");
        const eligibility = await Promise.all(memberIds.map(isEligibleFreshmanUser));
        if (!eligibility.every(Boolean))
          throw new ApiFailure("BAD_REQUEST", "分组中存在未完成当届新生认证的学生");
        const recalculated = createAllocationProposal(
          await matchingProfiles(documents as Document[]),
          configuration,
          { lockedGroups: [memberIds] }
        ).groups[0];
        if (!recalculated) throw new ApiFailure("BAD_REQUEST", "调整后的分组存在硬性冲突");
        nextGroup = {
          ...nextGroup,
          ...recalculated,
          id: groupId,
          assignedDormArea: nextGroup.assignedDormArea || null,
          assignedDormRoomId: nextGroup.assignedDormRoomId || null,
          roomCode: nextGroup.roomCode || null
        };
      }
      if (body.assignedDormArea !== undefined) {
        if (body.assignedDormArea) {
          const area = (await allDocs(C.dormAreas)).find(
            (item) =>
              (item._id === body.assignedDormArea || item.areaId === body.assignedDormArea) &&
              item.cohort === (proposal.cohort || CURRENT_COHORT) &&
              item.enabled !== false
          );
          if (!area) throw new ApiFailure("BAD_REQUEST", "宿舍区不存在或未开放");
        }
        nextGroup.assignedDormArea = body.assignedDormArea || null;
      }
      if (body.assignedDormRoomId) {
        arrangement = await getDormArrangementSnapshot(proposal.cohort || CURRENT_COHORT);
        if (!arrangement) throw new ApiFailure("BAD_REQUEST", "尚未导入该届宿舍安排，不能采用具体房间");
        const room = arrangement.rooms.find((candidate) => candidate.id === body.assignedDormRoomId);
        if (!room) throw new ApiFailure("BAD_REQUEST", "推荐房间已不在当前宿舍安排中，请刷新草案");
        if (room.capacity < (nextGroup.memberIds || []).length)
          throw new ApiFailure("BAD_REQUEST", "所选房间容量不足");
        const area = (await allDocs(C.dormAreas)).find(
          (item) =>
            item.areaId === room.areaId &&
            item.cohort === (proposal.cohort || CURRENT_COHORT) &&
            item.enabled !== false
        );
        if (!area) throw new ApiFailure("BAD_REQUEST", "推荐房间所属宿舍区未开放");
        if (
          body.assignedDormArea &&
          body.assignedDormArea !== area._id &&
          body.assignedDormArea !== area.areaId
        )
          throw new ApiFailure("BAD_REQUEST", "所选宿舍区与具体房间不一致");
        const duplicateProposalRoom = existingGroups.find(
          (group: Document, index: number) =>
            index !== groupIndex && group.assignedDormRoomId === body.assignedDormRoomId
        );
        if (duplicateProposalRoom) throw new ApiFailure("CONFLICT", "该房间已分配给本草案中的其他小组");
        const occupied = (await allDocs(C.groups)).find(
          (group) =>
            !group.deletedAt && group.status === "LOCKED" && group.dormRoomId === body.assignedDormRoomId
        );
        if (occupied) throw new ApiFailure("CONFLICT", "该房间已被其他锁定小组占用");
        nextGroup.assignedDormArea = area._id;
        nextGroup.assignedDormRoomId = room.id;
        nextGroup.roomCode = `${room.buildingName} ${room.roomCode}`;
      } else if (body.assignedDormRoomId === null) {
        nextGroup.assignedDormRoomId = null;
      }
      if (body.roomCode !== undefined && !body.assignedDormRoomId) {
        nextGroup.roomCode = body.roomCode;
        nextGroup.assignedDormRoomId = null;
      }
      if (nextGroup.assignedDormRoomId) {
        arrangement ??= await getDormArrangementSnapshot(proposal.cohort || CURRENT_COHORT);
        const assignedRoom = arrangement?.rooms.find((room) => room.id === nextGroup.assignedDormRoomId);
        if (!assignedRoom || assignedRoom.capacity < (nextGroup.memberIds || []).length)
          throw new ApiFailure("BAD_REQUEST", "当前已选宿舍已失效或容量不足，请重新选择");
        const assignedArea = (await allDocs(C.dormAreas)).find(
          (item) =>
            item.areaId === assignedRoom.areaId &&
            item.cohort === (proposal.cohort || CURRENT_COHORT) &&
            item.enabled !== false
        );
        if (
          !assignedArea ||
          (nextGroup.assignedDormArea &&
            nextGroup.assignedDormArea !== assignedArea._id &&
            nextGroup.assignedDormArea !== assignedArea.areaId)
        )
          throw new ApiFailure("BAD_REQUEST", "当前宿舍区与具体房间不一致");
      }
      if (body.memberIds) {
        arrangement ??= await getDormArrangementSnapshot(proposal.cohort || CURRENT_COHORT);
        const otherRoomIds = existingGroups
          .filter((_: Document, index: number) => index !== groupIndex)
          .flatMap((group: Document) => [group.assignedDormRoomId, group.recommendedDorm?.roomId])
          .filter((roomId): roomId is string => Boolean(roomId));
        const lockedRoomIds = (await allDocs(C.groups))
          .filter((group) => !group.deletedAt && group.status === "LOCKED")
          .map((group) => group.dormRoomId)
          .filter((roomId): roomId is string => Boolean(roomId));
        nextGroup.recommendedDorm = arrangement
          ? (recommendDormRoomsForGroups([nextGroup], arrangement.rooms, {
              reservedRoomIds: [...otherRoomIds, ...lockedRoomIds],
              fixedClaimRules: true
            })[groupId] ?? null)
          : null;
      }
      existingGroups[groupIndex] = nextGroup;
      const originalPool = new Set([
        ...(proposal.groups || []).flatMap((group: Document) => group.memberIds || []),
        ...(proposal.unassignedUserIds || [])
      ]);
      const groupedIds = new Set(existingGroups.flatMap((group: Document) => group.memberIds || []));
      const unassignedUserIds = [...originalPool].filter((userId) => !groupedIds.has(userId)).sort();
      const objectiveScores = existingGroups.map((group: Document) => Number(group.objectiveScore || 0));
      const score = objectiveScores.length
        ? Math.round(objectiveScores.reduce((sum, value) => sum + value, 0) / objectiveScores.length)
        : 0;
      await patchDoc(C.allocationProposals, proposalId!, {
        groups: existingGroups,
        unassignedUserIds,
        score,
        updatedAt: new Date()
      });
      await writeAudit(
        actor.id,
        "ALLOCATION_GROUP_UPDATE",
        "ALLOCATION_PROPOSAL",
        proposalId!,
        body.reason || "调整分寝草案",
        { groupId, memberIds: proposal.groups[groupIndex].memberIds },
        { groupId, memberIds: nextGroup.memberIds }
      );
      return ok(nextGroup);
    }
    if (/^\/admin\/allocation-proposals\/[^/]+\/confirm$/.test(path) && method === "POST") {
      const proposalId = path.split("/")[3]!;
      const proposal = await getDoc(C.allocationProposals, proposalId);
      if (!proposal || proposal.status !== "DRAFT")
        throw new ApiFailure("BAD_REQUEST", "分组草案不存在或已经处理");
      const configurationDocument = (await allDocs(C.matchingConfigs)).find(
        (config) =>
          config.version === proposal.configurationVersion &&
          config.cohort === (proposal.cohort || CURRENT_COHORT)
      );
      const parsedConfiguration = matchingConfigurationSchema.safeParse(configurationDocument);
      const configuration = parsedConfiguration.success
        ? parsedConfiguration.data
        : await getPublishedMatchingConfiguration();
      const memberGroups = (proposal.groups || []).map((group: Document) => group.memberIds || []);
      if (
        memberGroups.some(
          (members: string[]) => ![4, 5].includes(members.length) || new Set(members).size !== members.length
        )
      )
        throw new ApiFailure("BAD_REQUEST", "确认前每个分组都必须包含四名或五名不同学生");
      const allMemberIds = memberGroups.flat();
      if (new Set(allMemberIds).size !== allMemberIds.length)
        throw new ApiFailure("CONFLICT", "同一学生不能出现在多个分组");
      const activeGroups = (await allDocs(C.groups)).filter(
        (group) => !group.deletedAt && ["FORMING", "LOCKED"].includes(group.status)
      );
      const assignedRoomIds = (proposal.groups || [])
        .map((group: Document) => group.assignedDormRoomId)
        .filter((roomId: unknown): roomId is string => typeof roomId === "string" && roomId.length > 0);
      if (new Set(assignedRoomIds).size !== assignedRoomIds.length)
        throw new ApiFailure("CONFLICT", "同一宿舍不能分配给多个小组");
      const legacyRoomKeys = (proposal.groups || [])
        .filter((group: Document) => Boolean(group.roomCode))
        .map(
          (group: Document) =>
            `${String(group.assignedDormArea || "")
              .trim()
              .toLocaleLowerCase()}::${String(group.roomCode).trim().toLocaleLowerCase()}`
        );
      if (new Set(legacyRoomKeys).size !== legacyRoomKeys.length)
        throw new ApiFailure("CONFLICT", "同一宿舍区和房号不能分配给多个小组");
      const occupiedLegacyRoom = activeGroups.find((activeGroup) => {
        if (activeGroup.status !== "LOCKED" || !activeGroup.roomCode) return false;
        const activeKey = `${String(activeGroup.dormAreaId || "")
          .trim()
          .toLocaleLowerCase()}::${String(activeGroup.roomCode).trim().toLocaleLowerCase()}`;
        return legacyRoomKeys.includes(activeKey);
      });
      if (occupiedLegacyRoom) throw new ApiFailure("CONFLICT", "草案中有手工登记的宿舍已被其他锁定小组占用");
      if (assignedRoomIds.length > 0) {
        const arrangement = await getDormArrangementSnapshot(proposal.cohort || CURRENT_COHORT);
        if (!arrangement) throw new ApiFailure("BAD_REQUEST", "宿舍安排已失效，请重新导入后再确认草案");
        const roomsById = new Map(arrangement.rooms.map((room) => [room.id, room]));
        (proposal.groups || []).forEach((group: Document, index: number) => {
          if (!group.assignedDormRoomId) return;
          const room = roomsById.get(group.assignedDormRoomId);
          if (!room) throw new ApiFailure("BAD_REQUEST", `第 ${index + 1} 组的宿舍已不在当前安排中`);
          if (room.capacity < memberGroups[index]!.length)
            throw new ApiFailure("BAD_REQUEST", `第 ${index + 1} 组的宿舍容量不足`);
        });
        const occupiedRoom = activeGroups.find(
          (group) => group.status === "LOCKED" && assignedRoomIds.includes(group.dormRoomId)
        );
        if (occupiedRoom) throw new ApiFailure("CONFLICT", "草案中有宿舍已被其他锁定小组占用");
      }
      for (let groupIndex = 0; groupIndex < memberGroups.length; groupIndex += 1) {
        const members = memberGroups[groupIndex]!;
        const proposalGroup = proposal.groups[groupIndex]!;
        const expectedGroupId = `allocated-${normalizeId(proposalId)}-${normalizeId(
          proposalGroup.id || groupIndex + 1
        )}`;
        const conflictingGroup = activeGroups.find(
          (group) =>
            group._id !== expectedGroupId &&
            group.proposalId !== proposalId &&
            group.memberIds?.some((memberId: string) => members.includes(memberId))
        );
        if (conflictingGroup)
          throw new ApiFailure("CONFLICT", "部分学生已经加入其他活动小组，请先处理后再确认草案");
        const profiles = await Promise.all(members.map((memberId: string) => getDoc(C.profiles, memberId)));
        const students = (
          await Promise.all(members.map((memberId: string) => getDoc(C.students, memberId)))
        ).filter(Boolean) as Document[];
        const eligibility = await Promise.all(
          members.map((memberId: string) => isEligibleFreshmanUser(memberId))
        );
        if (
          !eligibility.every(Boolean) ||
          profiles.some(
            (profile) =>
              !profile ||
              profile.status !== "PUBLISHED" ||
              profile.deletedAt ||
              (profile.lockedGroupId && profile.lockedGroupId !== expectedGroupId)
          )
        )
          throw new ApiFailure("BAD_REQUEST", "部分学生档案已失效或已加入其他锁定小组");
        try {
          validateDormClaimMembers(dormClaimMembersFromDocuments(profiles as Document[], students));
        } catch (caught) {
          throw new ApiFailure("BAD_REQUEST", dormClaimValidationMessage(caught));
        }
        const groupMatch = matchGroup(await matchingProfiles(profiles as Document[]), {
          ...configuration,
          hardConstraints: { ...configuration.hardConstraints, excludeLocked: false }
        });
        if (groupMatch.pairResults.some((pair) => !pair.result))
          throw new ApiFailure("BAD_REQUEST", "草案中存在不再满足硬性条件的分组");
      }
      for (let groupIndex = 0; groupIndex < proposal.groups.length; groupIndex += 1) {
        const proposalGroup = proposal.groups[groupIndex]!;
        const groupId = `allocated-${normalizeId(proposalId)}-${normalizeId(
          proposalGroup.id || groupIndex + 1
        )}`;
        await db.runTransaction(async (transaction: any) => {
          const currentProposal = await getTransactionDoc(transaction, C.allocationProposals, proposalId);
          if (!currentProposal || !["DRAFT", "CONFIRMED"].includes(currentProposal.status))
            throw new ApiFailure("CONFLICT", "分组草案状态已经变化，请刷新后重试");
          const existingGroup = await getTransactionDoc(transaction, C.groups, groupId);
          if (
            existingGroup &&
            (existingGroup.proposalId !== proposalId ||
              existingGroup.memberIds?.join("|") !== proposalGroup.memberIds.join("|"))
          )
            throw new ApiFailure("CONFLICT", "分组编号已经被其他数据占用");
          for (const memberId of proposalGroup.memberIds) {
            const [claim, profile] = await Promise.all([
              getTransactionDoc(transaction, C.groupMemberships, normalizeId(memberId)),
              getTransactionDoc(transaction, C.profiles, memberId)
            ]);
            if (claim && claim.groupId !== groupId)
              throw new ApiFailure("CONFLICT", "有学生已经加入其他活动小组");
            if (!profile || (profile.lockedGroupId && profile.lockedGroupId !== groupId))
              throw new ApiFailure("CONFLICT", "有学生的分组状态已经变化");
          }
          await transaction
            .collection(C.groups)
            .doc(groupId)
            .set({
              data: {
                title: `分组草案 ${groupIndex + 1}`,
                status: "FORMING",
                createdById: actor.id,
                memberIds: proposalGroup.memberIds,
                proposalId,
                configurationVersion: proposal.configurationVersion,
                dormAreaId: null,
                dormRoomId: null,
                roomCode: null,
                createdAt: existingGroup?.createdAt || new Date(),
                lockedAt: null,
                updatedAt: new Date()
              }
            });
          for (const memberId of proposalGroup.memberIds) {
            const existingClaim = await getTransactionDoc(
              transaction,
              C.groupMemberships,
              normalizeId(memberId)
            );
            await transaction
              .collection(C.groupMemberships)
              .doc(normalizeId(memberId))
              .set({
                data: {
                  userId: memberId,
                  groupId,
                  status: "ACTIVE",
                  role: "MEMBER",
                  lockConfirmedAt: null,
                  createdAt: existingClaim?.createdAt || new Date(),
                  updatedAt: new Date()
                }
              });
          }
        });
      }
      const confirmed = await conditionalPatchDocs(
        C.allocationProposals,
        { _id: proposalId, status: "DRAFT" },
        {
          status: "CONFIRMED",
          confirmedById: actor.id,
          confirmedAt: new Date(),
          updatedAt: new Date()
        }
      );
      if (confirmed !== 1) {
        const currentProposal = await getDoc(C.allocationProposals, proposalId);
        if (currentProposal?.status !== "CONFIRMED")
          throw new ApiFailure("CONFLICT", "分组草案状态已经变化，请刷新后重试");
      }
      await writeAudit(
        actor.id,
        "ALLOCATION_CONFIRM",
        "ALLOCATION_PROPOSAL",
        proposalId,
        data.reason || "确认分组草案",
        proposal,
        { status: "CONFIRMED" }
      );
      return ok(await getDoc(C.allocationProposals, proposalId));
    }

    if (path === "/admin/roles" && method === "GET") {
      const roles = (await allDocs(C.adminRoles)).map(normalizedAdminRole);
      const accounts = await Promise.all(
        (await allDocs(C.adminAccounts))
          .sort((left, right) => +new Date(right.createdAt || 0) - +new Date(left.createdAt || 0))
          .map(presentMiniappAdminAccount)
      );
      return ok({ roles, accounts });
    }
    if (path === "/admin/roles" && method === "POST") {
      await requireRootAdmin(actor);
      const parsed = adminRoleCreateSchema.safeParse(data);
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "管理员角色配置不正确", {
          issues: parsed.error.issues
        });
      const duplicate = (await allDocs(C.adminRoles)).some(
        (role) => String(role.name).toLocaleLowerCase() === parsed.data.name.toLocaleLowerCase()
      );
      if (duplicate) throw new ApiFailure("CONFLICT", "同名管理员角色已经存在");
      const roleId = id("admin-role");
      const document = {
        name: parsed.data.name,
        permissions: parsed.data.permissions,
        isSystem: false,
        createdById: actor.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await setDoc(C.adminRoles, roleId, document);
      await writeAudit(
        actor.id,
        "ADMIN_ROLE_CREATE",
        "ADMIN_ROLE",
        roleId,
        String(data.reason || "创建管理员角色").slice(0, 300),
        null,
        { id: roleId, name: document.name, permissions: document.permissions }
      );
      return ok(normalizedAdminRole({ _id: roleId, ...document }));
    }

    if (path === "/admin/accounts" && method === "GET") {
      const accounts = await Promise.all((await allDocs(C.adminAccounts)).map(presentMiniappAdminAccount));
      return ok(accounts);
    }
    if (path === "/admin/accounts" && method === "POST") {
      await requireRootAdmin(actor);
      const parsed = miniappAdminInvitationCreateSchema.safeParse(data);
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "管理员邀请信息不正确", {
          issues: parsed.error.issues
        });
      const roles = await allDocs(C.adminRoles);
      const selectedRoles = roles.filter((role) => parsed.data.roleIds.includes(role._id || role.id));
      if (selectedRoles.length !== new Set(parsed.data.roleIds).size)
        throw new ApiFailure("VALIDATION_ERROR", "管理员角色不存在或已经停用");
      const identityHash = hashAdminIdentifier(parsed.data.identifierType, parsed.data.identifier);
      if (!identityHash) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "管理员身份校验暂不可用");
      const duplicate = (await allDocs(C.adminAccounts)).find(
        (account) => adminAccountHasIdentity(account, identityHash) && account.status !== "DISABLED"
      );
      if (duplicate) throw new ApiFailure("CONFLICT", "该身份已经绑定或存在待激活邀请");
      const accountId = id("admin-account");
      const code = generateOtp();
      const delivery = parsed.data.identifierType === "CAMPUS_EMAIL" ? "EMAIL" : "MANUAL";
      if (delivery === "EMAIL") {
        if (!otpMail) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "邮件验证码暂不可用");
        try {
          await otpMail.sendCode(parsed.data.identifier, code);
        } catch {
          throw new ApiFailure("SERVICE_NOT_CONFIGURED", "管理员邀请邮件暂时无法发送");
        }
      }
      const now = Date.now();
      const account = {
        userId: null,
        displayName: parsed.data.displayName,
        identityType: parsed.data.identifierType,
        identityHash,
        identityMasked: maskAdminIdentifier(parsed.data.identifierType, parsed.data.identifier),
        status: "INVITED",
        isRoot: false,
        invitationCodeHash: hashOtp(accountId, code, OTP_SECRET),
        invitationAttempts: 0,
        invitationExpiresAt: new Date(now + ADMIN_INVITATION_TTL_MS),
        createdById: actor.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await setDoc(C.adminAccounts, accountId, account);
      for (const roleId of parsed.data.roleIds)
        await setDoc(C.adminRoleBindings, `admin-binding-${normalizeId(accountId)}-${normalizeId(roleId)}`, {
          accountId,
          roleId,
          createdAt: new Date()
        });
      await writeAudit(
        actor.id,
        "ADMIN_INVITATION_CREATE",
        "ADMIN_ACCOUNT",
        accountId,
        parsed.data.reason,
        null,
        {
          displayName: account.displayName,
          identityType: account.identityType,
          identityMasked: account.identityMasked,
          roleIds: parsed.data.roleIds
        }
      );
      return ok({
        account: await presentMiniappAdminAccount({ _id: accountId, ...account }),
        delivery,
        ...(delivery === "MANUAL" || ENABLE_DEMO_AUTH ? { activationCode: code } : {})
      });
    }
    if (/^\/admin\/accounts\/[^/]+\/roles$/.test(path) && method === "PUT") {
      await requireRootAdmin(actor);
      const accountId = path.split("/")[3]!;
      const parsed = adminRoleBindingSchema.safeParse({ ...data, accountId });
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "管理员角色绑定信息不正确", {
          issues: parsed.error.issues
        });
      const account = await getDoc(C.adminAccounts, accountId);
      if (!account) throw new ApiFailure("NOT_FOUND", "管理员账号不存在");
      if (account.isRoot) throw new ApiFailure("FORBIDDEN", "最高管理员的超级管理员权限不能移除");
      const roles = await allDocs(C.adminRoles);
      if (parsed.data.roleIds.some((roleId) => !roles.some((role) => (role._id || role.id) === roleId)))
        throw new ApiFailure("VALIDATION_ERROR", "管理员角色不存在");
      const previousBindings = await exactDocs(C.adminRoleBindings, { accountId });
      for (const binding of previousBindings) await removeDoc(C.adminRoleBindings, binding._id);
      for (const roleId of parsed.data.roleIds)
        await setDoc(C.adminRoleBindings, `admin-binding-${normalizeId(accountId)}-${normalizeId(roleId)}`, {
          accountId,
          roleId,
          createdAt: new Date()
        });
      await writeAudit(
        actor.id,
        "ADMIN_ROLE_BINDINGS_UPDATE",
        "ADMIN_ACCOUNT",
        accountId,
        parsed.data.reason,
        { roleIds: previousBindings.map((binding) => binding.roleId) },
        { roleIds: parsed.data.roleIds }
      );
      return ok(await presentMiniappAdminAccount(account));
    }
    if (/^\/admin\/accounts\/[^/]+\/status$/.test(path) && method === "PATCH") {
      await requireRootAdmin(actor);
      const accountId = path.split("/")[3]!;
      const account = await getDoc(C.adminAccounts, accountId);
      if (!account) throw new ApiFailure("NOT_FOUND", "管理员账号不存在");
      if (account.isRoot) throw new ApiFailure("FORBIDDEN", "最高管理员账号不能停用");
      const status = data.status === "ACTIVE" ? "ACTIVE" : "DISABLED";
      if (!String(data.reason || "").trim())
        throw new ApiFailure("VALIDATION_ERROR", "修改管理员状态必须填写原因");
      await patchDoc(C.adminAccounts, accountId, { status, updatedAt: new Date() });
      await writeAudit(
        actor.id,
        "ADMIN_ACCOUNT_STATUS_UPDATE",
        "ADMIN_ACCOUNT",
        accountId,
        data.reason,
        { status: account.status },
        { status }
      );
      return ok(await presentMiniappAdminAccount((await getDoc(C.adminAccounts, accountId))!));
    }

    if (path === "/admin/feature-flags" && method === "GET") return ok(await getFeatureFlags());
    if (path === "/admin/feature-flags" && ["PATCH", "PUT"].includes(method)) {
      const before = await getFeatureFlags();
      const next = {
        ...before,
        ...Object.fromEntries(Object.entries(data).filter(([, value]) => typeof value === "boolean")),
        key: "feature-flags",
        updatedAt: new Date()
      };
      await setDoc(C.systemSettings, "feature-flags", next);
      await writeAudit(
        actor.id,
        "FEATURE_FLAGS_UPDATE",
        "SYSTEM_SETTING",
        "feature-flags",
        data.reason || "更新功能开关",
        before,
        next
      );
      return ok(next);
    }

    if (path === "/admin/reports" && method === "GET") {
      const [reports, users] = await Promise.all([allDocs(C.reports), allDocs(C.users)]);
      const usersById = new Map(users.map((user) => [user._id || user.id, user]));
      return ok(
        reports
          .sort((left, right) => +new Date(right.createdAt || 0) - +new Date(left.createdAt || 0))
          .slice(0, 300)
          .map((report) => {
            const reporter = usersById.get(report.reporterId);
            const target = usersById.get(report.targetUserId);
            return {
              ...report,
              reporter: reporter
                ? { id: reporter._id || reporter.id, displayName: reporter.displayName || "学生" }
                : null,
              target: target
                ? {
                    id: target._id || target.id,
                    displayName: target.displayName || "学生",
                    status: target.status || "ACTIVE",
                    isDemo: target.isDemo === true
                  }
                : null
            };
          })
      );
    }
    if (/^\/admin\/reports\/[^/]+$/.test(path) && method === "PATCH") {
      const reportId = path.split("/")[3]!;
      const report = await getDoc(C.reports, reportId);
      if (!report) throw new ApiFailure("NOT_FOUND", "举报记录不存在");
      const parsed = reportPatchSchema.safeParse(data);
      if (!parsed.success)
        throw new ApiFailure("VALIDATION_ERROR", "举报处置信息不正确", {
          issues: parsed.error.issues
        });
      const target = await getDoc(C.users, report.targetUserId);
      if (!target) throw new ApiFailure("NOT_FOUND", "被举报学生不存在");
      if (parsed.data.action === "BAN_DEMO_USER" && target.isDemo !== true)
        throw new ApiFailure("BAD_REQUEST", "正式学生请通过学生管理停用，不能使用 Demo 停用动作");
      const profile = await getDoc(C.profiles, report.targetUserId);
      if (parsed.data.action === "PAUSE_PROFILE" && profile)
        await patchDoc(C.profiles, report.targetUserId, { status: "PAUSED", updatedAt: new Date() });
      if (parsed.data.action === "HIDE_INTRO" && profile) {
        const answers = normalizeRoommateAnswers(profile.answers);
        delete answers.intro;
        await setDoc(C.profiles, report.targetUserId, {
          ...profile,
          answers,
          updatedAt: new Date()
        });
      }
      if (parsed.data.action === "BAN_DEMO_USER") {
        await patchDoc(C.users, report.targetUserId, { status: "DISABLED", updatedAt: new Date() });
        for (const identity of await exactDocs(C.studentIdentities, { userId: report.targetUserId }))
          await patchDoc(C.studentIdentities, identity._id, { status: "DISABLED", updatedAt: new Date() });
        if (profile)
          await patchDoc(C.profiles, report.targetUserId, { status: "PAUSED", updatedAt: new Date() });
      }
      if (parsed.data.action === "RESTORE_USER") {
        await patchDoc(C.users, report.targetUserId, { status: "ACTIVE", updatedAt: new Date() });
        for (const identity of await exactDocs(C.studentIdentities, { userId: report.targetUserId }))
          await patchDoc(C.studentIdentities, identity._id, { status: "ACTIVE", updatedAt: new Date() });
      }
      if (parsed.data.action === "WARN_USER")
        await createNotification(
          report.targetUserId,
          "ADMIN_WARNING",
          "管理员提醒",
          parsed.data.moderatorNote
        );
      if (parsed.data.action && parsed.data.action !== "WARN_USER")
        await createNotification(
          report.targetUserId,
          "REPORT_HANDLED",
          "举报处置结果已更新",
          parsed.data.moderatorNote
        );
      const resolved = ["RESOLVED", "REJECTED"].includes(parsed.data.status);
      const next = {
        status: parsed.data.status,
        moderatorNote: parsed.data.moderatorNote,
        moderationAction: parsed.data.action || "NOTE",
        resolvedById: resolved ? actor.id : null,
        resolvedAt: resolved ? new Date() : null,
        updatedAt: new Date()
      };
      await patchDoc(C.reports, reportId, next);
      await writeAudit(
        actor.id,
        "REPORT_MODERATE",
        "REPORT",
        reportId,
        parsed.data.moderatorNote,
        { status: report.status },
        { status: parsed.data.status, action: parsed.data.action || "NOTE" }
      );
      return ok(await getDoc(C.reports, reportId));
    }

    if (/^\/admin\/exports\/[^/]+\/process$/.test(path) && method === "POST") {
      const exportId = path.split("/")[3]!;
      const job = await getDoc(C.exportJobs, exportId);
      if (!job) throw new ApiFailure("NOT_FOUND", "导出任务不存在");
      if (job.includeSensitive) {
        await requireAdminPermission(actor, "admin:exports:sensitive");
        if (data.confirmSensitiveExport !== true)
          throw new ApiFailure("VALIDATION_ERROR", "生成敏感导出前必须再次确认用途和数据范围");
      }
      return ok(await processCloudExportJob(actor, job));
    }

    if (/^\/admin\/exports\/[^/]+\/download$/.test(path) && method === "GET") {
      const exportId = path.split("/")[3]!;
      const job = await getDoc(C.exportJobs, exportId);
      if (!job) throw new ApiFailure("NOT_FOUND", "导出任务不存在");
      if (job.requestedById !== actor.id)
        throw new ApiFailure("FORBIDDEN", "只能下载由当前管理员创建的导出任务");
      if (job.includeSensitive) await requireAdminPermission(actor, "admin:exports:sensitive");
      if (job.status !== "READY" || !job.fileId)
        throw new ApiFailure("BAD_REQUEST", "导出文件尚未生成或已经失效");
      if (+new Date(job.expiresAt || 0) <= Date.now()) {
        await patchDoc(C.exportJobs, exportId, { status: "EXPIRED", updatedAt: new Date() });
        throw new ApiFailure("BAD_REQUEST", "导出文件已经过期，请重新创建");
      }
      const temporary = await cloud.getTempFileURL({ fileList: [job.fileId] });
      const downloadUrl = temporary.fileList?.[0]?.tempFileURL;
      if (!downloadUrl) throw new ApiFailure("SERVICE_NOT_CONFIGURED", "云存储下载地址生成失败");
      await writeAudit(
        actor.id,
        job.includeSensitive ? "SENSITIVE_EXPORT_DOWNLOAD" : "EXPORT_DOWNLOAD",
        "EXPORT_JOB",
        exportId,
        job.purpose,
        null,
        { filename: job.filename, sha256: job.sha256 }
      );
      return ok({
        downloadUrl,
        filename: job.filename,
        mimeType: job.mimeType,
        sha256: job.sha256,
        expiresAt: job.expiresAt
      });
    }

    if (path === "/admin/exports" && method === "GET")
      return ok(
        (await exactDocs(C.exportJobs, { requestedById: actor.id })).sort(
          (a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0)
        )
      );
    if (path === "/admin/exports" && method === "POST") {
      if (!String(data.purpose || "").trim()) throw new ApiFailure("VALIDATION_ERROR", "导出必须填写用途");
      if (data.includeSensitive === true) await requireAdminPermission(actor, "admin:exports:sensitive");
      const requestedDataset = String(data.dataset || data.datasets?.[0] || "SUMMARY");
      const dataset = (
        requestedDataset === "DORM_DEMAND" ? "DORM_CHOICES" : requestedDataset
      ) as ExportDataset;
      if (!(EXPORT_DATASETS as readonly string[]).includes(dataset))
        throw new ApiFailure("VALIDATION_ERROR", "导出数据表不存在");
      const format = ["CSV", "XLSX", "ZIP"].includes(data.format) ? data.format : "XLSX";
      if (data.includeSensitive === true && format === "CSV")
        throw new ApiFailure("VALIDATION_ERROR", "敏感导出必须使用 XLSX 或 CSV ZIP 格式");
      const cohort = /^\d{4}$/u.test(String(data.filters?.cohort || ""))
        ? String(data.filters.cohort)
        : CURRENT_COHORT;
      const exportId = id("export");
      const document = {
        status: "QUEUED",
        dataset,
        format,
        datasets: [dataset],
        filters: { cohort },
        includeSensitive: data.includeSensitive === true,
        purpose: String(data.purpose).slice(0, 300),
        requestedById: actor.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      await setDoc(C.exportJobs, exportId, document);
      await writeAudit(
        actor.id,
        document.includeSensitive ? "SENSITIVE_EXPORT_QUEUE" : "EXPORT_QUEUE",
        "EXPORT_JOB",
        exportId,
        document.purpose,
        null,
        { dataset, format, cohort }
      );
      return ok({ _id: exportId, id: exportId, ...document });
    }

    if ((path === "/admin/audit" || path === "/admin/audit-logs") && method === "GET")
      return ok(
        (await allDocs(C.auditLogs))
          .sort((a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0))
          .slice(0, 200)
      );
  }

  const featureFlags = await getFeatureFlags();
  if (path.startsWith("/organizations")) throw new ApiFailure("FEATURE_DISABLED", "组织功能敬请期待");
  if (path.startsWith("/work-records")) throw new ApiFailure("FEATURE_DISABLED", "工作记录功能敬请期待");
  if (path.startsWith("/files")) throw new ApiFailure("FEATURE_DISABLED", "文件功能敬请期待");
  if (
    path.startsWith("/notifications") &&
    !featureFlags.notifications &&
    actor.platformRole !== "PLATFORM_ADMIN"
  )
    throw new ApiFailure("FEATURE_DISABLED", "通知功能敬请期待");

  if (path === "/storage/health")
    return ok({
      providers: [{ provider: "CLOUD_STORAGE", ok: true, message: "微信云开发数据库与云函数在线。" }],
      largeFileThresholdMb: 20
    });
  if (path === "/notifications" && method === "GET")
    return ok(
      (await exactDocs(C.notifications, { userId: actor.id })).sort(
        (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)
      )
    );
  if (path === "/notifications/read-all" && method === "POST") {
    const rows = await exactDocs(C.notifications, { userId: actor.id });
    for (const row of rows) if (!row.readAt) await patchDoc(C.notifications, row._id, { readAt: new Date() });
    return ok({ ok: true });
  }
  if (/^\/notifications\/[^/]+\/read$/.test(path) && method === "POST") {
    const notificationId = path.split("/")[2]!;
    const notification = await getDoc(C.notifications, notificationId);
    if (!notification || notification.userId !== actor.id) throw new ApiFailure("NOT_FOUND", "通知不存在");
    await patchDoc(C.notifications, notificationId, { readAt: new Date() });
    return ok({ ok: true });
  }
  throw new ApiFailure("NOT_FOUND", `CloudBase API 尚未实现 ${method} ${path}`);
}

export async function main(event: Event) {
  try {
    await ensureDemoSeed();
    const wxContext = cloud.getWXContext ? cloud.getWXContext() : {};
    return await route(event || {}, wxContext);
  } catch (caught) {
    if (caught instanceof ApiFailure) return error(caught.code, caught.message, caught.details);
    const failure = caught as { name?: unknown; code?: unknown; message?: unknown };
    console.error("zhirenHubApi unhandled error", {
      name: String(failure?.name || "Error"),
      code: String(failure?.code || "UNKNOWN"),
      message: String(failure?.message || "Unknown error")
    });
    return error("INTERNAL_ERROR", "服务暂时不可用");
  }
}
