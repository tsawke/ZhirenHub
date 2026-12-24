import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Switch, Textarea, View } from "@tarojs/components";
import {
  normalizeRuntimeConfiguration,
  type AppRuntimeConfiguration
} from "@zhiren-hub/contracts/runtime-config";
import {
  defaultQuestionnaireDefinition,
} from "@zhiren-hub/contracts/questionnaire";
import {
  DEFAULT_MATCHING_FIELD_RULES,
  MATCHING_FIELD_KEYS,
  type MatchingFieldKey,
  type MiniappAdminAccess
} from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, SegmentedTabs, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, hasAdminPermission } from "../shared";

type Tab = "runtime" | "features" | "matching" | "questionnaire";

const featureLabels: Record<string, string> = {
  roommateMatching: "宿舍匹配",
  organizations: "组织模块",
  workRecords: "工作记录",
  files: "文件模块",
  notifications: "通用通知"
};

const verificationToggleLabels: Record<string, string> = {
  idCardEnabled: "姓名与身份证认证",
  activationCodeEnabled: "新生激活码认证",
  campusEmailEnabled: "校园邮箱认证",
  manualReviewEnabled: "管理员人工复核"
};

const matchingToggleLabels: Record<string, string> = {
  profileEditingEnabled: "编辑匹配档案",
  profilePublishingEnabled: "发布匹配档案",
  lobbyEnabled: "匹配大厅与详情",
  searchEnabled: "按姓名或手机号搜索",
  invitationsEnabled: "发送与接受邀请",
  favoritesEnabled: "收藏功能",
  groupsEnabled: "逐步组队与锁定"
};

const weightLabels: Record<string, string> = {
  schedule: "作息",
  lifestyle: "生活习惯",
  environment: "环境偏好",
  dormArea: "宿舍区",
  interests: "兴趣",
  academics: "学业",
  personality: "性格"
};

const fieldRuleMeta: Record<
  MatchingFieldKey,
  { label: string; tuning?: "time" | "difference"; tuningLabel?: string }
> = {
  province: { label: "省份共同背景" },
  weekdayWakeRange: { label: "工作日起床", tuning: "time" },
  weekendWakeRange: { label: "周末起床", tuning: "time" },
  weekdaySleepRange: { label: "工作日睡觉", tuning: "time" },
  weekendSleepRange: { label: "周末睡觉", tuning: "time" },
  lightsOutRange: { label: "熄灯时间", tuning: "time" },
  napHabits: { label: "午睡习惯" },
  easyToWake: { label: "睡眠较浅" },
  examWeekChanges: { label: "考试周变化" },
  oftenStayUpLate: { label: "偶尔熬夜" },
  tidiness: { label: "整洁程度", tuning: "difference", tuningLabel: "最大整洁度差" },
  cleaningFrequencies: { label: "打扫频率" },
  snoring: { label: "打鼾适配" },
  noiseSensitivity: { label: "声音敏感度", tuning: "difference", tuningLabel: "最大敏感度差" },
  lightSensitivity: { label: "光线敏感度", tuning: "difference", tuningLabel: "最大敏感度差" },
  acTemperature: { label: "空调温度", tuning: "difference", tuningLabel: "最大温差（℃）" },
  acceptsSpeaker: { label: "接受声音外放" },
  usesHeadphones: { label: "使用耳机" },
  dormSoundHabit: { label: "宿舍声音习惯" },
  acceptableAreas: { label: "可接受宿舍区" },
  preferredAreas: { label: "偏好宿舍区" },
  areaImportance: { label: "宿舍区重视程度", tuning: "difference", tuningLabel: "最大重视度差" },
  interests: { label: "兴趣标签" },
  sportFrequencies: { label: "运动频率" },
  gameFrequencies: { label: "游戏频率" },
  socialEnergy: { label: "社交活跃度", tuning: "difference", tuningLabel: "最大活跃度差" },
  willingSharedMeals: { label: "愿意一起吃饭" },
  intendedMajor: { label: "意向专业" },
  studyTimes: { label: "学习时段" },
  studyAtmospheres: { label: "学习氛围" },
  mbtiType: { label: "MBTI 自我描述" },
  personalityTraits: { label: "性格特征" },
  conflictStyles: { label: "沟通方式" }
};

const hardConstraintLabels: Record<string, string> = {
  requirePublished: "仅推荐已发布档案",
  excludeLocked: "排除已锁定成员",
  respectBlocks: "严格执行不再匹配关系",
  requireDormAreaIntersection: "宿舍区必须有交集",
  requireSameGender: "仅允许同性别匹配与组队（固定）"
};

function configValue(item: any) {
  const value = item?.configuration ?? item ?? null;
  if (!value) return null;
  return {
    ...value,
    fieldRules: { ...DEFAULT_MATCHING_FIELD_RULES, ...(value.fieldRules ?? {}) },
    hardConstraints: { ...value.hardConstraints, requireSameGender: true }
  };
}

function definitionValue(item: any) {
  const definition = item?.definition ?? item ?? null;
  if (!definition) return null;
  const existingKeys = new Set((definition.groups ?? []).map((group: any) => group.key));
  return {
    ...definition,
    groups: [
      ...(definition.groups ?? []),
      ...defaultQuestionnaireDefinition.groups.filter((group) => !existingKeys.has(group.key))
    ].map((group, order) => ({ ...group, order }))
  };
}

function recordId(item: any) {
  return item?.id ?? item?._id ?? "";
}

