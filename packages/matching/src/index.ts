import { formatTimeRange, optionLabel, roommateOptions } from "@zhiren-hub/contracts/questionnaire";
import { DEFAULT_MATCHING_FIELD_RULES } from "@zhiren-hub/contracts/types";
import type {
  AllocationProposal,
  AllocationProposalGroup,
  MatchingConfiguration,
  MatchingFieldKey,
  MatchingWeights,
  MbtiType,
  RoommateAnswers,
  RoommateProfileStatus,
  TagSelection,
  TimeRange
} from "@zhiren-hub/contracts/types";
import { summarizeDormAreaPreferences } from "./dormCapacity";

export * from "./dormCapacity";

export type {
  MatchingConfiguration,
  MatchingFieldKey,
  MatchingWeights,
  RoommateAnswers,
  RoommateProfileStatus,
  TagSelection,
  TimeRange
};

export type MatchingProfile = {
  userId: string;
  status: RoommateProfileStatus;
  lockedGroupId?: string | null;
  blockedUserIds?: string[];
  answers: RoommateAnswers;
};

export type DimensionKey = keyof MatchingWeights;

export type DimensionScore = {
  key: DimensionKey;
  label: string;
  score: number;
  usedFields: number;
  possibleFields: number;
};

export type MatchResult = {
  candidateId: string;
  score: number;
  coverage: number;
  coverageLevel: "LOW" | "MEDIUM" | "HIGH";
  coverageNotice?: string;
  reasons: string[];
  conflicts: string[];
  dimensions: DimensionScore[];
  dormAreaIntersection: string[];
  commonInterests: string[];
  scheduleSummary: string;
  configurationVersion: string;
};

export type GroupMatchResult = {
  memberIds: string[];
  averageScore: number;
  lowestPairScore: number;
  lowestPair: [string, string] | null;
  pairResults: Array<{ a: string; b: string; result: MatchResult | null; rejectedReason?: string }>;
  warnings: string[];
  configurationVersion: string;
};

export const defaultMatchingWeights: MatchingWeights = {
  schedule: 30,
  lifestyle: 25,
  environment: 15,
  dormArea: 8,
  interests: 10,
  academics: 7,
  personality: 5
};

export const defaultMatchingConfiguration: MatchingConfiguration = {
  version: "0.8.0",
  status: "PUBLISHED",
  cohort: "2026",
  dimensionWeights: defaultMatchingWeights,
  fieldRules: DEFAULT_MATCHING_FIELD_RULES,
  hardConstraints: {
    requirePublished: true,
    excludeLocked: true,
    respectBlocks: true,
    requireDormAreaIntersection: false,
    requireSameGender: true
  },
  recommendation: {
    minimumScore: 0,
    limit: 20,
    minimumCoverage: 0
  },
  grouping: {
    roomSize: 4,
    roomSizes: [4, 5],
    averageScoreWeight: 0.7,
    lowestPairWeight: 0.3,
    minimumPairScore: 50,
    candidatePoolSize: 12
  }
};

const dimensionLabels: Record<DimensionKey, string> = {
  schedule: "作息与熄灯",
  lifestyle: "生活习惯",
  environment: "声音、灯光和温度环境",
  dormArea: "宿舍区域偏好",
  interests: "兴趣和社交",
  academics: "学业与学习氛围",
  personality: "性格与沟通偏好"
};

export function normalizeWeights(weights: MatchingWeights): MatchingWeights {
  const entries = Object.entries(weights) as Array<[DimensionKey, number]>;
  const total = entries.reduce((sum, [, value]) => sum + Math.max(0, value), 0);
  if (total <= 0) return { ...defaultMatchingWeights };
  return Object.fromEntries(
    entries.map(([key, value]) => [key, (Math.max(0, value) / total) * 100])
  ) as MatchingWeights;
}

export type MatchingConfigurationInput = MatchingWeights | MatchingConfiguration;

export function resolveMatchingConfiguration(
  input: MatchingConfigurationInput = defaultMatchingConfiguration
): MatchingConfiguration {
  if ("dimensionWeights" in input) {
    return {
      ...defaultMatchingConfiguration,
      ...input,
      dimensionWeights: { ...input.dimensionWeights },
      fieldRules: { ...defaultMatchingConfiguration.fieldRules, ...input.fieldRules },
      hardConstraints: {
        ...defaultMatchingConfiguration.hardConstraints,
        ...input.hardConstraints,
        requireSameGender: true
      },
      recommendation: { ...defaultMatchingConfiguration.recommendation, ...input.recommendation },
      grouping: { ...defaultMatchingConfiguration.grouping, ...input.grouping }
    };
  }
  return {
    ...defaultMatchingConfiguration,
    dimensionWeights: { ...input }
  };
}

