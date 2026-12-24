import type {
  ContactMethod,
  ContactMethodType,
  ContactSettings,
  QuestionnaireDefinition,
  RoommateAnswers,
  TagSelection,
  TimeRange
} from "./types";
import { MBTI_TYPES, type MbtiType } from "./types";

export type ChoiceOption = {
  id: string;
  label: string;
  ordinal?: number;
};

export const ROOMMATE_SCHEMA_VERSION = 2 as const;
export const ROOM_SIZE_RANGE = { min: 4, max: 5 } as const;
export const EMPTY_TAG_SELECTION: TagSelection = { optionIds: [], customTags: [] };
export const EMPTY_CONTACT_SETTINGS: ContactSettings = {
  methods: [],
  preferredType: null,
  visibility: "VERIFIED_FRESHMEN",
  consentedAt: null
};

export const MBTI_DIMENSION_EXPLANATIONS = [
  { code: "E / I", meaning: "外向 / 内向：更偏向从外部互动或独处思考中恢复精力。" },
  { code: "S / N", meaning: "实感 / 直觉：更关注具体事实，或更关注联系、趋势与可能性。" },
  { code: "T / F", meaning: "思考 / 情感：做决定时更偏向逻辑标准，或更偏向价值与关系影响。" },
  { code: "J / P", meaning: "判断 / 感知：更偏好计划和确定性，或更偏好灵活与开放选择。" }
] as const;

export const MBTI_TYPE_EXPLANATIONS: Record<MbtiType, string> = {
  INTJ: "独立，重视长期规划和逻辑结构。",
  INTP: "好奇，偏爱分析原理和探索可能。",
  ENTJ: "果断，擅长组织目标和推动行动。",
  ENTP: "灵活，喜欢讨论新想法和挑战惯例。",
  INFJ: "内敛，关注价值与长期的人际影响。",
  INFP: "重视个人价值、同理心和表达空间。",
  ENFJ: "热情，重视合作与群体氛围。",
  ENFP: "开放，富有想象力并乐于连接他人。",
  ISTJ: "可靠，重视秩序、责任和明确安排。",
  ISFJ: "细致、体贴，重视稳定与他人需要。",
  ESTJ: "务实、直接，偏好清晰规则和执行。",
  ESFJ: "友善，重视互动、关系和共同约定。",
  ISTP: "冷静、务实，偏好灵活解决具体问题。",
  ISFP: "温和，注重当下体验和个人空间。",
  ESTP: "行动力强、适应快，喜欢直接体验。",
  ESFP: "活跃、友好，重视轻松真实的互动。"
};

