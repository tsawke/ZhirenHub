import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import {
  ADMIN_PERMISSION_CODES,
  APP_RELEASES,
  allocationProposalGroupPatchSchema,
  allocationProposalRequestSchema,
  adminAccountCreateSchema,
  adminDemoLoginSchema,
  adminFreshmanActivationCodeCreateSchema,
  adminFreshmanActivationCodeRevokeSchema,
  adminLoginSchema,
  adminReauthSchema,
  adminRoleBindingSchema,
  adminRoleCreateSchema,
  adminStudentPatchSchema,
  adminUserStatusSchema,
  appRuntimeConfigurationSchema,
  can,
  canDelegateAdminPermissions,
  collectUsedQuestionnaireOptionIds,
  consentSchema,
  createDefaultRuntimeConfiguration,
  defaultQuestionnaireDefinition,
  devLoginSchema,
  dormArrangementSnapshotSchema,
  dormAreaPatchSchema,
  dormClaimControlPatchSchema,
  dormClaimControlSchema,
  dormRoomRecommendationSchema,
  exportJobRequestSchema,
  featureFlagsPatchSchema,
  filePatchSchema,
  filterRoommateProfile,
  findRemovedUsedQuestionnaireOptions,
  freshmanEmailVerificationConfirmSchema,
  freshmanEmailVerificationRequestSchema,
  freshmanActivationCodeActivateSchema,
  freshmanIdCardVerificationSchema,
  freshmanManualReviewCreateSchema,
  freshmanManualReviewDecisionSchema,
  invitationCreateSchema,
  matchingConfigurationSchema,
  PRIVACY_POLICY_VERSION,
  matchingWeightsSchema,
  memberPatchSchema,
  organizationCreateSchema,
  organizationPatchSchema,
  paginationSchema,
  profilePatchSchema,
  questionnaireDefinitionSchema,
  reportCreateSchema,
  reportPatchSchema,
  roommateProfilePutSchema,
  USER_SERVICE_AGREEMENT_VERSION,
  normalizeContactSettings,
  normalizeContactSettingsForStorage,
  normalizeRuntimeConfiguration,
  normalizeRoommateAnswers,
  workRecordSchema,
  type AuthenticatedActor,
  type AppRuntimeConfiguration,
  type AdminAccountProvisionResult,
  type AdminIdentityType,
  type AdminPermissionCode,
  type ContactSettings,
  type DormArrangementSnapshot,
  type DormClaimAvailability,
  type DormClaimControl,
  type DormRoomRecommendation,
  type FreshmanVerificationMethod,
  type FreshmanVerificationSummary,
  type FeatureFlags,
  type MatchingConfiguration,
  type MatchingWeights,
  type PublicRoommateProfile,
  type QuestionnaireDefinition,
  type RelationshipState,
  type RoommateAnswers,
  type VisibilityMap
} from "@zhiren-hub/contracts";
import {
  buildDormGroupQuotaAvailability,
  createAllocationProposal,
  createDefaultDormClaimControl,
  defaultMatchingConfiguration,
  defaultMatchingWeights,
  matchGroup,
  matchProfiles,
  normalizeWeights,
  rankProfiles,
  recommendDormRoomsForGroups,
  resolveDormGroupLimit,
  summarizeDormAreaPreferences,
  validateDormClaimMembers,
  validateDormGroupMembers,
  type MatchingProfile
} from "@zhiren-hub/matching";
import { demoPersonas } from "./auth/personas";
import {
  buildActor,
  CampusIdentityProviderStub,
  MockAuthProvider,
  WeChatAuthProviderStub
} from "./auth/providers";
import { env, isDevAuthAllowed } from "./env";
import { badRequest, forbidden, HttpError, notFound, sendError, unauthorized } from "./errors";
import { json, parseJson } from "./json";
import { audit } from "./services/audit";
import {
  adminSessionHasRecentReauthentication,
  adminIdentityProvider,
  adminTotpUri,
  authenticateAdmin,
  createAdminSession,
  encryptAdminSecret,
  generateTotpSecret,
  hashAdminIdentifier,
  hashAdminPassword,
  maskAdminIdentifier,
  rootAdminAccountId,
  reauthenticateAdminSession,
  resolveAdminSession,
  revokeAdminSession,
  type AdminSessionContext
} from "./services/adminAuth";
import { buildAdminExport } from "./services/adminExports";
import { DownloadTokenService } from "./services/downloadTokens";
import { InAppNotificationProvider } from "./services/notifications";
import { CloudStorageProviderStub, LocalStorageProvider, NasGatewayProviderStub } from "./services/storage";
import {
  createOtpMailProvider,
  generateFreshmanActivationCode,
  generateOtp,
  hashCampusEmail,
  hashFreshmanActivationCode,
  hashIdCard,
  hashPhone,
  hashOtp,
  maskCampusEmail,
  normalizeStudentName,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_MS,
  OTP_TTL_MS,
  verifyOtp
} from "./services/freshmanVerification";

type BuildAppOptions = {
  prisma?: PrismaClient;
};

type AnyObject = Record<string, any>;

