export const PLATFORM_ROLES = ["STUDENT", "PLATFORM_MODERATOR", "PLATFORM_ADMIN"] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const ORG_ROLES = ["ORG_OWNER", "ORG_ADMIN", "DEPARTMENT_LEAD", "MEMBER", "OBSERVER"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const VISIBILITY_LEVELS = ["PUBLIC", "MATCH_ONLY", "MUTUAL", "PRIVATE"] as const;
export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number];

export const FILE_VISIBILITIES = [
  "PRIVATE",
  "DEPARTMENT",
  "ORGANIZATION",
  "ORGANIZATION_ADMIN",
  "PLATFORM_ADMIN",
  "PUBLIC_LINK_DISABLED_BY_DEFAULT"
] as const;
export type FileVisibility = (typeof FILE_VISIBILITIES)[number];

export const INVITATION_STATUSES = ["PENDING", "ACCEPTED", "REJECTED", "WITHDRAWN"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const PROFILE_STATUSES = ["DRAFT", "PUBLISHED", "PAUSED", "DELETED"] as const;
export type RoommateProfileStatus = (typeof PROFILE_STATUSES)[number];

export const REPORT_STATUSES = ["PENDING", "INVESTIGATING", "RESOLVED", "REJECTED"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const WORK_RECORD_TYPES = [
  "ACTIVITY",
  "MEETING",
  "DUTY",
  "TRAINING",
  "PROMOTION",
  "RECRUITMENT",
  "PROJECT",
  "OTHER"
] as const;
export type WorkRecordType = (typeof WORK_RECORD_TYPES)[number];

export type ApiSuccess<T> = {
  data: T;
  meta?: Record<string, unknown>;
};

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "VALIDATION_ERROR"
  | "INTERNAL_ERROR"
  | "AUTH_NOT_CONFIGURED"
  | "VERIFICATION_REQUIRED"
  | "VERIFICATION_FAILED"
  | "PHONE_AUTH_FAILED"
  | "OTP_INVALID"
  | "OTP_EXPIRED"
  | "ACTIVATION_CODE_INVALID"
  | "ACTIVATION_CODE_EXPIRED"
  | "DORM_CLAIM_CLOSED"
  | "DORM_INVENTORY_MISSING"
  | "DORM_FULL"
  | "INVITATION_REQUIRED"
  | "FEATURE_DISABLED"
  | "REAUTH_REQUIRED"
  | "SERVICE_NOT_CONFIGURED";

export type ApiError = {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
};

export type DemoPersona = {
  id: string;
  label: string;
  displayName: string;
  role: PlatformRole;
  description: string;
};

export type OrganizationMembershipSummary = {
  organizationId: string;
  departmentId?: string | null;
  role: OrgRole;
};

export type AuthenticatedActor = {
  id: string;
  displayName: string;
  platformRole: PlatformRole;
  memberships: OrganizationMembershipSummary[];
};

export type TimeRange = {
  startMinute: number;
  endMinute: number;
};

export type TagSelection = {
  optionIds: string[];
  customTags: string[];
};

export const STUDENT_GENDERS = ["MALE", "FEMALE"] as const;
export type StudentGender = (typeof STUDENT_GENDERS)[number];

export const MBTI_TYPES = [
  "INTJ",
  "INTP",
  "ENTJ",
  "ENTP",
  "INFJ",
  "INFP",
  "ENFJ",
  "ENFP",
  "ISTJ",
  "ISFJ",
  "ESTJ",
  "ESFJ",
  "ISTP",
  "ISFP",
  "ESTP",
  "ESFP"
] as const;
export type MbtiType = (typeof MBTI_TYPES)[number];

export const DORM_SOUND_HABITS = ["QUIET", "CONTROLLED", "FREQUENT", "LOUD"] as const;
export type DormSoundHabit = (typeof DORM_SOUND_HABITS)[number];

export const CONTACT_METHOD_TYPES = ["WECHAT", "QQ", "PHONE", "OTHER"] as const;
export type ContactMethodType = (typeof CONTACT_METHOD_TYPES)[number];
export const CONTACT_VISIBILITIES = ["VERIFIED_FRESHMEN", "HIDDEN"] as const;
export type ContactVisibility = (typeof CONTACT_VISIBILITIES)[number];

export type ContactMethod = {
  type: ContactMethodType;
  value: string;
  label?: string;
};

export type ContactSettings = {
  methods: ContactMethod[];
  preferredType: ContactMethodType | null;
  visibility: ContactVisibility;
  consentedAt: string | null;
};

export type RoommateAnswers = {
  nickname?: string;
  grade?: string;
  residentialCollege?: string;
  province?: string;
  gender?: StudentGender;
  intendedMajor?: string;
  intro?: string;
  avatarSeed?: string;
  preferredAreas?: string[];
  acceptableAreas?: string[];
  areaImportance?: number;
  weekdayWakeRange?: TimeRange;
  weekendWakeRange?: TimeRange;
  weekdaySleepRange?: TimeRange;
  weekendSleepRange?: TimeRange;
  lightsOutRange?: TimeRange;
  napHabits?: TagSelection;
  easyToWake?: boolean;
  oftenStayUpLate?: boolean;
  examWeekChanges?: TagSelection;
  snoring?: "NO" | "UNSURE" | "OCCASIONAL" | "OFTEN";
  mindsSnoring?: boolean;
  tidiness?: number;
  cleaningFrequencies?: TagSelection;
  noiseSensitivity?: number;
  lightSensitivity?: number;
  acceptsSpeaker?: boolean;
  usesHeadphones?: boolean;
  acTemperature?: number;
  dormSoundHabit?: DormSoundHabit;
  socialEnergy?: number;
  roommateBoundary?: string;
  interests?: TagSelection;
  sportFrequencies?: TagSelection;
  gameFrequencies?: TagSelection;
  willingSharedMeals?: boolean;
  studyTimes?: TagSelection;
  studyAtmospheres?: TagSelection;
  mbtiType?: MbtiType;
  personalityTraits?: TagSelection;
  conflictStyles?: TagSelection;
  otherNotes?: string;
};

export type VisibilityMap = Partial<Record<keyof RoommateAnswers, VisibilityLevel>>;

export type PublicRoommateProfile = {
  userId: string;
  status: RoommateProfileStatus;
  schemaVersion: 2;
  answers: Partial<RoommateAnswers>;
  visibility: VisibilityMap;
  contactSettings?: ContactSettings;
  isDemo: boolean;
};

export type FreshmanVerificationStatus =
  | "UNVERIFIED"
  | "PENDING"
  | "VERIFIED"
  | "EXPIRED"
  | "DEMO_VERIFIED"
  | "NOT_CONFIGURED";

export const FRESHMAN_VERIFICATION_METHODS = [
  "ID_CARD",
  "CAMPUS_EMAIL",
  "ACTIVATION_CODE",
  "ADMIN_REVIEW",
  "WECHAT_PHONE",
  "ROSTER_PHONE",
  "LEGACY_EMAIL",
  "DEMO"
] as const;
export type FreshmanVerificationMethod = (typeof FRESHMAN_VERIFICATION_METHODS)[number];

export type FreshmanVerificationReviewStatus =
  | "PENDING"
  | "REVIEWING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

export type FreshmanVerificationReviewSummary = {
  id: string;
  status: FreshmanVerificationReviewStatus;
  studentNumber: string;
  realName: string;
  reason?: string;
  reviewNote?: string;
  submittedAt: string;
  reviewedAt?: string;
};

export type FreshmanVerificationMethodsAvailability = {
  idCard: boolean;
  campusEmail: boolean;
  activationCode: boolean;
  manualReview: boolean;
};

export type FreshmanActivationCodeStatus = "ACTIVE" | "USED" | "REVOKED" | "EXPIRED";

export type FreshmanActivationCodeRecord = {
  id: string;
  studentNumber: string;
  realName: string;
  cohort: string;
  status: FreshmanActivationCodeStatus;
  expiresAt?: string;
  usedAt?: string;
  usedByUserId?: string;
  createdAt: string;
};

export type FreshmanVerificationSummary = {
  status: FreshmanVerificationStatus;
  eligible: boolean;
  currentCohort: string;
  verifiedCohort?: string;
  realName?: string;
  maskedIdCard?: string;
  maskedPhone?: string;
  maskedEmail?: string;
  verificationMethod?: FreshmanVerificationMethod;
  availableMethods?: FreshmanVerificationMethodsAvailability;
  review?: FreshmanVerificationReviewSummary;
  verifiedAt?: string;
  message?: string;
};

export type RoommateLobbyPage<T = unknown> = {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
  total: number;
};

export type RoommateStudentSearchResult = {
  userId: string;
  displayName: string;
  maskedPhone: string;
  profileStatus: RoommateProfileStatus | null;
  canInvite: boolean;
  canViewProfile: boolean;
  province?: string;
  gender?: StudentGender;
};

export type AppRelease = {
  version: string;
  date: string;
  type: "initial" | "patch" | "minor";
  title: string;
  changes: string[];
};

export type AdminDashboard = {
  totalUsers: number;
  publishedProfiles: number;
  pendingInvitations: number;
  roommateGroups: number;
  organizations: number;
  activeMembers: number;
  workRecords: number;
  files: number;
  storageBytes: number;
  pendingReports: number;
  pendingVerificationReviews: number;
  verifiedFreshmen: number;
  draftProfiles: number;
  formingGroups: number;
  lockedGroups: number;
  ungroupedStudents: number;
};

export type MatchingWeights = {
  schedule: number;
  lifestyle: number;
  environment: number;
  dormArea: number;
  interests: number;
  academics: number;
  personality: number;
};

export const MATCHING_FIELD_KEYS = [
  "province",
  "weekdayWakeRange",
  "weekendWakeRange",
  "weekdaySleepRange",
  "weekendSleepRange",
  "lightsOutRange",
  "napHabits",
  "easyToWake",
  "examWeekChanges",
  "oftenStayUpLate",
  "tidiness",
  "cleaningFrequencies",
  "snoring",
  "noiseSensitivity",
  "lightSensitivity",
  "acTemperature",
  "acceptsSpeaker",
  "usesHeadphones",
  "dormSoundHabit",
  "acceptableAreas",
  "preferredAreas",
  "areaImportance",
  "interests",
  "sportFrequencies",
  "gameFrequencies",
  "socialEnergy",
  "willingSharedMeals",
  "intendedMajor",
  "studyTimes",
  "studyAtmospheres",
  "mbtiType",
  "personalityTraits",
  "conflictStyles"
] as const;
export type MatchingFieldKey = (typeof MATCHING_FIELD_KEYS)[number];

export type MatchingFieldRule = {
  enabled: boolean;
  weight: number;
  toleranceMinutes?: number;
  maxDifference?: number;
};

export const DEFAULT_MATCHING_FIELD_RULES: Record<MatchingFieldKey, MatchingFieldRule> = {
  province: { enabled: true, weight: 0.2 },
  weekdayWakeRange: { enabled: true, weight: 1, toleranceMinutes: 180 },
  weekendWakeRange: { enabled: true, weight: 0.8, toleranceMinutes: 210 },
  weekdaySleepRange: { enabled: true, weight: 1.3, toleranceMinutes: 240 },
  weekendSleepRange: { enabled: true, weight: 1, toleranceMinutes: 270 },
  lightsOutRange: { enabled: true, weight: 1.3, toleranceMinutes: 180 },
  napHabits: { enabled: true, weight: 0.7 },
  easyToWake: { enabled: true, weight: 0.8 },
  examWeekChanges: { enabled: true, weight: 0.6 },
  oftenStayUpLate: { enabled: true, weight: 0.8 },
  tidiness: { enabled: true, weight: 1.3, maxDifference: 4 },
  cleaningFrequencies: { enabled: true, weight: 1.2 },
  snoring: { enabled: true, weight: 1.2 },
  noiseSensitivity: { enabled: true, weight: 1.3, maxDifference: 4 },
  lightSensitivity: { enabled: true, weight: 0.9, maxDifference: 4 },
  acTemperature: { enabled: true, weight: 1, maxDifference: 8 },
  acceptsSpeaker: { enabled: true, weight: 0.8 },
  usesHeadphones: { enabled: true, weight: 0.6 },
  dormSoundHabit: { enabled: true, weight: 1.4 },
  acceptableAreas: { enabled: true, weight: 1.3 },
  preferredAreas: { enabled: true, weight: 0.8 },
  areaImportance: { enabled: true, weight: 0.5, maxDifference: 4 },
  interests: { enabled: true, weight: 1 },
  sportFrequencies: { enabled: true, weight: 0.5 },
  gameFrequencies: { enabled: true, weight: 0.5 },
  socialEnergy: { enabled: true, weight: 0.7, maxDifference: 4 },
  willingSharedMeals: { enabled: true, weight: 0.4 },
  intendedMajor: { enabled: true, weight: 0.3 },
  studyTimes: { enabled: true, weight: 0.6 },
  studyAtmospheres: { enabled: true, weight: 1 },
  mbtiType: { enabled: true, weight: 0.7 },
  personalityTraits: { enabled: true, weight: 0.8 },
  conflictStyles: { enabled: true, weight: 1.2 }
};

export type MatchingConfiguration = {
  version: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  cohort: string;
  dimensionWeights: MatchingWeights;
  fieldRules: Partial<Record<MatchingFieldKey, MatchingFieldRule>>;
  hardConstraints: {
    requirePublished: boolean;
    excludeLocked: boolean;
    respectBlocks: boolean;
    requireDormAreaIntersection: boolean;
    requireSameGender: boolean;
  };
  recommendation: {
    minimumScore: number;
    limit: number;
    minimumCoverage: number;
  };
  grouping: {
    roomSize: 4 | 5;
    roomSizes: Array<4 | 5>;
    averageScoreWeight: number;
    lowestPairWeight: number;
    minimumPairScore: number;
    candidatePoolSize: number;
  };
  createdAt?: string;
  publishedAt?: string | null;
  publishedBy?: string | null;
};

export type QuestionnaireOptionDefinition = {
  id: string;
  label: string;
  ordinal?: number;
  enabled: boolean;
  retiredAt?: string | null;
};

export type QuestionnaireGroupDefinition = {
  key: string;
  label: string;
  order: number;
  allowCustom: boolean;
  options: QuestionnaireOptionDefinition[];
};

export type QuestionnaireDefinition = {
  version: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  cohort: string;
  groups: QuestionnaireGroupDefinition[];
  createdAt?: string;
  publishedAt?: string | null;
};

export const RUNTIME_CONFIG_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type RuntimeConfigStatus = (typeof RUNTIME_CONFIG_STATUSES)[number];

export type RuntimeHomeItem = {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
  order: number;
};

export type AppRuntimeConfiguration = {
  schemaVersion: 1;
  revision: number;
  cohort: string;
  status: RuntimeConfigStatus;
  maintenance: {
    enabled: boolean;
    title: string;
    message: string;
  };
  home: {
    announcementEnabled: boolean;
    announcementTitle: string;
    announcementBody: string;
    matchingTitle: string;
    verifiedDescription: string;
    unverifiedDescription: string;
    openItems: RuntimeHomeItem[];
    comingSoonTitle: string;
    comingSoonDescription: string;
  };
  verification: {
    guidance: string;
    idCardEnabled: boolean;
    activationCodeEnabled: boolean;
    campusEmailEnabled: boolean;
    manualReviewEnabled: boolean;
  };
  matching: {
    noticeEnabled: boolean;
    noticeTitle: string;
    noticeBody: string;
    profileEditingEnabled: boolean;
    profilePublishingEnabled: boolean;
    lobbyEnabled: boolean;
    searchEnabled: boolean;
    invitationsEnabled: boolean;
    favoritesEnabled: boolean;
    groupsEnabled: boolean;
    lobbyPageSize: number;
    deadline: string | null;
    deadlineMessage: string;
  };
  support: {
    contactEmail: string;
    helpText: string;
  };
};

export const ADMIN_SYSTEM_ROLES = [
  "SUPER_ADMIN",
  "MATCHING_ADMIN",
  "STUDENT_ADMIN",
  "ANALYST",
  "READ_ONLY_ADMIN",
  "AUDITOR"
] as const;
export type AdminSystemRole = (typeof ADMIN_SYSTEM_ROLES)[number];

export const ADMIN_IDENTITY_TYPES = ["CAMPUS_EMAIL", "WECHAT"] as const;
export type AdminIdentityType = (typeof ADMIN_IDENTITY_TYPES)[number];

export const ADMIN_PERMISSION_CODES = [
  "admin:dashboard:read",
  "admin:students:read",
  "admin:students:write",
  "admin:students:sensitive:read",
  "admin:questionnaires:read",
  "admin:questionnaires:write",
  "admin:matching:read",
  "admin:matching:write",
  "admin:allocation:read",
  "admin:allocation:write",
  "admin:analytics:read",
  "admin:reports:read",
  "admin:reports:write",
  "admin:roles:read",
  "admin:roles:write",
  "admin:audit:read",
  "admin:exports:create",
  "admin:exports:sensitive"
] as const;
export type AdminPermissionCode = (typeof ADMIN_PERMISSION_CODES)[number];

export type AdminRole = {
  id: string;
  name: string;
  systemRole?: AdminSystemRole;
  permissions: AdminPermissionCode[];
  immutable: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type MiniappAdminAccess = {
  isAdmin: boolean;
  isRoot: boolean;
  bootstrapAvailable: boolean;
  qualificationAvailable?: boolean;
  accountId?: string;
  displayName?: string;
  roles: AdminRole[];
  permissions: AdminPermissionCode[];
};

export type MiniappAdminAccount = {
  id: string;
  userId: string | null;
  displayName: string;
  identityType: AdminIdentityType;
  identityMasked: string;
  status: "INVITED" | "ACTIVE" | "DISABLED";
  isRoot: boolean;
  roles: AdminRole[];
  invitationExpiresAt?: string | null;
  activatedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type MiniappAdminInvitationResult = {
  account: MiniappAdminAccount;
  activationCode?: string;
  delivery: "EMAIL" | "MANUAL";
};

export type AdminAccountProvisionResult = {
  account: {
    id: string;
    username: string;
    displayName: string;
    identityType: AdminIdentityType;
    identityMasked: string;
    roles: AdminRole[];
  };
  setup: {
    totpSecret: string;
    totpUri: string;
  };
};

export type StudentAdminRecord = {
  userId: string;
  studentNumber: string | null;
  displayName: string;
  realName?: string | null;
  province?: string | null;
  gender?: StudentGender | null;
  maskedPhone?: string | null;
  cohort: string | null;
  verificationStatus: FreshmanVerificationStatus;
  accountStatus: string;
  profileStatus: RoommateProfileStatus | null;
  groupStatus: string | null;
  preferredAreas: string[];
  updatedAt: string;
  contactSettings?: ContactSettings;
  answers?: Partial<RoommateAnswers>;
};

export type DormRoomOccupancy = {
  id: string;
  cohort: string;
  areaId: string;
  areaName: string;
  buildingName: string;
  roomCode: string;
  capacity: number;
  baselineOccupancy: number;
  vacancyBeds: number;
  overCapacityBeds: number;
};

export type DormAreaOccupancySummary = {
  areaId: string;
  areaName: string;
  roomCount: number;
  capacity: number;
  baselineOccupancy: number;
  vacancyBeds: number;
  overCapacityBeds: number;
};

export type DormCapacityMoveRecommendation = {
  id: string;
  sourceRoomId: string;
  sourceAreaId: string;
  sourceBuildingName: string;
  sourceRoomCode: string;
  destinationRoomId: string;
  destinationAreaId: string;
  destinationBuildingName: string;
  destinationRoomCode: string;
  beds: number;
  status: "PENDING_STUDENT_SELECTION" | "ASSIGNED" | "COMPLETED" | "CANCELLED";
};

export type DormArrangementSnapshot = {
  id: string;
  cohort: string;
  sourceFileName: string;
  sourceSha256: string;
  importedAt: string;
  roomCapacity: number;
  roomCapacityRange: { min: number; max: number };
  assignmentCount: number;
  roomCount: number;
  privacyMode: "AGGREGATE_ONLY";
  rooms: DormRoomOccupancy[];
  areaSummaries: DormAreaOccupancySummary[];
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

export type DormAreaPreferenceSummary = {
  areaId: string;
  preferredCount: number;
  acceptableCount: number;
  answeredCount: number;
};

export type DormRoomRecommendation = {
  roomId: string;
  areaId: string;
  areaName: string;
  buildingName: string;
  roomCode: string;
  displayRoomCode: string;
  capacity: number;
  groupSize: number;
  spareBeds: number;
  baselineOccupancy: number;
  preferenceFit: "ALL_PREFERRED" | "ALL_ACCEPTABLE" | "PARTIAL" | "UNSPECIFIED" | "OUTSIDE_PREFERENCES";
  score: number;
  reasons: string[];
  warnings: string[];
};

export type DormClaimControl = {
  cohort: string;
  enabled: boolean;
  closedMessage: string;
  updatedAt?: string;
  updatedById?: string | null;
};

export type DormClaimAreaAvailability = {
  areaId: "hupan" | "liyuan";
  areaName: "湖畔" | "荔园2栋";
  groupSize: 4 | 5;
  totalRooms: number;
  claimedRooms: number;
  remainingRooms: number;
};

export type DormClaimAvailability = {
  cohort: string;
  enabled: boolean;
  closedMessage: string;
  inventoryConfigured: boolean;
  arrangementId: string | null;
  updatedAt: string;
  areas: DormClaimAreaAvailability[];
};

export type DormLockReceipt = {
  groupId: string;
  dormAreaId: "hupan" | "liyuan";
  priorityAt: string;
};

export type AdminQualificationCode = {
  id: string;
  label: string;
  systemRole: AdminSystemRole;
  status: "ACTIVE" | "USED" | "DISABLED" | "EXPIRED";
  expiresAt?: string | null;
  usedAt?: string | null;
  usedByUserId?: string | null;
  createdAt?: string;
};

export type AllocationProposalGroup = {
  id: string;
  memberIds: string[];
  averageScore: number;
  lowestPairScore: number;
  objectiveScore: number;
  dormAreaIntersection: string[];
  dormPreferenceSummary?: DormAreaPreferenceSummary[];
  recommendedDorm?: DormRoomRecommendation | null;
  assignedDormArea?: string | null;
  assignedDormRoomId?: string | null;
  roomCode?: string | null;
  warnings: string[];
  members?: Array<{
    userId: string;
    studentNumber?: string | null;
    realName?: string | null;
    maskedPhone?: string | null;
    province?: string | null;
    gender?: StudentGender | null;
    mbtiType?: MbtiType | null;
    intendedMajor?: string | null;
    preferredAreas?: string[];
    acceptableAreas?: string[];
  }>;
};

export type AllocationProposal = {
  id: string;
  cohort: string;
  status: "DRAFT" | "CONFIRMED" | "ARCHIVED";
  configurationVersion: string;
  dormArrangementId?: string | null;
  groups: AllocationProposalGroup[];
  unassignedUserIds: string[];
  unassignedMembers?: AllocationProposalGroup["members"];
  score: number;
  createdAt: string;
  confirmedAt?: string | null;
};

export const EXPORT_DATASETS = [
  "SUMMARY",
  "STUDENTS",
  "QUESTIONNAIRE",
  "DORM_CHOICES",
  "RECOMMENDATIONS",
  "INVITATIONS",
  "GROUPS",
  "ALLOCATION",
  "COMPLETE_WORKBOOK"
] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number];

export type ExportJob = {
  id: string;
  dataset: ExportDataset;
  format: "CSV" | "XLSX" | "ZIP";
  status: "QUEUED" | "PROCESSING" | "READY" | "FAILED" | "EXPIRED";
  includeSensitive: boolean;
  purpose: string;
  downloadUrl?: string;
  expiresAt?: string;
  createdAt: string;
};

export type FeatureFlags = {
  roommateMatching: boolean;
  organizations: boolean;
  workRecords: boolean;
  files: boolean;
  notifications: boolean;
};