export const roommateOptions = {
  dormAreas: [
    { id: "hupan", label: "湖畔" },
    { id: "liyuan", label: "荔园2栋" }
  ],
  napHabits: [
    { id: "none", label: "基本不午睡" },
    { id: "occasional", label: "偶尔午睡" },
    { id: "weekday", label: "工作日午睡" },
    { id: "weekend", label: "周末午睡" },
    { id: "daily", label: "几乎每天午睡" },
    { id: "quiet_needed", label: "午睡时需要安静" }
  ],
  examWeekChanges: [
    { id: "stable", label: "作息基本不变" },
    { id: "earlier_wake", label: "会更早起" },
    { id: "later_sleep", label: "会晚睡" },
    { id: "earlier_sleep", label: "会早睡" },
    { id: "quieter", label: "对安静要求提高" }
  ],
  cleaningFrequencies: [
    { id: "daily", label: "每天简单整理", ordinal: 4 },
    { id: "weekly_2_3", label: "每周 2–3 次", ordinal: 3 },
    { id: "weekly", label: "每周 1 次", ordinal: 2 },
    { id: "when_dirty", label: "脏了就打扫", ordinal: 2 },
    { id: "rotating", label: "轮值打扫", ordinal: 2 },
    { id: "monthly", label: "每月集中整理", ordinal: 1 }
  ],
  interests: [
    "阅读",
    "电影",
    "音乐",
    "摄影",
    "动漫",
    "编程",
    "科创",
    "数码",
    "游戏",
    "桌游",
    "羽毛球",
    "篮球",
    "足球",
    "跑步",
    "健身",
    "徒步",
    "旅行",
    "烹饪",
    "手工",
    "公益"
  ].map((label, index) => ({ id: `interest_${index + 1}`, label })),
  frequencies: [
    { id: "never", label: "基本没有", ordinal: 0 },
    { id: "monthly", label: "每月 1–3 次", ordinal: 1 },
    { id: "weekly_1_2", label: "每周 1–2 次", ordinal: 2 },
    { id: "weekly_3_4", label: "每周 3–4 次", ordinal: 3 },
    { id: "daily", label: "几乎每天", ordinal: 4 },
    { id: "weekends", label: "主要在周末", ordinal: 2 },
    { id: "holidays", label: "主要在假期", ordinal: 1 }
  ],
  studyTimes: [
    { id: "morning", label: "早晨" },
    { id: "daytime", label: "白天课间" },
    { id: "after_dinner", label: "晚饭后" },
    { id: "evening", label: "晚间" },
    { id: "late_night", label: "深夜" }
  ],
  studyAtmospheres: [
    { id: "silent", label: "保持安静" },
    { id: "quiet_chat", label: "可轻声交流" },
    { id: "discussion", label: "可一起讨论" },
    { id: "white_noise", label: "允许白噪音" },
    { id: "independent", label: "学习时互不打扰" },
    { id: "together", label: "愿意共同学习" }
  ],
  mbtiTypes: MBTI_TYPES.map((type) => ({ id: type, label: type })),
  personalityTraits: [
    "慢热",
    "外向",
    "独处需求高",
    "随和",
    "有计划",
    "注重边界",
    "乐于分享",
    "情绪稳定",
    "表达直接",
    "细致"
  ].map((label, index) => ({ id: `trait_${index + 1}`, label })),
  conflictStyles: [
    { id: "direct", label: "及时当面沟通" },
    { id: "cool_down", label: "先冷静再沟通" },
    { id: "text", label: "文字沟通" },
    { id: "mediator", label: "必要时请第三方协调" },
    { id: "review", label: "定期复盘" },
    { id: "no_backlog", label: "不希望问题积压" }
  ]
} satisfies Record<string, ChoiceOption[]>;

const retiredAt = "2026-08-01T00:00:00.000Z";
const retiredQuestionnaireOptions = {
  dormAreas: [
    { id: "xinyuan", label: "欣园", enabled: false, retiredAt },
    { id: "chuangyuan", label: "创园", enabled: false, retiredAt }
  ],
  examWeekChanges: [{ id: "more_dorm_study", label: "宿舍学习时间增加", enabled: false, retiredAt }],
  studyTimes: [{ id: "outside_dorm", label: "通常不在宿舍学习", enabled: false, retiredAt }],
  roommateAgreementPreferences: [
    { id: "create", label: "愿意共同制定", enabled: false, retiredAt },
    { id: "follow", label: "愿意遵守共同约定", enabled: false, retiredAt },
    { id: "simple", label: "希望规则简洁", enabled: false, retiredAt },
    { id: "adaptive", label: "希望按需调整", enabled: false, retiredAt },
    { id: "lightweight", label: "不希望过度约束", enabled: false, retiredAt }
  ]
} as const;

export const defaultQuestionnaireDefinition: QuestionnaireDefinition = {
  version: "0.8.0",
  status: "PUBLISHED",
  cohort: "2026",
  groups: Object.entries(roommateOptions).map(([key, options], order) => ({
    key,
    label:
      {
        dormAreas: "宿舍区域",
        napHabits: "午睡习惯",
        examWeekChanges: "考试周变化",
        cleaningFrequencies: "打扫频率",
        interests: "兴趣标签",
        frequencies: "活动频率",
        studyTimes: "学习时段",
        studyAtmospheres: "学习氛围",
        mbtiTypes: "MBTI",
        personalityTraits: "性格特征",
        conflictStyles: "沟通方式"
      }[key] ?? key,
    order,
    allowCustom: [
      "interests",
      "studyTimes",
      "studyAtmospheres",
      "personalityTraits",
      "conflictStyles"
    ].includes(key),
    options: [
      ...options.map((option) => ({ ...option, enabled: true })),
      ...((retiredQuestionnaireOptions[key as keyof typeof retiredQuestionnaireOptions] ?? []) as readonly {
        id: string;
        label: string;
        enabled: false;
        retiredAt: string;
      }[])
    ]
  }))
};

