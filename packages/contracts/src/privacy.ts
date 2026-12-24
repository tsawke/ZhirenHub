import { orderContactMethods } from "./questionnaire";
import type { PublicRoommateProfile, RoommateAnswers, VisibilityLevel, VisibilityMap } from "./types";

export type RelationshipState = {
  isSelf?: boolean;
  invitationAcceptedMutually?: boolean;
  viewerIsPlatformAdmin?: boolean;
  viewerIsVerifiedFreshman?: boolean;
  viewerCohort?: string;
  targetCohort?: string;
  blocked?: boolean;
  contactView?: "PREVIEW" | "DETAIL";
};

export const defaultVisibility: VisibilityMap = {
  nickname: "PUBLIC",
  grade: "PUBLIC",
  residentialCollege: "PUBLIC",
  province: "PUBLIC",
  gender: "PUBLIC",
  intendedMajor: "PUBLIC",
  intro: "PUBLIC",
  avatarSeed: "PUBLIC",
  preferredAreas: "PUBLIC",
  acceptableAreas: "MATCH_ONLY",
  areaImportance: "MATCH_ONLY",
  weekdayWakeRange: "PUBLIC",
  weekendWakeRange: "MATCH_ONLY",
  weekdaySleepRange: "PUBLIC",
  weekendSleepRange: "MATCH_ONLY",
  lightsOutRange: "MATCH_ONLY",
  napHabits: "MATCH_ONLY",
  easyToWake: "MATCH_ONLY",
  oftenStayUpLate: "MATCH_ONLY",
  examWeekChanges: "MATCH_ONLY",
  snoring: "MATCH_ONLY",
  mindsSnoring: "MATCH_ONLY",
  tidiness: "PUBLIC",
  cleaningFrequencies: "PUBLIC",
  noiseSensitivity: "MATCH_ONLY",
  lightSensitivity: "MATCH_ONLY",
  acceptsSpeaker: "MATCH_ONLY",
  usesHeadphones: "MATCH_ONLY",
  acTemperature: "MATCH_ONLY",
  dormSoundHabit: "MATCH_ONLY",
  socialEnergy: "PUBLIC",
  roommateBoundary: "MATCH_ONLY",
  interests: "PUBLIC",
  sportFrequencies: "PUBLIC",
  gameFrequencies: "PUBLIC",
  willingSharedMeals: "MATCH_ONLY",
  studyTimes: "PUBLIC",
  studyAtmospheres: "PUBLIC",
  mbtiType: "PUBLIC",
  personalityTraits: "PUBLIC",
  conflictStyles: "MATCH_ONLY",
  otherNotes: "PRIVATE"
};

function canSee(level: VisibilityLevel, relationship: RelationshipState): boolean {
  if (relationship.isSelf) return true;
  if (level === "PUBLIC") return true;
  if (level === "MUTUAL") return Boolean(relationship.invitationAcceptedMutually);
  return false;
}

export function normalizeVisibility(visibility?: VisibilityMap): VisibilityMap {
  return { ...defaultVisibility, ...visibility };
}

export function filterRoommateAnswers(
  answers: RoommateAnswers,
  visibility: VisibilityMap | undefined,
  relationship: RelationshipState
): Partial<RoommateAnswers> {
  const normalized = normalizeVisibility(visibility);
  const result: Partial<RoommateAnswers> = {};
  for (const [key, value] of Object.entries(answers) as Array<
    [keyof RoommateAnswers, RoommateAnswers[keyof RoommateAnswers]]
  >) {
    if (canSee(normalized[key] ?? "PRIVATE", relationship)) result[key] = value as never;
  }
  return result;
}

export function filterRoommateProfile(
  profile: PublicRoommateProfile,
  relationship: RelationshipState
): PublicRoommateProfile {
  const sameCohort =
    Boolean(relationship.viewerCohort) &&
    Boolean(relationship.targetCohort) &&
    relationship.viewerCohort === relationship.targetCohort;
  const canSeeVerifiedContacts = Boolean(
    relationship.viewerIsVerifiedFreshman &&
      sameCohort &&
      !relationship.blocked &&
      profile.status === "PUBLISHED" &&
      profile.contactSettings?.visibility === "VERIFIED_FRESHMEN" &&
      profile.contactSettings.consentedAt
  );
  const canSeeContacts = Boolean(relationship.isSelf || canSeeVerifiedContacts);
  const orderedMethods = canSeeContacts ? orderContactMethods(profile.contactSettings) : [];
  const visibleMethods =
    relationship.isSelf || relationship.contactView !== "PREVIEW"
      ? orderedMethods
      : orderedMethods.slice(0, 1);
  return {
    ...profile,
    visibility: normalizeVisibility(profile.visibility),
    answers: filterRoommateAnswers(profile.answers, profile.visibility, relationship),
    contactSettings:
      canSeeContacts && profile.contactSettings
        ? { ...profile.contactSettings, methods: visibleMethods }
        : undefined
  };
}

export function redactForLog(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactForLog);
  if (value && typeof value === "object") {
    const redacted: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (/token|phone|wechat|email|contact|answer|password|secret|code|idcard|id_card|idnumber/i.test(key))
        redacted[key] = "[REDACTED]";
      else redacted[key] = redactForLog(entry);
    }
    return redacted;
  }
  return value;
}