export function minutesFromTime(value: string): number {
  const [hourRaw, minuteRaw] = value.split(":");
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    throw new Error(`Invalid HH:mm time: ${value}`);
  }
  return hour * 60 + minute;
}

export function circularMinuteDiff(a: string, b: string): number {
  const diff = Math.abs(minutesFromTime(a) - minutesFromTime(b));
  return Math.min(diff, 1440 - diff);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function rangeCenter(range: TimeRange): number {
  return (range.startMinute + range.endMinute) / 2;
}

export function timeRangeSimilarity(a?: TimeRange, b?: TimeRange, tolerance = 240): number | undefined {
  if (!a || !b) return undefined;
  const overlap = Math.min(a.endMinute, b.endMinute) - Math.max(a.startMinute, b.startMinute);
  if (overlap >= 0) {
    const shortestSpan = Math.min(a.endMinute - a.startMinute, b.endMinute - b.startMinute);
    if (shortestSpan === 0) return rangeCenter(a) === rangeCenter(b) ? 1 : 0.8;
    return 0.8 + 0.2 * clamp01(overlap / shortestSpan);
  }
  const gap = Math.max(a.startMinute, b.startMinute) - Math.min(a.endMinute, b.endMinute);
  return 0.8 * clamp01(1 - gap / tolerance);
}

function numericSimilarity(a?: number, b?: number, maxDiff = 4): number | undefined {
  if (typeof a !== "number" || typeof b !== "number") return undefined;
  return clamp01(1 - Math.abs(a - b) / maxDiff);
}

function booleanSimilarity(a?: boolean, b?: boolean): number | undefined {
  if (typeof a !== "boolean" || typeof b !== "boolean") return undefined;
  return a === b ? 1 : 0.35;
}

function exactTextSimilarity(a?: string, b?: string): number | undefined {
  if (!a || !b) return undefined;
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase() ? 1 : 0.45;
}

export function mbtiSimilarity(a?: MbtiType, b?: MbtiType): number | undefined {
  if (!a || !b) return undefined;
  const matchingLetters = [...a].filter((letter, index) => letter === b[index]).length;
  return 0.4 + matchingLetters * 0.15;
}

function provinceSimilarity(a?: string, b?: string): number | undefined {
  if (!a?.trim() || !b?.trim()) return undefined;
  return a.trim() === b.trim() ? 1 : 0.65;
}

function selectionValues(selection?: TagSelection): string[] {
  if (!selection) return [];
  return [
    ...selection.optionIds,
    ...selection.customTags.map((tag) => `custom:${tag.trim().toLocaleLowerCase()}`)
  ];
}

function jaccard(a?: string[], b?: string[]): number | undefined {
  if (!a?.length || !b?.length) return undefined;
  const left = new Set(a);
  const right = new Set(b);
  const intersection = [...left].filter((item) => right.has(item)).length;
  const union = new Set([...left, ...right]).size;
  return union === 0 ? undefined : intersection / union;
}

function tagSimilarity(a?: TagSelection, b?: TagSelection): number | undefined {
  return jaccard(selectionValues(a), selectionValues(b));
}

function averageOrdinal(
  selection: TagSelection | undefined,
  options: Array<{ id: string; ordinal?: number }>
): number | undefined {
  if (!selection) return undefined;
  const ordinalById = new Map(options.map((option) => [option.id, option.ordinal]));
  const values = selection.optionIds
    .map((id) => ordinalById.get(id))
    .filter((value): value is number => typeof value === "number");
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;
}

function orderedSelectionSimilarity(
  a: TagSelection | undefined,
  b: TagSelection | undefined,
  options: Array<{ id: string; ordinal?: number }>
): number | undefined {
  const left = averageOrdinal(a, options);
  const right = averageOrdinal(b, options);
  if (left === undefined || right === undefined) return tagSimilarity(a, b);
  const ordinalScore = clamp01(1 - Math.abs(left - right) / 4);
  const setScore = tagSimilarity(a, b);
  return setScore === undefined ? ordinalScore : (ordinalScore + setScore) / 2;
}

function intersect(a?: string[], b?: string[]): string[] {
  if (!a?.length || !b?.length) return [];
  const right = new Set(b);
  return [...new Set(a.filter((item) => right.has(item)))];
}

function directionalSoundScore(
  habit: RoommateAnswers["dormSoundHabit"],
  sensitivity?: number
): number | undefined {
  if (!habit || typeof sensitivity !== "number") return undefined;
  const habitLevel = { QUIET: 0, CONTROLLED: 1, FREQUENT: 2, LOUD: 3 }[habit];
  return clamp01(1 - (habitLevel * sensitivity) / 15);
}

function directionalSnoringScore(
  snoring: RoommateAnswers["snoring"],
  mindsSnoring?: boolean
): number | undefined {
  if (!snoring || typeof mindsSnoring !== "boolean") return undefined;
  if (!mindsSnoring || snoring === "NO") return 1;
  if (snoring === "UNSURE") return 0.65;
  return snoring === "OCCASIONAL" ? 0.45 : 0;
}

function averageDefined(...scores: Array<number | undefined>): number | undefined {
  const values = scores.filter((score): score is number => typeof score === "number");
  return values.length ? values.reduce((sum, score) => sum + score, 0) / values.length : undefined;
}

type FieldScore = {
  key: MatchingFieldKey;
  score?: number;
  weight: number;
};

function fieldScore(
  key: MatchingFieldKey,
  score: number | undefined,
  configuration: MatchingConfiguration
): FieldScore | undefined {
  const rule = configuration.fieldRules[key];
  if (rule?.enabled === false) return undefined;
  return { key, score, weight: Math.max(0, rule?.weight ?? 1) };
}

function average(scores: Array<FieldScore | undefined>): { score?: number; used: number; possible: number } {
  const enabledScores = scores.filter((score): score is FieldScore => Boolean(score && score.weight > 0));
  const usedScores = enabledScores.filter(
    (entry): entry is FieldScore & { score: number } => typeof entry.score === "number"
  );
  if (usedScores.length === 0) return { used: 0, possible: enabledScores.length };
  const totalWeight = usedScores.reduce((sum, entry) => sum + entry.weight, 0);
  return {
    score:
      totalWeight > 0
        ? usedScores.reduce((sum, entry) => sum + entry.score * entry.weight, 0) / totalWeight
        : undefined,
    used: usedScores.length,
    possible: enabledScores.length
  };
}

function dimension(key: DimensionKey, scores: Array<FieldScore | undefined>): DimensionScore {
  const result = average(scores);
  return {
    key,
    label: dimensionLabels[key],
    score: Math.round((result.score ?? 0) * 100),
    usedFields: result.used,
    possibleFields: result.possible
  };
}

export function checkHardConstraints(
  a: MatchingProfile,
  b: MatchingProfile,
  input: MatchingConfigurationInput = defaultMatchingConfiguration
): string[] {
  const configuration = resolveMatchingConfiguration(input);
  const reasons: string[] = [];
  if (configuration.hardConstraints.requirePublished && a.status !== "PUBLISHED")
    reasons.push("你的匹配档案尚未发布");
  if (configuration.hardConstraints.requirePublished && b.status !== "PUBLISHED")
    reasons.push("对方匹配档案尚未发布");
  if (configuration.hardConstraints.excludeLocked && a.lockedGroupId) reasons.push("你已经在锁定小组中");
  if (configuration.hardConstraints.excludeLocked && b.lockedGroupId) reasons.push("对方已经在锁定小组中");
  if (
    configuration.hardConstraints.respectBlocks &&
    (a.blockedUserIds?.includes(b.userId) || b.blockedUserIds?.includes(a.userId))
  )
    reasons.push("任一方已选择不再匹配");

  const areaIntersection = intersect(a.answers.acceptableAreas, b.answers.acceptableAreas);
  if (
    (a.answers.acceptableAreas?.length ?? 0) > 0 &&
    (b.answers.acceptableAreas?.length ?? 0) > 0 &&
    areaIntersection.length === 0 &&
    configuration.hardConstraints.requireDormAreaIntersection
  ) {
    reasons.push("可接受宿舍区没有交集");
  }
  if (configuration.hardConstraints.requireSameGender) {
    if (!a.answers.gender || !b.answers.gender) reasons.push("性别信息尚未完善");
    else if (a.answers.gender !== b.answers.gender) reasons.push("不同性别不能组成舍友小组");
  }
  return reasons;
}

function buildDimensions(
  a: RoommateAnswers,
  b: RoommateAnswers,
  configuration: MatchingConfiguration
): DimensionScore[] {
  const tolerance = (key: MatchingFieldKey, fallback: number) =>
    configuration.fieldRules[key]?.toleranceMinutes ?? fallback;
  const maxDifference = (key: MatchingFieldKey, fallback: number) =>
    configuration.fieldRules[key]?.maxDifference ?? fallback;
  return [
    dimension("schedule", [
      fieldScore(
        "weekdayWakeRange",
        timeRangeSimilarity(a.weekdayWakeRange, b.weekdayWakeRange, tolerance("weekdayWakeRange", 180)),
        configuration
      ),
      fieldScore(
        "weekendWakeRange",
        timeRangeSimilarity(a.weekendWakeRange, b.weekendWakeRange, tolerance("weekendWakeRange", 210)),
        configuration
      ),
      fieldScore(
        "weekdaySleepRange",
        timeRangeSimilarity(a.weekdaySleepRange, b.weekdaySleepRange, tolerance("weekdaySleepRange", 240)),
        configuration
      ),
      fieldScore(
        "weekendSleepRange",
        timeRangeSimilarity(a.weekendSleepRange, b.weekendSleepRange, tolerance("weekendSleepRange", 270)),
        configuration
      ),
      fieldScore(
        "lightsOutRange",
        timeRangeSimilarity(a.lightsOutRange, b.lightsOutRange, tolerance("lightsOutRange", 180)),
        configuration
      ),
      fieldScore("napHabits", tagSimilarity(a.napHabits, b.napHabits), configuration),
      fieldScore("easyToWake", booleanSimilarity(a.easyToWake, b.easyToWake), configuration),
      fieldScore("examWeekChanges", tagSimilarity(a.examWeekChanges, b.examWeekChanges), configuration),
      fieldScore("oftenStayUpLate", booleanSimilarity(a.oftenStayUpLate, b.oftenStayUpLate), configuration)
    ]),
    dimension("lifestyle", [
      fieldScore(
        "tidiness",
        numericSimilarity(a.tidiness, b.tidiness, maxDifference("tidiness", 4)),
        configuration
      ),
      fieldScore(
        "cleaningFrequencies",
        orderedSelectionSimilarity(
          a.cleaningFrequencies,
          b.cleaningFrequencies,
          roommateOptions.cleaningFrequencies
        ),
        configuration
      ),
      fieldScore(
        "snoring",
        averageDefined(
          directionalSnoringScore(a.snoring, b.mindsSnoring),
          directionalSnoringScore(b.snoring, a.mindsSnoring)
        ),
        configuration
      )
    ]),
    dimension("environment", [
      fieldScore(
        "noiseSensitivity",
        numericSimilarity(a.noiseSensitivity, b.noiseSensitivity, maxDifference("noiseSensitivity", 4)),
        configuration
      ),
      fieldScore(
        "lightSensitivity",
        numericSimilarity(a.lightSensitivity, b.lightSensitivity, maxDifference("lightSensitivity", 4)),
        configuration
      ),
      fieldScore(
        "acTemperature",
        numericSimilarity(a.acTemperature, b.acTemperature, maxDifference("acTemperature", 8)),
        configuration
      ),
      fieldScore("acceptsSpeaker", booleanSimilarity(a.acceptsSpeaker, b.acceptsSpeaker), configuration),
      fieldScore("usesHeadphones", booleanSimilarity(a.usesHeadphones, b.usesHeadphones), configuration),
      fieldScore(
        "dormSoundHabit",
        averageDefined(
          directionalSoundScore(a.dormSoundHabit, b.noiseSensitivity),
          directionalSoundScore(b.dormSoundHabit, a.noiseSensitivity)
        ),
        configuration
      )
    ]),
    dimension("dormArea", [
      fieldScore(
        "acceptableAreas",
        a.acceptableAreas?.length && b.acceptableAreas?.length
          ? intersect(a.acceptableAreas, b.acceptableAreas).length > 0
            ? 1
            : 0
          : undefined,
        configuration
      ),
      fieldScore("preferredAreas", jaccard(a.preferredAreas, b.preferredAreas), configuration),
      fieldScore(
        "areaImportance",
        numericSimilarity(a.areaImportance, b.areaImportance, maxDifference("areaImportance", 4)),
        configuration
      )
    ]),
    dimension("interests", [
      fieldScore("province", provinceSimilarity(a.province, b.province), configuration),
      fieldScore("interests", tagSimilarity(a.interests, b.interests), configuration),
      fieldScore(
        "sportFrequencies",
        orderedSelectionSimilarity(a.sportFrequencies, b.sportFrequencies, roommateOptions.frequencies),
        configuration
      ),
      fieldScore(
        "gameFrequencies",
        orderedSelectionSimilarity(a.gameFrequencies, b.gameFrequencies, roommateOptions.frequencies),
        configuration
      ),
      fieldScore(
        "socialEnergy",
        numericSimilarity(a.socialEnergy, b.socialEnergy, maxDifference("socialEnergy", 4)),
        configuration
      ),
      fieldScore(
        "willingSharedMeals",
        booleanSimilarity(a.willingSharedMeals, b.willingSharedMeals),
        configuration
      )
    ]),
    dimension("academics", [
      fieldScore("intendedMajor", exactTextSimilarity(a.intendedMajor, b.intendedMajor), configuration),
      fieldScore("studyTimes", tagSimilarity(a.studyTimes, b.studyTimes), configuration),
      fieldScore("studyAtmospheres", tagSimilarity(a.studyAtmospheres, b.studyAtmospheres), configuration)
    ]),
    dimension("personality", [
      fieldScore("mbtiType", mbtiSimilarity(a.mbtiType, b.mbtiType), configuration),
      fieldScore("personalityTraits", tagSimilarity(a.personalityTraits, b.personalityTraits), configuration),
      fieldScore("conflictStyles", tagSimilarity(a.conflictStyles, b.conflictStyles), configuration)
    ])
  ];
}

function commonSelectionLabels(a?: TagSelection, b?: TagSelection): string[] {
  const common = intersect(selectionValues(a), selectionValues(b));
  return common.map((value) => (value.startsWith("custom:") ? value.slice(7) : optionLabel(value)));
}

function buildReasons(dimensions: DimensionScore[], a: RoommateAnswers, b: RoommateAnswers): string[] {
  const reasons = dimensions
    .filter((item) => item.usedFields > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 4)
    .map((item) => `${item.label}相似度较高（${item.score}分）`);
  const common = commonSelectionLabels(a.interests, b.interests);
  if (common.length > 0) reasons.push(`共同兴趣包括 ${common.slice(0, 3).join("、")}`);
  const mbtiScore = mbtiSimilarity(a.mbtiType, b.mbtiType);
  if (mbtiScore !== undefined && mbtiScore >= 0.7)
    reasons.push(`MBTI 自我描述较相近：${a.mbtiType} / ${b.mbtiType}`);
  const areas = intersect(a.acceptableAreas, b.acceptableAreas).map(optionLabel);
  if (areas.length > 0) reasons.push(`可接受宿舍区有交集：${areas.join("、")}`);
  return reasons.slice(0, 6);
}

function buildConflicts(dimensions: DimensionScore[], a: RoommateAnswers, b: RoommateAnswers): string[] {
  const conflicts: string[] = [];
  if (
    a.weekdaySleepRange &&
    b.weekdaySleepRange &&
    Math.abs(rangeCenter(a.weekdaySleepRange) - rangeCenter(b.weekdaySleepRange)) >= 240
  ) {
    conflicts.push("工作日睡觉时间区间差异较大");
  }
  if ((directionalSoundScore(b.dormSoundHabit, a.noiseSensitivity) ?? 1) < 0.35)
    conflicts.push("你对声音较敏感，对方宿舍聊天或语音频率较高");
  if ((directionalSoundScore(a.dormSoundHabit, b.noiseSensitivity) ?? 1) < 0.35)
    conflicts.push("对方对声音较敏感，你的宿舍聊天或语音频率较高");
  if (
    typeof a.acTemperature === "number" &&
    typeof b.acTemperature === "number" &&
    Math.abs(a.acTemperature - b.acTemperature) >= 5
  ) {
    conflicts.push("空调温度偏好差异明显");
  }
  const low = dimensions
    .filter((item) => item.usedFields > 0 && item.score < 45)
    .sort((left, right) => left.score - right.score)[0];
  if (low) conflicts.push(`${low.label}存在潜在差异`);
  return [...new Set(conflicts)].slice(0, 3);
}

function coverageLevel(coverage: number): MatchResult["coverageLevel"] {
  if (coverage < 0.35) return "LOW";
  if (coverage < 0.65) return "MEDIUM";
  return "HIGH";
}

export function matchProfiles(
  owner: MatchingProfile,
  candidate: MatchingProfile,
  input: MatchingConfigurationInput = defaultMatchingConfiguration
): MatchResult | null {
  const configuration = resolveMatchingConfiguration(input);
  if (checkHardConstraints(owner, candidate, configuration).length > 0) return null;
  const normalized = normalizeWeights(configuration.dimensionWeights);
  const dimensions = buildDimensions(owner.answers, candidate.answers, configuration);
  const usable = dimensions.filter((item) => item.usedFields > 0);
  const usedWeight = usable.reduce((sum, item) => sum + normalized[item.key], 0);
  const score =
    usedWeight > 0
      ? Math.round(usable.reduce((sum, item) => sum + item.score * normalized[item.key], 0) / usedWeight)
      : 0;
  const usedFields = dimensions.reduce((sum, item) => sum + item.usedFields, 0);
  const possibleFields = dimensions.reduce((sum, item) => sum + item.possibleFields, 0);
  const coverage = possibleFields > 0 ? Number((usedFields / possibleFields).toFixed(2)) : 0;
  const level = coverageLevel(coverage);
  return {
    candidateId: candidate.userId,
    score,
    coverage,
    coverageLevel: level,
    coverageNotice: level === "LOW" ? "信息不足，结果仅供参考" : undefined,
    reasons: buildReasons(dimensions, owner.answers, candidate.answers),
    conflicts: buildConflicts(dimensions, owner.answers, candidate.answers),
    dimensions,
    dormAreaIntersection: intersect(owner.answers.acceptableAreas, candidate.answers.acceptableAreas).map(
      optionLabel
    ),
    commonInterests: commonSelectionLabels(owner.answers.interests, candidate.answers.interests),
    scheduleSummary: `${formatTimeRange(candidate.answers.weekdayWakeRange)} 起 / ${formatTimeRange(candidate.answers.weekdaySleepRange)} 睡`,
    configurationVersion: configuration.version
  };
}

export function recommendProfiles(
  owner: MatchingProfile,
  candidates: MatchingProfile[],
  input: MatchingConfigurationInput = defaultMatchingConfiguration
): MatchResult[] {
  const configuration = resolveMatchingConfiguration(input);
  return candidates
    .filter((candidate) => candidate.userId !== owner.userId)
    .map((candidate) => matchProfiles(owner, candidate, configuration))
    .filter((result): result is MatchResult => Boolean(result))
    .filter(
      (result) =>
        result.score >= configuration.recommendation.minimumScore &&
        result.coverage >= configuration.recommendation.minimumCoverage
    )
    .sort((left, right) => right.score - left.score || left.candidateId.localeCompare(right.candidateId))
    .slice(0, configuration.recommendation.limit);
}

export function rankProfiles(
  owner: MatchingProfile,
  candidates: MatchingProfile[],
  input: MatchingConfigurationInput = defaultMatchingConfiguration
): MatchResult[] {
  const configuration = resolveMatchingConfiguration(input);
  return candidates
    .filter((candidate) => candidate.userId !== owner.userId)
    .map((candidate) => matchProfiles(owner, candidate, configuration))
    .filter((result): result is MatchResult => Boolean(result))
    .sort((left, right) => right.score - left.score || left.candidateId.localeCompare(right.candidateId));
}

export function matchGroup(
  profiles: MatchingProfile[],
  input: MatchingConfigurationInput = defaultMatchingConfiguration
): GroupMatchResult {
  const configuration = resolveMatchingConfiguration(input);
  const pairResults: GroupMatchResult["pairResults"] = [];
  for (let i = 0; i < profiles.length; i += 1) {
    for (let j = i + 1; j < profiles.length; j += 1) {
      const a = profiles[i]!;
      const b = profiles[j]!;
      const rejected = checkHardConstraints(a, b, configuration);
      const result = rejected.length === 0 ? matchProfiles(a, b, configuration) : null;
      pairResults.push({ a: a.userId, b: b.userId, result, rejectedReason: rejected[0] });
    }
  }

  const scores = pairResults
    .map((pair) => pair.result?.score)
    .filter((score): score is number => typeof score === "number");
  const averageScore = scores.length
    ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    : 0;
  const lowestPairResult = pairResults
    .filter((pair) => pair.result)
    .sort((left, right) => (left.result?.score ?? 0) - (right.result?.score ?? 0))[0];
  const lowestPairScore = lowestPairResult?.result?.score ?? 0;
  const warnings: string[] = [];
  if (profiles.length < 2 || profiles.length > 5) warnings.push("舍友小组人数需要在 2 至 5 人之间");
  if (profiles.length >= 2 && profiles.length < 4)
    warnings.push(`还差 ${4 - profiles.length} 人即可锁定，也可继续组至 5 人`);
  if (pairResults.some((pair) => !pair.result)) warnings.push("小组内存在不满足硬性条件的两人组合");
  if (lowestPairScore > 0 && lowestPairScore < 55)
    warnings.push("最低两人匹配分偏低，平均分可能掩盖严重冲突");
  return {
    memberIds: profiles.map((profile) => profile.userId),
    averageScore,
    lowestPairScore,
    lowestPair: lowestPairResult ? [lowestPairResult.a, lowestPairResult.b] : null,
    pairResults,
    warnings,
    configurationVersion: configuration.version
  };
}

export type AllocationOptions = {
  id?: string;
  lockedGroups?: string[][];
  pinnedPairs?: Array<[string, string]>;
  forbiddenPairs?: Array<[string, string]>;
  createdAt?: string;
};

function pairKey(a: string, b: string): string {
  return [a, b].sort().join("::");
}

function combinations<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  const visit = (start: number, current: T[]) => {
    if (current.length === size) {
      result.push([...current]);
      return;
    }
    for (let index = start; index <= items.length - (size - current.length); index += 1) {
      current.push(items[index]!);
      visit(index + 1, current);
      current.pop();
    }
  };
  visit(0, []);
  return result;
}