const questionnaireAnswerFields: Record<string, Array<keyof RoommateAnswers>> = {
  dormAreas: ["acceptableAreas", "preferredAreas"],
  napHabits: ["napHabits"],
  examWeekChanges: ["examWeekChanges"],
  cleaningFrequencies: ["cleaningFrequencies"],
  interests: ["interests"],
  frequencies: ["sportFrequencies", "gameFrequencies"],
  studyTimes: ["studyTimes"],
  studyAtmospheres: ["studyAtmospheres"],
  mbtiTypes: ["mbtiType"],
  personalityTraits: ["personalityTraits"],
  conflictStyles: ["conflictStyles"]
};

export function collectUsedQuestionnaireOptionIds(
  answers: readonly RoommateAnswers[]
): Record<string, string[]> {
  const used = new Map<string, Set<string>>();
  for (const [groupKey, fields] of Object.entries(questionnaireAnswerFields)) {
    const ids = new Set<string>();
    for (const answer of answers) {
      for (const field of fields) {
        const value = answer[field];
        if (Array.isArray(value)) {
          value.filter((item): item is string => typeof item === "string").forEach((item) => ids.add(item));
        } else if (value && typeof value === "object" && "optionIds" in value) {
          (value as TagSelection).optionIds.forEach((item) => ids.add(item));
        } else if (typeof value === "string" && value) {
          ids.add(value);
        }
      }
    }
    used.set(groupKey, ids);
  }
  return Object.fromEntries([...used].map(([key, ids]) => [key, [...ids]]));
}

export function findRemovedUsedQuestionnaireOptions(
  current: QuestionnaireDefinition,
  next: QuestionnaireDefinition,
  usedByGroup: Record<string, readonly string[]>
): Array<{ groupKey: string; optionId: string }> {
  const nextByGroup = new Map(
    next.groups.map((group) => [group.key, new Set(group.options.map((option) => option.id))])
  );
  const missing: Array<{ groupKey: string; optionId: string }> = [];
  for (const group of current.groups) {
    const nextIds = nextByGroup.get(group.key) ?? new Set<string>();
    const usedIds = new Set(usedByGroup[group.key] ?? []);
    for (const option of group.options) {
      if (usedIds.has(option.id) && !nextIds.has(option.id)) {
        missing.push({ groupKey: group.key, optionId: option.id });
      }
    }
  }
  return missing;
}

const allOptionGroups: ChoiceOption[][] = [
  ...Object.values(roommateOptions),
  ...Object.values(retiredQuestionnaireOptions).map((options) => [...options])
];

export function optionLabel(optionId: string): string {
  for (const group of allOptionGroups) {
    const found = group.find((option) => option.id === optionId);
    if (found) return found.label;
  }
  return optionId;
}

export function formatMinute(minute: number): string {
  const normalized = ((Math.round(minute) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatTimeRange(range?: TimeRange): string {
  if (!range) return "--";
  return `${formatMinute(range.startMinute)}–${formatMinute(range.endMinute)}`;
}

export function parseClockMinute(value: string, overnight = false): number | undefined {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59) return undefined;
  const raw = hour * 60 + minute;
  return overnight && raw < 12 * 60 ? raw + 1440 : raw;
}

function sanitizeStrings(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    )
  ]
    .map((item) => item.slice(0, maxLength))
    .slice(0, maxItems);
}