function Configurations({ access }: { access: MiniappAdminAccess }) {
  const canReadMatching = hasAdminPermission(access, "admin:matching:read");
  const canWriteMatching = hasAdminPermission(access, "admin:matching:write");
  const canReadQuestionnaires = hasAdminPermission(access, "admin:questionnaires:read");
  const canWriteQuestionnaires = hasAdminPermission(access, "admin:questionnaires:write");
  const availableTabs: Array<{ value: Tab; label: string }> = [
    ...(canReadMatching
      ? [
          { value: "runtime" as const, label: "运行配置" },
          { value: "features" as const, label: "功能开关" },
          { value: "matching" as const, label: "匹配算法" }
        ]
      : []),
    ...(canReadQuestionnaires ? [{ value: "questionnaire" as const, label: "问卷选项" }] : [])
  ];
  const [tab, setTab] = React.useState<Tab>(availableTabs[0]?.value ?? "questionnaire");
  const [flags, setFlags] = React.useState<any>(null);
  const [runtimeVersions, setRuntimeVersions] = React.useState<any[]>([]);
  const [matchingVersions, setMatchingVersions] = React.useState<any[]>([]);
  const [questionnaires, setQuestionnaires] = React.useState<any[]>([]);
  const [selectedMatching, setSelectedMatching] = React.useState(0);
  const [selectedRuntime, setSelectedRuntime] = React.useState(0);
  const [selectedQuestionnaire, setSelectedQuestionnaire] = React.useState(0);
  const [matchingDraft, setMatchingDraft] = React.useState<any>(null);
  const [runtimeDraft, setRuntimeDraft] = React.useState<AppRuntimeConfiguration | null>(null);
  const [questionnaireDraft, setQuestionnaireDraft] = React.useState<any>(null);
  const [newOptions, setNewOptions] = React.useState<Record<string, { id: string; label: string }>>({});
  const [newVersion, setNewVersion] = React.useState("0.8.1");
  const [preview, setPreview] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    const results = await Promise.allSettled([
      canReadMatching ? api.adminFeatureFlags() : Promise.resolve(null),
      canReadMatching ? api.adminMatchingConfigs() : Promise.resolve([]),
      canReadQuestionnaires ? api.adminQuestionnaires() : Promise.resolve([]),
      canReadMatching ? api.adminRuntimeConfigs() : Promise.resolve([])
    ]);
    if (results[0].status === "fulfilled" && results[0].value) setFlags(results[0].value);
    if (results[1].status === "fulfilled") {
      const values = results[1].value as any[];
      setMatchingVersions(values);
      setSelectedMatching(0);
      setMatchingDraft(configValue(values[0]));
    }
    if (results[2].status === "fulfilled") {
      const values = results[2].value as any[];
      setQuestionnaires(values);
      setSelectedQuestionnaire(0);
      setQuestionnaireDraft(definitionValue(values[0]));
    }
    if (results[3].status === "fulfilled") {
      const values = results[3].value as any[];
      setRuntimeVersions(values);
      setSelectedRuntime(0);
      setRuntimeDraft(
        values[0] ? normalizeRuntimeConfiguration(values[0], values[0].cohort || "2026") : null
      );
    }
    const failures = results.filter((result) => result.status === "rejected") as PromiseRejectedResult[];
    if (failures.length)
      setError(
        failures
          .map((failure) => (failure.reason instanceof Error ? failure.reason.message : "部分配置加载失败"))
          .join("；")
      );
    setLoading(false);
  }, [canReadMatching, canReadQuestionnaires]);

  React.useEffect(() => {
    void load();
  }, [load]);

  function selectMatching(index: number) {
    setSelectedMatching(index);
    setMatchingDraft(configValue(matchingVersions[index]));
    setPreview(null);
  }

  function selectRuntime(index: number) {
    setSelectedRuntime(index);
    const selected = runtimeVersions[index];
    setRuntimeDraft(selected ? normalizeRuntimeConfiguration(selected, selected.cohort || "2026") : null);
  }

  function selectQuestionnaire(index: number) {
    setSelectedQuestionnaire(index);
    setQuestionnaireDraft(definitionValue(questionnaires[index]));
  }

  async function saveFlags() {
    setBusy("flags");
    try {
      setFlags(await api.adminUpdateFeatureFlags(flags));
      Taro.showToast({ title: "功能开关已保存", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "功能开关保存失败");
    } finally {
      setBusy("");
    }
  }

  function patchRuntime(section: keyof AppRuntimeConfiguration, patch: Record<string, unknown>) {
    if (!runtimeDraft) return;
    setRuntimeDraft({
      ...runtimeDraft,
      [section]: {
        ...(runtimeDraft[section] as object),
        ...patch
      }
    });
  }

  async function createRuntimeDraft() {
    if (!runtimeDraft) return;
    setBusy("runtime-create");
    setError("");
    try {
      await api.adminCreateRuntimeConfig({
        configuration: runtimeDraft,
        reason: "小程序管理端创建运行配置草稿"
      });
      await load();
      Taro.showToast({ title: "运行配置草稿已创建", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "运行配置草稿创建失败");
    } finally {
      setBusy("");
    }
  }

  async function saveRuntimeDraft() {
    const selected = runtimeVersions[selectedRuntime];
    if (!runtimeDraft || !selected) return;
    setBusy("runtime-save");
    setError("");
    try {
      await api.adminUpdateRuntimeConfig(recordId(selected), {
        configuration: runtimeDraft,
        reason: "小程序管理端更新运行配置草稿"
      });
      await load();
      Taro.showToast({ title: "运行配置草稿已保存", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "运行配置保存失败");
    } finally {
      setBusy("");
    }
  }

  async function publishRuntime(kind: "publish" | "rollback") {
    const selected = runtimeVersions[selectedRuntime];
    if (!selected) return;
    const modal = await Taro.showModal({
      title: kind === "publish" ? "发布运行配置" : "回滚运行配置",
      content: "确认后将立即影响所有小程序用户，无需重新上传代码。",
      confirmText: "确认"
    });
    if (!modal.confirm) return;
    setBusy("runtime-publish");
    setError("");
    try {
      if (kind === "publish")
        await api.adminPublishRuntimeConfig(recordId(selected), "小程序管理端发布运行配置");
      else await api.adminRollbackRuntimeConfig(recordId(selected), "小程序管理端回滚运行配置");
      await load();
      Taro.showToast({ title: kind === "publish" ? "运行配置已发布" : "运行配置已回滚", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "运行配置发布失败");
    } finally {
      setBusy("");
    }
  }

  async function saveMatching(asNew: boolean) {
    if (!matchingDraft) return;
    setBusy("matching-save");
    try {
      if (asNew) {
        await api.adminCreateMatchingConfig({ ...matchingDraft, version: newVersion, status: "DRAFT" });
      } else {
        await api.adminUpdateMatchingConfig(recordId(matchingVersions[selectedMatching]), {
          ...matchingDraft,
          reason: "小程序管理端更新匹配配置"
        });
      }
      await load();
      Taro.showToast({ title: asNew ? "配置草稿已创建" : "配置草稿已保存", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "匹配配置保存失败");
    } finally {
      setBusy("");
    }
  }

  async function previewMatching() {
    if (!matchingDraft) return;
    setBusy("matching-preview");
    try {
      setPreview(await api.adminPreviewMatchingConfig(matchingDraft));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "历史数据预演失败");
    } finally {
      setBusy("");
    }
  }

  async function publishMatching(kind: "publish" | "rollback") {
    const selected = matchingVersions[selectedMatching];
    if (!selected) return;
    const modal = await Taro.showModal({
      title: kind === "publish" ? "发布匹配配置" : "回滚匹配配置",
      content: "发布后，新推荐与分组草案将使用该配置版本。",
      confirmText: "确认"
    });
    if (!modal.confirm) return;
    setBusy("matching-publish");
    try {
      if (kind === "publish")
        await api.adminPublishMatchingConfig(recordId(selected), "小程序管理端发布配置");
      else await api.adminRollbackMatchingConfig(recordId(selected), "小程序管理端回滚配置");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "配置发布失败");
    } finally {
      setBusy("");
    }
  }

  async function saveQuestionnaire(asNew: boolean) {
    if (!questionnaireDraft) return;
    setBusy("questionnaire-save");
    try {
      if (asNew)
        await api.adminCreateQuestionnaire({
          ...questionnaireDraft,
          version: newVersion,
          status: "DRAFT"
        });
      else
        await api.adminUpdateQuestionnaire(recordId(questionnaires[selectedQuestionnaire]), {
          ...questionnaireDraft,
          reason: "小程序管理端更新问卷"
        });
      await load();
      Taro.showToast({ title: "问卷草稿已保存", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "问卷配置保存失败");
    } finally {
      setBusy("");
    }
  }

  function updateOption(groupIndex: number, optionIndex: number, patch: any) {
    const groups = (questionnaireDraft?.groups ?? []).map((group: any, currentGroup: number) =>
      currentGroup === groupIndex
        ? {
            ...group,
            options: group.options.map((option: any, currentOption: number) =>
              currentOption === optionIndex ? { ...option, ...patch } : option
            )
          }
        : group
    );
    setQuestionnaireDraft({ ...questionnaireDraft, groups });
  }

  function updateQuestionnaireGroup(groupIndex: number, patch: any) {
    const groups = (questionnaireDraft?.groups ?? []).map((group: any, index: number) =>
      index === groupIndex ? { ...group, ...patch } : group
    );
    setQuestionnaireDraft({ ...questionnaireDraft, groups });
  }

  function moveQuestionnaireGroup(groupIndex: number, direction: -1 | 1) {
    const target = groupIndex + direction;
    const groups = [...(questionnaireDraft?.groups ?? [])];
    if (target < 0 || target >= groups.length) return;
    [groups[groupIndex], groups[target]] = [groups[target], groups[groupIndex]];
    setQuestionnaireDraft({
      ...questionnaireDraft,
      groups: groups.map((group: any, order: number) => ({ ...group, order }))
    });
  }

  function moveOption(groupIndex: number, optionIndex: number, direction: -1 | 1) {
    const groups = [...(questionnaireDraft?.groups ?? [])];
    const group = groups[groupIndex];
    const options = [...(group?.options ?? [])];
    const target = optionIndex + direction;
    if (target < 0 || target >= options.length) return;
    [options[optionIndex], options[target]] = [options[target], options[optionIndex]];
    groups[groupIndex] = { ...group, options };
    setQuestionnaireDraft({ ...questionnaireDraft, groups });
  }

  function addOption(groupIndex: number, groupKey: string) {
    const draft = newOptions[groupKey] ?? { id: "", label: "" };
    const optionId = draft.id.trim().toLowerCase();
    const label = draft.label.trim();
    const currentOptions = questionnaireDraft?.groups?.[groupIndex]?.options ?? [];
    if (!/^[a-z0-9_:-]+$/u.test(optionId) || !label) {
      Taro.showToast({ title: "请填写合法选项 ID 和名称", icon: "none" });
      return;
    }
    if (currentOptions.some((option: any) => option.id === optionId)) {
      Taro.showToast({ title: "该选项 ID 已存在", icon: "none" });
      return;
    }
    updateQuestionnaireGroup(groupIndex, {
      options: [...currentOptions, { id: optionId, label, enabled: true }]
    });
    setNewOptions((current) => ({ ...current, [groupKey]: { id: "", label: "" } }));
  }

  const selectedMatchingRecord = matchingVersions[selectedMatching];
  const selectedRuntimeRecord = runtimeVersions[selectedRuntime];
  const selectedQuestionnaireRecord = questionnaires[selectedQuestionnaire];
  const runtimeStatus = selectedRuntimeRecord?.status ?? runtimeDraft?.status;
  const runtimeEditable = canWriteMatching && runtimeStatus === "DRAFT";
  const matchingStatus = selectedMatchingRecord?.status ?? matchingDraft?.status;
  const matchingEditable = canWriteMatching && matchingStatus === "DRAFT";
  const questionnaireEditable =
    canWriteQuestionnaires && (selectedQuestionnaireRecord?.status ?? questionnaireDraft?.status) === "DRAFT";

  return (
    <View className="page admin-page">
      <PageHeader title="运行、问卷与算法" subtitle="配置采用草稿、发布和回滚流程。" />
      <SegmentedTabs value={tab} items={availableTabs} onChange={setTab} />
      {loading && <LoadingBlock rows={5} />}
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {!loading && tab === "runtime" && runtimeDraft && (
        <>
          <View className="form-section">
            <View className="section-heading">配置版本</View>
            <Picker
              mode="selector"
              range={runtimeVersions.map((item) => `第 ${item.revision} 版 · ${item.status || "UNKNOWN"}`)}
              value={selectedRuntime}
              onChange={(event) => selectRuntime(Number(event.detail.value))}
            >
              <View className="readonly-field">
                第 {runtimeDraft.revision} 版 · {runtimeStatus}
              </View>
            </Picker>
            {canWriteMatching && (
              <View className="action-row">
                <Button
                  className="button compact secondary"
                  loading={busy === "runtime-create"}
                  disabled={Boolean(busy)}
                  onClick={() => void createRuntimeDraft()}
                >
                  复制为新草稿
                </Button>
                {runtimeStatus === "DRAFT" && (
                  <>
                    <Button
                      className="button compact"
                      loading={busy === "runtime-save"}
                      disabled={Boolean(busy)}
                      onClick={() => void saveRuntimeDraft()}
                    >
                      保存草稿
                    </Button>
                    <Button
                      className="button compact danger"
                      loading={busy === "runtime-publish"}
                      disabled={Boolean(busy)}
                      onClick={() => void publishRuntime("publish")}
                    >
                      发布生效
                    </Button>
                  </>
                )}
                {runtimeStatus === "ARCHIVED" && (
                  <Button
                    className="button compact danger"
                    loading={busy === "runtime-publish"}
                    disabled={Boolean(busy)}
                    onClick={() => void publishRuntime("rollback")}
                  >
                    回滚到此版
                  </Button>
                )}
              </View>
            )}
          </View>

          <View className="form-section">
            <View className="section-heading">维护与公告</View>
            <View className="switch-row">
              <View>维护模式</View>
              <Switch
                checked={runtimeDraft.maintenance.enabled}
                color="#1F6F5F"
                disabled={!runtimeEditable}
                onChange={(event) => patchRuntime("maintenance", { enabled: event.detail.value })}
              />
            </View>
            <View className="field-label">维护标题</View>
            <Input
              className="input"
              value={runtimeDraft.maintenance.title}
              maxlength={40}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("maintenance", { title: event.detail.value })}
            />
            <View className="field-label">维护提示</View>
            <Textarea
              className="textarea"
              value={runtimeDraft.maintenance.message}
              maxlength={300}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("maintenance", { message: event.detail.value })}
            />
            <View className="switch-row">
              <View>首页公告</View>
              <Switch
                checked={runtimeDraft.home.announcementEnabled}
                color="#1F6F5F"
                disabled={!runtimeEditable}
                onChange={(event) => patchRuntime("home", { announcementEnabled: event.detail.value })}
              />
            </View>
            <View className="field-label">公告标题</View>
            <Input
              className="input"
              value={runtimeDraft.home.announcementTitle}
              maxlength={60}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("home", { announcementTitle: event.detail.value })}
            />
            <View className="field-label">公告内容</View>
            <Textarea
              className="textarea"
              value={runtimeDraft.home.announcementBody}
              maxlength={500}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("home", { announcementBody: event.detail.value })}
            />
          </View>

          <View className="form-section">
            <View className="section-heading">认证入口</View>
            {Object.entries(verificationToggleLabels).map(([key, label]) => (
              <View className="switch-row" key={key}>
                <View>{label}</View>
                <Switch
                  checked={Boolean(runtimeDraft.verification[key as keyof typeof runtimeDraft.verification])}
                  color="#1F6F5F"
                  disabled={!runtimeEditable}
                  onChange={(event) => patchRuntime("verification", { [key]: event.detail.value })}
                />
              </View>
            ))}
            <View className="field-label">认证说明</View>
            <Textarea
              className="textarea"
              value={runtimeDraft.verification.guidance}
              maxlength={300}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("verification", { guidance: event.detail.value })}
            />
          </View>

          <View className="form-section">
            <View className="section-heading">匹配功能</View>
            {Object.entries(matchingToggleLabels).map(([key, label]) => (
              <View className="switch-row" key={key}>
                <View>{label}</View>
                <Switch
                  checked={Boolean(runtimeDraft.matching[key as keyof typeof runtimeDraft.matching])}
                  color="#1F6F5F"
                  disabled={!runtimeEditable}
                  onChange={(event) => patchRuntime("matching", { [key]: event.detail.value })}
                />
              </View>
            ))}
            <View className="field-label">大厅每页人数</View>
            <Input
              className="input"
              type="number"
              value={String(runtimeDraft.matching.lobbyPageSize)}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("matching", { lobbyPageSize: Number(event.detail.value) })}
            />
            <View className="switch-row">
              <View>匹配页公告</View>
              <Switch
                checked={runtimeDraft.matching.noticeEnabled}
                color="#1F6F5F"
                disabled={!runtimeEditable}
                onChange={(event) => patchRuntime("matching", { noticeEnabled: event.detail.value })}
              />
            </View>
            <View className="field-label">匹配公告标题</View>
            <Input
              className="input"
              value={runtimeDraft.matching.noticeTitle}
              maxlength={60}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("matching", { noticeTitle: event.detail.value })}
            />
            <View className="field-label">匹配公告内容</View>
            <Textarea
              className="textarea"
              value={runtimeDraft.matching.noticeBody}
              maxlength={500}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("matching", { noticeBody: event.detail.value })}
            />
            <View className="field-label">匹配截止时间</View>
            <Input
              className="input"
              value={runtimeDraft.matching.deadline || ""}
              maxlength={35}
              placeholder="2026-08-31T23:59:00+08:00"
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("matching", { deadline: event.detail.value.trim() || null })}
            />
            <View className="field-label">截止提示</View>
            <Input
              className="input"
              value={runtimeDraft.matching.deadlineMessage}
              maxlength={200}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("matching", { deadlineMessage: event.detail.value })}
            />
          </View>

          <View className="form-section">
            <View className="section-heading">首页内容</View>
            <View className="field-label">匹配模块标题</View>
            <Input
              className="input"
              value={runtimeDraft.home.matchingTitle}
              maxlength={40}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("home", { matchingTitle: event.detail.value })}
            />
            <View className="field-label">已认证说明</View>
            <Input
              className="input"
              value={runtimeDraft.home.verifiedDescription}
              maxlength={120}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("home", { verifiedDescription: event.detail.value })}
            />
            <View className="field-label">未认证说明</View>
            <Input
              className="input"
              value={runtimeDraft.home.unverifiedDescription}
              maxlength={120}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("home", { unverifiedDescription: event.detail.value })}
            />
            {runtimeDraft.home.openItems.map((item, index) => (
              <View className="list-item" key={item.id}>
                <View className="switch-row">
                  <View>{item.id}</View>
                  <Switch
                    checked={item.enabled}
                    color="#1F6F5F"
                    disabled={!runtimeEditable}
                    onChange={(event) =>
                      patchRuntime("home", {
                        openItems: runtimeDraft.home.openItems.map((candidate, candidateIndex) =>
                          candidateIndex === index ? { ...candidate, enabled: event.detail.value } : candidate
                        )
                      })
                    }
                  />
                </View>
                <Input
                  className="input"
                  value={item.title}
                  maxlength={60}
                  disabled={!runtimeEditable}
                  onInput={(event) =>
                    patchRuntime("home", {
                      openItems: runtimeDraft.home.openItems.map((candidate, candidateIndex) =>
                        candidateIndex === index ? { ...candidate, title: event.detail.value } : candidate
                      )
                    })
                  }
                />
                <Input
                  className="input"
                  value={item.description}
                  maxlength={160}
                  disabled={!runtimeEditable}
                  onInput={(event) =>
                    patchRuntime("home", {
                      openItems: runtimeDraft.home.openItems.map((candidate, candidateIndex) =>
                        candidateIndex === index
                          ? { ...candidate, description: event.detail.value }
                          : candidate
                      )
                    })
                  }
                />
              </View>
            ))}
            <View className="field-label">敬请期待标题</View>
            <Input
              className="input"
              value={runtimeDraft.home.comingSoonTitle}
              maxlength={60}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("home", { comingSoonTitle: event.detail.value })}
            />
            <View className="field-label">敬请期待说明</View>
            <Textarea
              className="textarea"
              value={runtimeDraft.home.comingSoonDescription}
              maxlength={300}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("home", { comingSoonDescription: event.detail.value })}
            />
          </View>

          <View className="form-section">
            <View className="section-heading">支持信息</View>
            <View className="field-label">联系邮箱</View>
            <Input
              className="input"
              value={runtimeDraft.support.contactEmail}
              maxlength={120}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("support", { contactEmail: event.detail.value })}
            />
            <View className="field-label">帮助提示</View>
            <Textarea
              className="textarea"
              value={runtimeDraft.support.helpText}
              maxlength={300}
              disabled={!runtimeEditable}
              onInput={(event) => patchRuntime("support", { helpText: event.detail.value })}
            />
          </View>
        </>
      )}

      {!loading && tab === "features" && flags && (
        <View className="form-section">
          <View className="section-heading">用户端功能</View>
          {Object.keys(featureLabels).map((key) => (
            <View className="switch-row" key={key}>
              <View>
                <View>{featureLabels[key]}</View>
                {key !== "roommateMatching" && <View className="subtitle">关闭时统一显示敬请期待</View>}
              </View>
              <Switch
                checked={Boolean(flags[key])}
                color="#1F6F5F"
                disabled={!canWriteMatching}
                onChange={(event) => setFlags({ ...flags, [key]: event.detail.value })}
              />
            </View>
          ))}
          {canWriteMatching && (
            <Button className="button" loading={busy === "flags"} onClick={() => void saveFlags()}>
              保存功能开关
            </Button>
          )}
        </View>
      )}

      {!loading && tab === "matching" && matchingDraft && (
        <>
          <View className="form-section">
            <View className="field-label">配置版本</View>
            <Picker
              mode="selector"
              range={matchingVersions.map((item) => {
                const value = configValue(item);
                return `v${value.version} · ${item.status ?? value.status}`;
              })}
              value={selectedMatching}
              onChange={(event) => selectMatching(Number(event.detail.value))}
            >
              <View className="readonly-field">
                v{matchingDraft.version} · {selectedMatchingRecord?.status ?? matchingDraft.status}
              </View>
            </Picker>
            <View className="admin-two-column">
              <View>
                <View className="field-label admin-field-label">最低推荐分</View>
                <Input
                  className="input"
                  type="number"
                  value={String(matchingDraft.recommendation.minimumScore)}
                  disabled={!matchingEditable}
                  onInput={(event) =>
                    setMatchingDraft({
                      ...matchingDraft,
                      recommendation: {
                        ...matchingDraft.recommendation,
                        minimumScore: Number(event.detail.value)
                      }
                    })
                  }
                />
              </View>
              <View>
                <View className="field-label admin-field-label">推荐人数</View>
                <Input
                  className="input"
                  type="number"
                  value={String(matchingDraft.recommendation.limit)}
                  disabled={!matchingEditable}
                  onInput={(event) =>
                    setMatchingDraft({
                      ...matchingDraft,
                      recommendation: {
                        ...matchingDraft.recommendation,
                        limit: Number(event.detail.value)
                      }
                    })
                  }
                />
              </View>
            </View>
            <View className="field-label admin-field-label">允许的分组人数</View>
            <View className="chip-list">
              {([4, 5] as const).map((roomSize) => {
                const selected = (matchingDraft.grouping.roomSizes ?? [matchingDraft.grouping.roomSize]).includes(
                  roomSize
                );
                return (
                  <Button
                    key={roomSize}
                    className={`choice-chip ${selected ? "selected" : ""}`}
                    disabled={!matchingEditable}
                    onClick={() => {
                      const current = matchingDraft.grouping.roomSizes ?? [matchingDraft.grouping.roomSize];
                      const next = selected
                        ? current.filter((value: 4 | 5) => value !== roomSize)
                        : [...current, roomSize].sort();
                      if (next.length === 0) return;
                      setMatchingDraft({
                        ...matchingDraft,
                        grouping: {
                          ...matchingDraft.grouping,
                          roomSize: next[0]!,
                          roomSizes: next
                        }
                      });
                    }}
                  >
                    {roomSize} 人
                  </Button>
                );
              })}
            </View>
            <View className="admin-two-column admin-subheading">
              <View>
                <View className="field-label">最低覆盖度（0–1）</View>
                <Input
                  className="input"
                  type="digit"
                  value={String(matchingDraft.recommendation.minimumCoverage)}
                  disabled={!matchingEditable}
                  onInput={(event) =>
                    setMatchingDraft({
                      ...matchingDraft,
                      recommendation: {
                        ...matchingDraft.recommendation,
                        minimumCoverage: Number(event.detail.value)
                      }
                    })
                  }
                />
              </View>
              <View>
                <View className="field-label">最低组内分</View>
                <Input
                  className="input"
                  type="number"
                  value={String(matchingDraft.grouping.minimumPairScore)}
                  disabled={!matchingEditable}
                  onInput={(event) =>
                    setMatchingDraft({
                      ...matchingDraft,
                      grouping: {
                        ...matchingDraft.grouping,
                        minimumPairScore: Number(event.detail.value)
                      }
                    })
                  }
                />
              </View>
              <View>
                <View className="field-label">候选池人数</View>
                <Input
                  className="input"
                  type="number"
                  value={String(matchingDraft.grouping.candidatePoolSize)}
                  disabled={!matchingEditable}
                  onInput={(event) =>
                    setMatchingDraft({
                      ...matchingDraft,
                      grouping: {
                        ...matchingDraft.grouping,
                        candidatePoolSize: Number(event.detail.value)
                      }
                    })
                  }
                />
              </View>
              <View>
                <View className="field-label">平均分系数（0–1）</View>
                <Input
                  className="input"
                  type="digit"
                  value={String(matchingDraft.grouping.averageScoreWeight)}
                  disabled={!matchingEditable}
                  onInput={(event) =>
                    setMatchingDraft({
                      ...matchingDraft,
                      grouping: {
                        ...matchingDraft.grouping,
                        averageScoreWeight: Number(event.detail.value),
                        lowestPairWeight: Math.max(0, 1 - Number(event.detail.value))
                      }
                    })
                  }
                />
              </View>
            </View>
          </View>
          <View className="form-section">
            <View className="section-heading">七维权重</View>
            <View className="admin-weight-grid">
              {Object.entries(weightLabels).map(([key, label]) => (
                <View key={key}>
                  <View className="field-label">{label}</View>
                  <Input
                    className="input"
                    type="number"
                    value={String(matchingDraft.dimensionWeights[key])}
                    disabled={!matchingEditable}
                    onInput={(event) =>
                      setMatchingDraft({
                        ...matchingDraft,
                        dimensionWeights: {
                          ...matchingDraft.dimensionWeights,
                          [key]: Number(event.detail.value)
                        }
                      })
                    }
                  />
                </View>
              ))}
            </View>
            {preview && (
              <StatePanel tone="notice">
                样本 {preview.sampleStudents ?? 0} 人，兼容组合 {preview.compatiblePairs ?? 0} 对，平均分{" "}
                {preview.averageScore ?? "-"}。
              </StatePanel>
            )}
          </View>
          <View className="form-section">
            <View className="section-heading">硬性排除规则</View>
            {Object.entries(hardConstraintLabels).map(([key, label]) => (
              <View className="switch-row" key={key}>
                <View>{label}</View>
                <Switch
                  checked={Boolean(matchingDraft.hardConstraints[key])}
                  color="#1F6F5F"
                  disabled={!matchingEditable || key === "requireSameGender"}
                  onChange={(event) =>
                    setMatchingDraft({
                      ...matchingDraft,
                      hardConstraints: {
                        ...matchingDraft.hardConstraints,
                        [key]: event.detail.value
                      }
                    })
                  }
                />
              </View>
            ))}
          </View>
          <View className="form-section">
            <View className="section-heading">字段权重与容差</View>
            {MATCHING_FIELD_KEYS.map((key) => {
              const rule = matchingDraft.fieldRules?.[key] ?? DEFAULT_MATCHING_FIELD_RULES[key];
              const meta = fieldRuleMeta[key];
              const tuningKey = meta.tuning === "time" ? "toleranceMinutes" : "maxDifference";
              return (
                <View className="admin-field-rule" key={key}>
                  <View className="split-row">
                    <View className="admin-menu-title">{meta.label}</View>
                    <Switch
                      checked={rule.enabled !== false}
                      color="#1F6F5F"
                      disabled={!matchingEditable}
                      onChange={(event) =>
                        setMatchingDraft({
                          ...matchingDraft,
                          fieldRules: {
                            ...matchingDraft.fieldRules,
                            [key]: { ...rule, enabled: event.detail.value }
                          }
                        })
                      }
                    />
                  </View>
                  <View className="admin-two-column">
                    <View>
                      <View className="field-label">字段权重</View>
                      <Input
                        className="input"
                        type="digit"
                        value={String(rule.weight)}
                        disabled={!matchingEditable}
                        onInput={(event) =>
                          setMatchingDraft({
                            ...matchingDraft,
                            fieldRules: {
                              ...matchingDraft.fieldRules,
                              [key]: { ...rule, weight: Number(event.detail.value) }
                            }
                          })
                        }
                      />
                    </View>
                    {meta.tuning && (
                      <View>
                        <View className="field-label">{meta.tuningLabel ?? "时间容差（分钟）"}</View>
                        <Input
                          className="input"
                          type="number"
                          value={String(rule[tuningKey] ?? 0)}
                          disabled={!matchingEditable}
                          onInput={(event) =>
                            setMatchingDraft({
                              ...matchingDraft,
                              fieldRules: {
                                ...matchingDraft.fieldRules,
                                [key]: { ...rule, [tuningKey]: Number(event.detail.value) }
                              }
                            })
                          }
                        />
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
            {canWriteMatching && (
              <View className="action-row">
                {(selectedMatchingRecord?.status ?? matchingDraft.status) === "DRAFT" && (
                  <Button
                    className="button compact"
                    loading={busy === "matching-save"}
                    onClick={() => void saveMatching(false)}
                  >
                    保存草稿
                  </Button>
                )}
                <Button
                  className="button compact secondary"
                  loading={busy === "matching-preview"}
                  onClick={() => void previewMatching()}
                >
                  历史预演
                </Button>
                {(selectedMatchingRecord?.status ?? matchingDraft.status) === "DRAFT" ? (
                  <Button
                    className="button compact secondary"
                    loading={busy === "matching-publish"}
                    onClick={() => void publishMatching("publish")}
                  >
                    发布
                  </Button>
                ) : (
                  <Button
                    className="button compact secondary"
                    loading={busy === "matching-publish"}
                    onClick={() => void publishMatching("rollback")}
                  >
                    回滚到此版本
                  </Button>
                )}
              </View>
            )}
          </View>
          {canWriteMatching && (
            <View className="form-section">
              <View className="section-heading">另存为新草稿</View>
              <Input
                className="input"
                value={newVersion}
                placeholder="例如 0.3.1"
                onInput={(event) => setNewVersion(event.detail.value)}
              />
              <Button className="button secondary" onClick={() => void saveMatching(true)}>
                创建新版本
              </Button>
            </View>
          )}
        </>
      )}

      {!loading && tab === "questionnaire" && questionnaireDraft && (
        <>
          <View className="form-section">
            <View className="field-label">问卷版本</View>
            <Picker
              mode="selector"
              range={questionnaires.map((item) => {
                const value = definitionValue(item);
                return `v${value.version} · ${item.status ?? value.status}`;
              })}
              value={selectedQuestionnaire}
              onChange={(event) => selectQuestionnaire(Number(event.detail.value))}
            >
              <View className="readonly-field">
                v{questionnaireDraft.version} ·{" "}
                {selectedQuestionnaireRecord?.status ?? questionnaireDraft.status}
              </View>
            </Picker>
          </View>
          {(questionnaireDraft.groups ?? []).map((group: any, groupIndex: number) => (
            <View className="form-section" key={group.key}>
              <View className="split-row">
                <View className="section-heading">{group.label}</View>
                <View className="subtitle">{group.key}</View>
              </View>
              <View className="field-label">分组名称</View>
              <Input
                className="input"
                value={group.label}
                disabled={!questionnaireEditable}
                onInput={(event) => updateQuestionnaireGroup(groupIndex, { label: event.detail.value })}
              />
              <View className="switch-row">
                <View>允许学生添加自定义标签</View>
                <Switch
                  checked={group.allowCustom}
                  color="#1F6F5F"
                  disabled={!questionnaireEditable}
                  onChange={(event) =>
                    updateQuestionnaireGroup(groupIndex, { allowCustom: event.detail.value })
                  }
                />
              </View>
              {questionnaireEditable && (
                <View className="action-row admin-order-actions">
                  <Button
                    className="button compact secondary"
                    disabled={groupIndex === 0}
                    onClick={() => moveQuestionnaireGroup(groupIndex, -1)}
                  >
                    上移分组
                  </Button>
                  <Button
                    className="button compact secondary"
                    disabled={groupIndex === questionnaireDraft.groups.length - 1}
                    onClick={() => moveQuestionnaireGroup(groupIndex, 1)}
                  >
                    下移分组
                  </Button>
                </View>
              )}
              <View className="admin-subheading admin-menu-title">选项</View>
              {(group.options ?? []).map((option: any, optionIndex: number) => (
                <View className="admin-option-row" key={option.id}>
                  <View className="admin-option-copy">
                    <Input
                      className="input"
                      value={option.label}
                      disabled={!questionnaireEditable}
                      onInput={(event) =>
                        updateOption(groupIndex, optionIndex, { label: event.detail.value })
                      }
                    />
                    <View className="subtitle">稳定 ID：{option.id}</View>
                  </View>
                  <View className="admin-option-controls">
                    <Input
                      className="input admin-ordinal-input"
                      type="digit"
                      value={option.ordinal === undefined ? "" : String(option.ordinal)}
                      placeholder="等级"
                      disabled={!questionnaireEditable}
                      onInput={(event) =>
                        updateOption(groupIndex, optionIndex, {
                          ordinal: event.detail.value === "" ? undefined : Number(event.detail.value)
                        })
                      }
                    />
                    <Switch
                      checked={option.enabled}
                      color="#1F6F5F"
                      disabled={!questionnaireEditable}
                      onChange={(event) =>
                        updateOption(groupIndex, optionIndex, {
                          enabled: event.detail.value,
                          retiredAt: event.detail.value ? null : new Date().toISOString()
                        })
                      }
                    />
                    {questionnaireEditable && (
                      <>
                        <Button
                          className="admin-order-button"
                          disabled={optionIndex === 0}
                          onClick={() => moveOption(groupIndex, optionIndex, -1)}
                        >
                          ↑
                        </Button>
                        <Button
                          className="admin-order-button"
                          disabled={optionIndex === group.options.length - 1}
                          onClick={() => moveOption(groupIndex, optionIndex, 1)}
                        >
                          ↓
                        </Button>
                      </>
                    )}
                  </View>
                </View>
              ))}
              {questionnaireEditable && (
                <View className="admin-new-option">
                  <View className="field-label">新增选项</View>
                  <View className="admin-two-column">
                    <Input
                      className="input"
                      value={newOptions[group.key]?.id ?? ""}
                      placeholder="稳定 ID"
                      onInput={(event) =>
                        setNewOptions({
                          ...newOptions,
                          [group.key]: {
                            id: event.detail.value,
                            label: newOptions[group.key]?.label ?? ""
                          }
                        })
                      }
                    />
                    <Input
                      className="input"
                      value={newOptions[group.key]?.label ?? ""}
                      placeholder="显示名称"
                      onInput={(event) =>
                        setNewOptions({
                          ...newOptions,
                          [group.key]: {
                            id: newOptions[group.key]?.id ?? "",
                            label: event.detail.value
                          }
                        })
                      }
                    />
                  </View>
                  <Button className="button secondary" onClick={() => addOption(groupIndex, group.key)}>
                    添加选项
                  </Button>
                </View>
              )}
            </View>
          ))}
          {canWriteQuestionnaires && (
            <View className="form-section">
              <View className="action-row">
                {(selectedQuestionnaireRecord?.status ?? questionnaireDraft.status) === "DRAFT" && (
                  <>
                    <Button className="button compact" onClick={() => void saveQuestionnaire(false)}>
                      保存问卷草稿
                    </Button>
                    <Button
                      className="button compact secondary"
                      onClick={() =>
                        void api
                          .adminPublishQuestionnaire(
                            recordId(selectedQuestionnaireRecord),
                            "小程序管理端发布问卷"
                          )
                          .then(load)
                          .catch((caught) =>
                            setError(caught instanceof Error ? caught.message : "问卷发布失败")
                          )
                      }
                    >
                      发布问卷
                    </Button>
                  </>
                )}
              </View>
              <View className="field-label admin-field-label">新版本号</View>
              <Input
                className="input"
                value={newVersion}
                onInput={(event) => setNewVersion(event.detail.value)}
              />
              <Button className="button secondary" onClick={() => void saveQuestionnaire(true)}>
                复制为新草稿
              </Button>
            </View>
          )}
        </>
      )}
    </View>
  );
}

export default function AdminConfigurationPage() {
  return (
    <AdminGate title="运行、问卷与算法" permission={["admin:matching:read", "admin:questionnaires:read"]}>
      {(access) => <Configurations access={access} />}
    </AdminGate>
  );
}
