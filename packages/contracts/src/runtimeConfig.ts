import type { AppRuntimeConfiguration } from "./types";

export type { AppRuntimeConfiguration } from "./types";

export function createDefaultRuntimeConfiguration(cohort = "2026"): AppRuntimeConfiguration {
  return {
    schemaVersion: 1,
    revision: 1,
    cohort,
    status: "PUBLISHED",
    maintenance: {
      enabled: false,
      title: "系统维护",
      message: "部分服务正在维护，请稍后再试。"
    },
    home: {
      announcementEnabled: false,
      announcementTitle: "",
      announcementBody: "",
      matchingTitle: "宿舍匹配",
      verifiedDescription: "{cohort} 级新生已认证",
      unverifiedDescription: "完成当届新生认证后进入匹配大厅",
      openItems: [
        {
          id: "profile",
          title: "新生认证与七步匹配档案",
          description: "四/五人组队，支持作息区间和兴趣标签",
          enabled: true,
          order: 0
        },
        {
          id: "recommendations",
          title: "推荐、邀请、收藏与不再匹配",
          description: "联系方式仅向已认证同届新生展示",
          enabled: true,
          order: 1
        },
        {
          id: "grouping",
          title: "逐步组队",
          description: "满四/五人后可锁定",
          enabled: true,
          order: 2
        }
      ],
      comingSoonTitle: "更多校园协作",
      comingSoonDescription: "组织、工作记录、文件与通用通知正在准备中。"
    },
    verification: {
      guidance: "优先使用名单中的真实姓名和身份证号核验；认证成功后将唯一绑定当前微信。",
      idCardEnabled: true,
      activationCodeEnabled: true,
      campusEmailEnabled: true,
      manualReviewEnabled: true
    },
    matching: {
      noticeEnabled: false,
      noticeTitle: "",
      noticeBody: "",
      profileEditingEnabled: true,
      profilePublishingEnabled: true,
      lobbyEnabled: true,
      searchEnabled: true,
      invitationsEnabled: true,
      favoritesEnabled: true,
      groupsEnabled: true,
      lobbyPageSize: 20,
      deadline: null,
      deadlineMessage: ""
    },
    support: {
      contactEmail: "verify@demoowner.com",
      helpText: ""
    }
  };
}

export const defaultRuntimeConfiguration = createDefaultRuntimeConfiguration();

export function normalizeRuntimeConfiguration(
  value: Partial<AppRuntimeConfiguration> | null | undefined,
  cohort = value?.cohort || "2026"
): AppRuntimeConfiguration {
  const fallback = createDefaultRuntimeConfiguration(cohort);
  if (!value || typeof value !== "object") return fallback;
  return {
    ...fallback,
    ...value,
    schemaVersion: 1,
    cohort,
    maintenance: { ...fallback.maintenance, ...(value.maintenance || {}) },
    home: {
      ...fallback.home,
      ...(value.home || {}),
      openItems: Array.isArray(value.home?.openItems) ? value.home.openItems : fallback.home.openItems
    },
    verification: { ...fallback.verification, ...(value.verification || {}) },
    matching: { ...fallback.matching, ...(value.matching || {}) },
    support: { ...fallback.support, ...(value.support || {}) }
  };
}