function parseLooseList(value: unknown): string[] {
  if (Array.isArray(value)) return sanitizeStrings(value, 20, 30);
  if (typeof value !== "string") return [];
  return value
    .split(/[、，,；;/\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeDormAreas(value: unknown): string[] {
  const byId = new Map(roommateOptions.dormAreas.map((option) => [option.id, option.id]));
  const byLabel = new Map(roommateOptions.dormAreas.map((option) => [option.label, option.id]));
  return [
    ...new Set(
      parseLooseList(value)
        .map((entry) => byId.get(entry) ?? byLabel.get(entry))
        .filter((entry): entry is string => Boolean(entry))
    )
  ];
}

function withoutRetiredOptions(selection: TagSelection, retiredIds: readonly string[]): TagSelection {
  const retired = new Set(retiredIds);
  const retiredLabels = new Set(retiredIds.map(optionLabel));
  return {
    optionIds: selection.optionIds.filter((id) => !retired.has(id)),
    customTags: selection.customTags.filter((label) => !retiredLabels.has(label))
  };
}

export function normalizeTagSelection(
  value: unknown,
  options: ChoiceOption[],
  legacyValues: unknown[] = []
): TagSelection {
  const optionIds = new Set<string>();
  const customTags = new Set<string>();
  const optionById = new Map(options.map((option) => [option.id, option]));
  const optionByLabel = new Map(options.map((option) => [option.label, option]));

  const add = (entry: string) => {
    const normalized = entry.trim();
    if (!normalized) return;
    const option = optionById.get(normalized) ?? optionByLabel.get(normalized);
    if (option) optionIds.add(option.id);
    else customTags.add(normalized.slice(0, 20));
  };

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const object = value as Record<string, unknown>;
    sanitizeStrings(object.optionIds, 20, 40).forEach(add);
    sanitizeStrings(object.customTags, 10, 20).forEach((item) => customTags.add(item));
  } else {
    parseLooseList(value).forEach(add);
  }
  legacyValues.flatMap(parseLooseList).forEach(add);
  return { optionIds: [...optionIds].slice(0, 20), customTags: [...customTags].slice(0, 10) };
}

export function normalizeFrequencyOptionIds(optionIds: readonly string[]): string[] {
  const unique = [...new Set(optionIds)];
  return unique.length > 1 ? unique.filter((id) => id !== "never") : unique;
}

function normalizeRange(value: unknown, overnight: boolean, legacy: unknown): TimeRange | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const object = value as Record<string, unknown>;
    const startMinute = Number(object.startMinute);
    const endMinute = Number(object.endMinute);
    if (Number.isInteger(startMinute) && Number.isInteger(endMinute) && startMinute <= endMinute) {
      return { startMinute, endMinute };
    }
  }
  if (typeof legacy === "string") {
    const minute = parseClockMinute(legacy, overnight);
    if (minute !== undefined) return { startMinute: minute, endMinute: minute };
  }
  return undefined;
}

function copyString(source: Record<string, unknown>, key: string, maxLength: number): string | undefined {
  const value = source[key];
  return typeof value === "string" && value.trim() ? value.trim().slice(0, maxLength) : undefined;
}

function copyNumber(
  source: Record<string, unknown>,
  key: string,
  min: number,
  max: number
): number | undefined {
  const value = source[key];
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : undefined;
}

function copyBoolean(source: Record<string, unknown>, key: string): boolean | undefined {
  return typeof source[key] === "boolean" ? (source[key] as boolean) : undefined;
}

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