function intersectMany(values: Array<string[] | undefined>): string[] {
  const populated = values.filter((value): value is string[] => Boolean(value?.length));
  if (populated.length === 0) return [];
  return populated.slice(1).reduce((current, value) => intersect(current, value), [...populated[0]!]);
}

function allocationGroup(
  profiles: MatchingProfile[],
  configuration: MatchingConfiguration,
  index: number
): AllocationProposalGroup | null {
  const result = matchGroup(profiles, configuration);
  if (result.pairResults.some((pair) => !pair.result)) return null;
  const objectiveScore = Math.round(
    result.averageScore * configuration.grouping.averageScoreWeight +
      result.lowestPairScore * configuration.grouping.lowestPairWeight
  );
  return {
    id: `proposal-group-${index + 1}`,
    memberIds: result.memberIds,
    averageScore: result.averageScore,
    lowestPairScore: result.lowestPairScore,
    objectiveScore,
    dormAreaIntersection: intersectMany(profiles.map((profile) => profile.answers.acceptableAreas)).map(
      optionLabel
    ),
    dormPreferenceSummary: summarizeDormAreaPreferences(profiles.map((profile) => profile.answers)),
    warnings:
      result.lowestPairScore < configuration.grouping.minimumPairScore
        ? [...result.warnings, "最低两人匹配分低于当前分组阈值"]
        : result.warnings
  };
}