const sensitiveAuditActions = new Set(["ROOMMATE_DETAIL_VIEW", "FILE_DOWNLOAD_TOKEN", "REPORT_PATCH"]);

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const prisma = options.prisma ?? new PrismaClient();
  const app = Fastify({
    logger: {
      redact: [
        "req.headers.authorization",
        "req.body",
        "body",
        "*.token",
        "*.code",
        "*.phone",
        "*.idCardNumber",
        "*.idCardHash",
        "*.realName",
        "*.contactSettings",
        "*.campusEmailHash"
      ]
    }
  });
  const authProvider = new MockAuthProvider(prisma);
  const _wechatAuthProvider = new WeChatAuthProviderStub();
  const _campusIdentityProvider = new CampusIdentityProviderStub();
  const notifications = new InAppNotificationProvider(prisma);
  const localStorage = new LocalStorageProvider(env.localStorageDir);
  const nasStorage = new NasGatewayProviderStub();
  const cloudStorage = new CloudStorageProviderStub();
  const downloadTokens = new DownloadTokenService();
  const idCardRosterConfigured =
    env.nodeEnv !== "production" ||
    (env.freshmanIdCardHashPepper.length >= 24 &&
      !env.freshmanIdCardHashPepper.startsWith("zhirenhub-local-"));
  const emailOtpSecretsConfigured =
    env.nodeEnv !== "production" ||
    (env.campusEmailHashPepper.length >= 24 &&
      env.otpHashSecret.length >= 24 &&
      env.campusEmailHashPepper !== env.otpHashSecret &&
      !env.campusEmailHashPepper.startsWith("zhirenhub-local-") &&
      !env.otpHashSecret.startsWith("zhirenhub-local-"));
  const otpMail = emailOtpSecretsConfigured
    ? createOtpMailProvider({
        production: env.nodeEnv === "production",
        secretId: env.tencentSecretId,
        secretKey: env.tencentSecretKey,
        region: env.tencentSesRegion,
        from: env.tencentSesFrom,
        templateId: env.tencentSesTemplateId,
        subject: env.tencentSesSubject
      })
    : null;

  await app.register(cors, { origin: true, credentials: true });
  await app.register(rateLimit, {
    max: env.nodeEnv === "production" ? 180 : 2_000,
    timeWindow: "1 minute"
  });
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) return sendError(reply, error);
    if (Number((error as { statusCode?: number }).statusCode) === 429) {
      return reply.status(429).send({
        error: {
          code: "RATE_LIMITED",
          message: "请求过于频繁，请稍后重试",
          details: {}
        }
      });
    }
    if (error instanceof Error && error.message === "AUTH_NOT_CONFIGURED") {
      return reply.status(503).send({
        error: {
          code: "AUTH_NOT_CONFIGURED",
          message: "该认证方式不可用",
          details: {}
        }
      });
    }
    app.log.error(error);
    return reply.status(500).send({
      error: { code: "INTERNAL_ERROR", message: "服务暂时不可用", details: {} }
    });
  });

  function ok<T>(reply: FastifyReply, data: T, meta?: Record<string, unknown>) {
    return reply.send({ data, ...(meta ? { meta } : {}) });
  }

  function parseWith<T>(
    schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: any } },
    value: unknown
  ): T {
    const result = schema.safeParse(value);
    if (!result.success) {
      throw badRequest("输入校验失败", { issues: result.error.issues });
    }
    return result.data;
  }

  function tokenFromRequest(request: FastifyRequest): string | undefined {
    const authHeader = request.headers.authorization;
    return typeof authHeader === "string" && authHeader.startsWith("Bearer ")
      ? authHeader.slice("Bearer ".length)
      : undefined;
  }

  async function adminSessionFromRequest(request: FastifyRequest): Promise<AdminSessionContext | null> {
    return resolveAdminSession(prisma, tokenFromRequest(request));
  }

  async function actorFromRequest(request: FastifyRequest): Promise<AuthenticatedActor | null> {
    const tokenFromHeader = tokenFromRequest(request);
    const demoUserId =
      isDevAuthAllowed() && typeof request.headers["x-demo-user-id"] === "string"
        ? request.headers["x-demo-user-id"]
        : undefined;
    if (demoUserId) return buildActor(prisma, demoUserId);
    const actor = await authProvider.resolveToken(tokenFromHeader);
    if (actor) return actor;
    const adminSession = await resolveAdminSession(prisma, tokenFromHeader);
    return adminSession ? buildActor(prisma, adminSession.userId) : null;
  }

  async function requireActor(request: FastifyRequest): Promise<AuthenticatedActor> {
    const actor = await actorFromRequest(request);
    if (!actor) throw unauthorized();
    return actor;
  }

  async function requirePermission(
    actor: AuthenticatedActor,
    permission: Parameters<typeof can>[1],
    context: Parameters<typeof can>[2] = {}
  ) {
    if (!can(actor, permission, context)) throw forbidden();
  }

  async function requireAdminPermission(
    request: FastifyRequest,
    permission: AdminPermissionCode
  ): Promise<{ actor: AuthenticatedActor; session: AdminSessionContext | null }> {
    const session = await adminSessionFromRequest(request);
    if (session) {
      if (!session.permissions.includes(permission)) throw forbidden();
      return { actor: await buildActor(prisma, session.userId), session };
    }
    const actor = await actorFromRequest(request);
    if (actor?.platformRole !== "PLATFORM_ADMIN") throw forbidden();
    return { actor, session: null };
  }

  function requireRecentAdminReauthentication(session: AdminSessionContext | null): void {
    if (!session && isDevAuthAllowed()) return;
    if (!session || !adminSessionHasRecentReauthentication(session)) {
      throw new HttpError(403, "REAUTH_REQUIRED", "敏感操作需要重新验证管理员密码和动态验证码");
    }
  }

  async function requireRootAdmin(
    request: FastifyRequest
  ): Promise<{ actor: AuthenticatedActor; session: AdminSessionContext }> {
    const context = await requireAdminPermission(request, "admin:roles:write");
    const session = context.session;
    if (!session?.isRoot) throw forbidden("只有受保护的最高管理员可以添加管理员账号");
    requireRecentAdminReauthentication(session);
    return { actor: context.actor, session };
  }

  async function getMatchingWeights(): Promise<MatchingWeights> {
    return (await getMatchingConfiguration()).dimensionWeights;
  }

  async function getMatchingConfiguration(
    cohort = env.currentFreshmanCohort
  ): Promise<MatchingConfiguration> {
    const record = await prisma.matchingConfigVersion.findFirst({
      where: { cohort, status: "PUBLISHED" },
      orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }]
    });
    if (record) {
      const parsed = matchingConfigurationSchema.safeParse(parseJson(record.configurationJson, {}));
      if (parsed.success) return parsed.data as MatchingConfiguration;
    }
    const legacy = await prisma.systemSetting.findUnique({ where: { key: "matching.weights" } });
    return {
      ...defaultMatchingConfiguration,
      cohort,
      dimensionWeights: parseJson(legacy?.valueJson, defaultMatchingWeights)
    };
  }

  async function getDormArrangementSnapshot(
    cohort = env.currentFreshmanCohort
  ): Promise<DormArrangementSnapshot | null> {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: `dorm.arrangement.${cohort}` }
    });
    const parsed = dormArrangementSnapshotSchema.safeParse(parseJson(setting?.valueJson, null));
    return parsed.success ? parsed.data : null;
  }

  function dormClaimControlKey(cohort = env.currentFreshmanCohort) {
    return `dorm.claim.control.${cohort}`;
  }

  async function getDormClaimControl(cohort = env.currentFreshmanCohort): Promise<DormClaimControl> {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: dormClaimControlKey(cohort) }
    });
    const parsed = dormClaimControlSchema.safeParse(parseJson(setting?.valueJson, null));
    return parsed.success ? parsed.data : createDefaultDormClaimControl(cohort);
  }

  async function getDormClaimAvailability(
    cohort = env.currentFreshmanCohort
  ): Promise<DormClaimAvailability> {
    const [areas, control, lockedGroups] = await Promise.all([
      prisma.dormArea.findMany({ where: { cohort } }),
      getDormClaimControl(cohort),
      prisma.roommateGroup.findMany({
        where: { status: "LOCKED", deletedAt: null },
        include: { members: { select: { id: true } } }
      })
    ]);
    return buildDormGroupQuotaAvailability(
      areas.map((area) => ({
        areaId: area.code,
        groupLimit: area.capacity,
        status: area.status
      })),
      lockedGroups.map((group) => group.members.length),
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

  function dormClaimMembersFromRecords(users: AnyObject[], profiles: AnyObject[]) {
    const profileByUserId = new Map(profiles.map((profile) => [profile.userId, profile]));
    return users.map((user) => {
      const answers = normalizeRoommateAnswers(parseJson(profileByUserId.get(user.id)?.answersJson, {}));
      return {
        gender: user.studentProfile?.gender ?? answers.gender ?? null,
        acceptableAreas: answers.acceptableAreas ?? []
      };
    });
  }

  function storedDormRecommendation(value: string | null | undefined): DormRoomRecommendation | null {
    const parsed = dormRoomRecommendationSchema.safeParse(parseJson(value, null));
    return parsed.success ? parsed.data : null;
  }

  async function getFeatureFlags(): Promise<FeatureFlags> {
    const record = await prisma.systemSetting.findUnique({ where: { key: "feature.flags" } });
    return parseJson(record?.valueJson, {
      roommateMatching: true,
      organizations: false,
      workRecords: false,
      files: false,
      notifications: false
    });
  }

  function parseRuntimeConfiguration(value: unknown): AppRuntimeConfiguration | null {
    const parsed = appRuntimeConfigurationSchema.safeParse(
      normalizeRuntimeConfiguration(
        (value && typeof value === "object" ? value : {}) as Partial<AppRuntimeConfiguration>,
        env.currentFreshmanCohort
      )
    );
    return parsed.success ? parsed.data : null;
  }

  async function getRuntimeConfigurationVersions() {
    const records = await prisma.systemSetting.findMany({
      where: { key: { startsWith: "runtime.config." } },
      orderBy: { createdAt: "desc" }
    });
    return records
      .map((record) => {
        const configuration = parseRuntimeConfiguration(parseJson(record.valueJson, null));
        return configuration ? { ...record, ...configuration } : null;
      })
      .filter(Boolean) as Array<
      AppRuntimeConfiguration & {
        id: string;
        key: string;
        createdAt: Date;
        updatedAt: Date;
      }
    >;
  }

  async function getPublishedRuntimeConfiguration(): Promise<AppRuntimeConfiguration> {
    const versions = await getRuntimeConfigurationVersions();
    const published = versions.find(
      (version) => version.status === "PUBLISHED" && version.cohort === env.currentFreshmanCohort
    );
    if (published) return published;
    const fallback = createDefaultRuntimeConfiguration(env.currentFreshmanCohort);
    if (versions.length === 0)
      await prisma.systemSetting.upsert({
        where: { key: "runtime.config.1" },
        create: {
          id: "setting-runtime-config-1",
          key: "runtime.config.1",
          valueJson: json(fallback),
          description: "小程序云端运行配置 v1"
        },
        update: {}
      });
    return fallback;
  }

  function toPublicUser(user: AnyObject) {
    return {
      id: user.id,
      displayName: user.displayName,
      role: user.role,
      status: user.status,
      demoLabel: user.demoLabel,
      avatarSeed: user.avatarSeed,
      isDemo: user.isDemo
    };
  }

  function toRoommateProfile(
    row: AnyObject,
    relationship: RelationshipState = {},
    contacts?: ContactSettings
  ): PublicRoommateProfile {
    const profile = {
      userId: row.userId,
      status: row.status,
      schemaVersion: 2 as const,
      answers: normalizeRoommateAnswers(parseJson<RoommateAnswers>(row.answersJson, {})),
      visibility: parseJson<VisibilityMap>(row.visibilityJson, {}),
      contactSettings: contacts,
      isDemo: row.user?.isDemo ?? true
    };
    return filterRoommateProfile(profile, relationship);
  }

  async function toMatchingProfile(row: AnyObject): Promise<MatchingProfile> {
    const blocks = await prisma.userBlock.findMany({ where: { ownerId: row.userId } });
    return {
      userId: row.userId,
      status: row.status,
      lockedGroupId: row.lockedGroupId,
      blockedUserIds: blocks.map((block) => block.targetId),
      answers: normalizeRoommateAnswers(parseJson<RoommateAnswers>(row.answersJson, {}))
    };
  }

  async function hasBlockBetween(a: string, b: string): Promise<boolean> {
    return Boolean(
      await prisma.userBlock.findFirst({
        where: {
          OR: [
            { ownerId: a, targetId: b },
            { ownerId: b, targetId: a }
          ]
        }
      })
    );
  }

  async function eligibleRoommateUser(userId: string): Promise<AnyObject | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        studentProfile: true,
        studentIdentity: true,
        roommateProfile: true
      }
    });
    if (
      !user ||
      user.status !== "ACTIVE" ||
      !isCurrentFreshmanProfile(user.studentProfile, user.studentIdentity)
    )
      return null;
    return user;
  }

  function isCurrentFreshmanProfile(profile: AnyObject | null, identity: AnyObject | null): boolean {
    return isFreshmanProfileForCohort(profile, identity, env.currentFreshmanCohort);
  }

  function isFreshmanProfileForCohort(
    profile: AnyObject | null,
    identity: AnyObject | null,
    cohort: string
  ): boolean {
    if (!profile || !identity) return false;
    const profileIsVerified =
      profile.verificationStatus === "VERIFIED" ||
      (profile.verificationStatus === "DEMO_VERIFIED" && env.nodeEnv !== "production");
    const verificationMethod = identity.verificationMethod ?? profile.verificationMethod;
    const methodIsAllowed =
      ["ID_CARD", "WECHAT_PHONE", "CAMPUS_EMAIL", "ACTIVATION_CODE", "ADMIN_REVIEW", "ROSTER_PHONE"].includes(
        verificationMethod
      ) ||
      (verificationMethod === "DEMO" && env.nodeEnv !== "production");
    return Boolean(
      profileIsVerified &&
        methodIsAllowed &&
        profile.freshmanCohort === cohort &&
        identity.status === "ACTIVE" &&
        identity.cohort === cohort &&
        identity.verifiedAt
    );
  }

  async function bindFreshmanEligibility(
    userId: string,
    eligibilityInput: AnyObject,
    verificationMethod: FreshmanVerificationMethod,
    campusEmail?: string
  ): Promise<void> {
    await prisma.$transaction(async (transaction) => {
      const eligibility = await transaction.freshmanEligibility.findUnique({
        where: { id: eligibilityInput.id }
      });
      if (
        !eligibility ||
        eligibility.active === false ||
        eligibility.cohort !== env.currentFreshmanCohort ||
        (eligibility.expiresAt && eligibility.expiresAt <= new Date())
      ) {
        throw new HttpError(400, "VERIFICATION_FAILED", "新生资格记录无效或已过期");
      }
      const currentIdentity = await transaction.studentIdentity.findUnique({ where: { userId } });
      const identityConflicts: Array<{ studentNumber?: string; idCardHash?: string; phoneHash?: string }> = [
        { studentNumber: eligibility.studentNumber }
      ];
      if (eligibility.idCardHash) identityConflicts.push({ idCardHash: eligibility.idCardHash });
      if (eligibility.phoneHash) identityConflicts.push({ phoneHash: eligibility.phoneHash });
      const collision = await transaction.studentIdentity.findFirst({
        where: {
          userId: { not: userId },
          OR: identityConflicts
        }
      });
      if (
        collision ||
        (currentIdentity?.studentNumber && currentIdentity.studentNumber !== eligibility.studentNumber) ||
        (eligibility.boundUserId && eligibility.boundUserId !== userId)
      ) {
        throw new HttpError(409, "VERIFICATION_FAILED", "该新生资格已绑定其他微信，请联系管理员处理");
      }
      const claimed = await transaction.freshmanEligibility.updateMany({
        where: {
          id: eligibility.id,
          OR: [{ boundUserId: null }, { boundUserId: userId }]
        },
        data: { boundUserId: userId, boundAt: new Date() }
      });
      if (claimed.count !== 1)
        throw new HttpError(409, "VERIFICATION_FAILED", "该新生资格已被绑定，请联系管理员处理");

      const normalizedEmail = campusEmail?.trim().toLocaleLowerCase();
      const campusEmailHash = normalizedEmail
        ? hashCampusEmail(normalizedEmail, env.campusEmailHashPepper)
        : undefined;
      const campusEmailMasked = normalizedEmail ? maskCampusEmail(normalizedEmail) : undefined;
      const verifiedAt = new Date();
      await transaction.studentProfile.upsert({
        where: { userId },
        create: {
          id: `student-profile-${userId}`,
          userId,
          grade: env.currentFreshmanCohort,
          residentialCollege: "致仁书院",
          realName: eligibility.realName,
          verificationStatus: "VERIFIED",
          phoneLast4: eligibility.phoneLast4,
          campusEmailHash,
          campusEmailMasked,
          verificationMethod,
          freshmanCohort: env.currentFreshmanCohort,
          verifiedAt
        },
        update: {
          grade: env.currentFreshmanCohort,
          residentialCollege: "致仁书院",
          realName: eligibility.realName,
          verificationStatus: "VERIFIED",
          phoneLast4: eligibility.phoneLast4,
          campusEmailHash,
          campusEmailMasked,
          verificationMethod,
          freshmanCohort: env.currentFreshmanCohort,
          verifiedAt
        }
      });
      await transaction.studentIdentity.upsert({
        where: { userId },
        create: {
          id: `student-identity-${userId}`,
          userId,
          studentNumber: eligibility.studentNumber,
          realName: eligibility.realName,
          campusEmailHash,
          campusEmailMasked,
          idCardHash: eligibility.idCardHash,
          idCardLast4: eligibility.idCardLast4,
          phoneHash: eligibility.phoneHash,
          phoneLast4: eligibility.phoneLast4,
          cohort: env.currentFreshmanCohort,
          verificationMethod,
          status: "ACTIVE",
          verifiedAt
        },
        update: {
          studentNumber: eligibility.studentNumber,
          realName: eligibility.realName,
          campusEmailHash,
          campusEmailMasked,
          idCardHash: eligibility.idCardHash,
          idCardLast4: eligibility.idCardLast4,
          phoneHash: eligibility.phoneHash,
          phoneLast4: eligibility.phoneLast4,
          cohort: env.currentFreshmanCohort,
          verificationMethod,
          status: "ACTIVE",
          verifiedAt
        }
      });
      await transaction.user.update({
        where: { id: userId },
        data: { displayName: eligibility.realName }
      });
    });
  }

  async function freshmanSummary(userId: string): Promise<FreshmanVerificationSummary> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { studentProfile: true, studentIdentity: true }
    });
    const profile = user?.studentProfile ?? null;
    const eligible = user?.status === "ACTIVE" && isCurrentFreshmanProfile(profile, user.studentIdentity);
    const latestReview = await prisma.freshmanVerificationReview.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" }
    });
    const runtime = await getPublishedRuntimeConfiguration();
    const status = eligible
      ? ((profile?.verificationStatus ?? "VERIFIED") as FreshmanVerificationSummary["status"])
      : latestReview?.status === "PENDING" || latestReview?.status === "REVIEWING"
        ? "PENDING"
        : ((profile?.verificationStatus ?? "UNVERIFIED") as FreshmanVerificationSummary["status"]);
    const rawVerificationMethod =
      user?.studentIdentity?.verificationMethod ?? profile?.verificationMethod ?? undefined;
    const verificationMethod: FreshmanVerificationSummary["verificationMethod"] =
      rawVerificationMethod === "ID_CARD" ||
      rawVerificationMethod === "WECHAT_PHONE" ||
      rawVerificationMethod === "CAMPUS_EMAIL" ||
      rawVerificationMethod === "ACTIVATION_CODE" ||
      rawVerificationMethod === "ADMIN_REVIEW" ||
      rawVerificationMethod === "ROSTER_PHONE" ||
      rawVerificationMethod === "LEGACY_EMAIL" ||
      rawVerificationMethod === "DEMO"
        ? rawVerificationMethod
        : undefined;
    return {
      status,
      eligible,
      currentCohort: env.currentFreshmanCohort,
      verifiedCohort: profile?.freshmanCohort ?? undefined,
      realName: user?.studentIdentity?.realName ?? profile?.realName ?? undefined,
      maskedIdCard: user?.studentIdentity?.idCardLast4
        ? `**************${user.studentIdentity.idCardLast4}`
        : undefined,
      maskedPhone: profile?.phoneLast4 ? `*******${profile.phoneLast4}` : undefined,
      maskedEmail: profile?.campusEmailMasked ?? undefined,
      verificationMethod,
      availableMethods: {
        idCard: runtime.verification.idCardEnabled && idCardRosterConfigured,
        campusEmail: runtime.verification.campusEmailEnabled && Boolean(otpMail),
        activationCode: runtime.verification.activationCodeEnabled && env.otpHashSecret.length >= 24,
        manualReview: runtime.verification.manualReviewEnabled
      },
      review: latestReview
        ? {
            id: latestReview.id,
            status: latestReview.status as NonNullable<FreshmanVerificationSummary["review"]>["status"],
            studentNumber: latestReview.studentNumber,
            realName: latestReview.realName,
            reason: latestReview.reason,
            reviewNote: latestReview.reviewNote ?? undefined,
            submittedAt: latestReview.createdAt.toISOString(),
            reviewedAt: latestReview.reviewedAt?.toISOString()
          }
        : undefined,
      verifiedAt: profile?.verifiedAt?.toISOString(),
      message:
        profile?.verificationStatus === "VERIFIED" && !eligible
          ? "认证身份记录不完整或已停用，请联系管理员"
          : undefined
    };
  }

  async function requireCurrentFreshman(actor: AuthenticatedActor): Promise<AnyObject> {
    const user = await prisma.user.findUnique({
      where: { id: actor.id },
      include: { studentProfile: true, studentIdentity: true }
    });
    const profile = user?.studentProfile ?? null;
    if (!user || user.status !== "ACTIVE" || !isCurrentFreshmanProfile(profile, user.studentIdentity)) {
      throw new HttpError(403, "VERIFICATION_REQUIRED", "请先完成当届本科新生认证");
    }
    return profile!;
  }

  async function requireMatchingConsent(userId: string): Promise<void> {
    const consent = await prisma.consentRecord.findFirst({
      where: { userId, policyKey: "roommate_matching", acceptedAt: { not: null }, revokedAt: null },
      orderBy: { createdAt: "desc" }
    });
    if (!consent) throw forbidden("请先阅读并同意舍友匹配规则");
  }

  async function requireIdentityPolicyConsents(userId: string): Promise<void> {
    const records = await prisma.consentRecord.findMany({
      where: {
        userId,
        policyKey: { in: ["user_service_agreement", "privacy_policy"] },
        acceptedAt: { not: null },
        revokedAt: null
      }
    });
    const hasCurrentServiceConsent = records.some(
      (record) =>
        record.policyKey === "user_service_agreement" &&
        record.policyVersion === USER_SERVICE_AGREEMENT_VERSION
    );
    const hasCurrentPrivacyConsent = records.some(
      (record) => record.policyKey === "privacy_policy" && record.policyVersion === PRIVACY_POLICY_VERSION
    );
    if (!hasCurrentServiceConsent || !hasCurrentPrivacyConsent)
      throw forbidden("请先阅读并同意用户服务协议和隐私保护指引");
  }

  function canReadFile(actor: AuthenticatedActor, file: AnyObject): boolean {
    if (actor.platformRole === "PLATFORM_ADMIN") return true;
    if (file.uploaderId === actor.id || file.visibility === "PRIVATE") return file.uploaderId === actor.id;
    if (file.visibility === "PLATFORM_ADMIN") return false;
    if (!file.organizationId) return true;
    const membership = actor.memberships.find((item) => item.organizationId === file.organizationId);
    if (!membership) return false;
    if (file.visibility === "ORGANIZATION_ADMIN") {
      return ["ORG_OWNER", "ORG_ADMIN"].includes(membership.role);
    }
    return true;
  }

  async function writeAuditIfSensitive(
    actor: AuthenticatedActor | null,
    action: string,
    targetType: string,
    targetId: string,
    metadata?: Record<string, unknown>
  ) {
    if (sensitiveAuditActions.has(action)) {
      await audit(prisma, { actorId: actor?.id, action, targetType, targetId, metadata });
    }
  }

  app.addHook("preHandler", async (request) => {
    const path = request.url.split("?")[0] ?? "";
    if (path.startsWith("/api/v1/admin/")) return;
    const featureByPrefix: Array<[string, keyof FeatureFlags, string]> = [
      ["/api/v1/roommate", "roommateMatching", "舍友匹配功能暂未开放"],
      ["/api/v1/organizations", "organizations", "组织功能敬请期待"],
      ["/api/v1/work-records", "workRecords", "工作记录功能敬请期待"],
      ["/api/v1/files", "files", "文件功能敬请期待"],
      ["/api/v1/notifications", "notifications", "通知功能敬请期待"]
    ];
    const matched = featureByPrefix.find(([prefix]) => path.startsWith(prefix));
    if (!matched) return;
    const flags = await getFeatureFlags();
    if (!flags[matched[1]]) throw new HttpError(503, "FEATURE_DISABLED", matched[2]);
  });

  app.addHook("preHandler", async (request) => {
    const path = request.url.split("?")[0] ?? "";
    const method = request.method.toUpperCase();
    const verificationKey = new Map<string, keyof AppRuntimeConfiguration["verification"]>([
      ["/api/v1/me/freshman-verification/id-card", "idCardEnabled"],
      ["/api/v1/me/freshman-verification/email/request-code", "campusEmailEnabled"],
      ["/api/v1/me/freshman-verification/email/confirm", "campusEmailEnabled"],
      ["/api/v1/me/freshman-verification/activation-code", "activationCodeEnabled"],
      ["/api/v1/me/freshman-verification/manual-review", "manualReviewEnabled"]
    ]).get(path);
    if (method === "POST" && verificationKey) {
      const runtime = await getPublishedRuntimeConfiguration();
      if (runtime.maintenance.enabled)
        throw new HttpError(503, "FEATURE_DISABLED", runtime.maintenance.message);
      if (!runtime.verification[verificationKey])
        throw new HttpError(503, "FEATURE_DISABLED", "该新生认证方式暂未开放");
      return;
    }
    if (!path.startsWith("/api/v1/roommate/")) return;
    const runtime = await getPublishedRuntimeConfiguration();
    let enabled: boolean | null = null;
    let disabledMessage = "该匹配操作暂未开放";
    if (path === "/api/v1/roommate/profile" && method === "PUT") {
      enabled = runtime.matching.profileEditingEnabled;
      disabledMessage = "匹配档案编辑暂未开放";
      if ((request.body as AnyObject | undefined)?.status === "PUBLISHED")
        enabled = enabled && runtime.matching.profilePublishingEnabled;
    } else if (path === "/api/v1/roommate/profile/publish" && method === "POST") {
      enabled = runtime.matching.profilePublishingEnabled;
      disabledMessage = "匹配档案发布暂未开放";
    } else if (
      method === "GET" &&
      (path === "/api/v1/roommate/lobby" || path.startsWith("/api/v1/roommate/recommendations"))
    ) {
      enabled = runtime.matching.lobbyEnabled;
      disabledMessage = "匹配大厅暂未开放";
    } else if (path === "/api/v1/roommate/students/search" && method === "GET") {
      enabled = runtime.matching.searchEnabled;
      disabledMessage = "定向搜索暂未开放";
    } else if (
      (path === "/api/v1/roommate/favorites" && method === "GET") ||
      (/^\/api\/v1\/roommate\/favorites\/[^/]+$/u.test(path) && method === "POST")
    ) {
      enabled = runtime.matching.favoritesEnabled;
      disabledMessage = "收藏功能暂未开放";
    } else if (
      (path === "/api/v1/roommate/invitations" && method === "POST") ||
      (/^\/api\/v1\/roommate\/invitations\/[^/]+\/accept$/u.test(path) && method === "POST")
    ) {
      enabled = runtime.matching.invitationsEnabled;
      disabledMessage = "舍友邀请暂未开放";
    } else if (
      (path === "/api/v1/roommate/groups" && method === "POST") ||
      (/^\/api\/v1\/roommate\/groups\/[^/]+\/(members|lock)$/u.test(path) && method === "POST")
    ) {
      enabled = runtime.matching.groupsEnabled;
      disabledMessage = "组队功能暂未开放";
    }
    if (enabled === null) return;
    if (runtime.maintenance.enabled)
      throw new HttpError(503, "FEATURE_DISABLED", runtime.maintenance.message);
    if (!enabled) throw new HttpError(503, "FEATURE_DISABLED", disabledMessage);
    if (runtime.matching.deadline) {
      const deadline = Date.parse(runtime.matching.deadline);
      if (Number.isFinite(deadline) && deadline <= Date.now())
        throw new HttpError(
          503,
          "FEATURE_DISABLED",
          runtime.matching.deadlineMessage || "本轮舍友匹配已截止"
        );
    }
  });

  app.get("/health", async (_request, reply) => ok(reply, { ok: true, service: "ZhirenHub API" }));
  app.get("/api/v1/app/releases", async (_request, reply) => ok(reply, APP_RELEASES));
  app.get("/api/v1/app/runtime-config", async (_request, reply) =>
    ok(reply, await getPublishedRuntimeConfiguration())
  );
  app.get("/api/v1/app/config", async (_request, reply) => {
    const runtime = await getPublishedRuntimeConfiguration();
    return ok(reply, {
      version: APP_RELEASES[0]?.version || "0.0.1",
      cohort: env.currentFreshmanCohort,
      currentCohort: env.currentFreshmanCohort,
      features: await getFeatureFlags(),
      runtime,
      verificationMethods: {
        idCard: runtime.verification.idCardEnabled && idCardRosterConfigured,
        campusEmail: runtime.verification.campusEmailEnabled && Boolean(otpMail),
        activationCode: runtime.verification.activationCodeEnabled && env.otpHashSecret.length >= 24,
        manualReview: runtime.verification.manualReviewEnabled
      }
    });
  });
  app.get("/api/v1/app/questionnaire", async (request, reply) => {
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    const record = await prisma.questionnaireConfigVersion.findFirst({
      where: { cohort, status: "PUBLISHED" },
      orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }]
    });
    return ok(
      reply,
      record
        ? parseJson(record.definitionJson, defaultQuestionnaireDefinition)
        : { ...defaultQuestionnaireDefinition, cohort }
    );
  });

  app.get("/api/v1/auth/personas", async (_request, reply) => {
    if (!isDevAuthAllowed()) {
      return reply.status(503).send({
        error: { code: "AUTH_NOT_CONFIGURED", message: "该认证方式不可用", details: {} }
      });
    }
    return ok(reply, demoPersonas, { demoOnly: true });
  });

  app.post("/api/v1/auth/dev-login", async (request, reply) => {
    const body = parseWith(devLoginSchema, request.body ?? {});
    const result = await authProvider.login(body);
    await audit(prisma, {
      actorId: result.actor.id,
      action: "DEV_LOGIN",
      targetType: "User",
      targetId: result.actor.id
    });
    return ok(reply, { token: result.token, user: result.actor, personas: demoPersonas }, { demoOnly: true });
  });

  app.post("/api/v1/auth/logout", async (request, reply) => {
    const actor = await actorFromRequest(request);
    if (actor)
      await audit(prisma, { actorId: actor.id, action: "LOGOUT", targetType: "User", targetId: actor.id });
    return ok(reply, { ok: true });
  });

  app.post("/api/v1/admin/auth/login", async (request, reply) => {
    const body = parseWith(adminLoginSchema, request.body ?? {});
    const result = await authenticateAdmin(
      prisma,
      body,
      env.adminTotpEncryptionKey,
      {
        ip: request.ip,
        userAgent: request.headers["user-agent"]
      },
      env.adminIdentityHashPepper
    );
    if (!result) throw unauthorized("管理员账号、密码或动态验证码错误");
    await audit(prisma, {
      actorId: result.context.userId,
      action: "ADMIN_LOGIN",
      targetType: "AdminAccount",
      targetId: result.context.accountId
    });
    return ok(reply, {
      token: result.token,
      user: {
        id: result.context.userId,
        displayName: result.context.displayName,
        username: result.context.username,
        platformRole: "ADMIN",
        permissions: result.context.permissions,
        isRoot: result.context.isRoot,
        expiresAt: result.context.expiresAt,
        reauthenticatedUntil: result.context.reauthenticatedAt
          ? new Date(result.context.reauthenticatedAt.getTime() + 5 * 60 * 1000)
          : null
      }
    });
  });

  app.get("/api/v1/admin/auth/me", async (request, reply) => {
    const session = await adminSessionFromRequest(request);
    if (!session) throw unauthorized("管理员会话已失效");
    return ok(reply, {
      id: session.userId,
      displayName: session.displayName,
      username: session.username,
      platformRole: "ADMIN",
      permissions: session.permissions,
      isRoot: session.isRoot,
      expiresAt: session.expiresAt,
      reauthenticatedUntil: session.reauthenticatedAt
        ? new Date(session.reauthenticatedAt.getTime() + 5 * 60 * 1000)
        : null
    });
  });

  app.get("/api/v1/admin/auth/demo-accounts", async (_request, reply) => {
    if (!isDevAuthAllowed()) throw notFound();
    const [accounts, rootAccountId] = await Promise.all([
      prisma.adminAccount.findMany({
        where: { status: "ACTIVE", user: { isDemo: true } },
        include: { user: true, roleBindings: { include: { role: true } } },
        orderBy: { username: "asc" }
      }),
      rootAdminAccountId(prisma)
    ]);
    return ok(
      reply,
      accounts.map((account) => ({
        username: account.username,
        displayName: account.user.displayName,
        roles: account.roleBindings.map((binding) => binding.role.name),
        isRoot: account.id === rootAccountId
      })),
      { demoOnly: true }
    );
  });

  app.post("/api/v1/admin/auth/demo-login", async (request, reply) => {
    if (!isDevAuthAllowed()) throw notFound();
    const body = parseWith(adminDemoLoginSchema, request.body ?? {});
    const account = await prisma.adminAccount.findUnique({
      where: { username: body.username },
      include: { user: true, roleBindings: { include: { role: true } } }
    });
    if (
      !account ||
      !account.user.isDemo ||
      account.status !== "ACTIVE" ||
      account.passwordHash !== "DEV_AUTH_BYPASS_ONLY"
    ) {
      throw unauthorized("演示管理员账号不存在");
    }
    const result = await createAdminSession(prisma, account, {
      ip: request.ip,
      userAgent: request.headers["user-agent"]
    });
    await audit(prisma, {
      actorId: result.context.userId,
      action: "ADMIN_DEMO_LOGIN",
      targetType: "AdminAccount",
      targetId: result.context.accountId
    });
    return ok(
      reply,
      {
        token: result.token,
        user: {
          id: result.context.userId,
          displayName: result.context.displayName,
          username: result.context.username,
          platformRole: "ADMIN",
          permissions: result.context.permissions,
          isRoot: result.context.isRoot,
          expiresAt: result.context.expiresAt,
          reauthenticatedUntil: result.context.reauthenticatedAt
            ? new Date(result.context.reauthenticatedAt.getTime() + 5 * 60 * 1000)
            : null
        }
      },
      { demoOnly: true }
    );
  });

  app.post("/api/v1/admin/auth/reauth", async (request, reply) => {
    const session = await adminSessionFromRequest(request);
    if (!session) throw unauthorized("管理员会话已失效");
    const body = parseWith(adminReauthSchema, request.body ?? {});
    const reauthenticatedUntil = await reauthenticateAdminSession(
      prisma,
      session.sessionId,
      body,
      env.adminTotpEncryptionKey
    );
    if (!reauthenticatedUntil) throw unauthorized("管理员密码或动态验证码错误");
    await audit(prisma, {
      actorId: session.userId,
      action: "ADMIN_REAUTHENTICATE",
      targetType: "AdminSession",
      targetId: session.sessionId
    });
    return ok(reply, { reauthenticatedUntil });
  });

  app.post("/api/v1/admin/auth/logout", async (request, reply) => {
    const session = await adminSessionFromRequest(request);
    if (session) {
      await revokeAdminSession(prisma, session.sessionId);
      await audit(prisma, {
        actorId: session.userId,
        action: "ADMIN_LOGOUT",
        targetType: "AdminSession",
        targetId: session.sessionId
      });
    }
    return ok(reply, { ok: true });
  });

  app.get("/api/v1/admin/access", async (request, reply) => {
    const session = await adminSessionFromRequest(request);
    if (session) {
      return ok(reply, {
        isAdmin: true,
        isRoot: session.isRoot,
        bootstrapAvailable: false,
        accountId: session.accountId,
        displayName: session.displayName,
        roles: [],
        permissions: session.permissions
      });
    }
    const actor = await requireActor(request);
    const isAdmin = isDevAuthAllowed() && actor.platformRole === "PLATFORM_ADMIN";
    return ok(reply, {
      isAdmin,
      isRoot: isAdmin,
      bootstrapAvailable: false,
      ...(isAdmin ? { accountId: "development-platform-admin", displayName: actor.displayName } : {}),
      roles: isAdmin
        ? [
            {
              id: "development-platform-admin",
              name: "超级管理员",
              systemRole: "SUPER_ADMIN",
              permissions: [...ADMIN_PERMISSION_CODES],
              immutable: true
            }
          ]
        : [],
      permissions: isAdmin ? [...ADMIN_PERMISSION_CODES] : []
    });
  });

  app.get("/api/v1/me", async (request, reply) => {
    const actor = await requireActor(request);
    const user = await prisma.user.findUnique({
      where: { id: actor.id },
      include: {
        studentProfile: true,
        studentIdentity: true,
        memberships: { include: { organization: true, department: true } }
      }
    });
    if (!user) throw notFound();
    return ok(reply, {
      user: toPublicUser(user),
      actor,
      studentProfile: user.studentProfile
        ? {
            grade: user.studentProfile.grade,
            college: user.studentProfile.college,
            residentialCollege: user.studentProfile.residentialCollege,
            major: user.studentProfile.major,
            intendedMajor: user.studentProfile.intendedMajor,
            intro: user.studentProfile.intro,
            realName: user.studentIdentity?.realName ?? user.studentProfile.realName,
            verificationStatus: user.studentProfile.verificationStatus,
            freshmanCohort: user.studentProfile.freshmanCohort,
            maskedPhone:
              user.studentIdentity?.phoneLast4 || user.studentProfile.phoneLast4
                ? `*******${user.studentIdentity?.phoneLast4 ?? user.studentProfile.phoneLast4}`
                : undefined,
            verificationMethod:
              user.studentIdentity?.verificationMethod ?? user.studentProfile.verificationMethod,
            campusEmailMasked: user.studentProfile.campusEmailMasked,
            verifiedAt: user.studentProfile.verifiedAt,
            contactSettings: normalizeContactSettings(parseJson(user.studentProfile.contactSettingsJson, {}))
          }
        : null,
      memberships: user.memberships.map((membership) => ({
        id: membership.id,
        organizationId: membership.organizationId,
        organizationName: membership.organization.name,
        departmentId: membership.departmentId,
        departmentName: membership.department?.name,
        role: membership.role,
        status: membership.status
      }))
    });
  });

  app.patch("/api/v1/me/profile", async (request, reply) => {
    const actor = await requireActor(request);
    await requirePermission(actor, "profile:update:self", { ownerId: actor.id });
    const body = parseWith(profilePatchSchema, request.body ?? {});
    const roommateProfile = await prisma.roommateProfile.findUnique({
      where: { userId: actor.id }
    });
    const existing = await prisma.studentProfile.findUnique({ where: { userId: actor.id } });
    if (existing) {
      await prisma.studentProfile.update({
        where: { userId: actor.id },
        data: {
          intro: body.intro ?? existing.intro,
          intendedMajor: body.intendedMajor ?? existing.intendedMajor,
          contactSettingsJson: body.contactSettings
            ? json(body.contactSettings)
            : existing.contactSettingsJson
        }
      });
    }
    if (roommateProfile) {
      const realName = existing?.realName || actor.displayName;
      const answers = normalizeRoommateAnswers({
        ...parseJson<Record<string, unknown>>(roommateProfile.answersJson, {}),
        nickname: realName,
        residentialCollege: "致仁书院",
        ...(body.intro !== undefined ? { intro: body.intro } : {}),
        ...(body.intendedMajor !== undefined ? { intendedMajor: body.intendedMajor } : {})
      });
      await prisma.roommateProfile.update({
        where: { userId: actor.id },
        data: {
          nickname: realName,
          answersJson: json(answers)
        }
      });
    }
    await audit(prisma, {
      actorId: actor.id,
      action: "PROFILE_UPDATE",
      targetType: "User",
      targetId: actor.id
    });
    return ok(reply, { ok: true });
  });

  app.get("/api/v1/me/consents", async (request, reply) => {
    const actor = await requireActor(request);
    const consents = await prisma.consentRecord.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: "desc" }
    });
    return ok(reply, consents);
  });

  app.post("/api/v1/me/consents", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(consentSchema, request.body ?? {});
    const record = await prisma.consentRecord.create({
      data: {
        id: `consent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        userId: actor.id,
        policyKey: body.policyKey,
        policyVersion: body.policyVersion,
        acceptedAt: body.accepted ? new Date() : null,
        revokedAt: body.accepted ? null : new Date()
      }
    });
    return ok(reply, record);
  });

  app.get("/api/v1/me/freshman-verification", async (request, reply) => {
    const actor = await requireActor(request);
    return ok(reply, await freshmanSummary(actor.id));
  });

  app.post("/api/v1/me/freshman-verification/id-card", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(freshmanIdCardVerificationSchema, request.body ?? {});
    await requireIdentityPolicyConsents(actor.id);
    if (!idCardRosterConfigured) throw new HttpError(503, "SERVICE_NOT_CONFIGURED", "身份证认证服务尚未配置");
    const eligibility = await prisma.freshmanEligibility.findFirst({
      where: {
        idCardHash: hashIdCard(body.idCardNumber, env.freshmanIdCardHashPepper),
        nameNormalized: normalizeStudentName(body.realName),
        cohort: env.currentFreshmanCohort,
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
      }
    });
    if (!eligibility) throw new HttpError(400, "VERIFICATION_FAILED", "姓名或身份证号与当届新生名单不匹配");
    await bindFreshmanEligibility(actor.id, eligibility, "ID_CARD");
    await audit(prisma, {
      actorId: actor.id,
      action: "FRESHMAN_ID_CARD_VERIFIED",
      targetType: "StudentIdentity",
      targetId: actor.id,
      metadata: { studentNumber: eligibility.studentNumber }
    });
    return ok(reply, await freshmanSummary(actor.id));
  });

  app.post("/api/v1/me/freshman-verification/email/request-code", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(freshmanEmailVerificationRequestSchema, request.body ?? {});
    await requireIdentityPolicyConsents(actor.id);
    if (!otpMail) throw new HttpError(503, "SERVICE_NOT_CONFIGURED", "校园邮箱认证暂不可用");
    const campusEmail = `${body.studentNumber}@mail.sustech.edu.cn`;
    const emailHash = hashCampusEmail(campusEmail, env.campusEmailHashPepper);
    const realNameNormalized = normalizeStudentName(body.realName);
    const now = new Date();
    const recent = await prisma.emailVerificationChallenge.findFirst({
      where: {
        purpose: "FRESHMAN_EMAIL",
        createdAt: { gte: new Date(now.getTime() - OTP_RESEND_MS) },
        OR: [{ userId: actor.id }, { emailHash }]
      },
      orderBy: { createdAt: "desc" }
    });
    if (recent)
      throw new HttpError(429, "RATE_LIMITED", "验证码发送过于频繁，请稍后再试", {
        retryAfterSeconds: 60
      });
    const requestCount = await prisma.emailVerificationChallenge.count({
      where: {
        purpose: "FRESHMAN_EMAIL",
        createdAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) },
        OR: [{ userId: actor.id }, { emailHash }]
      }
    });
    if (requestCount >= 5) throw new HttpError(429, "RATE_LIMITED", "验证码请求次数过多，请一小时后再试");

    const challengeId = `email-challenge-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const code = generateOtp();
    const eligibility = await prisma.freshmanEligibility.findFirst({
      where: {
        studentNumber: body.studentNumber,
        nameNormalized: realNameNormalized,
        cohort: env.currentFreshmanCohort,
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
      }
    });
    await prisma.emailVerificationChallenge.create({
      data: {
        id: challengeId,
        userId: actor.id,
        purpose: "FRESHMAN_EMAIL",
        emailHash,
        emailMasked: maskCampusEmail(campusEmail),
        realNameNormalized,
        cohort: env.currentFreshmanCohort,
        codeHash: hashOtp(challengeId, code, env.otpHashSecret),
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS)
      }
    });
    if (eligibility) {
      try {
        await otpMail.sendCode(campusEmail, code);
      } catch {
        await prisma.emailVerificationChallenge.delete({ where: { id: challengeId } }).catch(() => undefined);
        throw new HttpError(503, "SERVICE_NOT_CONFIGURED", "校园邮箱验证码暂时无法发送，请稍后重试");
      }
    }
    return ok(reply, {
      accepted: true,
      maskedEmail: maskCampusEmail(campusEmail),
      expiresInSeconds: OTP_TTL_MS / 1000,
      resendAfterSeconds: OTP_RESEND_MS / 1000,
      ...(env.nodeEnv !== "production" ? { testCode: code } : {})
    });
  });

  app.post("/api/v1/me/freshman-verification/email/confirm", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(freshmanEmailVerificationConfirmSchema, request.body ?? {});
    await requireIdentityPolicyConsents(actor.id);
    const campusEmail = `${body.studentNumber}@mail.sustech.edu.cn`;
    const emailHash = hashCampusEmail(campusEmail, env.campusEmailHashPepper);
    const realNameNormalized = normalizeStudentName(body.realName);
    const challenge = await prisma.emailVerificationChallenge.findFirst({
      where: {
        userId: actor.id,
        purpose: "FRESHMAN_EMAIL",
        emailHash,
        realNameNormalized,
        consumedAt: null
      },
      orderBy: { createdAt: "desc" }
    });
    if (!challenge) throw new HttpError(400, "OTP_INVALID", "验证码无效或已使用");
    if (challenge.expiresAt <= new Date())
      throw new HttpError(400, "OTP_EXPIRED", "验证码已过期，请重新获取");
    if (challenge.attemptCount >= challenge.maxAttempts)
      throw new HttpError(429, "RATE_LIMITED", "验证码尝试次数已用完");
    await prisma.emailVerificationChallenge.update({
      where: { id: challenge.id },
      data: { attemptCount: { increment: 1 } }
    });
    const eligibility = await prisma.freshmanEligibility.findFirst({
      where: {
        studentNumber: body.studentNumber,
        nameNormalized: realNameNormalized,
        cohort: env.currentFreshmanCohort,
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
      }
    });
    if (!verifyOtp(challenge.id, body.code, challenge.codeHash, env.otpHashSecret) || !eligibility)
      throw new HttpError(400, "OTP_INVALID", "验证码无效或新生资格尚未生效");
    const consumed = await prisma.emailVerificationChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() }
    });
    if (consumed.count !== 1) throw new HttpError(409, "CONFLICT", "验证码无效或已使用");
    await bindFreshmanEligibility(actor.id, eligibility, "CAMPUS_EMAIL", campusEmail);
    await audit(prisma, {
      actorId: actor.id,
      action: "FRESHMAN_EMAIL_VERIFIED",
      targetType: "StudentProfile",
      targetId: actor.id
    });
    return ok(reply, await freshmanSummary(actor.id));
  });

  app.post("/api/v1/me/freshman-verification/activation-code", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(freshmanActivationCodeActivateSchema, request.body ?? {});
    await requireIdentityPolicyConsents(actor.id);
    if (env.otpHashSecret.length < 24)
      throw new HttpError(503, "SERVICE_NOT_CONFIGURED", "新生激活码认证暂不可用");

    const codeHash = hashFreshmanActivationCode(body.code, env.otpHashSecret);
    const activation = await prisma.freshmanActivationCode.findUnique({ where: { codeHash } });
    const now = new Date();
    if (
      !activation ||
      activation.status !== "ACTIVE" ||
      activation.useCount >= activation.maxUses ||
      activation.cohort !== env.currentFreshmanCohort ||
      activation.nameNormalized !== normalizeStudentName(body.realName)
    ) {
      throw new HttpError(400, "ACTIVATION_CODE_INVALID", "激活码无效、已使用或与姓名不一致");
    }
    if (activation.expiresAt && activation.expiresAt <= now) {
      await prisma.freshmanActivationCode.updateMany({
        where: { id: activation.id, status: "ACTIVE" },
        data: { status: "EXPIRED" }
      });
      throw new HttpError(400, "ACTIVATION_CODE_EXPIRED", "激活码已过期，请联系管理员重新生成");
    }
    const eligibility = await prisma.freshmanEligibility.findFirst({
      where: {
        id: activation.eligibilityId,
        studentNumber: activation.studentNumber,
        nameNormalized: activation.nameNormalized,
        cohort: env.currentFreshmanCohort,
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
      }
    });
    if (!eligibility)
      throw new HttpError(400, "ACTIVATION_CODE_INVALID", "激活码对应的新生资格无效，请联系管理员");

    const claimed = await prisma.freshmanActivationCode.updateMany({
      where: { id: activation.id, status: "ACTIVE", useCount: activation.useCount },
      data: {
        status: "USED",
        useCount: { increment: 1 },
        usedAt: now,
        usedByUserId: actor.id
      }
    });
    if (claimed.count !== 1)
      throw new HttpError(409, "ACTIVATION_CODE_INVALID", "激活码已被使用，请联系管理员");
    try {
      await bindFreshmanEligibility(actor.id, eligibility, "ACTIVATION_CODE");
    } catch (caught) {
      await prisma.freshmanActivationCode
        .updateMany({
          where: { id: activation.id, status: "USED", usedByUserId: actor.id },
          data: {
            status: "ACTIVE",
            useCount: activation.useCount,
            usedAt: null,
            usedByUserId: null
          }
        })
        .catch(() => undefined);
      throw caught;
    }
    await audit(prisma, {
      actorId: actor.id,
      action: "FRESHMAN_ACTIVATION_CODE_VERIFIED",
      targetType: "StudentProfile",
      targetId: actor.id,
      metadata: { studentNumber: activation.studentNumber, activationCodeId: activation.id }
    });
    return ok(reply, await freshmanSummary(actor.id));
  });

  app.post("/api/v1/me/freshman-verification/manual-review", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(freshmanManualReviewCreateSchema, request.body ?? {});
    await requireIdentityPolicyConsents(actor.id);
    const existingSummary = await freshmanSummary(actor.id);
    if (existingSummary.eligible) return ok(reply, existingSummary);
    const pending = await prisma.freshmanVerificationReview.findFirst({
      where: { userId: actor.id, status: { in: ["PENDING", "REVIEWING"] } },
      orderBy: { createdAt: "desc" }
    });
    if (pending) return ok(reply, pending);
    const eligibility = await prisma.freshmanEligibility.findFirst({
      where: {
        studentNumber: body.studentNumber,
        nameNormalized: normalizeStudentName(body.realName),
        cohort: env.currentFreshmanCohort,
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
      }
    });
    const review = await prisma.freshmanVerificationReview.create({
      data: {
        id: `freshman-review-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        userId: actor.id,
        eligibilityId: eligibility?.id,
        studentNumber: body.studentNumber,
        realName: body.realName,
        nameNormalized: normalizeStudentName(body.realName),
        reason: body.reason
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "FRESHMAN_REVIEW_REQUEST",
      targetType: "FreshmanVerificationReview",
      targetId: review.id,
      metadata: { studentNumber: body.studentNumber }
    });
    return ok(reply, review);
  });

  app.post("/api/v1/me/account-deletion-request", async (request, reply) => {
    const actor = await requireActor(request);
    let deletionRequest = await prisma.userReport.findFirst({
      where: {
        reporterId: actor.id,
        targetUserId: actor.id,
        category: "ACCOUNT_DELETION",
        status: "PENDING"
      }
    });
    if (!deletionRequest) {
      deletionRequest = await prisma.userReport.create({
        data: {
          id: `account-deletion-${actor.id}-${Date.now()}`,
          reporterId: actor.id,
          targetUserId: actor.id,
          category: "ACCOUNT_DELETION",
          reason: "用户主动提交账号及关联数据删除请求",
          status: "PENDING"
        }
      });
    }
    await audit(prisma, {
      actorId: actor.id,
      action: "ACCOUNT_DELETION_REQUEST",
      targetType: "User",
      targetId: actor.id,
      metadata: { requestId: deletionRequest.id }
    });
    return ok(reply, {
      id: deletionRequest.id,
      status: "PENDING",
      message: "账号删除请求已记录，管理员处理完成后将删除或匿名化相关数据。"
    });
  });

  app.get("/api/v1/roommate/profile", async (request, reply) => {
    const actor = await requireActor(request);
    const [profile, studentProfile] = await Promise.all([
      prisma.roommateProfile.findUnique({ where: { userId: actor.id } }),
      prisma.studentProfile.findUnique({ where: { userId: actor.id } })
    ]);
    const contacts = studentProfile
      ? normalizeContactSettings(parseJson(studentProfile.contactSettingsJson, {}))
      : undefined;
    return ok(
      reply,
      profile && !profile.deletedAt && profile.status !== "DELETED"
        ? toRoommateProfile(profile, { isSelf: true }, contacts)
        : null
    );
  });

  app.put("/api/v1/roommate/profile", async (request, reply) => {
    const actor = await requireActor(request);
    await requirePermission(actor, "roommate:profile:write", { ownerId: actor.id });
    const studentProfile = await requireCurrentFreshman(actor);
    const body = parseWith(roommateProfilePutSchema, request.body ?? {});
    if (body.status && !["DRAFT", "PUBLISHED"].includes(body.status))
      throw badRequest("档案保存仅支持草稿或发布状态；暂停和删除请使用对应操作");
    const existingProfile = await prisma.roommateProfile.findUnique({
      where: { userId: actor.id }
    });
    if (existingProfile?.lockedGroupId)
      throw new HttpError(409, "CONFLICT", "已锁定小组的匹配档案不能由成员自行修改");
    if (body.status === "PUBLISHED") await requireMatchingConsent(actor.id);
    const realName = studentProfile.realName || actor.displayName;
    const normalizedAnswers = normalizeRoommateAnswers({
      ...body.answers,
      nickname: realName,
      grade: studentProfile.freshmanCohort ?? env.currentFreshmanCohort,
      residentialCollege: "致仁书院"
    });
    const answers =
      normalizedAnswers.gender === "FEMALE"
        ? { ...normalizedAnswers, preferredAreas: ["hupan"], acceptableAreas: ["hupan"] }
        : normalizedAnswers;
    const nickname = realName;
    const previousContacts = normalizeContactSettings(parseJson(studentProfile.contactSettingsJson, {}));
    const storedContacts = body.contactSettings
      ? normalizeContactSettingsForStorage(body.contactSettings, previousContacts)
      : previousContacts;
    await prisma.studentProfile.update({
      where: { userId: actor.id },
      data: {
        residentialCollege: "致仁书院",
        province: answers.province ?? studentProfile.province,
        gender: answers.gender ?? studentProfile.gender,
        intendedMajor:
          body.answers.intendedMajor !== undefined
            ? (answers.intendedMajor ?? "")
            : studentProfile.intendedMajor,
        intro: body.answers.intro !== undefined ? (answers.intro ?? "") : studentProfile.intro,
        contactSettingsJson: body.contactSettings ? json(storedContacts) : studentProfile.contactSettingsJson
      }
    });
    const publishedAt = body.status === "PUBLISHED" ? new Date() : body.status === "DRAFT" ? null : undefined;
    const profile = await prisma.roommateProfile.upsert({
      where: { userId: actor.id },
      create: {
        id: `roommate-profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        userId: actor.id,
        status: body.status ?? "DRAFT",
        nickname,
        schemaVersion: 2,
        answersJson: json(answers),
        visibilityJson: json(body.visibility),
        publishedAt
      },
      update: {
        nickname,
        schemaVersion: 2,
        answersJson: json(answers),
        visibilityJson: json(body.visibility),
        status: body.status ?? undefined,
        publishedAt,
        deletedAt: null
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "ROOMMATE_PROFILE_UPSERT",
      targetType: "RoommateProfile",
      targetId: profile.id
    });
    return ok(reply, toRoommateProfile(profile, { isSelf: true }, storedContacts));
  });

  app.post("/api/v1/roommate/profile/publish", async (request, reply) => {
    const actor = await requireActor(request);
    const studentProfile = await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    const contacts = normalizeContactSettings(parseJson(studentProfile.contactSettingsJson, {}));
    const existing = await prisma.roommateProfile.findUnique({ where: { userId: actor.id } });
    if (!existing || existing.deletedAt || existing.status === "DELETED")
      throw notFound("请先创建并保存匹配档案");
    if (existing.lockedGroupId) throw new HttpError(409, "CONFLICT", "已锁定小组的匹配档案不能重复发布");
    const answers = normalizeRoommateAnswers(parseJson(existing.answersJson, {}));
    if (!answers.province || !answers.gender) throw badRequest("发布前请完善省份和性别");
    const profile = await prisma.roommateProfile.update({
      where: { userId: actor.id },
      data: { status: "PUBLISHED", publishedAt: new Date() }
    });
    return ok(reply, toRoommateProfile(profile, { isSelf: true }, contacts));
  });

  app.post("/api/v1/roommate/profile/pause", async (request, reply) => {
    const actor = await requireActor(request);
    const existing = await prisma.roommateProfile.findUnique({ where: { userId: actor.id } });
    if (!existing || existing.deletedAt || existing.status === "DELETED") throw notFound("匹配档案不存在");
    const profile = await prisma.roommateProfile.update({
      where: { userId: actor.id },
      data: { status: "PAUSED" }
    });
    return ok(reply, toRoommateProfile(profile, { isSelf: true }));
  });

  app.delete("/api/v1/roommate/profile", async (request, reply) => {
    const actor = await requireActor(request);
    const existing = await prisma.roommateProfile.findUnique({ where: { userId: actor.id } });
    if (!existing || existing.deletedAt || existing.status === "DELETED") return ok(reply, { ok: true });
    await prisma.roommateProfile.update({
      where: { userId: actor.id },
      data: { status: "DELETED", deletedAt: new Date() }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "ROOMMATE_PROFILE_DELETE",
      targetType: "RoommateProfile",
      targetId: actor.id
    });
    return ok(reply, { ok: true });
  });

  const roommateLobby = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await requireActor(request);
    await requirePermission(actor, "roommate:recommendations:read", { ownerId: actor.id });
    const viewerProfile = await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    const ownerRow = await prisma.roommateProfile.findUnique({ where: { userId: actor.id } });
    if (!ownerRow) return ok(reply, { items: [], nextCursor: null, hasMore: false, total: 0 });
    const candidates = await prisma.roommateProfile.findMany({
      where: { userId: { not: actor.id }, status: "PUBLISHED", deletedAt: null },
      include: { user: { include: { studentProfile: true, studentIdentity: true } } }
    });
    const eligibleCandidates = candidates.filter(
      (candidate) =>
        candidate.user.status === "ACTIVE" &&
        isCurrentFreshmanProfile(candidate.user.studentProfile, candidate.user.studentIdentity)
    );
    const owner = await toMatchingProfile(ownerRow);
    const candidateProfiles = await Promise.all(eligibleCandidates.map(toMatchingProfile));
    if (owner.lockedGroupId || !owner.answers.gender)
      return ok(reply, { items: [], nextCursor: null, hasMore: false, total: 0 });
    const recruitableProfiles = candidateProfiles.filter(
      (candidate) => !candidate.lockedGroupId && candidate.answers.gender === owner.answers.gender
    );
    const configuration = await getMatchingConfiguration();
    const query = (request.query ?? {}) as { cursor?: string; limit?: string | number };
    const offset = Math.max(0, Number.parseInt(String(query.cursor ?? "0"), 10) || 0);
    const limit = Math.min(50, Math.max(10, Number.parseInt(String(query.limit ?? "20"), 10) || 20));
    const ranked = rankProfiles(owner, recruitableProfiles, configuration);
    const results = ranked.slice(offset, offset + limit);
    const rowsByUserId = new Map(eligibleCandidates.map((candidate) => [candidate.userId, candidate]));
    const items = results.map((result) => {
      const row = rowsByUserId.get(result.candidateId)!;
      const contacts = normalizeContactSettings(parseJson(row.user.studentProfile?.contactSettingsJson, {}));
      return {
        ...result,
        candidate: toRoommateProfile(
          row,
          {
            viewerIsVerifiedFreshman: true,
            viewerCohort: viewerProfile.freshmanCohort,
            targetCohort: row.user.studentProfile?.freshmanCohort ?? undefined,
            contactView: "PREVIEW"
          },
          contacts
        ),
        displayName:
          row.user.studentIdentity?.realName ?? row.user.studentProfile?.realName ?? row.user.displayName
      };
    });
    const nextOffset = offset + items.length;
    return ok(reply, {
      items,
      nextCursor: nextOffset < ranked.length ? String(nextOffset) : null,
      hasMore: nextOffset < ranked.length,
      total: ranked.length
    });
  };

  app.get("/api/v1/roommate/recommendations", roommateLobby);
  app.get("/api/v1/roommate/lobby", roommateLobby);

  app.get("/api/v1/roommate/recommendations/:userId", async (request, reply) => {
    const actor = await requireActor(request);
    const viewerProfile = await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    const { userId } = request.params as { userId: string };
    const ownerRow = await prisma.roommateProfile.findUnique({ where: { userId: actor.id } });
    const candidateRow = await prisma.roommateProfile.findUnique({
      where: { userId },
      include: { user: { include: { studentProfile: true, studentIdentity: true } } }
    });
    if (!ownerRow || !candidateRow) throw notFound();
    if (
      candidateRow.user.status !== "ACTIVE" ||
      !isCurrentFreshmanProfile(candidateRow.user.studentProfile, candidateRow.user.studentIdentity)
    )
      throw notFound("该候选人当前不在匹配大厅中");
    const blocked = await hasBlockBetween(actor.id, userId);
    if (blocked) throw notFound("该候选人当前不可查看");
    const owner = await toMatchingProfile(ownerRow);
    const candidate = await toMatchingProfile(candidateRow);
    if (
      owner.status !== "PUBLISHED" ||
      candidate.status !== "PUBLISHED" ||
      owner.lockedGroupId ||
      candidate.lockedGroupId ||
      !owner.answers.gender ||
      owner.answers.gender !== candidate.answers.gender
    )
      throw notFound("该候选人当前不在匹配大厅中");
    const configuration = await getMatchingConfiguration();
    const result = matchProfiles(owner, candidate, configuration);
    if (!result) throw notFound("该候选人不满足硬性匹配条件");
    await writeAuditIfSensitive(actor, "ROOMMATE_DETAIL_VIEW", "RoommateProfile", userId, {
      viewerCohort: viewerProfile.freshmanCohort,
      configurationVersion: configuration.version
    });
    const contacts = normalizeContactSettings(
      parseJson(candidateRow.user.studentProfile?.contactSettingsJson, {})
    );
    return ok(reply, {
      ...result,
      candidate: toRoommateProfile(
        candidateRow,
        {
          viewerIsVerifiedFreshman: true,
          viewerCohort: viewerProfile.freshmanCohort,
          targetCohort: candidateRow.user.studentProfile?.freshmanCohort ?? undefined,
          contactView: "DETAIL",
          blocked
        },
        contacts
      ),
      displayName:
        candidateRow.user.studentIdentity?.realName ??
        candidateRow.user.studentProfile?.realName ??
        candidateRow.user.displayName,
      privacyNotice: "联系方式仅向已认证的同届新生展示，首选方式会优先排列。"
    });
  });

  app.get("/api/v1/roommate/students/search", async (request, reply) => {
    const actor = await requireActor(request);
    const viewerProfile = await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    const query = (request.query ?? {}) as { q?: string };
    const rawQuery = String(query.q ?? "").trim();
    const normalizedPhone = rawQuery.replace(/[\s()-]/gu, "").replace(/^\+86/u, "");
    const isPhoneQuery = /^1[3-9]\d{9}$/u.test(normalizedPhone);
    const normalizedName = normalizeStudentName(rawQuery);
    if (!isPhoneQuery && (normalizedName.length < 2 || normalizedName.length > 30))
      throw badRequest("请输入完整姓名或 11 位手机号");
    const phoneHash = isPhoneQuery ? hashPhone(normalizedPhone, env.freshmanPhoneHashPepper) : "";
    const users = await prisma.user.findMany({
      where: { status: "ACTIVE", id: { not: actor.id } },
      include: { studentIdentity: true, studentProfile: true, roommateProfile: true }
    });
    const matches = [];
    for (const user of users) {
      if (!isCurrentFreshmanProfile(user.studentProfile, user.studentIdentity)) continue;
      const identityMatches = isPhoneQuery
        ? user.studentIdentity?.phoneHash === phoneHash
        : normalizeStudentName(user.studentIdentity?.realName ?? "") === normalizedName;
      if (!identityMatches || user.roommateProfile?.status !== "PUBLISHED") continue;
      if (await hasBlockBetween(actor.id, user.id)) continue;
      matches.push({
        userId: user.id,
        displayName: user.studentIdentity?.realName ?? user.displayName,
        maskedPhone: user.studentIdentity?.phoneLast4
          ? `*******${user.studentIdentity.phoneLast4}`
          : "未提供",
        profileStatus: user.roommateProfile.status,
        canViewProfile: true,
        province: user.studentProfile?.province ?? null,
        gender: user.studentProfile?.gender ?? null,
        canInvite:
          !user.roommateProfile.lockedGroupId &&
          Boolean(viewerProfile.gender) &&
          viewerProfile.gender === user.studentProfile?.gender
      });
      if (matches.length >= 20) break;
    }
    return ok(reply, matches);
  });

  app.get("/api/v1/roommate/favorites", async (request, reply) => {
    const actor = await requireActor(request);
    const viewerProfile = await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    const favorites = await prisma.userFavorite.findMany({
      where: { ownerId: actor.id },
      include: {
        target: {
          include: {
            studentProfile: true,
            studentIdentity: true,
            roommateProfile: true
          }
        }
      },
      orderBy: { createdAt: "desc" }
    });
    const visible = [];
    for (const favorite of favorites) {
      const target = favorite.target;
      if (
        target.status !== "ACTIVE" ||
        !isCurrentFreshmanProfile(target.studentProfile, target.studentIdentity) ||
        !target.roommateProfile ||
        target.roommateProfile.status !== "PUBLISHED" ||
        target.roommateProfile.deletedAt ||
        (await hasBlockBetween(actor.id, target.id))
      )
        continue;
      visible.push({
        id: favorite.id,
        targetId: target.id,
        createdAt: favorite.createdAt,
        displayName: target.displayName,
        candidate: toRoommateProfile(
          target.roommateProfile,
          {
            viewerIsVerifiedFreshman: true,
            viewerCohort: viewerProfile.freshmanCohort,
            targetCohort: target.studentProfile?.freshmanCohort ?? undefined,
            contactView: "PREVIEW"
          },
          normalizeContactSettings(parseJson(target.studentProfile?.contactSettingsJson, {}))
        )
      });
    }
    return ok(reply, visible);
  });

  app.post("/api/v1/roommate/favorites/:userId", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    const { userId } = request.params as { userId: string };
    if (userId === actor.id) throw badRequest("不能收藏自己");
    const target = await eligibleRoommateUser(userId);
    if (!target?.roommateProfile || target.roommateProfile.status !== "PUBLISHED")
      throw notFound("该匹配档案当前不可收藏");
    if (await hasBlockBetween(actor.id, userId)) throw forbidden("任一方已选择不再匹配，无法收藏");
    await prisma.userFavorite.upsert({
      where: { ownerId_targetId: { ownerId: actor.id, targetId: userId } },
      create: {
        id: `favorite-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        ownerId: actor.id,
        targetId: userId
      },
      update: {}
    });
    return ok(reply, { ok: true });
  });

  app.delete("/api/v1/roommate/favorites/:userId", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    const { userId } = request.params as { userId: string };
    await prisma.userFavorite.deleteMany({ where: { ownerId: actor.id, targetId: userId } });
    return ok(reply, { ok: true });
  });

  app.post("/api/v1/roommate/invitations", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    const body = parseWith(invitationCreateSchema, request.body ?? {});
    if (body.recipientId === actor.id) throw badRequest("不能邀请自己");
    const [requesterProfile, recipient] = await Promise.all([
      prisma.roommateProfile.findUnique({ where: { userId: actor.id } }),
      eligibleRoommateUser(body.recipientId)
    ]);
    if (!requesterProfile || requesterProfile.status !== "PUBLISHED")
      throw badRequest("请先发布自己的匹配档案");
    if (!recipient?.roommateProfile || recipient.roommateProfile.status !== "PUBLISHED")
      throw badRequest("对方当前不具备舍友匹配资格");
    const requesterGender = normalizeRoommateAnswers(
      parseJson<RoommateAnswers>(requesterProfile.answersJson, {})
    ).gender;
    const recipientGender = normalizeRoommateAnswers(
      parseJson<RoommateAnswers>(recipient.roommateProfile.answersJson, {})
    ).gender;
    if (!requesterGender || !recipientGender || requesterGender !== recipientGender)
      throw badRequest("仅同性同学可以发送组队邀请");
    if (requesterProfile.lockedGroupId) throw badRequest("你已加入锁定小组，不能继续发送邀请");
    if (recipient.roommateProfile.lockedGroupId) throw badRequest("对方已加入锁定小组，暂时无法接受邀请");
    if (await hasBlockBetween(actor.id, body.recipientId))
      throw forbidden("任一方已选择不再匹配，无法发送邀请");
    const pendingInvitation = await prisma.matchInvitation.findFirst({
      where: {
        status: "PENDING",
        OR: [
          { requesterId: actor.id, recipientId: body.recipientId },
          { requesterId: body.recipientId, recipientId: actor.id }
        ]
      }
    });
    if (pendingInvitation) throw new HttpError(409, "CONFLICT", "双方已有待处理邀请");
    const invitation = await prisma.matchInvitation.create({
      data: {
        id: `invite-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        requesterId: actor.id,
        recipientId: body.recipientId,
        message: body.message
      }
    });
    await notifications.notify({
      userId: body.recipientId,
      type: "ROOMMATE_INVITATION",
      title: "新的舍友邀请",
      body: `${actor.displayName} 发送了一条 Demo 舍友邀请。`,
      linkType: "roommate-invitation",
      linkId: invitation.id
    });
    return ok(reply, invitation);
  });

  app.get("/api/v1/roommate/invitations", async (request, reply) => {
    const actor = await requireActor(request);
    const invitations = await prisma.matchInvitation.findMany({
      where: { OR: [{ requesterId: actor.id }, { recipientId: actor.id }] },
      include: {
        requester: { include: { studentIdentity: true, roommateProfile: true } },
        recipient: { include: { studentIdentity: true, roommateProfile: true } }
      },
      orderBy: { createdAt: "desc" }
    });
    return ok(
      reply,
      invitations.map((invitation) => ({
        ...invitation,
        requester: {
          ...toPublicUser(invitation.requester),
          realName: invitation.requester.studentIdentity?.realName ?? invitation.requester.displayName,
          profileStatus: invitation.requester.roommateProfile?.status ?? null,
          canViewProfile: invitation.requester.roommateProfile?.status === "PUBLISHED"
        },
        recipient: {
          ...toPublicUser(invitation.recipient),
          realName: invitation.recipient.studentIdentity?.realName ?? invitation.recipient.displayName,
          profileStatus: invitation.recipient.roommateProfile?.status ?? null,
          canViewProfile: invitation.recipient.roommateProfile?.status === "PUBLISHED"
        }
      }))
    );
  });

  async function changeInvitationStatus(request: FastifyRequest, reply: FastifyReply, status: string) {
    const actor = await requireActor(request);
    if (status !== "WITHDRAWN") await requireCurrentFreshman(actor);
    const { id } = request.params as { id: string };
    const invitation = await prisma.matchInvitation.findUnique({ where: { id } });
    if (!invitation) throw notFound();
    const isRequester = invitation.requesterId === actor.id;
    const isRecipient = invitation.recipientId === actor.id;
    if (status === "WITHDRAWN" ? !isRequester : !isRecipient) throw forbidden();
    if (invitation.status !== "PENDING") throw new HttpError(409, "CONFLICT", "该邀请已经处理，不能重复操作");
    if (status === "ACCEPTED") {
      const [requester, recipient] = await Promise.all([
        eligibleRoommateUser(invitation.requesterId),
        eligibleRoommateUser(invitation.recipientId)
      ]);
      if (!requester?.roommateProfile || !recipient?.roommateProfile)
        throw badRequest("双方需要保持有效的新生资格和已发布档案");
      if (
        requester.roommateProfile.status !== "PUBLISHED" ||
        recipient.roommateProfile.status !== "PUBLISHED"
      )
        throw badRequest("双方需要保持有效的新生资格和已发布档案");
      if (requester.roommateProfile.lockedGroupId || recipient.roommateProfile.lockedGroupId)
        throw badRequest("已有一方加入锁定小组，该邀请不能再接受");
      const requesterGender = normalizeRoommateAnswers(
        parseJson<RoommateAnswers>(requester.roommateProfile.answersJson, {})
      ).gender;
      const recipientGender = normalizeRoommateAnswers(
        parseJson<RoommateAnswers>(recipient.roommateProfile.answersJson, {})
      ).gender;
      if (!requesterGender || !recipientGender || requesterGender !== recipientGender)
        throw badRequest("仅同性同学可以接受组队邀请");
      if (await hasBlockBetween(invitation.requesterId, invitation.recipientId))
        throw forbidden("任一方已选择不再匹配，该邀请不能再接受");
    }
    const updateResult = await prisma.matchInvitation.updateMany({
      where: { id, status: "PENDING" },
      data: { status, respondedAt: status === "PENDING" ? null : new Date() }
    });
    if (updateResult.count !== 1) throw new HttpError(409, "CONFLICT", "该邀请已经处理，不能重复操作");
    const updated = await prisma.matchInvitation.findUnique({ where: { id } });
    await notifications.notify({
      userId: isRequester ? invitation.recipientId : invitation.requesterId,
      type:
        status === "ACCEPTED"
          ? "INVITATION_ACCEPTED"
          : status === "REJECTED"
            ? "INVITATION_REJECTED"
            : "INVITATION_WITHDRAWN",
      title: `舍友邀请${status === "ACCEPTED" ? "已接受" : status === "REJECTED" ? "已拒绝" : "已撤回"}`,
      body: "当前展示内容为原型演示数据。",
      linkType: "roommate-invitation",
      linkId: id
    });
    await audit(prisma, {
      actorId: actor.id,
      action: `INVITATION_${status}`,
      targetType: "MatchInvitation",
      targetId: id
    });
    return ok(reply, updated);
  }

  app.post("/api/v1/roommate/invitations/:id/accept", (request, reply) =>
    changeInvitationStatus(request, reply, "ACCEPTED")
  );
  app.post("/api/v1/roommate/invitations/:id/reject", (request, reply) =>
    changeInvitationStatus(request, reply, "REJECTED")
  );
  app.post("/api/v1/roommate/invitations/:id/withdraw", (request, reply) =>
    changeInvitationStatus(request, reply, "WITHDRAWN")
  );

  app.get("/api/v1/roommate/blocks", async (request, reply) => {
    const actor = await requireActor(request);
    const blocks = await prisma.userBlock.findMany({
      where: { ownerId: actor.id },
      include: { target: true },
      orderBy: { createdAt: "desc" }
    });
    return ok(
      reply,
      blocks.map((block) => ({
        id: block.id,
        targetId: block.targetId,
        displayName: block.target.displayName,
        targetStatus: block.target.status,
        createdAt: block.createdAt
      }))
    );
  });

  app.post("/api/v1/roommate/blocks/:userId", async (request, reply) => {
    const actor = await requireActor(request);
    const { userId } = request.params as { userId: string };
    if (userId === actor.id) throw badRequest("不能将自己设为不再匹配");
    if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })))
      throw notFound("用户不存在");
    await prisma.$transaction([
      prisma.userBlock.upsert({
        where: { ownerId_targetId: { ownerId: actor.id, targetId: userId } },
        create: {
          id: `block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ownerId: actor.id,
          targetId: userId
        },
        update: {}
      }),
      prisma.userFavorite.deleteMany({
        where: {
          OR: [
            { ownerId: actor.id, targetId: userId },
            { ownerId: userId, targetId: actor.id }
          ]
        }
      }),
      prisma.matchInvitation.updateMany({
        where: {
          status: "PENDING",
          OR: [
            { requesterId: actor.id, recipientId: userId },
            { requesterId: userId, recipientId: actor.id }
          ]
        },
        data: { status: "WITHDRAWN", respondedAt: new Date() }
      })
    ]);
    await audit(prisma, {
      actorId: actor.id,
      action: "ROOMMATE_USER_BLOCK",
      targetType: "User",
      targetId: userId
    });
    return ok(reply, { ok: true });
  });

  app.delete("/api/v1/roommate/blocks/:userId", async (request, reply) => {
    const actor = await requireActor(request);
    const { userId } = request.params as { userId: string };
    await prisma.userBlock.deleteMany({ where: { ownerId: actor.id, targetId: userId } });
    return ok(reply, { ok: true });
  });

  app.post("/api/v1/roommate/reports", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(reportCreateSchema, request.body ?? {});
    if (body.targetUserId === actor.id) throw badRequest("不能举报自己");
    if (
      !(await prisma.user.findUnique({
        where: { id: body.targetUserId },
        select: { id: true }
      }))
    )
      throw notFound("用户不存在");
    const report = await prisma.userReport.create({
      data: {
        id: `report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        reporterId: actor.id,
        targetUserId: body.targetUserId,
        category: body.category,
        reason: body.reason
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "REPORT_CREATE",
      targetType: "UserReport",
      targetId: report.id
    });
    return ok(reply, report);
  });

  async function presentRoommateGroup(group: AnyObject, viewerId?: string) {
    const memberIds = group.members.map((member: AnyObject) => member.userId);
    const [profiles, users, configuration] = await Promise.all([
      prisma.roommateProfile.findMany({
        where: { userId: { in: memberIds }, deletedAt: null }
      }),
      prisma.user.findMany({
        where: { id: { in: memberIds } },
        include: { studentProfile: true, studentIdentity: true }
      }),
      getMatchingConfiguration()
    ]);
    const usersById = new Map(users.map((user) => [user.id, user]));
    const profilesByUserId = new Map(profiles.map((profile) => [profile.userId, profile]));
    const answersByUserId = new Map(
      profiles.map((profile) => [
        profile.userId,
        normalizeRoommateAnswers(parseJson(profile.answersJson, {}))
      ])
    );
    const confirmationCount = group.members.filter((member: AnyObject) =>
      Boolean(member.lockConfirmedAt)
    ).length;
    const currentMember = group.members.find((member: AnyObject) => member.userId === viewerId);
    const priorityAt = group.lockedAt ? new Date(group.lockedAt).toISOString() : null;
    const displayConfiguration = {
      ...configuration,
      hardConstraints: {
        ...configuration.hardConstraints,
        excludeLocked: false
      }
    };
    const groupMatch =
      profiles.length >= 2
        ? matchGroup(await Promise.all(profiles.map(toMatchingProfile)), displayConfiguration)
        : null;
    return {
      group: {
        ...group,
        lockedAt: priorityAt,
        members: group.members.map((member: AnyObject) => {
          const memberAnswers = answersByUserId.get(member.userId);
          return {
            ...member,
            role: "MEMBER",
            displayName: usersById.get(member.userId)?.displayName ?? member.userId,
            realName:
              usersById.get(member.userId)?.studentIdentity?.realName ??
              usersById.get(member.userId)?.studentProfile?.realName ??
              usersById.get(member.userId)?.displayName ??
              member.userId,
            studentNumber: usersById.get(member.userId)?.studentIdentity?.studentNumber ?? null,
            maskedPhone: usersById.get(member.userId)?.studentIdentity?.phoneLast4
              ? `*******${usersById.get(member.userId)!.studentIdentity!.phoneLast4}`
              : null,
            province:
              usersById.get(member.userId)?.studentProfile?.province ?? memberAnswers?.province ?? null,
            gender: usersById.get(member.userId)?.studentProfile?.gender ?? memberAnswers?.gender ?? null,
            mbtiType: memberAnswers?.mbtiType ?? null,
            intendedMajor: memberAnswers?.intendedMajor ?? null,
            preferredAreas: memberAnswers?.preferredAreas ?? [],
            acceptableAreas: memberAnswers?.acceptableAreas ?? [],
            profileStatus: profilesByUserId.get(member.userId)?.status ?? "NONE",
            profileUpdatedAt: profilesByUserId.get(member.userId)?.updatedAt ?? null
          };
        })
      },
      lockReceipt:
        group.status === "LOCKED" && priorityAt
          ? {
              groupId: group.id,
              dormAreaId: group.dormAreaId,
              priorityAt
            }
          : null,
      groupMatch,
      remainingSeats: group.status === "FORMING" ? Math.max(0, 5 - group.members.length) : 0,
      lockConfirmationCount: confirmationCount,
      lockRequiredCount: group.members.length,
      allMembersConfirmed: confirmationCount === group.members.length && group.members.length > 0,
      currentMemberConfirmed: Boolean(currentMember?.lockConfirmedAt),
      canLock:
        [4, 5].includes(group.members.length) &&
        group.status === "FORMING" &&
        Boolean(currentMember) &&
        !currentMember?.lockConfirmedAt
    };
  }

  async function availableAcceptedInvitation(firstUserId: string, secondUserId: string) {
    return prisma.matchInvitation.findFirst({
      where: {
        status: "ACCEPTED",
        joinedGroupId: null,
        OR: [
          { requesterId: firstUserId, recipientId: secondUserId },
          { requesterId: secondUserId, recipientId: firstUserId }
        ]
      },
      orderBy: { respondedAt: "desc" }
    });
  }

  app.get("/api/v1/roommate/dorm-availability", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    return ok(reply, await getDormClaimAvailability());
  });

  app.get("/api/v1/roommate/groups", async (request, reply) => {
    const actor = await requireActor(request);
    const groups = await prisma.roommateGroup.findMany({
      where: {
        deletedAt: null,
        status: { in: ["FORMING", "LOCKED"] },
        members: { some: { userId: actor.id } }
      },
      include: { members: { orderBy: { joinedAt: "asc" } } },
      orderBy: { updatedAt: "desc" }
    });
    return ok(reply, await Promise.all(groups.map((group) => presentRoommateGroup(group, actor.id))));
  });

  app.get("/api/v1/roommate/groups/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const group = await prisma.roommateGroup.findUnique({ where: { id }, include: { members: true } });
    if (!group) throw notFound();
    if (
      !group.members.some((member) => member.userId === actor.id) &&
      actor.platformRole !== "PLATFORM_ADMIN"
    )
      throw forbidden();
    return ok(reply, await presentRoommateGroup(group, actor.id));
  });

  app.post("/api/v1/roommate/groups", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    await requireMatchingConsent(actor.id);
    const body = (request.body ?? {}) as { memberIds?: string[]; title?: string };
    const memberIds = [...new Set([actor.id, ...(body.memberIds ?? [])])];
    if (memberIds.length < 2) throw badRequest("舍友小组至少需要 2 人");
    if (memberIds.length > 5) throw badRequest("舍友小组最多 5 人");
    const invitedUserIds = memberIds.filter((userId) => userId !== actor.id);
    const [profiles, eligibleUsers, activeMemberships, acceptedInvitations] = await Promise.all([
      prisma.roommateProfile.findMany({
        where: { userId: { in: memberIds }, status: "PUBLISHED", deletedAt: null }
      }),
      prisma.user.findMany({
        where: { id: { in: memberIds }, status: "ACTIVE", deletedAt: null },
        include: { studentProfile: true, studentIdentity: true }
      }),
      prisma.roommateGroupMember.findMany({
        where: {
          userId: { in: memberIds },
          group: { status: { in: ["FORMING", "LOCKED"] }, deletedAt: null }
        },
        include: { group: true }
      }),
      Promise.all(invitedUserIds.map((userId) => availableAcceptedInvitation(actor.id, userId)))
    ]);
    if (profiles.length !== memberIds.length) throw badRequest("所有成员都需要先发布匹配档案");
    if (
      eligibleUsers.filter((user) => isCurrentFreshmanProfile(user.studentProfile, user.studentIdentity))
        .length !== memberIds.length
    )
      throw badRequest("所有成员都需要完成当届新生认证");
    if (activeMemberships.length > 0) throw new HttpError(409, "CONFLICT", "有成员已经加入其他活动小组");
    if (acceptedInvitations.some((invitation) => !invitation))
      throw new HttpError(409, "INVITATION_REQUIRED", "只有已明确接受舍友邀请的同学才能加入小组");
    try {
      validateDormGroupMembers(dormClaimMembersFromRecords(eligibleUsers, profiles));
    } catch (caught) {
      throw badRequest(dormClaimValidationMessage(caught));
    }
    const configuration = await getMatchingConfiguration();
    const groupMatch = matchGroup(await Promise.all(profiles.map(toMatchingProfile)), configuration);
    if (groupMatch.pairResults.some((pair) => !pair.result))
      throw badRequest("小组成员之间存在宿舍区、不再匹配关系或其他硬性冲突");
    if ([4, 5].includes(memberIds.length)) {
      try {
        validateDormClaimMembers(dormClaimMembersFromRecords(eligibleUsers, profiles));
      } catch (caught) {
        throw badRequest(dormClaimValidationMessage(caught));
      }
      const availability = await getDormClaimAvailability();
      const targetAreaId = memberIds.length === 4 ? "hupan" : "liyuan";
      if ((availability.areas.find((area) => area.areaId === targetAreaId)?.remainingRooms ?? 0) <= 0)
        throw new HttpError(
          409,
          "DORM_FULL",
          `${targetAreaId === "hupan" ? "湖畔四人寝" : "荔园2栋五人寝"}名额已满，当前不能组成该小组`
        );
    }
    const group = await prisma.$transaction(async (transaction) => {
      const [currentProfiles, currentUsers] = await Promise.all([
        transaction.roommateProfile.findMany({
          where: { userId: { in: memberIds }, status: "PUBLISHED", deletedAt: null }
        }),
        transaction.user.findMany({
          where: { id: { in: memberIds }, status: "ACTIVE", deletedAt: null },
          include: { studentProfile: true }
        })
      ]);
      try {
        validateDormGroupMembers(dormClaimMembersFromRecords(currentUsers, currentProfiles));
      } catch (caught) {
        throw badRequest(dormClaimValidationMessage(caught));
      }
      const created = await transaction.roommateGroup.create({
        data: {
          id: `group-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: body.title?.trim().slice(0, 60) || "舍友小组",
          createdById: actor.id,
          configurationVersion: configuration.version,
          members: {
            create: memberIds.map((userId, index) => ({
              id: `group-member-${Date.now()}-${index}`,
              userId,
              role: "MEMBER"
            }))
          }
        },
        include: { members: true }
      });
      for (const invitation of acceptedInvitations) {
        const updated = await transaction.matchInvitation.updateMany({
          where: { id: invitation!.id, status: "ACCEPTED", joinedGroupId: null },
          data: { joinedGroupId: created.id }
        });
        if (updated.count !== 1) throw new HttpError(409, "CONFLICT", "邀请状态已经变化，请刷新后重试");
      }
      return created;
    });
    return ok(reply, {
      group,
      groupMatch,
      remainingSeats: 5 - memberIds.length,
      canLock: [4, 5].includes(memberIds.length)
    });
  });

  app.post("/api/v1/roommate/groups/:id/members", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    const { id } = request.params as { id: string };
    const body = request.body as { userId?: string };
    const group = await prisma.roommateGroup.findUnique({ where: { id }, include: { members: true } });
    if (!group) throw notFound();
    if (group.status === "LOCKED") throw badRequest("锁定小组不能添加成员");
    if (group.members.length >= 5) throw badRequest("舍友小组已满 5 人");
    if (!group.members.some((member) => member.userId === actor.id)) throw forbidden();
    if (!body.userId) throw badRequest("成员用户不能为空");
    if (group.members.some((member) => member.userId === body.userId))
      throw new HttpError(409, "CONFLICT", "该成员已经在小组中");
    const [target, existingMembership, acceptedInvitation] = await Promise.all([
      eligibleRoommateUser(body.userId),
      prisma.roommateGroupMember.findFirst({
        where: {
          userId: body.userId,
          group: { status: { in: ["FORMING", "LOCKED"] }, deletedAt: null }
        },
        include: { group: true }
      }),
      availableAcceptedInvitation(actor.id, body.userId)
    ]);
    if (!target) throw badRequest("该成员尚未完成当届新生认证");
    if (existingMembership) throw new HttpError(409, "CONFLICT", "该成员已经加入其他活动小组");
    if (!acceptedInvitation)
      throw new HttpError(409, "INVITATION_REQUIRED", "对方需要先明确接受你的舍友邀请");
    if (!target.roommateProfile || target.roommateProfile.status !== "PUBLISHED")
      throw badRequest("该成员尚未发布匹配档案");
    const groupProfiles = await prisma.roommateProfile.findMany({
      where: {
        userId: { in: [...group.members.map((member) => member.userId), body.userId] },
        status: "PUBLISHED",
        deletedAt: null
      }
    });
    if (groupProfiles.length !== group.members.length + 1) throw badRequest("小组中有成员的匹配档案已失效");
    const nextUsers = await prisma.user.findMany({
      where: { id: { in: [...group.members.map((member) => member.userId), body.userId] } },
      include: { studentProfile: true }
    });
    try {
      validateDormGroupMembers(dormClaimMembersFromRecords(nextUsers, groupProfiles));
    } catch (caught) {
      throw badRequest(dormClaimValidationMessage(caught));
    }
    const configuration = await getMatchingConfiguration();
    const groupMatch = matchGroup(await Promise.all(groupProfiles.map(toMatchingProfile)), configuration);
    if (groupMatch.pairResults.some((pair) => !pair.result))
      throw badRequest("该成员与小组存在宿舍区、不再匹配关系或其他硬性冲突");
    if ([4, 5].includes(groupProfiles.length)) {
      try {
        validateDormClaimMembers(dormClaimMembersFromRecords(nextUsers, groupProfiles));
      } catch (caught) {
        throw badRequest(dormClaimValidationMessage(caught));
      }
      const availability = await getDormClaimAvailability();
      const targetAreaId = groupProfiles.length === 4 ? "hupan" : "liyuan";
      if ((availability.areas.find((area) => area.areaId === targetAreaId)?.remainingRooms ?? 0) <= 0)
        throw new HttpError(
          409,
          "DORM_FULL",
          `${targetAreaId === "hupan" ? "湖畔四人寝" : "荔园2栋五人寝"}名额已满，当前不能达到该人数`
        );
    }
    const member = await prisma.$transaction(async (transaction) => {
      const currentGroup = await transaction.roommateGroup.findUnique({
        where: { id },
        include: { members: true }
      });
      if (
        !currentGroup ||
        currentGroup.status !== "FORMING" ||
        !currentGroup.members.some((item) => item.userId === actor.id) ||
        currentGroup.members.length >= 5 ||
        currentGroup.members.some((item) => item.userId === body.userId)
      )
        throw new HttpError(409, "CONFLICT", "小组成员状态已变化，请刷新后重试");
      const nextMemberIds = [...currentGroup.members.map((item) => item.userId), body.userId!];
      const [currentProfiles, currentUsers] = await Promise.all([
        transaction.roommateProfile.findMany({
          where: { userId: { in: nextMemberIds }, status: "PUBLISHED", deletedAt: null }
        }),
        transaction.user.findMany({
          where: { id: { in: nextMemberIds }, status: "ACTIVE", deletedAt: null },
          include: { studentProfile: true }
        })
      ]);
      try {
        validateDormGroupMembers(dormClaimMembersFromRecords(currentUsers, currentProfiles));
      } catch (caught) {
        throw badRequest(dormClaimValidationMessage(caught));
      }
      await transaction.roommateGroupMember.updateMany({
        where: { groupId: id },
        data: { lockConfirmedAt: null }
      });
      const created = await transaction.roommateGroupMember.create({
        data: {
          id: `group-member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          groupId: id,
          userId: body.userId!,
          role: "MEMBER"
        }
      });
      const updated = await transaction.matchInvitation.updateMany({
        where: { id: acceptedInvitation.id, status: "ACCEPTED", joinedGroupId: null },
        data: { joinedGroupId: id }
      });
      if (updated.count !== 1) throw new HttpError(409, "CONFLICT", "邀请状态已经变化，请刷新后重试");
      return created;
    });
    const updatedGroup = await prisma.roommateGroup.findUnique({
      where: { id },
      include: { members: { orderBy: { joinedAt: "asc" } } }
    });
    return ok(reply, {
      member,
      groupMatch,
      group: updatedGroup,
      remainingSeats: Math.max(0, 5 - (updatedGroup?.members.length ?? group.members.length + 1))
    });
  });

  app.post("/api/v1/roommate/groups/:id/lock", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    const { id } = request.params as { id: string };
    const group = await prisma.roommateGroup.findUnique({ where: { id }, include: { members: true } });
    if (!group) throw notFound();
    if (!group.members.some((member) => member.userId === actor.id)) throw forbidden();
    if (group.status === "LOCKED") return ok(reply, await presentRoommateGroup(group, actor.id));
    if (![4, 5].includes(group.members.length))
      throw badRequest(`小组达到 4 或 5 人后才能锁定，当前还差 ${Math.max(0, 4 - group.members.length)} 人`);
    const memberIds = group.members.map((member) => member.userId);
    const [users, profiles, claimControl] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: memberIds }, status: "ACTIVE", deletedAt: null },
        include: { studentProfile: true, studentIdentity: true }
      }),
      prisma.roommateProfile.findMany({
        where: { userId: { in: memberIds }, status: "PUBLISHED", deletedAt: null }
      }),
      getDormClaimControl()
    ]);
    if (!claimControl.enabled) throw new HttpError(503, "DORM_CLAIM_CLOSED", claimControl.closedMessage);
    if (
      users.filter((user) => isCurrentFreshmanProfile(user.studentProfile, user.studentIdentity)).length !==
      memberIds.length
    )
      throw badRequest("所有成员都需要保持当届新生资格");
    if (profiles.length !== memberIds.length) throw badRequest("所有成员都需要保持档案发布状态");
    let claimRule: ReturnType<typeof validateDormClaimMembers>;
    try {
      claimRule = validateDormClaimMembers(dormClaimMembersFromRecords(users, profiles));
    } catch (caught) {
      throw badRequest(dormClaimValidationMessage(caught));
    }
    const outerAvailability = await getDormClaimAvailability();
    if ((outerAvailability.areas.find((area) => area.areaId === claimRule.areaId)?.remainingRooms ?? 0) <= 0)
      throw new HttpError(
        409,
        "DORM_FULL",
        `${claimRule.areaId === "hupan" ? "湖畔四人寝" : "荔园2栋五人寝"}名额已满`
      );
    const configuration = await getMatchingConfiguration();
    const groupMatch = matchGroup(await Promise.all(profiles.map(toMatchingProfile)), configuration);
    if (groupMatch.pairResults.some((pair) => !pair.result))
      throw badRequest("小组当前存在宿舍区、不再匹配关系或其他硬性冲突，不能锁定");
    const lockResult = await prisma.$transaction(async (transaction) => {
        const currentGroup = await transaction.roommateGroup.findUnique({
          where: { id },
          include: { members: { orderBy: { joinedAt: "asc" } } }
        });
        if (!currentGroup || currentGroup.deletedAt) throw notFound();
        if (currentGroup.status === "LOCKED") return { locked: true };
        if (
          currentGroup.status !== "FORMING" ||
          ![4, 5].includes(currentGroup.members.length) ||
          !currentGroup.members.some((member) => member.userId === actor.id)
        )
          throw new HttpError(409, "CONFLICT", "小组成员状态已变化，请刷新后重试");

        const controlSetting = await transaction.systemSetting.findUnique({
          where: { key: dormClaimControlKey() }
        });
        const currentControlParsed = dormClaimControlSchema.safeParse(
          parseJson(controlSetting?.valueJson, null)
        );
        const currentControl = currentControlParsed.success
          ? currentControlParsed.data
          : createDefaultDormClaimControl(env.currentFreshmanCohort);
        if (!currentControl.enabled)
          throw new HttpError(503, "DORM_CLAIM_CLOSED", currentControl.closedMessage);

        await transaction.roommateGroupMember.updateMany({
          where: { groupId: id, userId: actor.id, lockConfirmedAt: null },
          data: { lockConfirmedAt: new Date() }
        });
        const confirmations = await transaction.roommateGroupMember.findMany({
          where: { groupId: id },
          select: { userId: true, lockConfirmedAt: true }
        });
        if (
          confirmations.length !== currentGroup.members.length ||
          confirmations.some((member) => !member.lockConfirmedAt)
        )
          return { locked: false };

        const currentMemberIds = confirmations.map((member) => member.userId);
        const [currentUsers, currentProfiles] = await Promise.all([
          transaction.user.findMany({
            where: { id: { in: currentMemberIds }, status: "ACTIVE", deletedAt: null },
            include: { studentProfile: true }
          }),
          transaction.roommateProfile.findMany({
            where: { userId: { in: currentMemberIds }, status: "PUBLISHED", deletedAt: null }
          })
        ]);
        if (
          currentUsers.length !== currentMemberIds.length ||
          currentProfiles.length !== currentMemberIds.length
        )
          throw new HttpError(409, "CONFLICT", "成员身份或档案状态已经变化，请刷新后重试");
        let currentClaimRule: ReturnType<typeof validateDormClaimMembers>;
        try {
          currentClaimRule = validateDormClaimMembers(
            dormClaimMembersFromRecords(currentUsers, currentProfiles)
          );
        } catch (caught) {
          throw badRequest(dormClaimValidationMessage(caught));
        }
        const dormArea = await transaction.dormArea.findFirst({
          where: {
            cohort: env.currentFreshmanCohort,
            code: currentClaimRule.areaId,
            status: "OPEN"
          }
        });
        const groupLimit = resolveDormGroupLimit(
          dormArea ? { areaId: dormArea.code, groupLimit: dormArea.capacity } : null,
          currentClaimRule.groupSize
        );
        if (groupLimit === null)
          throw new HttpError(503, "DORM_INVENTORY_MISSING", "寝室类型名额尚未配置，请联系管理员");
        const lockedGroups = await transaction.roommateGroup.findMany({
          where: { status: "LOCKED", deletedAt: null, id: { not: id } },
          include: { members: { select: { id: true } } }
        });
        const claimedGroups = lockedGroups.filter(
          (candidate) => candidate.members.length === currentClaimRule.groupSize
        ).length;
        if (claimedGroups >= groupLimit)
          throw new HttpError(
            409,
            "DORM_FULL",
            `${currentClaimRule.areaId === "hupan" ? "湖畔四人寝" : "荔园2栋五人寝"}名额已满`
          );
        const occupiedProfiles = await transaction.roommateProfile.count({
          where: { userId: { in: currentMemberIds }, lockedGroupId: { not: null } }
        });
        if (occupiedProfiles > 0) throw badRequest("有成员已经加入其他锁定小组");
        const lockedAt = new Date();
        const groupUpdate = await transaction.roommateGroup.updateMany({
          where: { id, status: "FORMING", deletedAt: null },
          data: {
            status: "LOCKED",
            lockedAt,
            dormAreaId: currentClaimRule.areaId,
            dormRoomId: null,
            roomCode: null
          }
        });
        if (groupUpdate.count !== 1) throw new HttpError(409, "CONFLICT", "该小组状态已经变化，请刷新后重试");
        const profileResult = await transaction.roommateProfile.updateMany({
          where: { userId: { in: currentMemberIds }, lockedGroupId: null },
          data: { lockedGroupId: id }
        });
        if (profileResult.count !== currentMemberIds.length)
          throw new HttpError(409, "CONFLICT", "有成员的小组状态已经变化，请刷新后重试");
        return { locked: true };
      });
    await audit(prisma, {
      actorId: actor.id,
      action: lockResult.locked ? "ROOMMATE_GROUP_LOCK" : "ROOMMATE_GROUP_LOCK_CONFIRM",
      targetType: "RoommateGroup",
      targetId: id
    });
    const lockedGroup = await prisma.roommateGroup.findUnique({
      where: { id },
      include: { members: { orderBy: { joinedAt: "asc" } } }
    });
    return ok(reply, await presentRoommateGroup(lockedGroup!, actor.id));
  });

  app.delete("/api/v1/roommate/groups/:id/members/:userId", async (request, reply) => {
    const actor = await requireActor(request);
    await requireCurrentFreshman(actor);
    const { id, userId } = request.params as { id: string; userId: string };
    const group = await prisma.roommateGroup.findUnique({ where: { id }, include: { members: true } });
    if (!group) throw notFound();
    if (group.status === "LOCKED") throw badRequest("锁定小组不能退出");
    if (actor.id !== userId) throw forbidden("成员只能主动退出自己的小组");
    const leavingMember = group.members.find((member) => member.userId === userId);
    if (!leavingMember) throw notFound("该用户不在小组中");
    const remaining = group.members
      .filter((member) => member.userId !== userId)
      .sort((left, right) => left.joinedAt.getTime() - right.joinedAt.getTime());
    await prisma.$transaction(async (transaction) => {
      await transaction.roommateGroupMember.deleteMany({ where: { groupId: id, userId } });
      if (remaining.length < 2) {
        await transaction.roommateGroupMember.deleteMany({ where: { groupId: id } });
        await transaction.roommateGroup.update({
          where: { id },
          data: { status: "DISBANDED", deletedAt: new Date() }
        });
      } else {
        await transaction.roommateGroupMember.updateMany({
          where: { groupId: id },
          data: { role: "MEMBER", lockConfirmedAt: null }
        });
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: remaining.length < 2 ? "ROOMMATE_GROUP_DISBAND" : "ROOMMATE_GROUP_MEMBER_REMOVE",
      targetType: "RoommateGroup",
      targetId: id,
      metadata: { removedUserId: userId }
    });
    return ok(reply, {
      ok: true,
      disbanded: remaining.length < 2,
      lockConfirmationsReset: remaining.length >= 2
    });
  });

  app.get("/api/v1/organizations", async (request, reply) => {
    const query = parseWith(paginationSchema, request.query ?? {});
    const where = query.q
      ? {
          deletedAt: null,
          OR: [
            { name: { contains: query.q } },
            { shortName: { contains: query.q } },
            { description: { contains: query.q } }
          ]
        }
      : { deletedAt: null };
    const [items, total] = await Promise.all([
      prisma.organization.findMany({
        where,
        include: { _count: { select: { memberships: true, departments: true } } },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: { updatedAt: "desc" }
      }),
      prisma.organization.count({ where })
    ]);
    return ok(reply, items, { page: query.page, pageSize: query.pageSize, total });
  });

  app.post("/api/v1/organizations", async (request, reply) => {
    const actor = await requireActor(request);
    await requirePermission(actor, "platform:organizations:manage");
    const body = parseWith(organizationCreateSchema, request.body ?? {});
    const organization = await prisma.organization.create({
      data: {
        id: `org-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: body.name,
        englishName: body.englishName,
        shortName: body.shortName,
        description: body.description ?? "",
        type: body.type,
        scope: body.scope,
        themeColor: body.themeColor
      }
    });
    return ok(reply, organization);
  });

  app.get("/api/v1/organizations/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const organization = await prisma.organization.findUnique({
      where: { id },
      include: {
        departments: true,
        _count: { select: { memberships: true, workRecords: true, files: true } }
      }
    });
    if (!organization) throw notFound();
    return ok(reply, organization);
  });

  app.patch("/api/v1/organizations/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    await requirePermission(actor, "organization:manage:self", { organizationId: id });
    const body = parseWith(organizationPatchSchema, request.body ?? {});
    const organization = await prisma.organization.update({ where: { id }, data: body });
    return ok(reply, organization);
  });

  app.get("/api/v1/organizations/:id/members", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    await requirePermission(actor, "organization:members:read", { organizationId: id });
    const query = parseWith(paginationSchema, request.query ?? {});
    const members = await prisma.organizationMembership.findMany({
      where: { organizationId: id, deletedAt: null },
      include: { user: true, department: true },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      orderBy: { updatedAt: "desc" }
    });
    return ok(
      reply,
      members.map((member) => ({
        id: member.id,
        user: toPublicUser(member.user),
        department: member.department ? { id: member.department.id, name: member.department.name } : null,
        role: member.role,
        status: member.status,
        grade: member.grade,
        major: member.major,
        internalNote: can(actor, "organization:members:write", {
          organizationId: id,
          departmentId: member.departmentId
        })
          ? member.internalNote
          : undefined
      }))
    );
  });

  app.post("/api/v1/organizations/:id/members", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const body = request.body as { userId?: string; departmentId?: string; role?: string };
    if (!body.userId) throw badRequest("成员用户不能为空");
    await requirePermission(actor, "organization:members:write", {
      organizationId: id,
      departmentId: body.departmentId
    });
    const member = await prisma.organizationMembership.create({
      data: {
        id: `membership-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        organizationId: id,
        departmentId: body.departmentId ?? null,
        userId: body.userId,
        role: body.role ?? "MEMBER",
        status: "ACTIVE"
      }
    });
    return ok(reply, member);
  });

  app.patch("/api/v1/organizations/:id/members/:membershipId", async (request, reply) => {
    const actor = await requireActor(request);
    const { id, membershipId } = request.params as { id: string; membershipId: string };
    const body = parseWith(memberPatchSchema, request.body ?? {});
    await requirePermission(actor, "organization:members:write", {
      organizationId: id,
      departmentId: body.departmentId
    });
    const member = await prisma.organizationMembership.update({ where: { id: membershipId }, data: body });
    return ok(reply, member);
  });

  app.delete("/api/v1/organizations/:id/members/:membershipId", async (request, reply) => {
    const actor = await requireActor(request);
    const { id, membershipId } = request.params as { id: string; membershipId: string };
    const member = await prisma.organizationMembership.findUnique({ where: { id: membershipId } });
    await requirePermission(actor, "organization:members:write", {
      organizationId: id,
      departmentId: member?.departmentId
    });
    await prisma.organizationMembership.update({
      where: { id: membershipId },
      data: { deletedAt: new Date(), status: "DISABLED" }
    });
    return ok(reply, { ok: true });
  });

  app.get("/api/v1/organizations/:id/departments", async (request, reply) => {
    const { id } = request.params as { id: string };
    const departments = await prisma.organizationDepartment.findMany({
      where: { organizationId: id, deletedAt: null }
    });
    return ok(reply, departments);
  });

  app.post("/api/v1/organizations/:id/departments", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    await requirePermission(actor, "organization:manage:self", { organizationId: id });
    const body = request.body as { name?: string; description?: string };
    if (!body.name) throw badRequest("部门名称不能为空");
    const department = await prisma.organizationDepartment.create({
      data: {
        id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        organizationId: id,
        name: body.name,
        description: body.description
      }
    });
    return ok(reply, department);
  });

  app.get("/api/v1/organizations/:id/stats", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    await requirePermission(actor, "organization:stats:read", { organizationId: id });
    const [totalMembers, activeMembers, departments, workRecords] = await Promise.all([
      prisma.organizationMembership.count({ where: { organizationId: id, deletedAt: null } }),
      prisma.organizationMembership.count({
        where: { organizationId: id, status: "ACTIVE", deletedAt: null }
      }),
      prisma.organizationDepartment.findMany({
        where: { organizationId: id },
        include: { _count: { select: { memberships: true } } }
      }),
      prisma.workRecord.count({ where: { organizationId: id, deletedAt: null } })
    ]);
    return ok(reply, {
      totalMembers,
      activeMembers,
      departmentDistribution: departments.map((department) => ({
        name: department.name,
        count: department._count.memberships
      })),
      workRecords
    });
  });

  app.get("/api/v1/organizations/:id/audit-logs", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    await requirePermission(actor, "audit:organization:read", { organizationId: id });
    const logs = await prisma.auditLog.findMany({
      where: { OR: [{ targetId: id }, { metadataJson: { contains: id } }] },
      orderBy: { createdAt: "desc" },
      take: 50
    });
    return ok(reply, logs);
  });

  app.get("/api/v1/work-records", async (request, reply) => {
    const actor = await requireActor(request);
    const query = request.query as { organizationId?: string; q?: string };
    const organizationFilter = query.organizationId
      ? { organizationId: query.organizationId }
      : actor.platformRole === "PLATFORM_ADMIN"
        ? {}
        : { organizationId: { in: actor.memberships.map((membership) => membership.organizationId) } };
    const records = await prisma.workRecord.findMany({
      where: {
        ...organizationFilter,
        deletedAt: null,
        ...(query.q ? { title: { contains: query.q } } : {})
      },
      include: { organization: true, department: true },
      orderBy: { startAt: "desc" },
      take: 100
    });
    return ok(reply, records);
  });

  app.post("/api/v1/work-records", async (request, reply) => {
    const actor = await requireActor(request);
    const body = parseWith(workRecordSchema, request.body ?? {});
    await requirePermission(actor, "work-record:create", {
      organizationId: body.organizationId,
      departmentId: body.departmentId
    });
    const record = await prisma.workRecord.create({
      data: {
        id: `work-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        organizationId: body.organizationId,
        departmentId: body.departmentId,
        title: body.title,
        type: body.type,
        startAt: new Date(body.startAt),
        endAt: new Date(body.endAt),
        location: body.location,
        ownerId: body.ownerId ?? actor.id,
        summary: body.summary ?? "",
        outcome: body.outcome,
        followUps: body.followUps,
        visibility: body.visibility,
        createdById: actor.id,
        participants: {
          create: body.participantIds.map((userId, index) => ({
            id: `work-participant-${Date.now()}-${index}`,
            userId
          }))
        }
      }
    });
    return ok(reply, record);
  });

  app.get("/api/v1/work-records/export.csv", async (request, reply) => {
    const actor = await requireActor(request);
    const records = await prisma.workRecord.findMany({
      where:
        actor.platformRole === "PLATFORM_ADMIN"
          ? { deletedAt: null }
          : {
              deletedAt: null,
              organizationId: { in: actor.memberships.map((membership) => membership.organizationId) }
            },
      orderBy: { startAt: "desc" },
      take: 200
    });
    const csv = ["id,title,type,startAt,endAt,organizationId"].concat(
      records.map((record) =>
        [
          record.id,
          record.title,
          record.type,
          record.startAt.toISOString(),
          record.endAt.toISOString(),
          record.organizationId
        ].join(",")
      )
    );
    return reply.header("content-type", "text/csv; charset=utf-8").send(csv.join("\n"));
  });

  app.get("/api/v1/work-records/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const record = await prisma.workRecord.findUnique({
      where: { id },
      include: { participants: true, organization: true, department: true }
    });
    if (!record) throw notFound();
    await requirePermission(actor, "organization:members:read", { organizationId: record.organizationId });
    return ok(reply, record);
  });

  app.patch("/api/v1/work-records/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const existing = await prisma.workRecord.findUnique({ where: { id } });
    if (!existing) throw notFound();
    await requirePermission(actor, "work-record:create", {
      organizationId: existing.organizationId,
      departmentId: existing.departmentId
    });
    const body = request.body as AnyObject;
    const record = await prisma.workRecord.update({
      where: { id },
      data: {
        title: body.title,
        summary: body.summary,
        outcome: body.outcome,
        followUps: body.followUps,
        updatedById: actor.id
      }
    });
    return ok(reply, record);
  });

  app.delete("/api/v1/work-records/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const existing = await prisma.workRecord.findUnique({ where: { id } });
    if (!existing) throw notFound();
    await requirePermission(actor, "work-record:create", {
      organizationId: existing.organizationId,
      departmentId: existing.departmentId
    });
    await prisma.workRecord.update({ where: { id }, data: { deletedAt: new Date(), status: "ARCHIVED" } });
    return ok(reply, { ok: true });
  });

  app.get("/api/v1/files", async (request, reply) => {
    const actor = await requireActor(request);
    const files = await prisma.fileAsset.findMany({
      where:
        actor.platformRole === "PLATFORM_ADMIN"
          ? {}
          : {
              OR: [
                { uploaderId: actor.id },
                { organizationId: { in: actor.memberships.map((membership) => membership.organizationId) } },
                { organizationId: null }
              ]
            },
      include: { organization: true, uploader: true },
      orderBy: { updatedAt: "desc" },
      take: 100
    });
    return ok(
      reply,
      files
        .filter((file) => canReadFile(actor, file))
        .map((file) => ({ ...file, uploader: toPublicUser(file.uploader) }))
    );
  });

  app.post("/api/v1/files/upload", async (request, reply) => {
    const actor = await requireActor(request);
    let upload: { safeName: string; provider: string; storageKey: string; checksum: string; size: number };
    let mimeType = "application/octet-stream";
    const contentType = request.headers["content-type"] ?? "";
    if (typeof contentType === "string" && contentType.includes("multipart/form-data")) {
      const file = await request.file();
      if (!file) throw badRequest("请选择文件");
      const buffer = await file.toBuffer();
      mimeType = file.mimetype;
      const provider = buffer.byteLength > env.largeFileThresholdMb * 1024 * 1024 ? nasStorage : localStorage;
      upload = await provider.upload({ originalName: file.filename, mimeType, buffer });
    } else {
      const body = request.body as {
        filename?: string;
        mimeType?: string;
        size?: number;
        organizationId?: string;
      };
      const buffer = Buffer.from(`Demo file placeholder for ${body.filename ?? "unnamed"}`);
      mimeType = body.mimeType ?? "text/plain";
      upload = await localStorage.upload({
        originalName: body.filename ?? "demo.txt",
        mimeType,
        buffer,
        organizationId: body.organizationId
      });
    }
    const body = (request.body ?? {}) as AnyObject;
    const asset = await prisma.fileAsset.create({
      data: {
        id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        filename: upload.safeName,
        displayName: upload.safeName,
        mimeType,
        size: upload.size,
        checksum: upload.checksum,
        storageProvider: upload.provider,
        storageKey: upload.storageKey,
        organizationId: body.organizationId ?? null,
        folderId: body.folderId ?? null,
        uploaderId: actor.id,
        visibility: body.visibility ?? "PRIVATE",
        metadataJson: json({ demo: true, uploadedVia: "api" })
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "FILE_UPLOAD",
      targetType: "FileAsset",
      targetId: asset.id
    });
    return ok(reply, asset);
  });

  app.get("/api/v1/files/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const file = await prisma.fileAsset.findUnique({
      where: { id },
      include: { organization: true, uploader: true, permissions: true }
    });
    if (!file) throw notFound();
    if (!canReadFile(actor, file)) throw forbidden();
    return ok(reply, { ...file, uploader: toPublicUser(file.uploader) });
  });

  app.patch("/api/v1/files/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const body = parseWith(filePatchSchema, request.body ?? {});
    const file = await prisma.fileAsset.findUnique({ where: { id } });
    if (!file) throw notFound();
    if (
      !can(actor, "files:permission:manage", { organizationId: file.organizationId ?? undefined }) &&
      file.uploaderId !== actor.id
    ) {
      throw forbidden();
    }
    const updated = await prisma.fileAsset.update({ where: { id }, data: body });
    await audit(prisma, { actorId: actor.id, action: "FILE_PATCH", targetType: "FileAsset", targetId: id });
    return ok(reply, updated);
  });

  app.delete("/api/v1/files/:id", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const file = await prisma.fileAsset.findUnique({ where: { id } });
    if (!file) throw notFound();
    if (
      !can(actor, "files:permission:manage", { organizationId: file.organizationId ?? undefined }) &&
      file.uploaderId !== actor.id
    )
      throw forbidden();
    await prisma.fileAsset.update({ where: { id }, data: { status: "DELETED", deletedAt: new Date() } });
    await audit(prisma, { actorId: actor.id, action: "FILE_DELETE", targetType: "FileAsset", targetId: id });
    return ok(reply, { ok: true });
  });

  app.post("/api/v1/files/:id/restore", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const file = await prisma.fileAsset.findUnique({ where: { id } });
    if (!file) throw notFound();
    if (!can(actor, "files:permission:manage", { organizationId: file.organizationId ?? undefined }))
      throw forbidden();
    const restored = await prisma.fileAsset.update({
      where: { id },
      data: { status: "ACTIVE", deletedAt: null }
    });
    return ok(reply, restored);
  });

  app.post("/api/v1/files/:id/download-token", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    const file = await prisma.fileAsset.findUnique({ where: { id } });
    if (!file) throw notFound();
    if (!canReadFile(actor, file)) throw forbidden();
    const token = downloadTokens.create(id, actor.id);
    await writeAuditIfSensitive(actor, "FILE_DOWNLOAD_TOKEN", "FileAsset", id, {
      provider: file.storageProvider
    });
    return ok(reply, { token, expiresInSeconds: 300, downloadUrl: `/api/v1/files/download/${token}` });
  });

  app.get("/api/v1/files/download/:token", async (request, reply) => {
    const { token } = request.params as { token: string };
    const payload = downloadTokens.consume(token);
    if (!payload) throw unauthorized("下载链接已失效");
    const file = await prisma.fileAsset.findUnique({ where: { id: payload.fileId } });
    if (!file) throw notFound();
    const buffer = file.storageProvider === "LOCAL" ? await localStorage.read(file.storageKey) : null;
    return reply
      .header("content-type", file.mimeType)
      .header("content-disposition", `attachment; filename="${encodeURIComponent(file.filename)}"`)
      .send(buffer ?? Buffer.from(`Demo download for ${file.displayName}. Provider=${file.storageProvider}`));
  });

  app.get("/api/v1/storage/health", async (_request, reply) => {
    return ok(reply, {
      providers: [
        await localStorage.healthCheck(),
        await nasStorage.healthCheck(),
        await cloudStorage.healthCheck()
      ],
      largeFileThresholdMb: env.largeFileThresholdMb
    });
  });

  app.get("/api/v1/notifications", async (request, reply) => {
    const actor = await requireActor(request);
    const notifications = await prisma.notification.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    return ok(reply, notifications, { unread: notifications.filter((item) => !item.readAt).length });
  });

  app.post("/api/v1/notifications/:id/read", async (request, reply) => {
    const actor = await requireActor(request);
    const { id } = request.params as { id: string };
    await prisma.notification.updateMany({ where: { id, userId: actor.id }, data: { readAt: new Date() } });
    return ok(reply, { ok: true });
  });

  app.post("/api/v1/notifications/read-all", async (request, reply) => {
    const actor = await requireActor(request);
    await prisma.notification.updateMany({
      where: { userId: actor.id, readAt: null },
      data: { readAt: new Date() }
    });
    return ok(reply, { ok: true });
  });

  app.get("/api/v1/admin/freshman-activation-codes", async (request, reply) => {
    await requireAdminPermission(request, "admin:students:read");
    const requestedStatus = String((request.query as { status?: string }).status || "ALL").toUpperCase();
    const rows = await prisma.freshmanActivationCode.findMany({
      where:
        requestedStatus === "ALL"
          ? { cohort: env.currentFreshmanCohort }
          : { cohort: env.currentFreshmanCohort, status: requestedStatus },
      orderBy: { createdAt: "desc" },
      take: 200
    });
    return ok(
      reply,
      rows.map(({ codeHash: _codeHash, ...row }) => row)
    );
  });

  app.post("/api/v1/admin/freshman-activation-codes", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:students:write");
    requireRecentAdminReauthentication(session);
    const body = parseWith(adminFreshmanActivationCodeCreateSchema, request.body ?? {});
    if (env.otpHashSecret.length < 24)
      throw new HttpError(503, "SERVICE_NOT_CONFIGURED", "新生激活码管理暂不可用");
    const nameNormalized = normalizeStudentName(body.realName);
    let eligibility = await prisma.freshmanEligibility.findUnique({
      where: { studentNumber: body.studentNumber }
    });
    if (eligibility && eligibility.nameNormalized !== nameNormalized)
      throw new HttpError(409, "CONFLICT", "该学号已对应其他姓名，请先核对新生名单");
    if (eligibility?.boundUserId)
      throw new HttpError(409, "CONFLICT", "该新生资格已经绑定微信，不能再次生成激活码");
    if (!eligibility) {
      eligibility = await prisma.freshmanEligibility.create({
        data: {
          id: `freshman-eligibility-${body.studentNumber}`,
          studentNumber: body.studentNumber,
          realName: body.realName,
          nameNormalized,
          phoneHash: hashFreshmanActivationCode(`ELIGIBILITY-${body.studentNumber}`, env.otpHashSecret),
          cohort: env.currentFreshmanCohort,
          residentialCollege: "致仁书院",
          active: true,
          source: "ADMIN_ACTIVATION_CODE"
        }
      });
    } else {
      eligibility = await prisma.freshmanEligibility.update({
        where: { id: eligibility.id },
        data: {
          active: true,
          expiresAt: null,
          realName: body.realName,
          nameNormalized
        }
      });
    }

    await prisma.freshmanActivationCode.updateMany({
      where: { eligibilityId: eligibility.id, status: "ACTIVE" },
      data: { status: "REVOKED" }
    });
    const activationCode = generateFreshmanActivationCode();
    const now = new Date();
    const record = await prisma.freshmanActivationCode.create({
      data: {
        id: `freshman-activation-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        eligibilityId: eligibility.id,
        studentNumber: eligibility.studentNumber,
        realName: eligibility.realName,
        nameNormalized: eligibility.nameNormalized,
        cohort: env.currentFreshmanCohort,
        codeHash: hashFreshmanActivationCode(activationCode, env.otpHashSecret),
        expiresAt: new Date(now.getTime() + body.expiresInDays * 24 * 60 * 60 * 1000),
        createdById: actor.id,
        reason: body.reason
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "FRESHMAN_ACTIVATION_CODE_CREATE",
      targetType: "FreshmanActivationCode",
      targetId: record.id,
      metadata: { studentNumber: record.studentNumber, expiresAt: record.expiresAt }
    });
    const { codeHash: _codeHash, ...safeRecord } = record;
    return ok(reply, { record: safeRecord, activationCode });
  });

  app.post("/api/v1/admin/freshman-activation-codes/:id/revoke", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:students:write");
    requireRecentAdminReauthentication(session);
    const body = parseWith(adminFreshmanActivationCodeRevokeSchema, request.body ?? {});
    const { id } = request.params as { id: string };
    const revoked = await prisma.freshmanActivationCode.updateMany({
      where: { id, status: "ACTIVE" },
      data: { status: "REVOKED" }
    });
    if (revoked.count !== 1) throw new HttpError(409, "CONFLICT", "激活码不存在、已使用或已经撤销");
    await audit(prisma, {
      actorId: actor.id,
      action: "FRESHMAN_ACTIVATION_CODE_REVOKE",
      targetType: "FreshmanActivationCode",
      targetId: id,
      metadata: { reason: body.reason }
    });
    return ok(reply, { ok: true });
  });

  app.get("/api/v1/admin/freshman-verification-reviews", async (request, reply) => {
    await requireAdminPermission(request, "admin:students:read");
    const requestedStatus = String((request.query as { status?: string }).status || "PENDING").toUpperCase();
    const reviews = await prisma.freshmanVerificationReview.findMany({
      where: requestedStatus === "ALL" ? undefined : { status: requestedStatus },
      include: { user: { select: { displayName: true, status: true } } },
      orderBy: { createdAt: "desc" }
    });
    const studentNumbers = [...new Set(reviews.map((review) => review.studentNumber))];
    const eligibilityRows = studentNumbers.length
      ? await prisma.freshmanEligibility.findMany({ where: { studentNumber: { in: studentNumbers } } })
      : [];
    const eligibilityByStudentNumber = new Map(eligibilityRows.map((row) => [row.studentNumber, row]));
    return ok(
      reply,
      reviews.map((review) => {
        const studentEligibility = eligibilityByStudentNumber.get(review.studentNumber) ?? null;
        const eligibility =
          studentEligibility?.nameNormalized === review.nameNormalized ? studentEligibility : null;
        return {
          id: review.id,
          userId: review.userId,
          userDisplayName: review.user.displayName,
          studentNumber: review.studentNumber,
          realName: review.realName,
          reason: review.reason,
          status: review.status,
          reviewNote: review.reviewNote,
          reviewedById: review.reviewedById,
          submittedAt: review.createdAt.toISOString(),
          reviewedAt: review.reviewedAt?.toISOString(),
          eligibilityMatched: Boolean(eligibility),
          eligibilityActive: Boolean(
            eligibility?.active &&
              eligibility.cohort === env.currentFreshmanCohort &&
              (!eligibility.expiresAt || eligibility.expiresAt > new Date())
          ),
          eligibilityBound: Boolean(eligibility?.boundUserId && eligibility.boundUserId !== review.userId)
        };
      })
    );
  });

  app.post("/api/v1/admin/freshman-verification-reviews/:id", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:students:write");
    requireRecentAdminReauthentication(session);
    const { id: reviewId } = request.params as { id: string };
    const body = parseWith(freshmanManualReviewDecisionSchema, request.body ?? {});
    const review = await prisma.freshmanVerificationReview.findUnique({ where: { id: reviewId } });
    if (!review || review.status !== "PENDING")
      throw new HttpError(409, "CONFLICT", "该人工复核申请已被处理");
    let manualOverride = false;
    let approvedEligibilityId: string | null = null;
    let eligibilityPreviousState: AnyObject | null = null;

    if (body.decision === "REJECT") {
      const rejected = await prisma.freshmanVerificationReview.updateMany({
        where: { id: reviewId, status: "PENDING" },
        data: {
          status: "REJECTED",
          reviewedById: actor.id,
          reviewNote: body.reviewNote,
          reviewedAt: new Date()
        }
      });
      if (rejected.count !== 1) throw new HttpError(409, "CONFLICT", "该人工复核申请已被其他管理员处理");
    } else {
      const claimed = await prisma.freshmanVerificationReview.updateMany({
        where: { id: reviewId, status: "PENDING" },
        data: { status: "REVIEWING", reviewedById: actor.id }
      });
      if (claimed.count !== 1) throw new HttpError(409, "CONFLICT", "该人工复核申请已被其他管理员处理");
      let rollbackEligibility = async () => undefined;
      try {
        let eligibility = await prisma.freshmanEligibility.findFirst({
          where: {
            studentNumber: review.studentNumber,
            nameNormalized: review.nameNormalized,
            cohort: env.currentFreshmanCohort,
            active: true,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
          }
        });
        if (!eligibility) {
          const existingEligibility = await prisma.freshmanEligibility.findUnique({
            where: { studentNumber: review.studentNumber }
          });
          if (existingEligibility?.boundUserId && existingEligibility.boundUserId !== review.userId) {
            throw new HttpError(409, "CONFLICT", "该学号的新生资格已绑定其他微信，不能人工覆盖");
          }
          manualOverride = true;
          const sameStudentName = existingEligibility?.nameNormalized === review.nameNormalized;
          eligibilityPreviousState = existingEligibility
            ? {
                active: existingEligibility.active,
                cohort: existingEligibility.cohort,
                source: existingEligibility.source,
                expiresAt: existingEligibility.expiresAt
              }
            : null;
          if (existingEligibility) {
            eligibility = await prisma.freshmanEligibility.update({
              where: { id: existingEligibility.id },
              data: {
                realName: review.realName,
                nameNormalized: review.nameNormalized,
                cohort: env.currentFreshmanCohort,
                residentialCollege: "致仁书院",
                active: true,
                expiresAt: null,
                source: "ADMIN_REVIEW",
                ...(!sameStudentName ? { emailHash: null, phoneHash: null, phoneLast4: null } : {})
              }
            });
            rollbackEligibility = async () => {
              await prisma.freshmanEligibility.update({
                where: { id: existingEligibility.id },
                data: {
                  realName: existingEligibility.realName,
                  nameNormalized: existingEligibility.nameNormalized,
                  emailHash: existingEligibility.emailHash,
                  phoneHash: existingEligibility.phoneHash,
                  phoneLast4: existingEligibility.phoneLast4,
                  cohort: existingEligibility.cohort,
                  residentialCollege: existingEligibility.residentialCollege,
                  active: existingEligibility.active,
                  expiresAt: existingEligibility.expiresAt,
                  source: existingEligibility.source,
                  importedAt: existingEligibility.importedAt
                }
              });
            };
          } else {
            const createdEligibilityId = `freshman-eligibility-admin-review-${review.id}`;
            eligibility = await prisma.freshmanEligibility.create({
              data: {
                id: createdEligibilityId,
                studentNumber: review.studentNumber,
                realName: review.realName,
                nameNormalized: review.nameNormalized,
                cohort: env.currentFreshmanCohort,
                residentialCollege: "致仁书院",
                active: true,
                source: "ADMIN_REVIEW"
              }
            });
            rollbackEligibility = async () => {
              await prisma.freshmanEligibility.deleteMany({
                where: { id: createdEligibilityId, boundUserId: null }
              });
            };
          }
        }
        approvedEligibilityId = eligibility.id;
        await bindFreshmanEligibility(review.userId, eligibility, "ADMIN_REVIEW");
        await prisma.freshmanVerificationReview.update({
          where: { id: reviewId },
          data: {
            status: "APPROVED",
            eligibilityId: eligibility.id,
            reviewedById: actor.id,
            reviewNote: body.reviewNote,
            reviewedAt: new Date()
          }
        });
      } catch (caught) {
        await rollbackEligibility().catch(() => undefined);
        await prisma.freshmanVerificationReview
          .updateMany({
            where: { id: reviewId, status: "REVIEWING", reviewedById: actor.id },
            data: { status: "PENDING", reviewedById: null }
          })
          .catch(() => undefined);
        throw caught;
      }
    }

    await notifications.notify({
      userId: review.userId,
      type: "FRESHMAN_VERIFICATION_REVIEW",
      title: body.decision === "APPROVE" ? "新生身份复核已通过" : "新生身份复核未通过",
      body:
        body.decision === "APPROVE"
          ? "你已完成当届新生认证，可以继续填写并发布匹配档案。"
          : `管理员说明：${body.reviewNote}`,
      linkType: "FRESHMAN_VERIFICATION",
      linkId: reviewId
    });
    await audit(prisma, {
      actorId: actor.id,
      action: body.decision === "APPROVE" ? "FRESHMAN_REVIEW_APPROVE" : "FRESHMAN_REVIEW_REJECT",
      targetType: "FreshmanVerificationReview",
      targetId: reviewId,
      metadata: {
        status: body.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        ...(body.decision === "APPROVE"
          ? { eligibilityId: approvedEligibilityId, manualOverride, eligibilityPreviousState }
          : {})
      }
    });
    return ok(reply, await prisma.freshmanVerificationReview.findUnique({ where: { id: reviewId } }));
  });

  app.get("/api/v1/admin/students", async (request, reply) => {
    const { session } = await requireAdminPermission(request, "admin:students:read");
    const query = request.query as {
      q?: string;
      cohort?: string;
      verificationStatus?: string;
      profileStatus?: string;
      groupStatus?: string;
      offset?: string;
      limit?: string;
    };
    const canReadSensitive = !session || session.permissions.includes("admin:students:sensitive:read");
    const [users, memberships] = await Promise.all([
      prisma.user.findMany({
        where: { deletedAt: null, role: "STUDENT" },
        include: {
          adminAccount: true,
          studentIdentity: true,
          studentProfile: true,
          roommateProfile: true
        },
        orderBy: { updatedAt: "desc" },
        take: 500
      }),
      prisma.roommateGroupMember.findMany({
        include: { group: true },
        where: { group: { deletedAt: null } }
      })
    ]);
    const groupStatusByUserId = new Map(
      memberships.map((membership) => [membership.userId, membership.group.status])
    );
    const q = query.q?.trim().toLocaleLowerCase();
    const allRecords = users
      .filter((user) => {
        if (user.adminAccount) return false;
        if (
          q &&
          !user.displayName.toLocaleLowerCase().includes(q) &&
          !user.studentIdentity?.studentNumber.includes(q)
        )
          return false;
        if (
          query.cohort &&
          user.studentIdentity?.cohort !== query.cohort &&
          user.studentProfile?.freshmanCohort !== query.cohort
        )
          return false;
        if (query.verificationStatus && user.studentProfile?.verificationStatus !== query.verificationStatus)
          return false;
        if (query.profileStatus && user.roommateProfile?.status !== query.profileStatus) return false;
        const groupStatus =
          groupStatusByUserId.get(user.id) || (user.roommateProfile?.lockedGroupId ? "LOCKED" : "UNGROUPED");
        if (query.groupStatus && groupStatus !== query.groupStatus) return false;
        return true;
      })
      .map((user) => {
        const answers = normalizeRoommateAnswers(
          parseJson<RoommateAnswers>(user.roommateProfile?.answersJson, {})
        );
        return {
          userId: user.id,
          studentNumber: user.studentIdentity?.studentNumber ?? null,
          displayName: user.studentIdentity?.realName ?? user.studentProfile?.realName ?? user.displayName,
          province: answers.province ?? user.studentProfile?.province ?? null,
          gender: answers.gender ?? user.studentProfile?.gender ?? null,
          cohort: user.studentIdentity?.cohort ?? user.studentProfile?.freshmanCohort ?? null,
          verificationStatus: user.studentProfile?.verificationStatus ?? "UNVERIFIED",
          accountStatus: user.status,
          profileStatus: user.roommateProfile?.status ?? null,
          groupStatus:
            groupStatusByUserId.get(user.id) ||
            (user.roommateProfile?.lockedGroupId ? "LOCKED" : "UNGROUPED"),
          preferredAreas: answers.preferredAreas ?? [],
          updatedAt: user.updatedAt,
          ...(canReadSensitive
            ? {
                contactSettings: normalizeContactSettings(
                  parseJson(user.studentProfile?.contactSettingsJson, {})
                )
              }
            : {})
        };
      });
    const offset = Math.max(0, Math.floor(Number(query.offset) || 0));
    const limit = Math.min(500, Math.max(1, Math.floor(Number(query.limit) || 500)));
    const records = allRecords.slice(offset, offset + limit);
    return ok(reply, records, { total: allRecords.length, offset, limit });
  });

  app.get("/api/v1/admin/students/:id", async (request, reply) => {
    const { session } = await requireAdminPermission(request, "admin:students:read");
    const { id } = request.params as { id: string };
    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        adminAccount: true,
        studentIdentity: true,
        studentProfile: true,
        roommateProfile: true,
        notifications: { orderBy: { createdAt: "desc" }, take: 20 }
      }
    });
    if (!user || user.role !== "STUDENT" || user.adminAccount) throw notFound();
    const canReadSensitive = !session || session.permissions.includes("admin:students:sensitive:read");
    return ok(reply, {
      user: toPublicUser(user),
      identity: user.studentIdentity
        ? {
            studentNumber: user.studentIdentity.studentNumber,
            realName: user.studentIdentity.realName,
            cohort: user.studentIdentity.cohort,
            verificationMethod: user.studentIdentity.verificationMethod,
            status: user.studentIdentity.status,
            phoneLast4: canReadSensitive ? user.studentIdentity.phoneLast4 : null,
            idCardLast4: canReadSensitive ? user.studentIdentity.idCardLast4 : null,
            verifiedAt: user.studentIdentity.verifiedAt
          }
        : null,
      studentProfile: user.studentProfile
        ? {
            verificationStatus: user.studentProfile.verificationStatus,
            freshmanCohort: user.studentProfile.freshmanCohort,
            province: user.studentProfile.province,
            gender: user.studentProfile.gender,
            campusEmailMasked: user.studentProfile.campusEmailMasked,
            verifiedAt: user.studentProfile.verifiedAt,
            ...(canReadSensitive
              ? {
                  contactSettings: normalizeContactSettings(
                    parseJson(user.studentProfile.contactSettingsJson, {})
                  )
                }
              : {})
          }
        : null,
      roommateProfile: user.roommateProfile
        ? {
            id: user.roommateProfile.id,
            status: user.roommateProfile.status,
            schemaVersion: user.roommateProfile.schemaVersion,
            answers: canReadSensitive
              ? normalizeRoommateAnswers(parseJson(user.roommateProfile.answersJson, {}))
              : filterRoommateProfile(toRoommateProfile(user.roommateProfile, {}), {}).answers,
            lockedGroupId: user.roommateProfile.lockedGroupId,
            updatedAt: user.roommateProfile.updatedAt
          }
        : null,
      notifications: user.notifications
    });
  });

  app.patch("/api/v1/admin/students/:id", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:students:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const body = parseWith(adminStudentPatchSchema, request.body ?? {});
    const before = await prisma.user.findUnique({
      where: { id },
      include: {
        adminAccount: true,
        studentIdentity: true,
        studentProfile: true,
        roommateProfile: true
      }
    });
    if (!before || before.role !== "STUDENT" || before.adminAccount) throw notFound();

    if (body.studentNumber === null)
      throw badRequest("不能直接清除学号；如需撤销资格，请停用身份或将认证状态设为已过期");
    if (body.verificationStatus === "DEMO_VERIFIED" && (env.nodeEnv === "production" || !before.isDemo))
      throw badRequest("正式学生不能设置为 Demo 认证状态");

    const eligibility = body.studentNumber
      ? await prisma.freshmanEligibility.findFirst({
          where: {
            studentNumber: body.studentNumber,
            active: true,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
          }
        })
      : null;
    const changingStudentNumber =
      Boolean(body.studentNumber) && body.studentNumber !== before.studentIdentity?.studentNumber;
    if (changingStudentNumber && !eligibility)
      throw badRequest("该学号不在有效的新生资格名单中，不能直接绑定");
    if (body.studentNumber) {
      const collision = await prisma.studentIdentity.findUnique({
        where: { studentNumber: body.studentNumber }
      });
      if (collision && collision.userId !== id) throw new HttpError(409, "CONFLICT", "该学号已绑定其他账号");
      const emailHash = changingStudentNumber
        ? eligibility?.emailHash
        : (before.studentIdentity?.campusEmailHash ?? eligibility?.emailHash);
      if (emailHash) {
        const emailCollision = await prisma.studentIdentity.findUnique({
          where: { campusEmailHash: emailHash }
        });
        if (emailCollision && emailCollision.userId !== id)
          throw new HttpError(409, "CONFLICT", "该校园邮箱已绑定其他账号");
      }
      const phoneHash = changingStudentNumber
        ? eligibility?.phoneHash
        : (before.studentIdentity?.phoneHash ?? eligibility?.phoneHash);
      if (phoneHash) {
        const phoneCollision = await prisma.studentIdentity.findUnique({ where: { phoneHash } });
        if (phoneCollision && phoneCollision.userId !== id)
          throw new HttpError(409, "CONFLICT", "该手机号已绑定其他账号");
      }
      const idCardHash = changingStudentNumber
        ? eligibility?.idCardHash
        : (before.studentIdentity?.idCardHash ?? eligibility?.idCardHash);
      if (idCardHash) {
        const idCardCollision = await prisma.studentIdentity.findUnique({ where: { idCardHash } });
        if (idCardCollision && idCardCollision.userId !== id)
          throw new HttpError(409, "CONFLICT", "该身份信息已绑定其他账号");
      }
    }

    const nextCohort =
      body.cohort === undefined
        ? (before.studentIdentity?.cohort ?? before.studentProfile?.freshmanCohort ?? null)
        : body.cohort;
    const nextAccountStatus = body.accountStatus ?? before.status;
    const nextVerificationStatus =
      body.cohort === null && body.verificationStatus === undefined
        ? "EXPIRED"
        : (body.verificationStatus ?? before.studentProfile?.verificationStatus ?? "UNVERIFIED");
    const resolvedCampusEmailHash = changingStudentNumber
      ? eligibility?.emailHash
      : (before.studentIdentity?.campusEmailHash ?? eligibility?.emailHash);
    const resolvedPhoneHash = changingStudentNumber
      ? eligibility?.phoneHash
      : (before.studentIdentity?.phoneHash ?? eligibility?.phoneHash);
    const resolvedPhoneLast4 = changingStudentNumber
      ? eligibility?.phoneLast4
      : (before.studentIdentity?.phoneLast4 ?? eligibility?.phoneLast4);
    const resolvedIdCardHash = changingStudentNumber
      ? eligibility?.idCardHash
      : (before.studentIdentity?.idCardHash ?? eligibility?.idCardHash);
    const resolvedIdCardLast4 = changingStudentNumber
      ? eligibility?.idCardLast4
      : (before.studentIdentity?.idCardLast4 ?? eligibility?.idCardLast4);
    const resolvedRealName =
      (changingStudentNumber ? eligibility?.realName : before.studentIdentity?.realName) ??
      eligibility?.realName ??
      before.studentProfile?.realName ??
      before.displayName;
    if (
      ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus) &&
      (!nextCohort || nextAccountStatus !== "ACTIVE" || (!before.studentIdentity && !body.studentNumber))
    )
      throw badRequest("设置已认证状态前必须绑定有效学号、届别，并保持账号启用");

    if ((body.profileStatus || body.answers) && !before.roommateProfile)
      throw badRequest("该学生尚未创建匹配档案，不能直接修改档案状态或答案");
    const previousContacts = normalizeContactSettings(
      parseJson(before.studentProfile?.contactSettingsJson, {})
    );
    const nextContacts = body.contactSettings
      ? normalizeContactSettingsForStorage(body.contactSettings, previousContacts)
      : previousContacts;
    if (body.profileStatus === "PUBLISHED") {
      if (!["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus))
        throw badRequest("只有已认证学生的档案可以发布");
      const publishAnswers = body.answers
        ? normalizeRoommateAnswers(body.answers)
        : normalizeRoommateAnswers(parseJson(before.roommateProfile?.answersJson, {}));
      if (!publishAnswers.province || !publishAnswers.gender)
        throw badRequest("发布档案前必须填写省份和性别");
    }

    await prisma.$transaction(async (transaction) => {
      if (body.displayName || body.accountStatus) {
        await transaction.user.update({
          where: { id },
          data: {
            displayName: body.displayName,
            status: body.accountStatus
          }
        });
      }
      if (body.studentNumber && (before.studentIdentity || eligibility)) {
        const cohort =
          typeof body.cohort === "string"
            ? body.cohort
            : (before.studentIdentity?.cohort ?? eligibility?.cohort ?? env.currentFreshmanCohort);
        await transaction.studentIdentity.upsert({
          where: { userId: id },
          create: {
            id: `student-identity-${id}`,
            userId: id,
            studentNumber: body.studentNumber,
            realName: resolvedRealName,
            campusEmailHash: resolvedCampusEmailHash,
            campusEmailMasked: before.studentProfile?.campusEmailMasked,
            idCardHash: resolvedIdCardHash,
            idCardLast4: resolvedIdCardLast4,
            phoneHash: resolvedPhoneHash,
            phoneLast4: resolvedPhoneLast4,
            cohort,
            verificationMethod: eligibility?.idCardHash ? "ID_CARD" : "LEGACY_EMAIL",
            status: body.cohort === null || nextAccountStatus !== "ACTIVE" ? "DISABLED" : "ACTIVE",
            verifiedAt: ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? (before.studentIdentity?.verifiedAt ?? before.studentProfile?.verifiedAt ?? new Date())
              : before.studentIdentity?.verifiedAt
          },
          update: {
            studentNumber: body.studentNumber,
            realName: resolvedRealName,
            campusEmailHash: resolvedCampusEmailHash,
            idCardHash: resolvedIdCardHash,
            idCardLast4: resolvedIdCardLast4,
            phoneHash: resolvedPhoneHash,
            phoneLast4: resolvedPhoneLast4,
            cohort,
            verificationMethod: eligibility?.idCardHash
              ? "ID_CARD"
              : before.studentIdentity?.verificationMethod,
            status: body.cohort === null || nextAccountStatus !== "ACTIVE" ? "DISABLED" : "ACTIVE",
            verifiedAt: ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? (before.studentIdentity?.verifiedAt ?? before.studentProfile?.verifiedAt ?? new Date())
              : undefined
          }
        });
      } else if (before.studentIdentity && (body.cohort !== undefined || body.accountStatus !== undefined)) {
        await transaction.studentIdentity.update({
          where: { userId: id },
          data: {
            cohort: typeof body.cohort === "string" ? body.cohort : undefined,
            status: body.cohort === null || nextAccountStatus !== "ACTIVE" ? "DISABLED" : "ACTIVE"
          }
        });
      }
      if (
        body.verificationStatus !== undefined ||
        body.cohort !== undefined ||
        body.contactSettings !== undefined ||
        body.answers !== undefined
      ) {
        const studentNumber = body.studentNumber ?? before.studentIdentity?.studentNumber;
        const campusEmailHash = resolvedCampusEmailHash;
        const campusEmailMasked =
          before.studentProfile?.campusEmailMasked ??
          (studentNumber
            ? `${studentNumber.slice(0, 2)}****${studentNumber.slice(-2)}@mail.sustech.edu.cn`
            : undefined);
        await transaction.studentProfile.upsert({
          where: { userId: id },
          create: {
            id: `student-profile-${id}`,
            userId: id,
            realName: resolvedRealName,
            verificationStatus: nextVerificationStatus,
            freshmanCohort: nextCohort,
            province: body.answers?.province ?? before.studentProfile?.province,
            gender: body.answers?.gender ?? before.studentProfile?.gender,
            campusEmailHash: ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? campusEmailHash
              : undefined,
            campusEmailMasked,
            phoneLast4: resolvedPhoneLast4,
            verificationMethod: eligibility?.idCardHash
              ? "ID_CARD"
              : before.studentIdentity?.verificationMethod,
            verifiedAt: ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? (before.studentProfile?.verifiedAt ?? new Date())
              : undefined,
            contactSettingsJson: json(nextContacts)
          },
          update: {
            realName: resolvedRealName,
            verificationStatus: nextVerificationStatus,
            freshmanCohort: nextCohort,
            province: body.answers?.province ?? before.studentProfile?.province,
            gender: body.answers?.gender ?? before.studentProfile?.gender,
            campusEmailHash: ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? campusEmailHash
              : undefined,
            campusEmailMasked,
            phoneLast4: resolvedPhoneLast4,
            verificationMethod: eligibility?.idCardHash
              ? "ID_CARD"
              : before.studentIdentity?.verificationMethod,
            verifiedAt: ["VERIFIED", "DEMO_VERIFIED"].includes(nextVerificationStatus)
              ? (before.studentProfile?.verifiedAt ?? new Date())
              : undefined,
            contactSettingsJson: body.contactSettings ? json(nextContacts) : undefined
          }
        });
      }
      if (before.roommateProfile && (body.profileStatus || body.answers)) {
        await transaction.roommateProfile.update({
          where: { userId: id },
          data: {
            status: body.profileStatus,
            answersJson: body.answers
              ? json({ ...normalizeRoommateAnswers(body.answers), residentialCollege: "致仁书院" })
              : undefined
          }
        });
      }
    });
    const after = await prisma.user.findUnique({
      where: { id },
      include: { studentIdentity: true, studentProfile: true, roommateProfile: true }
    });
    await prisma.adminChangeSnapshot.create({
      data: {
        id: `admin-change-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        actorId: actor.id,
        targetType: "Student",
        targetId: id,
        reason: body.reason,
        beforeJson: json(before),
        afterJson: json(after)
      }
    });
    await notifications.notify({
      userId: id,
      type: "ADMIN_PROFILE_CHANGE",
      title: "管理员更新了你的资料",
      body: `变更原因：${body.reason}`,
      linkType: "roommate-profile",
      linkId: id
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "ADMIN_STUDENT_UPDATE",
      targetType: "User",
      targetId: id,
      metadata: { reason: body.reason }
    });
    return ok(reply, { ok: true, userId: id });
  });

  app.get("/api/v1/admin/analytics", async (request, reply) => {
    await requireAdminPermission(request, "admin:analytics:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    const profiles = await prisma.roommateProfile.findMany({
      where: { deletedAt: null },
      include: { user: { include: { studentIdentity: true, studentProfile: true } } }
    });
    const cohortProfiles = profiles.filter(
      (profile) =>
        profile.user.studentIdentity?.cohort === cohort ||
        profile.user.studentProfile?.freshmanCohort === cohort
    );
    const answers = cohortProfiles.map((profile) => ({
      profile,
      answers: normalizeRoommateAnswers(parseJson(profile.answersJson, {}))
    }));
    const dormDemand = new Map<string, { preferred: number; acceptable: number }>();
    const optionDistributions = new Map<string, Map<string, number>>();
    for (const item of answers) {
      for (const area of item.answers.preferredAreas ?? []) {
        const current = dormDemand.get(area) ?? { preferred: 0, acceptable: 0 };
        current.preferred += 1;
        dormDemand.set(area, current);
      }
      for (const area of item.answers.acceptableAreas ?? []) {
        const current = dormDemand.get(area) ?? { preferred: 0, acceptable: 0 };
        current.acceptable += 1;
        dormDemand.set(area, current);
      }
      for (const [field, value] of Object.entries(item.answers)) {
        const distribution = optionDistributions.get(field) ?? new Map<string, number>();
        const options =
          typeof value === "string" && ["province", "gender", "mbtiType"].includes(field)
            ? [value]
            : value && typeof value === "object" && "optionIds" in value
              ? [
                  ...(value as { optionIds: string[] }).optionIds,
                  ...(value as { customTags: string[] }).customTags.map((tag) => `自定义:${tag}`)
                ]
              : [];
        for (const option of options) {
          distribution.set(option, (distribution.get(option) ?? 0) + 1);
        }
        if (options.length > 0) optionDistributions.set(field, distribution);
      }
    }
    const [eligible, verified, pendingInvitations, formingGroups, lockedGroups, dormAreas] =
      await Promise.all([
        prisma.freshmanEligibility.count({ where: { cohort, active: true } }),
        prisma.studentIdentity.count({ where: { cohort, status: "ACTIVE" } }),
        prisma.matchInvitation.count({ where: { status: "PENDING" } }),
        prisma.roommateGroup.count({ where: { status: "FORMING", deletedAt: null } }),
        prisma.roommateGroup.count({ where: { status: "LOCKED", deletedAt: null } }),
        prisma.dormArea.findMany({ where: { cohort }, orderBy: { sortOrder: "asc" } })
      ]);
    return ok(reply, {
      cohort,
      funnel: {
        eligible,
        verified,
        draft: cohortProfiles.filter((profile) => profile.status === "DRAFT").length,
        published: cohortProfiles.filter((profile) => profile.status === "PUBLISHED").length,
        pendingInvitations,
        formingGroups,
        lockedGroups
      },
      dormDemand: dormAreas.map((area) => ({
        ...area,
        groupLimit: area.capacity,
        capacity: area.capacity * (area.code === "liyuan" ? 5 : 4),
        preferredCount: dormDemand.get(area.code)?.preferred ?? 0,
        acceptableCount: dormDemand.get(area.code)?.acceptable ?? 0,
        capacityGap:
          area.capacity * (area.code === "liyuan" ? 5 : 4) -
          (dormDemand.get(area.code)?.preferred ?? 0)
      })),
      optionDistributions: Object.fromEntries(
        [...optionDistributions].map(([field, values]) => [field, Object.fromEntries(values)])
      )
    });
  });

  app.get("/api/v1/admin/roles", async (request, reply) => {
    await requireAdminPermission(request, "admin:roles:read");
    const [roles, accounts, rootAccountId] = await Promise.all([
      prisma.adminRole.findMany({ orderBy: [{ immutable: "desc" }, { name: "asc" }] }),
      prisma.adminAccount.findMany({
        include: {
          user: { include: { authIdentities: true } },
          roleBindings: { include: { role: true } }
        },
        orderBy: { createdAt: "asc" }
      }),
      rootAdminAccountId(prisma)
    ]);
    return ok(reply, {
      roles: roles.map((role) => ({
        ...role,
        permissions: parseJson(role.permissionsJson, [])
      })),
      accounts: accounts.map((account) => ({
        id: account.id,
        username: account.username,
        displayName: account.user.displayName,
        status: account.status,
        isRoot: account.id === rootAccountId,
        identityTypes: account.user.authIdentities
          .map((identity) =>
            identity.provider === "ADMIN_CAMPUS_EMAIL_HMAC"
              ? "CAMPUS_EMAIL"
              : identity.provider === "ADMIN_WECHAT_HMAC"
                ? "WECHAT"
                : null
          )
          .filter((value): value is AdminIdentityType => Boolean(value)),
        lastLoginAt: account.lastLoginAt,
        roles: account.roleBindings.map((binding) => ({
          id: binding.role.id,
          name: binding.role.name,
          systemRole: binding.role.systemRole
        }))
      }))
    });
  });

  app.post("/api/v1/admin/accounts", async (request, reply) => {
    const { actor, session } = await requireRootAdmin(request);
    const body = parseWith(adminAccountCreateSchema, request.body ?? {});
    const roles = await prisma.adminRole.findMany({ where: { id: { in: body.roleIds } } });
    if (roles.length !== body.roleIds.length) throw badRequest("包含不存在的管理员角色");
    if (
      !canDelegateAdminPermissions(session.permissions, [
        ...new Set(roles.flatMap((role) => parseJson<AdminPermissionCode[]>(role.permissionsJson, [])))
      ])
    ) {
      throw forbidden("不能授予自身未持有的管理员权限");
    }

    const provider = adminIdentityProvider(body.identifierType);
    const identityHash = hashAdminIdentifier(
      body.identifierType,
      body.identifier,
      env.adminIdentityHashPepper
    );
    const [existingUsername, existingIdentity] = await Promise.all([
      prisma.adminAccount.findUnique({ where: { username: body.username } }),
      prisma.authIdentity.findUnique({
        where: { provider_providerUserId: { provider, providerUserId: identityHash } }
      })
    ]);
    if (existingUsername) throw badRequest("该管理员用户名已经存在");
    if (existingIdentity) throw badRequest("该邮箱或微信号已经绑定管理员账号");

    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const userId = `admin-user-${nonce}`;
    const accountId = `admin-account-${nonce}`;
    const totpSecret = generateTotpSecret();
    await prisma.$transaction(async (transaction) => {
      await transaction.user.create({
        data: {
          id: userId,
          displayName: body.displayName,
          role: "STUDENT",
          status: "ACTIVE",
          isDemo: false
        }
      });
      await transaction.authIdentity.create({
        data: {
          id: `admin-identity-${nonce}`,
          userId,
          provider,
          providerUserId: identityHash
        }
      });
      await transaction.adminAccount.create({
        data: {
          id: accountId,
          userId,
          username: body.username,
          passwordHash: hashAdminPassword(body.initialPassword),
          totpSecretEncrypted: encryptAdminSecret(totpSecret, env.adminTotpEncryptionKey),
          status: "ACTIVE",
          roleBindings: {
            create: body.roleIds.map((roleId, index) => ({
              id: `admin-binding-${nonce}-${index}`,
              roleId
            }))
          }
        }
      });
    });

    await audit(prisma, {
      actorId: actor.id,
      action: "ADMIN_ACCOUNT_CREATE",
      targetType: "AdminAccount",
      targetId: accountId,
      metadata: {
        identifierType: body.identifierType,
        roleIds: body.roleIds,
        reason: body.reason
      }
    });
    const response: AdminAccountProvisionResult = {
      account: {
        id: accountId,
        username: body.username,
        displayName: body.displayName,
        identityType: body.identifierType,
        identityMasked: maskAdminIdentifier(body.identifierType, body.identifier),
        roles: roles.map((role) => ({
          id: role.id,
          name: role.name,
          systemRole:
            role.systemRole as AdminAccountProvisionResult["account"]["roles"][number]["systemRole"],
          permissions: parseJson<AdminPermissionCode[]>(role.permissionsJson, []),
          immutable: role.immutable,
          createdAt: role.createdAt.toISOString(),
          updatedAt: role.updatedAt.toISOString()
        }))
      },
      setup: {
        totpSecret,
        totpUri: adminTotpUri(body.username, totpSecret)
      }
    };
    return ok(reply, response);
  });

  app.post("/api/v1/admin/roles", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:roles:write");
    requireRecentAdminReauthentication(session);
    const body = parseWith(adminRoleCreateSchema, request.body ?? {});
    const granterPermissions = session?.permissions ?? ADMIN_PERMISSION_CODES;
    if (!canDelegateAdminPermissions(granterPermissions, body.permissions))
      throw forbidden("不能创建包含自身未持有权限的角色");
    const role = await prisma.adminRole.create({
      data: {
        id: `admin-role-custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: body.name,
        permissionsJson: json([...new Set(body.permissions)]),
        immutable: false
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "ADMIN_ROLE_CREATE",
      targetType: "AdminRole",
      targetId: role.id
    });
    return ok(reply, { ...role, permissions: body.permissions });
  });

  app.put("/api/v1/admin/accounts/:id/roles", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:roles:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const body = parseWith(adminRoleBindingSchema, {
      ...(request.body as object),
      accountId: id
    });
    const account = await prisma.adminAccount.findUnique({
      where: { id },
      include: { roleBindings: { include: { role: true } } }
    });
    if (!account) throw notFound();
    const protectedRootAccountId = await rootAdminAccountId(prisma);
    if (id === protectedRootAccountId) throw forbidden("受保护的最高管理员角色不可修改");
    const roles = await prisma.adminRole.findMany({ where: { id: { in: body.roleIds } } });
    if (roles.length !== body.roleIds.length) throw badRequest("包含不存在的管理员角色");
    const requestedPermissions = [
      ...new Set(roles.flatMap((role) => parseJson<AdminPermissionCode[]>(role.permissionsJson, [])))
    ];
    const granterPermissions = session?.permissions ?? ADMIN_PERMISSION_CODES;
    if (!canDelegateAdminPermissions(granterPermissions, requestedPermissions))
      throw forbidden("不能授予自身未持有的管理员权限");
    const currentRoleIds = new Set(account.roleBindings.map((binding) => binding.roleId));
    if (session?.accountId === id && body.roleIds.some((roleId) => !currentRoleIds.has(roleId)))
      throw forbidden("不能为自己增加管理员角色");
    if (roles.some((role) => role.systemRole === "SUPER_ADMIN") && session) {
      const actorIsSuper = Boolean(
        await prisma.adminRoleBinding.findFirst({
          where: {
            accountId: session.accountId,
            role: { systemRole: "SUPER_ADMIN" }
          }
        })
      );
      if (!actorIsSuper) throw forbidden("只有超级管理员可以授予超级管理员角色");
    }
    const hadSuper = account.roleBindings.some((binding) => binding.role.systemRole === "SUPER_ADMIN");
    const keepsSuper = roles.some((role) => role.systemRole === "SUPER_ADMIN");
    if (hadSuper && !keepsSuper) {
      const superRole = await prisma.adminRole.findFirst({ where: { systemRole: "SUPER_ADMIN" } });
      const superCount = superRole
        ? await prisma.adminRoleBinding.count({
            where: { roleId: superRole.id, account: { status: "ACTIVE" } }
          })
        : 0;
      if (superCount <= 1) throw badRequest("不能移除最后一名超级管理员");
    }
    await prisma.$transaction([
      prisma.adminRoleBinding.deleteMany({ where: { accountId: id } }),
      prisma.adminRoleBinding.createMany({
        data: body.roleIds.map((roleId, index) => ({
          id: `admin-binding-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
          accountId: id,
          roleId
        }))
      })
    ]);
    await audit(prisma, {
      actorId: actor.id,
      action: "ADMIN_ROLE_BINDINGS_UPDATE",
      targetType: "AdminAccount",
      targetId: id,
      metadata: { roleIds: body.roleIds, reason: body.reason }
    });
    return ok(reply, { ok: true });
  });

  async function ensureQuestionnaireRetainsUsedOptions(definition: QuestionnaireDefinition): Promise<void> {
    const published = await prisma.questionnaireConfigVersion.findFirst({
      where: { cohort: definition.cohort, status: "PUBLISHED" },
      orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }]
    });
    if (!published) return;
    const current = questionnaireDefinitionSchema.safeParse(parseJson(published.definitionJson, {}));
    if (!current.success) return;
    const profiles = await prisma.roommateProfile.findMany({
      where: { deletedAt: null },
      select: { answersJson: true }
    });
    const used = collectUsedQuestionnaireOptionIds(
      profiles.map((profile) => normalizeRoommateAnswers(parseJson(profile.answersJson, {})))
    );
    const removed = findRemovedUsedQuestionnaireOptions(
      current.data as QuestionnaireDefinition,
      definition,
      used
    );
    if (removed.length > 0) {
      throw badRequest("已被学生答案引用的选项 ID 不能删除，请将选项设为退役", {
        removed
      });
    }
    for (const currentGroup of current.data.groups) {
      const nextGroup = definition.groups.find((group) => group.key === currentGroup.key);
      for (const retired of currentGroup.options.filter((option) => Boolean(option.retiredAt))) {
        if (nextGroup?.options.find((option) => option.id === retired.id)?.enabled)
          throw badRequest("已经发布退役的选项不能重新启用", {
            groupKey: currentGroup.key,
            optionId: retired.id
          });
      }
    }
  }

  app.get("/api/v1/admin/questionnaires", async (request, reply) => {
    await requireAdminPermission(request, "admin:questionnaires:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    const versions = await prisma.questionnaireConfigVersion.findMany({
      where: { cohort },
      orderBy: { createdAt: "desc" }
    });
    return ok(
      reply,
      versions.map((version) => ({
        id: version.id,
        version: version.version,
        cohort: version.cohort,
        status: version.status,
        definition: parseJson(version.definitionJson, {}),
        publishedAt: version.publishedAt,
        updatedAt: version.updatedAt
      }))
    );
  });

  app.post("/api/v1/admin/questionnaires", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:questionnaires:write");
    const definition = parseWith(questionnaireDefinitionSchema, {
      ...(request.body as object),
      status: "DRAFT"
    });
    await ensureQuestionnaireRetainsUsedOptions(definition as QuestionnaireDefinition);
    const existing = await prisma.questionnaireConfigVersion.findUnique({
      where: { version_cohort: { version: definition.version, cohort: definition.cohort } }
    });
    if (existing) throw badRequest("同届别的该问卷版本已经存在");
    const record = await prisma.questionnaireConfigVersion.create({
      data: {
        id: `questionnaire-${definition.cohort}-${definition.version}-${Date.now()}`,
        version: definition.version,
        cohort: definition.cohort,
        status: "DRAFT",
        definitionJson: json(definition),
        createdById: actor.id
      }
    });
    return ok(reply, record);
  });

  app.put("/api/v1/admin/questionnaires/:id", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:questionnaires:write");
    const { id } = request.params as { id: string };
    const target = await prisma.questionnaireConfigVersion.findUnique({ where: { id } });
    if (!target) throw notFound();
    if (target.status !== "DRAFT") throw badRequest("只有草稿问卷可以编辑");
    const definition = parseWith(questionnaireDefinitionSchema, {
      ...(request.body as object),
      version: target.version,
      cohort: target.cohort,
      status: "DRAFT"
    });
    await ensureQuestionnaireRetainsUsedOptions(definition as QuestionnaireDefinition);
    const updated = await prisma.questionnaireConfigVersion.update({
      where: { id },
      data: { definitionJson: json(definition) }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "QUESTIONNAIRE_CONFIG_UPDATE",
      targetType: "QuestionnaireConfigVersion",
      targetId: id
    });
    return ok(reply, updated);
  });

  app.post("/api/v1/admin/questionnaires/:id/publish", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:questionnaires:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const target = await prisma.questionnaireConfigVersion.findUnique({ where: { id } });
    if (!target) throw notFound();
    const definition = parseWith(questionnaireDefinitionSchema, parseJson(target.definitionJson, {}));
    await ensureQuestionnaireRetainsUsedOptions(definition as QuestionnaireDefinition);
    const now = new Date();
    const publishedDefinition = {
      ...definition,
      status: "PUBLISHED" as const,
      publishedAt: now.toISOString()
    };
    await prisma.$transaction([
      prisma.questionnaireConfigVersion.updateMany({
        where: { cohort: target.cohort, status: "PUBLISHED", id: { not: id } },
        data: { status: "ARCHIVED", archivedAt: now }
      }),
      prisma.questionnaireConfigVersion.update({
        where: { id },
        data: {
          status: "PUBLISHED",
          definitionJson: json(publishedDefinition),
          publishedAt: now,
          publishedById: actor.id,
          archivedAt: null
        }
      })
    ]);
    await audit(prisma, {
      actorId: actor.id,
      action: "QUESTIONNAIRE_CONFIG_PUBLISH",
      targetType: "QuestionnaireConfigVersion",
      targetId: id
    });
    return ok(reply, { ok: true, id });
  });

  app.get("/api/v1/admin/runtime-configs", async (request, reply) => {
    await requireAdminPermission(request, "admin:matching:read");
    await getPublishedRuntimeConfiguration();
    return ok(reply, await getRuntimeConfigurationVersions());
  });

  app.post("/api/v1/admin/runtime-configs", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:matching:write");
    const body = (request.body || {}) as AnyObject;
    await getPublishedRuntimeConfiguration();
    const existing = await getRuntimeConfigurationVersions();
    const revision = Math.max(0, ...existing.map((item) => item.revision)) + 1;
    const candidate = normalizeRuntimeConfiguration(
      (body.configuration || body) as Partial<AppRuntimeConfiguration>,
      env.currentFreshmanCohort
    );
    const configuration = parseWith(appRuntimeConfigurationSchema, {
      ...candidate,
      schemaVersion: 1,
      revision,
      cohort: env.currentFreshmanCohort,
      status: "DRAFT"
    });
    const record = await prisma.systemSetting.create({
      data: {
        id: `setting-runtime-config-${revision}`,
        key: `runtime.config.${revision}`,
        valueJson: json(configuration),
        description: `小程序云端运行配置 v${revision}`
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "RUNTIME_CONFIG_CREATE",
      targetType: "SystemSetting",
      targetId: record.id
    });
    return ok(reply, { ...record, ...configuration });
  });

  app.put("/api/v1/admin/runtime-configs/:id", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:matching:write");
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as AnyObject;
    const target = await prisma.systemSetting.findUnique({ where: { id } });
    if (!target || !target.key.startsWith("runtime.config.")) throw notFound();
    const current = parseRuntimeConfiguration(parseJson(target.valueJson, null));
    if (!current) throw badRequest("运行配置内容无效");
    if (current.status !== "DRAFT") throw badRequest("只有草稿运行配置可以编辑");
    const candidate = normalizeRuntimeConfiguration(
      (body.configuration || body) as Partial<AppRuntimeConfiguration>,
      env.currentFreshmanCohort
    );
    const configuration = parseWith(appRuntimeConfigurationSchema, {
      ...candidate,
      schemaVersion: 1,
      revision: current.revision,
      cohort: env.currentFreshmanCohort,
      status: "DRAFT"
    });
    const updated = await prisma.systemSetting.update({
      where: { id },
      data: { valueJson: json(configuration) }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "RUNTIME_CONFIG_UPDATE",
      targetType: "SystemSetting",
      targetId: id
    });
    return ok(reply, { ...updated, ...configuration });
  });

  async function publishRuntimeConfiguration(
    request: FastifyRequest,
    reply: FastifyReply,
    action: "RUNTIME_CONFIG_PUBLISH" | "RUNTIME_CONFIG_ROLLBACK"
  ) {
    const { actor } = await requireAdminPermission(request, "admin:matching:write");
    const { id } = request.params as { id: string };
    const target = await prisma.systemSetting.findUnique({ where: { id } });
    if (!target || !target.key.startsWith("runtime.config.")) throw notFound();
    const selected = parseRuntimeConfiguration(parseJson(target.valueJson, null));
    if (!selected) throw badRequest("运行配置内容无效，不能发布");
    if (action === "RUNTIME_CONFIG_ROLLBACK" && selected.status !== "ARCHIVED")
      throw badRequest("只能回滚到历史运行配置");
    const records = await prisma.systemSetting.findMany({
      where: { key: { startsWith: "runtime.config." } }
    });
    for (const record of records) {
      const configuration = parseRuntimeConfiguration(parseJson(record.valueJson, null));
      if (
        configuration &&
        record.id !== id &&
        configuration.cohort === env.currentFreshmanCohort &&
        configuration.status === "PUBLISHED"
      )
        await prisma.systemSetting.update({
          where: { id: record.id },
          data: { valueJson: json({ ...configuration, status: "ARCHIVED" }) }
        });
    }
    const published = { ...selected, status: "PUBLISHED" as const };
    await prisma.systemSetting.update({
      where: { id },
      data: { valueJson: json(published) }
    });
    await audit(prisma, {
      actorId: actor.id,
      action,
      targetType: "SystemSetting",
      targetId: id
    });
    return ok(reply, published);
  }

  app.post("/api/v1/admin/runtime-configs/:id/publish", (request, reply) =>
    publishRuntimeConfiguration(request, reply, "RUNTIME_CONFIG_PUBLISH")
  );
  app.post("/api/v1/admin/runtime-configs/:id/rollback", (request, reply) =>
    publishRuntimeConfiguration(request, reply, "RUNTIME_CONFIG_ROLLBACK")
  );

  app.get("/api/v1/admin/matching-configs", async (request, reply) => {
    await requireAdminPermission(request, "admin:matching:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    const versions = await prisma.matchingConfigVersion.findMany({
      where: { cohort },
      orderBy: { createdAt: "desc" }
    });
    return ok(
      reply,
      versions.map((version) => ({
        id: version.id,
        version: version.version,
        cohort: version.cohort,
        status: version.status,
        configuration: parseJson(version.configurationJson, defaultMatchingConfiguration),
        publishedAt: version.publishedAt,
        updatedAt: version.updatedAt
      }))
    );
  });

  app.post("/api/v1/admin/matching-configs", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:matching:write");
    const configuration = parseWith(matchingConfigurationSchema, {
      ...(request.body as object),
      status: "DRAFT"
    });
    const existing = await prisma.matchingConfigVersion.findUnique({
      where: { version_cohort: { version: configuration.version, cohort: configuration.cohort } }
    });
    if (existing) throw badRequest("同届别的该匹配配置版本已经存在");
    const record = await prisma.matchingConfigVersion.create({
      data: {
        id: `matching-config-${configuration.cohort}-${configuration.version}-${Date.now()}`,
        version: configuration.version,
        cohort: configuration.cohort,
        status: "DRAFT",
        configurationJson: json(configuration),
        createdById: actor.id
      }
    });
    return ok(reply, record);
  });

  app.put("/api/v1/admin/matching-configs/:id", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:matching:write");
    const { id } = request.params as { id: string };
    const target = await prisma.matchingConfigVersion.findUnique({ where: { id } });
    if (!target) throw notFound();
    if (target.status !== "DRAFT") throw badRequest("只有草稿匹配配置可以编辑");
    const configuration = parseWith(matchingConfigurationSchema, {
      ...(request.body as object),
      version: target.version,
      cohort: target.cohort,
      status: "DRAFT"
    });
    const updated = await prisma.matchingConfigVersion.update({
      where: { id },
      data: { configurationJson: json(configuration) }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "MATCHING_CONFIG_UPDATE",
      targetType: "MatchingConfigVersion",
      targetId: id
    });
    return ok(reply, updated);
  });

  app.post("/api/v1/admin/matching-configs/preview", async (request, reply) => {
    await requireAdminPermission(request, "admin:matching:write");
    const configuration = parseWith(matchingConfigurationSchema, request.body ?? {});
    const rows = await prisma.roommateProfile.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      include: {
        user: {
          include: {
            studentProfile: true,
            studentIdentity: true
          }
        }
      },
      take: 500
    });
    const cohortRows = rows
      .filter(
        (row) =>
          row.user.status === "ACTIVE" &&
          isFreshmanProfileForCohort(row.user.studentProfile, row.user.studentIdentity, configuration.cohort)
      )
      .slice(0, 80);
    const profiles = await Promise.all(cohortRows.map(toMatchingProfile));
    const scores: number[] = [];
    for (let left = 0; left < profiles.length; left += 1) {
      for (let right = left + 1; right < profiles.length; right += 1) {
        const result = matchProfiles(profiles[left]!, profiles[right]!, configuration);
        if (result) scores.push(result.score);
      }
    }
    scores.sort((a, b) => a - b);
    return ok(reply, {
      profileCount: profiles.length,
      compatiblePairCount: scores.length,
      averageScore: scores.length
        ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
        : 0,
      minimumScore: scores[0] ?? null,
      medianScore: scores[Math.floor(scores.length / 2)] ?? null,
      maximumScore: scores.at(-1) ?? null
    });
  });

  async function publishMatchingConfiguration(request: FastifyRequest, reply: FastifyReply, action: string) {
    const { actor, session } = await requireAdminPermission(request, "admin:matching:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const target = await prisma.matchingConfigVersion.findUnique({ where: { id } });
    if (!target) throw notFound();
    const configuration = parseWith(matchingConfigurationSchema, parseJson(target.configurationJson, {}));
    const now = new Date();
    await prisma.$transaction([
      prisma.matchingConfigVersion.updateMany({
        where: { cohort: target.cohort, status: "PUBLISHED", id: { not: id } },
        data: { status: "ARCHIVED", archivedAt: now }
      }),
      prisma.matchingConfigVersion.update({
        where: { id },
        data: {
          status: "PUBLISHED",
          configurationJson: json({ ...configuration, status: "PUBLISHED", publishedAt: now.toISOString() }),
          publishedAt: now,
          publishedById: actor.id,
          archivedAt: null
        }
      })
    ]);
    await audit(prisma, {
      actorId: actor.id,
      action,
      targetType: "MatchingConfigVersion",
      targetId: id
    });
    return ok(reply, { ok: true, id });
  }

  app.post("/api/v1/admin/matching-configs/:id/publish", (request, reply) =>
    publishMatchingConfiguration(request, reply, "MATCHING_CONFIG_PUBLISH")
  );
  app.post("/api/v1/admin/matching-configs/:id/rollback", (request, reply) =>
    publishMatchingConfiguration(request, reply, "MATCHING_CONFIG_ROLLBACK")
  );

  app.get("/api/v1/admin/dorm-areas", async (request, reply) => {
    await requireAdminPermission(request, "admin:allocation:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
      const areas = await prisma.dormArea.findMany({
        where: { cohort, code: { in: ["hupan", "liyuan"] } },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
      });
    return ok(
      reply,
      areas.map((area) => ({ ...area, groupLimit: area.capacity }))
    );
  });

  app.get("/api/v1/admin/dorm-arrangement", async (request, reply) => {
    await requireAdminPermission(request, "admin:allocation:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    const setting = await prisma.systemSetting.findUnique({
      where: { key: `dorm.arrangement.${cohort}` }
    });
    if (!setting) return ok(reply, null);
    const parsed = dormArrangementSnapshotSchema.safeParse(parseJson(setting.valueJson, null));
    if (!parsed.success) throw new Error("Stored dorm arrangement snapshot is invalid");
    return ok(reply, parsed.data);
  });

  app.get("/api/v1/admin/dorm-availability", async (request, reply) => {
    await requireAdminPermission(request, "admin:allocation:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    return ok(reply, await getDormClaimAvailability(cohort));
  });

  app.get("/api/v1/admin/dorm-claim-control", async (request, reply) => {
    await requireAdminPermission(request, "admin:allocation:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    return ok(reply, await getDormClaimControl(cohort));
  });

  app.put("/api/v1/admin/dorm-claim-control", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:allocation:write");
    const body = parseWith(dormClaimControlPatchSchema, request.body ?? {});
    const current = await getDormClaimControl();
    const next = dormClaimControlSchema.parse({
      ...current,
      ...body,
      updatedAt: new Date().toISOString(),
      updatedById: actor.id
    });
    await prisma.systemSetting.upsert({
      where: { key: dormClaimControlKey() },
      create: {
        id: `setting-dorm-claim-control-${env.currentFreshmanCohort}`,
        key: dormClaimControlKey(),
        valueJson: json(next),
        description: "抢宿舍即时开关"
      },
      update: { valueJson: json(next) }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "DORM_CLAIM_CONTROL_UPDATE",
      targetType: "SystemSetting",
      targetId: dormClaimControlKey(),
      metadata: { enabled: next.enabled }
    });
    return ok(reply, next);
  });

  app.put("/api/v1/admin/dorm-areas/:id", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:allocation:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const body = parseWith(dormAreaPatchSchema, request.body ?? {});
    const previous = await prisma.dormArea.findUnique({ where: { id } });
    if (!previous) throw notFound("宿舍类型不存在");
    const nextGroupLimit = body.groupLimit ?? body.capacity ?? previous.capacity;
    const groupSize = previous.code === "hupan" ? 4 : previous.code === "liyuan" ? 5 : null;
    if (groupSize) {
      const lockedGroups = await prisma.roommateGroup.findMany({
        where: { status: "LOCKED", deletedAt: null },
        include: { members: { select: { id: true } } }
      });
      const usedGroups = lockedGroups.filter((group) => group.members.length === groupSize).length;
      if (nextGroupLimit < usedGroups)
        throw badRequest(`上限不能低于当前已锁定的 ${usedGroups} 个${groupSize}人小组`);
    }
    const area = await prisma.dormArea.update({
      where: { id },
      data: {
        name: body.name?.trim(),
        capacity: nextGroupLimit,
        status: body.status,
        sortOrder: body.sortOrder,
        notes: body.notes
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "DORM_AREA_UPDATE",
      targetType: "DormArea",
      targetId: id
    });
    return ok(reply, { ...area, groupLimit: area.capacity });
  });

  app.get("/api/v1/admin/feature-flags", async (request, reply) => {
    await requireAdminPermission(request, "admin:matching:read");
    return ok(reply, await getFeatureFlags());
  });

  app.put("/api/v1/admin/feature-flags", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:matching:write");
    requireRecentAdminReauthentication(session);
    const current = await getFeatureFlags();
    const raw = parseWith(featureFlagsPatchSchema, request.body ?? {});
    const next: FeatureFlags = {
      roommateMatching: raw.roommateMatching ?? current.roommateMatching,
      organizations: raw.organizations ?? current.organizations,
      workRecords: raw.workRecords ?? current.workRecords,
      files: raw.files ?? current.files,
      notifications: raw.notifications ?? current.notifications
    };
    await prisma.systemSetting.upsert({
      where: { key: "feature.flags" },
      create: {
        id: "setting-feature-flags",
        key: "feature.flags",
        valueJson: json(next),
        description: "用户端功能开关"
      },
      update: { valueJson: json(next) }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "FEATURE_FLAGS_UPDATE",
      targetType: "SystemSetting",
      targetId: "feature.flags"
    });
    return ok(reply, next);
  });

  type AllocationConstraints = {
    lockedGroups: string[][];
    pinnedPairs: Array<[string, string]>;
    forbiddenPairs: Array<[string, string]>;
  };

  function allocationConstraints(value: string): AllocationConstraints {
    const parsed = parseJson<Partial<AllocationConstraints>>(value, {});
    return {
      lockedGroups: Array.isArray(parsed.lockedGroups) ? parsed.lockedGroups : [],
      pinnedPairs: Array.isArray(parsed.pinnedPairs) ? parsed.pinnedPairs : [],
      forbiddenPairs: Array.isArray(parsed.forbiddenPairs) ? parsed.forbiddenPairs : []
    };
  }

  function assertAllocationConstraints(memberGroups: string[][], constraints: AllocationConstraints) {
    const groupByUserId = new Map<string, number>();
    memberGroups.forEach((members, groupIndex) => {
      for (const userId of members) groupByUserId.set(userId, groupIndex);
    });
    for (const [left, right] of constraints.forbiddenPairs) {
      const groupIndex = groupByUserId.get(left);
      if (groupIndex !== undefined && groupIndex === groupByUserId.get(right))
        throw badRequest("分组违反禁止搭档约束", { userIds: [left, right] });
    }
    for (const [left, right] of constraints.pinnedPairs) {
      const leftGroup = groupByUserId.get(left);
      const rightGroup = groupByUserId.get(right);
      if ((leftGroup !== undefined || rightGroup !== undefined) && leftGroup !== rightGroup)
        throw badRequest("分组违反指定搭档约束", { userIds: [left, right] });
    }
    for (const lockedMembers of constraints.lockedGroups) {
      const groupIndexes = lockedMembers
        .map((userId) => groupByUserId.get(userId))
        .filter((groupIndex): groupIndex is number => groupIndex !== undefined);
      if (
        groupIndexes.length > 0 &&
        (groupIndexes.length !== lockedMembers.length || new Set(groupIndexes).size !== 1)
      )
        throw badRequest("分组拆散了已锁定约束中的学生", {
          userIds: lockedMembers
        });
    }
  }

  app.get("/api/v1/admin/allocation-proposals", async (request, reply) => {
    await requireAdminPermission(request, "admin:allocation:read");
    const cohort = (request.query as { cohort?: string }).cohort ?? env.currentFreshmanCohort;
    const proposals = await prisma.allocationProposal.findMany({
      where: { cohort },
      include: { groups: { orderBy: { sortOrder: "asc" } } },
      orderBy: { createdAt: "desc" }
    });
    const proposalMemberIds = [
      ...new Set(
        proposals.flatMap((proposal) => [
          ...proposal.groups.flatMap((group) => parseJson<string[]>(group.memberIdsJson, [])),
          ...parseJson<string[]>(proposal.unassignedUserIdsJson, [])
        ])
      )
    ];
    const proposalUsers = await prisma.user.findMany({
      where: { id: { in: proposalMemberIds } },
      include: { studentIdentity: true, studentProfile: true, roommateProfile: true }
    });
    const proposalUsersById = new Map(proposalUsers.map((user) => [user.id, user]));
    const proposalMember = (userId: string) => {
      const user = proposalUsersById.get(userId);
      const answers = normalizeRoommateAnswers(parseJson(user?.roommateProfile?.answersJson, {}));
      return {
        userId,
        studentNumber: user?.studentIdentity?.studentNumber ?? null,
        realName:
          user?.studentIdentity?.realName ?? user?.studentProfile?.realName ?? user?.displayName ?? userId,
        maskedPhone: user?.studentIdentity?.phoneLast4 ? `*******${user.studentIdentity.phoneLast4}` : null,
        province: user?.studentProfile?.province ?? answers.province ?? null,
        gender: user?.studentProfile?.gender ?? answers.gender ?? null,
        mbtiType: answers.mbtiType ?? null,
        intendedMajor: answers.intendedMajor ?? null,
        preferredAreas: answers.preferredAreas ?? [],
        acceptableAreas: answers.acceptableAreas ?? []
      };
    };
    return ok(
      reply,
      proposals.map((proposal) => ({
        id: proposal.id,
        cohort: proposal.cohort,
        status: proposal.status,
        configurationVersion: proposal.configurationVersion,
        dormArrangementId: proposal.dormArrangementId,
        score: proposal.score,
        unassignedUserIds: parseJson(proposal.unassignedUserIdsJson, []),
        unassignedMembers: parseJson<string[]>(proposal.unassignedUserIdsJson, []).map(proposalMember),
        constraints: parseJson(proposal.constraintsJson, {}),
        createdAt: proposal.createdAt,
        confirmedAt: proposal.confirmedAt,
        groups: proposal.groups.map((group) => {
          const memberIds = parseJson<string[]>(group.memberIdsJson, []);
          const members = memberIds.map(proposalMember);
          return {
            id: group.id,
            memberIds,
            members,
            averageScore: group.averageScore,
            lowestPairScore: group.lowestPairScore,
            objectiveScore: group.objectiveScore,
            dormAreaIntersection: parseJson(group.dormAreaIntersectionJson, []),
            dormPreferenceSummary: summarizeDormAreaPreferences(members),
            recommendedDorm: storedDormRecommendation(group.recommendedDormJson),
            assignedDormArea: group.assignedDormArea,
            assignedDormRoomId: group.assignedDormRoomId,
            roomCode: group.roomCode,
            warnings: parseJson(group.warningsJson, [])
          };
        })
      }))
    );
  });

  app.post("/api/v1/admin/allocation-proposals", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:allocation:write");
    const body = parseWith(allocationProposalRequestSchema, request.body ?? {});
    const configuration = await getMatchingConfiguration(body.cohort);
    const rows = await prisma.roommateProfile.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      include: { user: { include: { studentProfile: true, studentIdentity: true } } }
    });
    const cohortRows = rows.filter(
      (row) =>
        row.user.status === "ACTIVE" &&
        isFreshmanProfileForCohort(row.user.studentProfile, row.user.studentIdentity, body.cohort)
    );
    const profiles = await Promise.all(cohortRows.map(toMatchingProfile));
    const eligibleIds = new Set(profiles.map((profile) => profile.userId));
    const constrainedIds = new Set([
      ...body.lockedGroups.flat(),
      ...body.pinnedPairs.flat(),
      ...body.forbiddenPairs.flat()
    ]);
    const unknownIds = [...constrainedIds].filter((userId) => !eligibleIds.has(userId));
    if (unknownIds.length)
      throw badRequest("分寝约束包含不属于当前届有效候选池的学生", {
        userIds: unknownIds.slice(0, 20)
      });
    const proposalId = `allocation-${body.cohort}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const proposal = createAllocationProposal(profiles, configuration, {
      id: proposalId,
      lockedGroups: body.lockedGroups,
      pinnedPairs: body.pinnedPairs,
      forbiddenPairs: body.forbiddenPairs
    });
    const recommendedGroups = proposal.groups.map((group, index) => ({
      ...group,
      id: `${proposal.id}-group-${index + 1}`,
      recommendedDorm: null
    }));
    await prisma.allocationProposal.create({
      data: {
        id: proposal.id,
        cohort: proposal.cohort,
        status: "DRAFT",
        configurationVersion: proposal.configurationVersion,
        dormArrangementId: null,
        score: proposal.score,
        unassignedUserIdsJson: json(proposal.unassignedUserIds),
        constraintsJson: json({
          lockedGroups: body.lockedGroups,
          pinnedPairs: body.pinnedPairs,
          forbiddenPairs: body.forbiddenPairs
        }),
        createdById: actor.id,
        groups: {
          create: recommendedGroups.map((group, index) => ({
            id: group.id,
            memberIdsJson: json(group.memberIds),
            averageScore: group.averageScore,
            lowestPairScore: group.lowestPairScore,
            objectiveScore: group.objectiveScore,
            dormAreaIntersectionJson: json(group.dormAreaIntersection),
            recommendedDormJson: group.recommendedDorm ? json(group.recommendedDorm) : null,
            warningsJson: json(group.warnings),
            sortOrder: index
          }))
        }
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "ALLOCATION_PROPOSAL_CREATE",
      targetType: "AllocationProposal",
      targetId: proposal.id,
      metadata: {
        groupCount: proposal.groups.length,
        unassignedCount: proposal.unassignedUserIds.length,
        configurationVersion: proposal.configurationVersion
      }
    });
    return ok(reply, {
      ...proposal,
      dormArrangementId: null,
      groups: recommendedGroups
    });
  });

  app.patch("/api/v1/admin/allocation-proposals/:proposalId/groups/:groupId", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:allocation:write");
    const { proposalId, groupId } = request.params as { proposalId: string; groupId: string };
    const body = parseWith(allocationProposalGroupPatchSchema, request.body ?? {});
    if (body.assignedDormRoomId || body.roomCode?.trim())
      throw badRequest("当前仅按四人寝或五人寝名额管理，不支持指定具体房号");
    const proposal = await prisma.allocationProposal.findUnique({
      where: { id: proposalId },
      include: { groups: { orderBy: { sortOrder: "asc" } } }
    });
    if (!proposal) throw notFound();
    if (proposal.status !== "DRAFT") throw badRequest("只有草案可以调整");
    const existingGroup = proposal.groups.find((group) => group.id === groupId);
    if (!existingGroup) throw notFound("该分组不属于当前分寝草案");

    if (body.assignedDormArea) {
      const dormArea = await prisma.dormArea.findFirst({
        where: {
          cohort: proposal.cohort,
          status: "OPEN",
          OR: [{ id: body.assignedDormArea }, { code: body.assignedDormArea }]
        }
      });
      if (!dormArea) throw badRequest("宿舍区不存在、未开放或不属于该届别");
    }

    let nextAssignedDormArea = body.assignedDormArea;
    let nextAssignedDormRoomId = body.assignedDormRoomId;
    let nextRoomCode = body.roomCode;
    let arrangement: DormArrangementSnapshot | null | undefined;
    if (body.assignedDormRoomId) {
      arrangement = await getDormArrangementSnapshot(proposal.cohort);
      if (!arrangement) throw badRequest("尚未导入该届宿舍安排，不能采用具体房间");
      const room = arrangement.rooms.find((candidate) => candidate.id === body.assignedDormRoomId);
      if (!room) throw badRequest("推荐房间已不在当前宿舍安排中，请刷新草案");
      const memberCount =
        body.memberIds?.length ?? parseJson<string[]>(existingGroup.memberIdsJson, []).length;
      if (room.capacity < memberCount)
        throw badRequest("所选房间容量不足", {
          roomId: room.id,
          capacity: room.capacity,
          memberCount
        });
      const dormArea = await prisma.dormArea.findFirst({
        where: { cohort: proposal.cohort, code: room.areaId, status: "OPEN" }
      });
      if (!dormArea) throw badRequest("推荐房间所属宿舍区未开放");
      if (
        body.assignedDormArea &&
        body.assignedDormArea !== dormArea.id &&
        body.assignedDormArea !== dormArea.code
      )
        throw badRequest("所选宿舍区与具体房间不一致");
      const duplicateProposalRoom = proposal.groups.find(
        (group) => group.id !== groupId && group.assignedDormRoomId === room.id
      );
      if (duplicateProposalRoom) throw badRequest("该房间已分配给本草案中的其他小组");
      const occupied = await prisma.roommateGroup.findFirst({
        where: { deletedAt: null, status: "LOCKED", dormRoomId: room.id }
      });
      if (occupied) throw badRequest("该房间已被其他锁定小组占用");
      nextAssignedDormArea = dormArea.id;
      nextAssignedDormRoomId = room.id;
      nextRoomCode = `${room.buildingName} ${room.roomCode}`;
    } else if (body.roomCode !== undefined && body.assignedDormRoomId === undefined) {
      nextAssignedDormRoomId = null;
    }

    const currentMemberGroups = proposal.groups.map((group) => parseJson<string[]>(group.memberIdsJson, []));
    const groupIndex = proposal.groups.findIndex((group) => group.id === groupId);
    const nextMemberGroups = currentMemberGroups.map((members, index) =>
      index === groupIndex && body.memberIds ? body.memberIds : members
    );
    const allMembers = nextMemberGroups.flat();
    if (new Set(allMembers).size !== allMembers.length) throw badRequest("同一学生不能出现在多个分组");
    assertAllocationConstraints(nextMemberGroups, allocationConstraints(proposal.constraintsJson));

    let recalculated:
      | {
          averageScore: number;
          lowestPairScore: number;
          objectiveScore: number;
          dormAreaIntersectionJson: string;
          warningsJson: string;
          recommendedDormJson: string | null;
        }
      | undefined;
    if (body.memberIds) {
      const configuration = await getMatchingConfiguration(proposal.cohort);
      if (![4, 5].includes(body.memberIds.length)) throw badRequest("分寝组必须包含四人或五人");
      const originalPool = new Set([
        ...currentMemberGroups.flat(),
        ...parseJson<string[]>(proposal.unassignedUserIdsJson, [])
      ]);
      const outsidePool = body.memberIds.filter((userId) => !originalPool.has(userId));
      if (outsidePool.length)
        throw badRequest("只能在生成草案时的候选池内调整成员，请重新生成草案", {
          userIds: outsidePool
        });
      const rows = await prisma.roommateProfile.findMany({
        where: {
          userId: { in: body.memberIds },
          status: "PUBLISHED",
          lockedGroupId: null,
          deletedAt: null
        },
        include: {
          user: {
            include: {
              studentProfile: true,
              studentIdentity: true
            }
          }
        }
      });
      if (
        rows.length !== body.memberIds.length ||
        rows.some(
          (profile) =>
            profile.user.status !== "ACTIVE" ||
            !isFreshmanProfileForCohort(
              profile.user.studentProfile,
              profile.user.studentIdentity,
              proposal.cohort
            )
        )
      )
        throw badRequest("分组成员已不属于该草案的有效候选池");
      const candidate = createAllocationProposal(
        await Promise.all(rows.map(toMatchingProfile)),
        configuration,
        { lockedGroups: [body.memberIds] }
      ).groups[0];
      if (!candidate) throw badRequest("调整后的分组存在当前硬性冲突，不能保存");
      arrangement ??= await getDormArrangementSnapshot(proposal.cohort);
      const otherRecommendedRoomIds = proposal.groups
        .filter((group) => group.id !== groupId)
        .map((group) => storedDormRecommendation(group.recommendedDormJson)?.roomId)
        .filter((roomId): roomId is string => Boolean(roomId));
      const lockedRoomIds = (
        await prisma.roommateGroup.findMany({
          where: { deletedAt: null, status: "LOCKED", dormRoomId: { not: null } },
          select: { dormRoomId: true }
        })
      )
        .map((group) => group.dormRoomId)
        .filter((roomId): roomId is string => Boolean(roomId));
      const recommendation = arrangement
        ? recommendDormRoomsForGroups([{ ...candidate, id: groupId }], arrangement.rooms, {
            reservedRoomIds: [
              ...lockedRoomIds,
              ...otherRecommendedRoomIds,
              ...proposal.groups
                .filter((group) => group.id !== groupId)
                .map((group) => group.assignedDormRoomId)
                .filter((roomId): roomId is string => Boolean(roomId))
            ],
            fixedClaimRules: true
          })[groupId]
        : null;
      recalculated = {
        averageScore: candidate.averageScore,
        lowestPairScore: candidate.lowestPairScore,
        objectiveScore: candidate.objectiveScore,
        dormAreaIntersectionJson: json(candidate.dormAreaIntersection),
        warningsJson: json(candidate.warnings),
        recommendedDormJson: recommendation ? json(recommendation) : null
      };
    }

    const groupedIds = new Set(nextMemberGroups.flat());
    const originalPool = new Set([
      ...currentMemberGroups.flat(),
      ...parseJson<string[]>(proposal.unassignedUserIdsJson, [])
    ]);
    const nextUnassigned = [...originalPool].filter((userId) => !groupedIds.has(userId)).sort();
    const nextObjectiveScores = proposal.groups.map((group, index) =>
      index === groupIndex && recalculated ? recalculated.objectiveScore : group.objectiveScore
    );
    const nextProposalScore = nextObjectiveScores.length
      ? Math.round(nextObjectiveScores.reduce((sum, score) => sum + score, 0) / nextObjectiveScores.length)
      : 0;
    const [group] = await prisma.$transaction([
      prisma.allocationProposalGroup.update({
        where: { id: groupId },
        data: {
          memberIdsJson: body.memberIds ? json(body.memberIds) : undefined,
          assignedDormArea: nextAssignedDormArea,
          assignedDormRoomId: nextAssignedDormRoomId,
          roomCode: nextRoomCode,
          ...recalculated
        }
      }),
      prisma.allocationProposal.update({
        where: { id: proposalId },
        data: {
          score: nextProposalScore,
          unassignedUserIdsJson: json(nextUnassigned)
        }
      })
    ]);
    await audit(prisma, {
      actorId: actor.id,
      action: "ALLOCATION_GROUP_UPDATE",
      targetType: "AllocationProposalGroup",
      targetId: groupId
    });
    return ok(reply, group);
  });

  app.post("/api/v1/admin/allocation-proposals/:id/confirm", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:allocation:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const proposal = await prisma.allocationProposal.findUnique({
      where: { id },
      include: { groups: { orderBy: { sortOrder: "asc" } } }
    });
    if (!proposal) throw notFound();
    if (proposal.status !== "DRAFT") throw badRequest("该草案已经处理");
    const configuration = await getMatchingConfiguration(proposal.cohort);
    const memberGroups = proposal.groups.map((group) => parseJson<string[]>(group.memberIdsJson, []));
    if (
      memberGroups.some(
        (members) => ![4, 5].includes(members.length) || new Set(members).size !== members.length
      )
    )
      throw badRequest("确认前每个分组都必须包含四名或五名不同学生");
    const allMembers = memberGroups.flat();
    if (new Set(allMembers).size !== allMembers.length) throw badRequest("同一学生不能出现在多个分组");
    const assignedRoomIds = proposal.groups
      .map((group) => group.assignedDormRoomId)
      .filter((roomId): roomId is string => Boolean(roomId));
    if (new Set(assignedRoomIds).size !== assignedRoomIds.length)
      throw badRequest("同一宿舍不能分配给多个小组");
    const legacyRoomKeys = proposal.groups
      .filter((group) => Boolean(group.roomCode))
      .map(
        (group) =>
          `${String(group.assignedDormArea || "")
            .trim()
            .toLocaleLowerCase()}::${String(group.roomCode).trim().toLocaleLowerCase()}`
      );
    if (new Set(legacyRoomKeys).size !== legacyRoomKeys.length)
      throw badRequest("同一宿舍区和房号不能分配给多个小组");
    if (legacyRoomKeys.length > 0) {
      const occupiedLegacyRooms = await prisma.roommateGroup.findMany({
        where: {
          deletedAt: null,
          status: "LOCKED",
          roomCode: { not: null }
        },
        select: { dormAreaId: true, roomCode: true }
      });
      const occupiedKeys = new Set(
        occupiedLegacyRooms.map(
          (group) =>
            `${String(group.dormAreaId || "")
              .trim()
              .toLocaleLowerCase()}::${String(group.roomCode || "")
              .trim()
              .toLocaleLowerCase()}`
        )
      );
      if (legacyRoomKeys.some((roomKey) => occupiedKeys.has(roomKey)))
        throw badRequest("草案中有手工登记的宿舍已被其他锁定小组占用");
    }
    if (assignedRoomIds.length > 0) {
      const arrangement = await getDormArrangementSnapshot(proposal.cohort);
      if (!arrangement) throw badRequest("宿舍安排已失效，请重新导入后再确认草案");
      const roomsById = new Map(arrangement.rooms.map((room) => [room.id, room]));
      proposal.groups.forEach((group, index) => {
        if (!group.assignedDormRoomId) return;
        const room = roomsById.get(group.assignedDormRoomId);
        if (!room) throw badRequest(`第 ${index + 1} 组的宿舍已不在当前安排中`);
        if (room.capacity < memberGroups[index]!.length) throw badRequest(`第 ${index + 1} 组的宿舍容量不足`);
      });
      const occupiedRooms = await prisma.roommateGroup.findMany({
        where: {
          deletedAt: null,
          status: "LOCKED",
          dormRoomId: { in: assignedRoomIds }
        },
        select: { dormRoomId: true }
      });
      if (occupiedRooms.length > 0) throw badRequest("草案中有宿舍已被其他锁定小组占用");
    }
    assertAllocationConstraints(memberGroups, allocationConstraints(proposal.constraintsJson));
    const profiles = await prisma.roommateProfile.findMany({
      where: {
        userId: { in: allMembers },
        status: "PUBLISHED",
        lockedGroupId: null,
        deletedAt: null
      },
      include: {
        user: {
          include: {
            studentProfile: true,
            studentIdentity: true
          }
        }
      }
    });
    if (
      profiles.length !== allMembers.length ||
      profiles.some(
        (profile) =>
          profile.user.status !== "ACTIVE" ||
          !isFreshmanProfileForCohort(
            profile.user.studentProfile,
            profile.user.studentIdentity,
            proposal.cohort
          )
      )
    )
      throw badRequest("部分学生档案已失效或已加入其他锁定小组，请重新生成草案");
    const matchingById = new Map(
      (await Promise.all(profiles.map(toMatchingProfile))).map((profile) => [profile.userId, profile])
    );
    for (const members of memberGroups) {
      const groupRows = profiles.filter((profile) => members.includes(profile.userId));
      try {
        validateDormClaimMembers(
          dormClaimMembersFromRecords(
            groupRows.map((profile) => profile.user),
            groupRows
          )
        );
      } catch (caught) {
        throw badRequest(dormClaimValidationMessage(caught));
      }
      const groupMatch = matchGroup(
        members.map((userId) => matchingById.get(userId)!),
        configuration
      );
      if (groupMatch.pairResults.some((pair) => !pair.result))
        throw badRequest("草案中存在当前已不满足硬性条件的分组，请重新调整");
    }

    const confirmedAt = new Date();
    await prisma.$transaction(async (transaction) => {
      for (let index = 0; index < proposal.groups.length; index += 1) {
        const proposalGroup = proposal.groups[index]!;
        const members = memberGroups[index]!;
        const roomGroupId = `allocated-${proposalGroup.id}`;
        await transaction.roommateGroup.create({
          data: {
            id: roomGroupId,
            title: `分组草案 ${index + 1}`,
            status: "FORMING",
            createdById: actor.id,
            proposalId: proposal.id,
            configurationVersion: proposal.configurationVersion,
            members: {
              create: members.map((userId, memberIndex) => ({
                id: `${roomGroupId}-member-${memberIndex + 1}`,
                userId,
                role: "MEMBER"
              }))
            }
          }
        });
      }
      await transaction.allocationProposal.update({
        where: { id },
        data: {
          status: "CONFIRMED",
          confirmedById: actor.id,
          confirmedAt
        }
      });
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "ALLOCATION_PROPOSAL_CONFIRM",
      targetType: "AllocationProposal",
      targetId: id,
      metadata: { groupCount: proposal.groups.length, studentCount: allMembers.length }
    });
    return ok(reply, { ok: true, id, confirmedAt });
  });

  app.get("/api/v1/admin/exports", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:exports:create");
    const jobs = await prisma.exportJob.findMany({
      where: { actorId: actor.id },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    return ok(
      reply,
      jobs.map((job) => ({
        ...job,
        filters: parseJson(job.filtersJson, {}),
        downloadUrl: job.status === "READY" ? `/api/v1/admin/exports/${job.id}/download` : undefined
      }))
    );
  });

  app.post("/api/v1/admin/exports", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:exports:create");
    const body = parseWith(exportJobRequestSchema, request.body ?? {});
    if (body.includeSensitive && session && !session.permissions.includes("admin:exports:sensitive"))
      throw forbidden("当前角色没有敏感数据导出权限");
    if (body.includeSensitive) requireRecentAdminReauthentication(session);
    if (body.dataset === "COMPLETE_WORKBOOK" && body.format === "CSV")
      throw badRequest("完整数据请使用 XLSX 或 ZIP 格式");
    const jobId = `export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await prisma.exportJob.create({
      data: {
        id: jobId,
        actorId: actor.id,
        dataset: body.dataset,
        format: body.format,
        status: "PROCESSING",
        filtersJson: json({ cohort: body.cohort }),
        includeSensitive: body.includeSensitive,
        purpose: body.purpose
      }
    });
    try {
      const built = await buildAdminExport(prisma, {
        dataset: body.dataset,
        format: body.format,
        cohort: body.cohort,
        includeSensitive: body.includeSensitive
      });
      const stored = await localStorage.upload({
        originalName: built.filename,
        mimeType: built.mimeType,
        buffer: built.buffer
      });
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const job = await prisma.exportJob.update({
        where: { id: jobId },
        data: {
          status: "READY",
          storageKey: stored.storageKey,
          fileHash: built.sha256,
          completedAt: new Date(),
          expiresAt
        }
      });
      await audit(prisma, {
        actorId: actor.id,
        action: body.includeSensitive ? "SENSITIVE_EXPORT_CREATE" : "EXPORT_CREATE",
        targetType: "ExportJob",
        targetId: jobId,
        metadata: {
          dataset: body.dataset,
          format: body.format,
          purpose: body.purpose,
          fileHash: built.sha256
        }
      });
      return ok(reply, {
        ...job,
        downloadUrl: `/api/v1/admin/exports/${jobId}/download`
      });
    } catch (error) {
      await prisma.exportJob.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          errorMessage: error instanceof Error ? error.message.slice(0, 300) : "导出失败"
        }
      });
      throw error;
    }
  });

  app.get("/api/v1/admin/exports/:id/download", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:exports:create");
    const { id } = request.params as { id: string };
    const job = await prisma.exportJob.findUnique({ where: { id } });
    if (!job || job.status !== "READY" || !job.storageKey) throw notFound("导出文件不存在或尚未完成");
    if (job.actorId !== actor.id) throw notFound("导出文件不存在或尚未完成");
    if (job.expiresAt && job.expiresAt <= new Date()) throw notFound("导出文件已经过期");
    if (job.includeSensitive && session && !session.permissions.includes("admin:exports:sensitive"))
      throw forbidden("当前角色没有敏感数据下载权限");
    const buffer = await localStorage.read(job.storageKey);
    if (!buffer) throw notFound("导出文件已经过期");
    const actualHash = createHash("sha256").update(buffer).digest("hex");
    if (!job.fileHash || actualHash !== job.fileHash) {
      await prisma.exportJob.update({
        where: { id },
        data: { status: "FAILED", errorMessage: "导出文件完整性校验失败" }
      });
      await audit(prisma, {
        actorId: actor.id,
        action: "EXPORT_INTEGRITY_FAILURE",
        targetType: "ExportJob",
        targetId: id,
        metadata: { expectedHash: job.fileHash, actualHash }
      });
      throw new HttpError(409, "CONFLICT", "导出文件完整性校验失败，请重新生成");
    }
    await audit(prisma, {
      actorId: actor.id,
      action: job.includeSensitive ? "SENSITIVE_EXPORT_DOWNLOAD" : "EXPORT_DOWNLOAD",
      targetType: "ExportJob",
      targetId: id,
      metadata: { dataset: job.dataset, format: job.format, fileHash: actualHash }
    });
    const extension = job.format === "XLSX" ? "xlsx" : job.format === "ZIP" ? "zip" : "csv";
    const mime =
      job.format === "XLSX"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : job.format === "ZIP"
          ? "application/zip"
          : "text/csv; charset=utf-8";
    reply.header("Content-Disposition", `attachment; filename="ZhirenHub-${job.dataset}.${extension}"`);
    return reply.type(mime).send(buffer);
  });

  app.get("/api/v1/admin/dashboard", async (request, reply) => {
    await requireAdminPermission(request, "admin:dashboard:read");
    const [identityRows, activeGroups] = await Promise.all([
      prisma.studentIdentity.findMany({
        where: { cohort: env.currentFreshmanCohort, status: "ACTIVE" },
        include: { user: { include: { studentProfile: true } } }
      }),
      prisma.roommateGroup.findMany({
        where: { deletedAt: null, status: { in: ["FORMING", "LOCKED"] } },
        include: { members: true }
      })
    ]);
    const eligibleUserIds = identityRows
      .filter(
        (identity) =>
          identity.user.status === "ACTIVE" &&
          identity.user.role === "STUDENT" &&
          !identity.user.deletedAt &&
          isCurrentFreshmanProfile(identity.user.studentProfile, identity)
      )
      .map((identity) => identity.userId);
    const eligibleUserIdSet = new Set(eligibleUserIds);
    const cohortGroups = activeGroups.filter(
      (group) =>
        group.members.length > 0 && group.members.every((member) => eligibleUserIdSet.has(member.userId))
    );
    const formingGroups = cohortGroups.filter((group) => group.status === "FORMING").length;
    const lockedGroups = cohortGroups.filter((group) => group.status === "LOCKED").length;
    const [
      totalUsers,
      publishedProfiles,
      draftProfiles,
      ungroupedStudents,
      pendingInvitations,
      organizations,
      activeMembers,
      workRecords,
      files,
      pendingReports,
      pendingVerificationReviews,
      fileAgg
    ] = await Promise.all([
      prisma.user.count({
        where: {
          deletedAt: null,
          role: "STUDENT",
          adminAccount: { is: null }
        }
      }),
      prisma.roommateProfile.count({
        where: { userId: { in: eligibleUserIds }, status: "PUBLISHED", deletedAt: null }
      }),
      prisma.roommateProfile.count({
        where: { userId: { in: eligibleUserIds }, status: "DRAFT", deletedAt: null }
      }),
      prisma.roommateProfile.count({
        where: {
          userId: { in: eligibleUserIds },
          status: "PUBLISHED",
          deletedAt: null,
          lockedGroupId: null
        }
      }),
      prisma.matchInvitation.count({
        where: {
          status: "PENDING",
          requesterId: { in: eligibleUserIds },
          recipientId: { in: eligibleUserIds }
        }
      }),
      prisma.organization.count({ where: { deletedAt: null } }),
      prisma.organizationMembership.count({ where: { status: "ACTIVE", deletedAt: null } }),
      prisma.workRecord.count({ where: { deletedAt: null } }),
      prisma.fileAsset.count(),
      prisma.userReport.count({ where: { status: "PENDING" } }),
      prisma.freshmanVerificationReview.count({ where: { status: "PENDING" } }),
      prisma.fileAsset.aggregate({ _sum: { size: true } })
    ]);
    return ok(reply, {
      totalUsers,
      verifiedFreshmen: eligibleUserIds.length,
      publishedProfiles,
      draftProfiles,
      pendingInvitations,
      roommateGroups: cohortGroups.length,
      formingGroups,
      lockedGroups,
      ungroupedStudents,
      organizations,
      activeMembers,
      workRecords,
      files,
      storageBytes: fileAgg._sum.size ?? 0,
      pendingReports,
      pendingVerificationReviews
    });
  });

  app.get("/api/v1/admin/users", async (request, reply) => {
    await requireAdminPermission(request, "admin:students:read");
    const users = await prisma.user.findMany({
      where: { role: "STUDENT", deletedAt: null, adminAccount: { is: null } },
      include: { studentProfile: true },
      orderBy: { createdAt: "asc" },
      take: 200
    });
    return ok(
      reply,
      users.map((user) => ({
        ...toPublicUser(user),
        studentProfile: user.studentProfile
          ? {
              grade: user.studentProfile.grade,
              college: user.studentProfile.college,
              residentialCollege: user.studentProfile.residentialCollege,
              major: user.studentProfile.major,
              verificationStatus: user.studentProfile.verificationStatus
            }
          : null
      }))
    );
  });

  app.get("/api/v1/admin/roommate-profiles", async (request, reply) => {
    await requireAdminPermission(request, "admin:students:read");
    const profiles = await prisma.roommateProfile.findMany({
      include: { user: true },
      orderBy: { updatedAt: "desc" },
      take: 200
    });
    return ok(
      reply,
      profiles.map((profile) => ({
        id: profile.id,
        user: toPublicUser(profile.user),
        status: profile.status,
        nickname: profile.nickname,
        publishedAt: profile.publishedAt,
        updatedAt: profile.updatedAt,
        publicPreview: toRoommateProfile(profile, {})
      }))
    );
  });

  app.get("/api/v1/admin/match-invitations", async (request, reply) => {
    await requireAdminPermission(request, "admin:matching:read");
    const invitations = await prisma.matchInvitation.findMany({
      include: { requester: true, recipient: true },
      orderBy: { createdAt: "desc" },
      take: 200
    });
    return ok(
      reply,
      invitations.map((invitation) => ({
        ...invitation,
        requester: toPublicUser(invitation.requester),
        recipient: toPublicUser(invitation.recipient)
      }))
    );
  });

  app.get("/api/v1/admin/roommate-groups", async (request, reply) => {
    await requireAdminPermission(request, "admin:allocation:read");
    const groups = await prisma.roommateGroup.findMany({
      where: { deletedAt: null },
      include: { members: { orderBy: { joinedAt: "asc" } } },
      orderBy: { updatedAt: "desc" },
      take: 200
    });
    const [presentedRows, availability] = await Promise.all([
      Promise.all(groups.map((group) => presentRoommateGroup(group))),
      getDormClaimAvailability()
    ]);
    const presentedGroups = presentedRows as unknown as Array<
      AnyObject & { group: AnyObject & { id: string; members: AnyObject[] } }
    >;
    return ok(
      reply,
      presentedGroups.map((groupResult) => ({
        ...groupResult,
        recommendedDorm: null,
        recommendedDormType: (() => {
          const memberCount = groupResult.group.members.length;
          const areaId = memberCount === 5 ? "liyuan" : "hupan";
          return availability.areas.find((area) => area.areaId === areaId) ?? null;
        })(),
        dormArrangementId: null,
        dormRecommendationStatus:
          groupResult.group.status === "LOCKED" ? "ASSIGNED" : "TYPE_QUOTA_ONLY"
      }))
    );
  });

  app.post("/api/v1/admin/roommate-groups/:id/unlock", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:allocation:write");
    const { id } = request.params as { id: string };
    const reason = String((request.body as { reason?: string } | undefined)?.reason ?? "").trim();
    if (reason.length < 4 || reason.length > 200) throw badRequest("请输入 4 至 200 字的解锁原因");
    const group = await prisma.roommateGroup.findUnique({
      where: { id },
      include: { members: true }
    });
    if (!group || group.deletedAt) throw notFound();
    if (group.status !== "LOCKED") throw badRequest("仅已锁定的小组可以解除锁定");
    const memberIds = group.members.map((member) => member.userId);
    await prisma.$transaction([
      prisma.roommateGroup.update({
        where: { id },
        data: {
          status: "FORMING",
          lockedAt: null,
          dormAreaId: null,
          dormRoomId: null,
          roomCode: null
        }
      }),
      prisma.roommateGroupMember.updateMany({
        where: { groupId: id },
        data: { role: "MEMBER", lockConfirmedAt: null }
      }),
      prisma.roommateProfile.updateMany({
        where: { userId: { in: memberIds }, lockedGroupId: id },
        data: { lockedGroupId: null }
      })
    ]);
    await audit(prisma, {
      actorId: actor.id,
      action: "ROOMMATE_GROUP_ADMIN_UNLOCK",
      targetType: "RoommateGroup",
      targetId: id,
      metadata: { memberIds, reason }
    });
    const updated = await prisma.roommateGroup.findUnique({
      where: { id },
      include: { members: { orderBy: { joinedAt: "asc" } } }
    });
    return ok(reply, await presentRoommateGroup(updated!));
  });

  app.get("/api/v1/admin/organizations", async (request, reply) => {
    await requireAdminPermission(request, "admin:dashboard:read");
    const organizations = await prisma.organization.findMany({
      include: {
        _count: { select: { memberships: true, departments: true, workRecords: true, files: true } }
      },
      orderBy: { updatedAt: "desc" }
    });
    return ok(reply, organizations);
  });

  app.get("/api/v1/admin/memberships", async (request, reply) => {
    await requireAdminPermission(request, "admin:dashboard:read");
    const memberships = await prisma.organizationMembership.findMany({
      include: { organization: true, department: true, user: true },
      orderBy: { updatedAt: "desc" },
      take: 300
    });
    return ok(
      reply,
      memberships.map((membership) => ({
        id: membership.id,
        organization: { id: membership.organization.id, name: membership.organization.name },
        department: membership.department
          ? { id: membership.department.id, name: membership.department.name }
          : null,
        user: toPublicUser(membership.user),
        role: membership.role,
        status: membership.status,
        grade: membership.grade,
        major: membership.major
      }))
    );
  });

  app.get("/api/v1/admin/work-records", async (request, reply) => {
    await requireAdminPermission(request, "admin:dashboard:read");
    const records = await prisma.workRecord.findMany({
      include: { organization: true, department: true },
      orderBy: { startAt: "desc" },
      take: 200
    });
    return ok(reply, records);
  });

  app.get("/api/v1/admin/files", async (request, reply) => {
    await requireAdminPermission(request, "admin:dashboard:read");
    const files = await prisma.fileAsset.findMany({
      include: { organization: true, uploader: true },
      orderBy: { updatedAt: "desc" },
      take: 200
    });
    return ok(
      reply,
      files.map((file) => ({ ...file, uploader: toPublicUser(file.uploader) }))
    );
  });

  app.patch("/api/v1/admin/users/:id/status", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:students:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const body = parseWith(adminUserStatusSchema, request.body ?? {});
    const before = await prisma.user.findUnique({
      where: { id },
      include: { adminAccount: true, studentIdentity: true }
    });
    if (!before || before.role !== "STUDENT" || before.adminAccount) throw notFound();
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { status: body.status } }),
      ...(before.studentIdentity
        ? [
            prisma.studentIdentity.update({
              where: { userId: id },
              data: { status: body.status === "ACTIVE" ? "ACTIVE" : "DISABLED" }
            })
          ]
        : [])
    ]);
    const user = await prisma.user.findUnique({ where: { id } });
    await prisma.adminChangeSnapshot.create({
      data: {
        id: `admin-change-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        actorId: actor.id,
        targetType: "StudentAccountStatus",
        targetId: id,
        reason: body.reason,
        beforeJson: json(before),
        afterJson: json(user)
      }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "USER_STATUS_PATCH",
      targetType: "User",
      targetId: id,
      metadata: { status: body.status, reason: body.reason }
    });
    await notifications.notify({
      userId: id,
      type: "ADMIN_ACCOUNT_STATUS_CHANGE",
      title: "账号状态已更新",
      body: `变更原因：${body.reason}`,
      linkType: "profile",
      linkId: id
    });
    return ok(reply, toPublicUser(user!));
  });

  app.get("/api/v1/admin/reports", async (request, reply) => {
    await requireAdminPermission(request, "admin:reports:read");
    const reports = await prisma.userReport.findMany({
      include: { reporter: true, target: true },
      orderBy: { createdAt: "desc" }
    });
    return ok(
      reply,
      reports.map((report) => ({
        ...report,
        reporter: toPublicUser(report.reporter),
        target: toPublicUser(report.target)
      }))
    );
  });

  app.patch("/api/v1/admin/reports/:id", async (request, reply) => {
    const { actor, session } = await requireAdminPermission(request, "admin:reports:write");
    requireRecentAdminReauthentication(session);
    const { id } = request.params as { id: string };
    const body = parseWith(reportPatchSchema, request.body ?? {});
    const existing = await prisma.userReport.findUnique({
      where: { id },
      include: { target: { include: { studentIdentity: true } } }
    });
    if (!existing) throw notFound();
    if (body.action === "BAN_DEMO_USER" && !existing.target.isDemo)
      throw badRequest("BAN_DEMO_USER 只能用于 Demo 账号；正式学生请通过学生管理停用");
    const report = await prisma.userReport.update({
      where: { id },
      data: { status: body.status, moderatorNote: body.moderatorNote }
    });
    if (body.action === "PAUSE_PROFILE") {
      await prisma.roommateProfile.updateMany({
        where: { userId: report.targetUserId },
        data: { status: "PAUSED" }
      });
    }
    if (body.action === "HIDE_INTRO") {
      const profile = await prisma.roommateProfile.findUnique({
        where: { userId: report.targetUserId }
      });
      if (profile) {
        const answers = normalizeRoommateAnswers(parseJson(profile.answersJson, {}));
        delete answers.intro;
        await prisma.roommateProfile.update({
          where: { userId: report.targetUserId },
          data: { answersJson: json(answers) }
        });
      }
      await prisma.studentProfile.updateMany({
        where: { userId: report.targetUserId },
        data: { intro: null }
      });
    }
    if (body.action === "BAN_DEMO_USER") {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: report.targetUserId },
          data: { status: "DISABLED" }
        }),
        prisma.studentIdentity.updateMany({
          where: { userId: report.targetUserId },
          data: { status: "DISABLED" }
        }),
        prisma.roommateProfile.updateMany({
          where: { userId: report.targetUserId },
          data: { status: "PAUSED" }
        })
      ]);
    }
    if (body.action === "RESTORE_USER")
      await prisma.$transaction([
        prisma.user.update({
          where: { id: report.targetUserId },
          data: { status: "ACTIVE" }
        }),
        prisma.studentIdentity.updateMany({
          where: { userId: report.targetUserId },
          data: { status: "ACTIVE" }
        })
      ]);
    if (body.action === "WARN_USER")
      await notifications.notify({
        userId: report.targetUserId,
        type: "ADMIN_WARNING",
        title: "管理员提醒",
        body: body.moderatorNote,
        linkType: "profile",
        linkId: report.targetUserId
      });
    if (body.action && body.action !== "WARN_USER")
      await notifications.notify({
        userId: report.targetUserId,
        type: "REPORT_HANDLED",
        title: "举报处置结果已更新",
        body: body.moderatorNote,
        linkType: "profile",
        linkId: report.targetUserId
      });
    await writeAuditIfSensitive(actor, "REPORT_PATCH", "UserReport", id, body);
    return ok(reply, report);
  });

  app.get("/api/v1/admin/audit-logs", async (request, reply) => {
    await requireAdminPermission(request, "admin:audit:read");
    const logs = await prisma.auditLog.findMany({
      include: { actor: true },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    return ok(
      reply,
      logs.map((log) => ({ ...log, actor: log.actor ? toPublicUser(log.actor) : null }))
    );
  });

  app.get("/api/v1/admin/matching-settings", async (request, reply) => {
    await requireAdminPermission(request, "admin:matching:read");
    return ok(reply, await getMatchingWeights());
  });

  app.put("/api/v1/admin/matching-settings", async (request, reply) => {
    const { actor } = await requireAdminPermission(request, "admin:matching:write");
    const body = parseWith(matchingWeightsSchema, request.body ?? {});
    const normalized = normalizeWeights(body);
    await prisma.systemSetting.upsert({
      where: { key: "matching.weights" },
      create: {
        id: "setting-matching-weights",
        key: "matching.weights",
        valueJson: json(normalized),
        description: "默认舍友匹配权重，总和 100"
      },
      update: { valueJson: json(normalized) }
    });
    await audit(prisma, {
      actorId: actor.id,
      action: "MATCHING_SETTINGS_UPDATE",
      targetType: "SystemSetting",
      targetId: "matching.weights"
    });
    return ok(reply, normalized);
  });

  return app;
}