export function normalizeRoommateAnswers(value: unknown): RoommateAnswers {
  const source =
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const legacyNote = copyString(source, "otherNotes", 400);
  const soundLegacy = copyString(source, "callHabit", 120) ?? "";
  const dormSoundHabit = ["大声", "外放", "多人"].some((word) => soundLegacy.includes(word))
    ? "LOUD"
    : ["经常", "语音", "电话"].some((word) => soundLegacy.includes(word))
      ? "FREQUENT"
      : soundLegacy
        ? "CONTROLLED"
        : source.dormSoundHabit;
  const mbtiCandidate = String(source.mbtiType ?? source.personalityType ?? "").toUpperCase();

  return compact<RoommateAnswers>({
    nickname: copyString(source, "nickname", 40),
    grade: copyString(source, "grade", 20),
    residentialCollege: copyString(source, "residentialCollege", 80),
    province: copyString(source, "province", 20),
    gender: ["MALE", "FEMALE"].includes(String(source.gender))
      ? (source.gender as RoommateAnswers["gender"])
      : undefined,
    intendedMajor: copyString(source, "intendedMajor", 80),
    intro: copyString(source, "intro", 600),
    avatarSeed: copyString(source, "avatarSeed", 40),
    preferredAreas: normalizeDormAreas(source.preferredAreas),
    acceptableAreas: normalizeDormAreas(source.acceptableAreas),
    areaImportance: copyNumber(source, "areaImportance", 1, 5),
    weekdayWakeRange: normalizeRange(source.weekdayWakeRange, false, source.weekdayWake),
    weekendWakeRange: normalizeRange(source.weekendWakeRange, false, source.weekendWake),
    weekdaySleepRange: normalizeRange(source.weekdaySleepRange, true, source.weekdaySleep),
    weekendSleepRange: normalizeRange(source.weekendSleepRange, true, source.weekendSleep),
    lightsOutRange: normalizeRange(source.lightsOutRange, true, source.lightsOut),
    napHabits: normalizeTagSelection(source.napHabits, roommateOptions.napHabits, [source.napHabit]),
    easyToWake: copyBoolean(source, "easyToWake"),
    oftenStayUpLate: copyBoolean(source, "oftenStayUpLate"),
    examWeekChanges: withoutRetiredOptions(
      normalizeTagSelection(source.examWeekChanges, roommateOptions.examWeekChanges, [source.examWeekChange]),
      ["more_dorm_study"]
    ),
    snoring: ["NO", "UNSURE", "OCCASIONAL", "OFTEN"].includes(String(source.snoring))
      ? (source.snoring as RoommateAnswers["snoring"])
      : undefined,
    mindsSnoring: copyBoolean(source, "mindsSnoring"),
    tidiness: copyNumber(source, "tidiness", 1, 5),
    cleaningFrequencies: normalizeTagSelection(
      source.cleaningFrequencies,
      roommateOptions.cleaningFrequencies,
      [source.cleaningFrequency]
    ),
    noiseSensitivity: copyNumber(source, "noiseSensitivity", 1, 5),
    lightSensitivity: copyNumber(source, "lightSensitivity", 1, 5),
    acceptsSpeaker: copyBoolean(source, "acceptsSpeaker"),
    usesHeadphones: copyBoolean(source, "usesHeadphones"),
    acTemperature: copyNumber(source, "acTemperature", 16, 30),
    dormSoundHabit: ["QUIET", "CONTROLLED", "FREQUENT", "LOUD"].includes(String(dormSoundHabit))
      ? (dormSoundHabit as RoommateAnswers["dormSoundHabit"])
      : undefined,
    socialEnergy: copyNumber(source, "socialEnergy", 1, 5),
    roommateBoundary: copyString(source, "roommateBoundary", 120),
    interests: normalizeTagSelection(source.interests, roommateOptions.interests, [
      source.interestTags,
      source.customInterests,
      source.mediaPreference
    ]),
    sportFrequencies: (() => {
      const selection = normalizeTagSelection(source.sportFrequencies, roommateOptions.frequencies, [
        source.sportHabit
      ]);
      return { ...selection, optionIds: normalizeFrequencyOptionIds(selection.optionIds) };
    })(),
    gameFrequencies: (() => {
      const selection = normalizeTagSelection(source.gameFrequencies, roommateOptions.frequencies, [
        source.gameHabit
      ]);
      return { ...selection, optionIds: normalizeFrequencyOptionIds(selection.optionIds) };
    })(),
    willingSharedMeals: copyBoolean(source, "willingSharedMeals"),
    studyTimes: withoutRetiredOptions(
      normalizeTagSelection(source.studyTimes, roommateOptions.studyTimes, [source.studyTimePreference]),
      ["outside_dorm"]
    ),
    studyAtmospheres: normalizeTagSelection(source.studyAtmospheres, roommateOptions.studyAtmospheres, [
      source.studyAtmosphere
    ]),
    mbtiType: MBTI_TYPES.includes(mbtiCandidate as MbtiType)
      ? (mbtiCandidate as MbtiType)
      : undefined,
    personalityTraits: normalizeTagSelection(source.personalityTraits, roommateOptions.personalityTraits, [
      source.personalityTags
    ]),
    conflictStyles: normalizeTagSelection(source.conflictStyles, roommateOptions.conflictStyles, [
      source.conflictStyle
    ]),
    otherNotes: legacyNote?.includes("请勿填写身份证号") ? undefined : legacyNote
  });
}