export function createAllocationProposal(
  profiles: MatchingProfile[],
  input: MatchingConfigurationInput = defaultMatchingConfiguration,
  options: AllocationOptions = {}
): AllocationProposal {
  const configuration = resolveMatchingConfiguration(input);
  const roomSizes = [...new Set(configuration.grouping.roomSizes?.length
    ? configuration.grouping.roomSizes
    : [configuration.grouping.roomSize])]
    .filter((size): size is 4 | 5 => size === 4 || size === 5)
    .sort((left, right) => right - left);
  const minimumRoomSize = Math.min(...roomSizes);
  const canPartition = (() => {
    const memo = new Map<number, boolean>([[0, true]]);
    const visit = (count: number): boolean => {
      if (count < 0) return false;
      const cached = memo.get(count);
      if (cached !== undefined) return cached;
      const result = roomSizes.some((size) => visit(count - size));
      memo.set(count, result);
      return result;
    };
    return visit;
  })();
  const profileById = new Map(profiles.map((profile) => [profile.userId, profile]));
  const forbidden = new Set((options.forbiddenPairs ?? []).map(([a, b]) => pairKey(a, b)));
  const pinned = new Map<string, Set<string>>();
  for (const [a, b] of options.pinnedPairs ?? []) {
    if (!pinned.has(a)) pinned.set(a, new Set());
    if (!pinned.has(b)) pinned.set(b, new Set());
    pinned.get(a)!.add(b);
    pinned.get(b)!.add(a);
  }

  const groups: AllocationProposalGroup[] = [];
  const assigned = new Set<string>();
  for (const memberIds of options.lockedGroups ?? []) {
    if (![4, 5].includes(memberIds.length) || new Set(memberIds).size !== memberIds.length) continue;
    if (memberIds.some((memberId) => assigned.has(memberId))) continue;
    const members = memberIds
      .map((id) => profileById.get(id))
      .filter((item): item is MatchingProfile => Boolean(item));
    if (members.length !== memberIds.length) continue;
    const group = allocationGroup(members, configuration, groups.length);
    if (!group) continue;
    groups.push(group);
    members.forEach((member) => assigned.add(member.userId));
  }

  const remaining = profiles.filter(
    (profile) => !assigned.has(profile.userId) && profile.status === "PUBLISHED" && !profile.lockedGroupId
  );

  const compatible = (group: MatchingProfile[]) => {
    for (let left = 0; left < group.length; left += 1) {
      for (let right = left + 1; right < group.length; right += 1) {
        const a = group[left]!;
        const b = group[right]!;
        if (forbidden.has(pairKey(a.userId, b.userId))) return false;
        if (checkHardConstraints(a, b, configuration).length > 0) return false;
      }
    }
    return group.every((profile) => {
      const required = pinned.get(profile.userId);
      if (!required?.size) return true;
      return [...required].every((id) => group.some((candidate) => candidate.userId === id));
    });
  };

  const compatibilityCount = (profile: MatchingProfile) =>
    remaining.filter(
      (candidate) =>
        candidate.userId !== profile.userId &&
        !assigned.has(candidate.userId) &&
        !forbidden.has(pairKey(profile.userId, candidate.userId)) &&
        checkHardConstraints(profile, candidate, configuration).length === 0
    ).length;

  while (remaining.filter((profile) => !assigned.has(profile.userId)).length >= minimumRoomSize) {
    const available = remaining
      .filter((profile) => !assigned.has(profile.userId))
      .sort(
        (left, right) =>
          compatibilityCount(left) - compatibilityCount(right) || left.userId.localeCompare(right.userId)
      );
    const seed = available[0]!;
    const rankedPeers = available
      .slice(1)
      .map((profile) => ({
        profile,
        result: matchProfiles(seed, profile, configuration)
      }))
      .filter((entry): entry is { profile: MatchingProfile; result: MatchResult } => Boolean(entry.result))
      .sort(
        (left, right) =>
          right.result.score - left.result.score || left.profile.userId.localeCompare(right.profile.userId)
      )
      .slice(0, configuration.grouping.candidatePoolSize)
      .map((entry) => entry.profile);

    const candidates = roomSizes
      .filter((roomSize) => roomSize <= available.length)
      .flatMap((roomSize) =>
        combinations(rankedPeers, roomSize - 1)
          .map((peers) => [seed, ...peers])
          .filter(compatible)
          .map((members) => ({
            members,
            group: allocationGroup(members, configuration, groups.length),
            leavesCompleteRooms: canPartition(available.length - roomSize)
          }))
      )
      .filter(
        (entry): entry is {
          members: MatchingProfile[];
          group: AllocationProposalGroup;
          leavesCompleteRooms: boolean;
        } => Boolean(entry.group)
      )
      .sort(
        (left, right) =>
          Number(right.leavesCompleteRooms) - Number(left.leavesCompleteRooms) ||
          right.group.objectiveScore - left.group.objectiveScore ||
          left.group.memberIds.join(":").localeCompare(right.group.memberIds.join(":"))
      );

    const selected = candidates[0];
    if (!selected) {
      assigned.add(seed.userId);
      continue;
    }
    groups.push(selected.group);
    selected.members.forEach((member) => assigned.add(member.userId));
  }

  const groupedIds = new Set(groups.flatMap((group) => group.memberIds));
  const unassignedUserIds = profiles
    .filter((profile) => !groupedIds.has(profile.userId))
    .map((profile) => profile.userId)
    .sort();
  const score = groups.length
    ? Math.round(groups.reduce((sum, group) => sum + group.objectiveScore, 0) / groups.length)
    : 0;
  return {
    id: options.id ?? `allocation-${configuration.cohort}-${Date.now()}`,
    cohort: configuration.cohort,
    status: "DRAFT",
    configurationVersion: configuration.version,
    groups,
    unassignedUserIds,
    score,
    createdAt: options.createdAt ?? new Date().toISOString()
  };
}
