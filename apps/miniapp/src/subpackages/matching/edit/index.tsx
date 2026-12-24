import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Textarea, View } from "@tarojs/components";
import { defaultVisibility } from "@zhiren-hub/contracts/privacy";
import {
  EMPTY_CONTACT_SETTINGS,
  MBTI_DIMENSION_EXPLANATIONS,
  MBTI_TYPE_EXPLANATIONS,
  defaultQuestionnaireDefinition,
  normalizeContactSettings,
  normalizeFrequencyOptionIds,
  normalizeRoommateAnswers,
  roommateOptions,
  type ChoiceOption
} from "@zhiren-hub/contracts/questionnaire";
import type {
  ContactSettings,
  MbtiType,
  RoommateAnswers,
  TagSelection,
  TimeRange
} from "@zhiren-hub/contracts/types";
import {
  ChoiceChips,
  ContactEditor,
  FieldSlider,
  RangeSlider,
  SwitchRow,
  TagPicker
} from "../../../components/forms";
import { LoadingBlock, PageHeader, Section, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";

const steps = ["基本信息", "住宿偏好", "作息", "生活习惯", "社交兴趣", "学业性格", "备注联系"];
const emptyTags = (): TagSelection => ({ optionIds: [], customTags: [] });

const defaultAnswers: RoommateAnswers = {
  nickname: "",
  grade: "",
  residentialCollege: "致仁书院"
};

const provinces = [
  "北京市",
  "天津市",
  "河北省",
  "山西省",
  "内蒙古自治区",
  "辽宁省",
  "吉林省",
  "黑龙江省",
  "上海市",
  "江苏省",
  "浙江省",
  "安徽省",
  "福建省",
  "江西省",
  "山东省",
  "河南省",
  "湖北省",
  "湖南省",
  "广东省",
  "广西壮族自治区",
  "海南省",
  "重庆市",
  "四川省",
  "贵州省",
  "云南省",
  "西藏自治区",
  "陕西省",
  "甘肃省",
  "青海省",
  "宁夏回族自治区",
  "新疆维吾尔自治区",
  "香港特别行政区",
  "澳门特别行政区",
  "台湾省"
];

function answersForSave(value: RoommateAnswers): RoommateAnswers {
  const normalized = normalizeRoommateAnswers(value);
  return Object.fromEntries(
    Object.entries(normalized).filter(([, entry]) => {
      if (Array.isArray(entry)) return entry.length > 0;
      if (entry && typeof entry === "object" && "optionIds" in entry && "customTags" in entry)
        return (entry.optionIds as string[]).length > 0 || (entry.customTags as string[]).length > 0;
      return entry !== undefined;
    })
  ) as RoommateAnswers;
}

const soundOptions = [
  { id: "QUIET", label: "通常很安静" },
  { id: "CONTROLLED", label: "偶尔聊天，会控制音量" },
  { id: "FREQUENT", label: "经常聊天或语音" },
  { id: "LOUD", label: "多人聊天，音量偏大" }
];

const snoringOptions = [
  { id: "NO", label: "没有" },
  { id: "UNSURE", label: "不确定" },
  { id: "OCCASIONAL", label: "偶尔" },
  { id: "OFTEN", label: "经常" }
];

export default function MatchingEditPage() {
  const [step, setStep] = React.useState(0);
  const [answers, setAnswers] = React.useState<RoommateAnswers>(defaultAnswers);
  const [contacts, setContacts] = React.useState<ContactSettings>(EMPTY_CONTACT_SETTINGS);
  const [questionnaire, setQuestionnaire] = React.useState(defaultQuestionnaireDefinition);
  const [showMbtiHelp, setShowMbtiHelp] = React.useState(false);
  const [verifiedIdentity, setVerifiedIdentity] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    Promise.allSettled([api.roommateProfile(), api.freshmanVerification(), api.questionnaire()])
      .then(([profileResult, verificationResult, questionnaireResult]) => {
        const profile = profileResult.status === "fulfilled" ? profileResult.value : null;
        const verification = verificationResult.status === "fulfilled" ? verificationResult.value : null;
        const definition =
          questionnaireResult.status === "fulfilled"
            ? questionnaireResult.value
            : defaultQuestionnaireDefinition;
        const migrated = profile?.answers ? normalizeRoommateAnswers(profile.answers) : {};
        setAnswers({
          ...migrated,
          nickname: migrated.nickname ?? verification?.realName ?? "",
          grade: verification?.verifiedCohort ?? verification?.currentCohort ?? "",
          residentialCollege: "致仁书院"
        });
        setVerifiedIdentity(verification);
        setContacts(normalizeContactSettings(profile?.contactSettings));
        setQuestionnaire(definition ?? defaultQuestionnaireDefinition);
        const failed = [
          profileResult.status === "rejected" ? "已保存档案" : "",
          verificationResult.status === "rejected" ? "认证状态" : "",
          questionnaireResult.status === "rejected" ? "最新问卷配置" : ""
        ].filter(Boolean);
        if (failed.length) setError(`${failed.join("、")}加载失败；其余内容仍可编辑，请稍后重试。`);
      })
      .finally(() => setLoading(false));
  }, []);

  function update<K extends keyof RoommateAnswers>(key: K, value: RoommateAnswers[K]) {
    setAnswers((current) => {
      if (key === "gender" && value === "FEMALE")
        return {
          ...current,
          gender: "FEMALE",
          preferredAreas: ["hupan"],
          acceptableAreas: ["hupan"]
        };
      return { ...current, [key]: value };
    });
  }

  function options(key: string, fallback: ChoiceOption[]): ChoiceOption[] {
    const configured = questionnaire.groups.find((group) => group.key === key)?.options;
    return configured?.length
      ? configured
          .filter((option) => option.enabled)
          .map(({ id, label, ordinal }) => ({
            id,
            label: key === "dormAreas" && id === "liyuan" ? "荔园2栋" : label,
            ordinal
          }))
      : fallback;
  }

  function validateCurrentStep() {
    if (step === 0 && !verifiedIdentity?.realName) return "请先完成新生身份认证";
    if (step === 0 && !answers.province) return "请选择省份";
    if (step === 0 && !answers.gender) return "请选择性别";
    return "";
  }

  function next() {
    const issue = validateCurrentStep();
    if (issue) return Taro.showToast({ title: issue, icon: "none" });
    setStep((current) => Math.min(steps.length - 1, current + 1));
  }

  async function save() {
    const issue = validateCurrentStep();
    if (issue) return Taro.showToast({ title: issue, icon: "none" });
    setSaving(true);
    setError("");
    try {
      await api.saveRoommateProfile({
        schemaVersion: 2,
        answers: answersForSave({
          ...answers,
          residentialCollege: "致仁书院",
          ...(answers.gender === "FEMALE" ? { preferredAreas: ["hupan"], acceptableAreas: ["hupan"] } : {})
        }),
        visibility: defaultVisibility,
        contactSettings: contacts,
        status: "DRAFT"
      });
      Taro.showToast({ title: "档案已保存", icon: "success" });
      setTimeout(() => Taro.navigateBack(), 350);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return (
      <View className="page">
        <PageHeader title="匹配档案" subtitle="读取已保存内容" />
        <LoadingBlock rows={6} />
      </View>
    );

  return (
    <View className="page">
      <PageHeader title="匹配档案" subtitle={`第 ${step + 1} 步，共 ${steps.length} 步 · ${steps[step]}`} />
      <View className="progress">
        <View style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
      </View>
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {step === 0 && (
        <Section title="基本信息" description="真实姓名、年级和书院来自新生认证，无法在问卷中修改。">
          <View className="label">真实姓名</View>
          <View className="readonly-field">{verifiedIdentity?.realName || "等待认证"}</View>
          <View className="label">已验证年级</View>
          <View className="readonly-field">{answers.grade || "等待认证"}</View>
          <View className="label">书院</View>
          <View className="readonly-field">致仁书院</View>
          <View className="label">省份</View>
          <Picker
            mode="selector"
            range={provinces}
            value={Math.max(0, provinces.indexOf(answers.province ?? ""))}
            onChange={(event) => update("province", provinces[Number(event.detail.value)])}
          >
            <View className="readonly-field">{answers.province || "请选择"}</View>
          </Picker>
          <View className="label">性别</View>
          <ChoiceChips
            options={[
              { id: "MALE", label: "男" },
              { id: "FEMALE", label: "女" }
            ]}
            value={answers.gender ? [answers.gender] : []}
            multiple={false}
            onChange={(value) => update("gender", value[0] as RoommateAnswers["gender"])}
          />
          <View className="label">意向专业（选填）</View>
          <Input
            className="input"
            maxlength={80}
            value={answers.intendedMajor ?? ""}
            placeholder="尚未确定可留空"
            onInput={(event) => update("intendedMajor", event.detail.value)}
          />
          <View className="label">自我介绍（选填）</View>
          <Textarea
            className="input textarea"
            maxlength={600}
            value={answers.intro ?? ""}
            placeholder="介绍你的宿舍生活期待"
            onInput={(event) => update("intro", event.detail.value)}
          />
        </Section>
      )}

      {step === 1 && (
        <Section
          title="住宿偏好（选填）"
          description="四人小组锁定湖畔，五人全男生小组锁定荔园2栋；寝室名额先到先得。"
        >
          {answers.gender === "FEMALE" ? (
            <>
              <View className="label">宿舍区</View>
              <View className="readonly-field">湖畔（女生默认）</View>
              <View className="readonly-field">房间人数：4 人</View>
            </>
          ) : (
            <>
              <View className="label">宿舍区选择</View>
              <ChoiceChips
                options={options("dormAreas", roommateOptions.dormAreas)}
                value={(answers.preferredAreas ?? []).slice(0, 1)}
                multiple={false}
                onChange={(value) => {
                  const selectedArea = value.slice(0, 1);
                  update("preferredAreas", selectedArea);
                  update("acceptableAreas", selectedArea);
                }}
              />
              <View className="readonly-field">
                {answers.preferredAreas?.[0] === "liyuan"
                  ? "荔园2栋：5 人，仅允许全男生小组"
                  : answers.preferredAreas?.[0] === "hupan"
                    ? "湖畔：4 人"
                    : "未选择时不参与宿舍区匹配计分"}
              </View>
            </>
          )}
          <FieldSlider
            label="位置重视程度"
            value={answers.areaImportance}
            defaultValue={3}
            min={1}
            max={5}
            onChange={(value) => update("areaImportance", value)}
          />
        </Section>
      )}

      {step === 2 && (
        <Section title="作息区间（选填）" description="填写后可拖动两个端点；睡觉与熄灯时间支持跨午夜。">
          <RangeSlider
            label="工作日起床"
            value={answers.weekdayWakeRange as TimeRange | undefined}
            defaultValue={{ startMinute: 420, endMinute: 480 }}
            min={240}
            max={840}
            onChange={(value) => update("weekdayWakeRange", value)}
          />
          <RangeSlider
            label="周末起床"
            value={answers.weekendWakeRange as TimeRange | undefined}
            defaultValue={{ startMinute: 480, endMinute: 570 }}
            min={240}
            max={840}
            onChange={(value) => update("weekendWakeRange", value)}
          />
          <RangeSlider
            label="工作日睡觉"
            value={answers.weekdaySleepRange as TimeRange | undefined}
            defaultValue={{ startMinute: 1380, endMinute: 1455 }}
            min={1080}
            max={1920}
            onChange={(value) => update("weekdaySleepRange", value)}
          />
          <RangeSlider
            label="周末睡觉"
            value={answers.weekendSleepRange as TimeRange | undefined}
            defaultValue={{ startMinute: 1440, endMinute: 1560 }}
            min={1080}
            max={1920}
            onChange={(value) => update("weekendSleepRange", value)}
          />
          <RangeSlider
            label="熄灯时间"
            value={answers.lightsOutRange as TimeRange | undefined}
            defaultValue={{ startMinute: 1380, endMinute: 1455 }}
            min={1080}
            max={1920}
            onChange={(value) => update("lightsOutRange", value)}
          />
          <View className="label">午睡习惯（可多选）</View>
          <ChoiceChips
            options={options("napHabits", roommateOptions.napHabits)}
            value={answers.napHabits?.optionIds ?? []}
            onChange={(optionIds) => update("napHabits", { optionIds, customTags: [] })}
          />
          <View className="label">考试周变化（可多选）</View>
          <ChoiceChips
            options={options("examWeekChanges", roommateOptions.examWeekChanges)}
            value={answers.examWeekChanges?.optionIds ?? []}
            onChange={(optionIds) => update("examWeekChanges", { optionIds, customTags: [] })}
          />
          <SwitchRow
            label="睡眠较浅"
            value={answers.easyToWake}
            onChange={(value) => update("easyToWake", value)}
          />
          <SwitchRow
            label="经常熬夜"
            value={answers.oftenStayUpLate}
            onChange={(value) => update("oftenStayUpLate", value)}
          />
        </Section>
      )}

      {step === 3 && (
        <Section title="生活习惯（选填）" description="声音习惯会与对方的声音敏感度双向计算。">
          <FieldSlider
            label="整洁程度"
            value={answers.tidiness}
            defaultValue={3}
            min={1}
            max={5}
            onChange={(value) => update("tidiness", value)}
          />
          <FieldSlider
            label="声音敏感度"
            value={answers.noiseSensitivity}
            defaultValue={3}
            min={1}
            max={5}
            onChange={(value) => update("noiseSensitivity", value)}
          />
          <FieldSlider
            label="光线敏感度"
            value={answers.lightSensitivity}
            defaultValue={3}
            min={1}
            max={5}
            onChange={(value) => update("lightSensitivity", value)}
          />
          <FieldSlider
            label="空调期望温度"
            value={answers.acTemperature}
            defaultValue={25}
            min={16}
            max={30}
            suffix="℃"
            onChange={(value) => update("acTemperature", value)}
          />
          <View className="label">打扫频率（可多选）</View>
          <ChoiceChips
            options={options("cleaningFrequencies", roommateOptions.cleaningFrequencies)}
            value={answers.cleaningFrequencies?.optionIds ?? []}
            onChange={(optionIds) => update("cleaningFrequencies", { optionIds, customTags: [] })}
          />
          <View className="label">宿舍声音习惯</View>
          <ChoiceChips
            options={soundOptions}
            value={answers.dormSoundHabit ? [answers.dormSoundHabit] : []}
            multiple={false}
            onChange={(value) => update("dormSoundHabit", value[0] as RoommateAnswers["dormSoundHabit"])}
          />
          <View className="label">打鼾情况</View>
          <ChoiceChips
            options={snoringOptions}
            value={answers.snoring ? [answers.snoring] : []}
            multiple={false}
            onChange={(value) => update("snoring", value[0] as RoommateAnswers["snoring"])}
          />
          <SwitchRow
            label="介意室友打鼾"
            value={answers.mindsSnoring}
            onChange={(value) => update("mindsSnoring", value)}
          />
          <SwitchRow
            label="使用耳机"
            value={answers.usesHeadphones}
            onChange={(value) => update("usesHeadphones", value)}
          />
          <SwitchRow
            label="接受声音外放"
            value={answers.acceptsSpeaker}
            onChange={(value) => update("acceptsSpeaker", value)}
          />
        </Section>
      )}

      {step === 4 && (
        <Section title="社交与兴趣（选填）" description="常见标签可勾选，也可以添加自己的标签。">
          <TagPicker
            options={options("interests", roommateOptions.interests)}
            value={answers.interests ?? emptyTags()}
            onChange={(value) => update("interests", value)}
          />
          <View className="label">运动频率（可多选）</View>
          <ChoiceChips
            options={options("frequencies", roommateOptions.frequencies)}
            value={answers.sportFrequencies?.optionIds ?? []}
            onChange={(optionIds) =>
              update("sportFrequencies", {
                optionIds: normalizeFrequencyOptionIds(optionIds),
                customTags: []
              })
            }
          />
          <View className="label">游戏频率（可多选）</View>
          <ChoiceChips
            options={options("frequencies", roommateOptions.frequencies)}
            value={answers.gameFrequencies?.optionIds ?? []}
            onChange={(optionIds) =>
              update("gameFrequencies", {
                optionIds: normalizeFrequencyOptionIds(optionIds),
                customTags: []
              })
            }
          />
          <FieldSlider
            label="社交活跃度"
            value={answers.socialEnergy}
            defaultValue={3}
            min={1}
            max={5}
            onChange={(value) => update("socialEnergy", value)}
          />
          <View className="label">相处边界</View>
          <Input
            className="input"
            maxlength={120}
            value={answers.roommateBoundary ?? ""}
            placeholder="例如：尊重独处时间"
            onInput={(event) => update("roommateBoundary", event.detail.value)}
          />
          <SwitchRow
            label="愿意和室友一起吃饭"
            value={answers.willingSharedMeals}
            onChange={(value) => update("willingSharedMeals", value)}
          />
        </Section>
      )}

      {step === 5 && (
        <Section
          title="学业与性格（选填）"
          description="MBTI 为单选自我描述，其余四组可多选并添加自定义标签。"
        >
          <View className="label">学习时段</View>
          <TagPicker
            options={options("studyTimes", roommateOptions.studyTimes)}
            value={answers.studyTimes ?? emptyTags()}
            onChange={(value) => update("studyTimes", value)}
          />
          <View className="label">学习氛围</View>
          <TagPicker
            options={options("studyAtmospheres", roommateOptions.studyAtmospheres)}
            value={answers.studyAtmospheres ?? emptyTags()}
            onChange={(value) => update("studyAtmospheres", value)}
          />
          <View className="label-with-help">
            <View className="label">MBTI</View>
            <Button
              className="help-icon-button"
              aria-label="查看 MBTI 含义"
              onClick={() => setShowMbtiHelp((current) => !current)}
            >
              ?
            </Button>
          </View>
          <ChoiceChips
            options={options("mbtiTypes", roommateOptions.mbtiTypes)}
            value={answers.mbtiType ? [answers.mbtiType] : []}
            multiple={false}
            onChange={(value) => update("mbtiType", value[0] as MbtiType | undefined)}
          />
          {showMbtiHelp && (
            <View className="mbti-help">
              <View className="section-description">
                MBTI 仅作自我描述和沟通参考，不代表能力、价值或固定人格。
              </View>
              {MBTI_DIMENSION_EXPLANATIONS.map((item) => (
                <View className="mbti-dimension" key={item.code}>
                  <View className="mbti-code">{item.code}</View>
                  <View className="subtitle">{item.meaning}</View>
                </View>
              ))}
              <View className="mbti-type-grid">
                {roommateOptions.mbtiTypes.map((option) => (
                  <View className="mbti-type-item" key={option.id}>
                    <View className="mbti-code">{option.id}</View>
                    <View className="subtitle">{MBTI_TYPE_EXPLANATIONS[option.id as MbtiType]}</View>
                  </View>
                ))}
              </View>
            </View>
          )}
          <View className="label">性格特征</View>
          <TagPicker
            options={options("personalityTraits", roommateOptions.personalityTraits)}
            value={answers.personalityTraits ?? emptyTags()}
            onChange={(value) => update("personalityTraits", value)}
          />
          <View className="label">沟通方式</View>
          <TagPicker
            options={options("conflictStyles", roommateOptions.conflictStyles)}
            value={answers.conflictStyles ?? emptyTags()}
            onChange={(value) => update("conflictStyles", value)}
          />
        </Section>
      )}

      {step === 6 && (
        <>
          <Section title="备注">
            <Textarea
              className="input textarea private-note"
              maxlength={400}
              value={answers.otherNotes ?? ""}
              placeholder="可补充其他相处偏好。请勿填写身份证号、医疗诊断、家庭住址等不必要的敏感信息。"
              onInput={(event) => update("otherNotes", event.detail.value)}
            />
          </Section>
          <Section
            title="联系方式（选填）"
            description="填写并选择公开后，大厅显示首选方式，详情显示全部已填写方式。"
          >
            <ContactEditor value={contacts} onChange={setContacts} />
          </Section>
        </>
      )}

      <View className="action-row">
        <Button
          className="button secondary"
          disabled={step === 0 || saving}
          onClick={() => setStep((current) => Math.max(0, current - 1))}
        >
          上一步
        </Button>
        {step < steps.length - 1 ? (
          <Button className="button" disabled={saving} onClick={next}>
            下一步
          </Button>
        ) : (
          <Button className="button" loading={saving} disabled={saving} onClick={save}>
            保存档案
          </Button>
        )}
      </View>
    </View>
  );
}