function normalizeContactMethod(
  type: ContactMethodType,
  value: unknown,
  label?: unknown
): ContactMethod | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const method: ContactMethod = { type, value: value.trim().slice(0, 120) };
  if (type === "OTHER" && typeof label === "string" && label.trim()) method.label = label.trim().slice(0, 20);
  return method;
}

export function normalizeContactSettings(value: unknown, legacyAnswers?: unknown): ContactSettings {
  const source =
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const legacy =
    legacyAnswers && typeof legacyAnswers === "object" && !Array.isArray(legacyAnswers)
      ? (legacyAnswers as Record<string, unknown>)
      : {};
  const rawMethods = Array.isArray(source.methods) ? source.methods : [];
  const methods: ContactMethod[] = [];
  for (const raw of rawMethods) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const object = raw as Record<string, unknown>;
    const type = String(object.type) as ContactMethodType;
    if (!["WECHAT", "QQ", "PHONE", "OTHER"].includes(type)) continue;
    const method = normalizeContactMethod(type, object.value, object.label);
    if (method && !methods.some((item) => item.type === type)) methods.push(method);
  }

  const legacyCandidates: Array<ContactMethod | undefined> = [
    normalizeContactMethod("WECHAT", legacy.contactWechat),
    normalizeContactMethod("QQ", legacy.contactQQ),
    normalizeContactMethod("PHONE", legacy.contactPhone),
    normalizeContactMethod(
      "OTHER",
      legacy.contactOtherValue ?? legacy.contactEmail,
      legacy.contactOtherLabel ?? "邮箱"
    )
  ];
  for (const method of legacyCandidates) {
    if (method && !methods.some((item) => item.type === method.type)) methods.push(method);
  }

  const preferredRaw = source.preferredType ?? legacy.preferredContact;
  const preferredType = methods.some((method) => method.type === preferredRaw)
    ? (preferredRaw as ContactMethodType)
    : (methods[0]?.type ?? null);
  const visibility =
    source.visibility === "HIDDEN" || source.visibility === "VERIFIED_FRESHMEN"
      ? source.visibility
      : "VERIFIED_FRESHMEN";
  const consentedAt =
    typeof source.consentedAt === "string" && !Number.isNaN(Date.parse(source.consentedAt))
      ? source.consentedAt
      : null;
  return { methods: methods.slice(0, 4), preferredType, visibility, consentedAt };
}

export function normalizeContactSettingsForStorage(
  value: unknown,
  previousValue?: unknown,
  confirmedAt = new Date().toISOString()
): ContactSettings {
  const next = normalizeContactSettings(value);
  if (next.visibility === "HIDDEN" || !next.consentedAt) {
    return { ...next, consentedAt: null };
  }
  const previous = normalizeContactSettings(previousValue);
  return {
    ...next,
    consentedAt:
      previous.visibility === "VERIFIED_FRESHMEN" && previous.consentedAt ? previous.consentedAt : confirmedAt
  };
}

export function orderContactMethods(settings?: ContactSettings): ContactMethod[] {
  if (!settings) return [];
  return [...settings.methods].sort(
    (left, right) =>
      Number(right.type === settings.preferredType) - Number(left.type === settings.preferredType)
  );
}
