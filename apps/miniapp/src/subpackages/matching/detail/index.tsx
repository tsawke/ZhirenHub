import React from "react";
import Taro, { getCurrentInstance } from "@tarojs/taro";
import { Button, View } from "@tarojs/components";
import { formatTimeRange, optionLabel, orderContactMethods } from "@zhiren-hub/contracts/questionnaire";
import type { ContactMethod, TagSelection } from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";

const contactLabel: Record<string, string> = { WECHAT: "微信", QQ: "QQ", PHONE: "联系电话", OTHER: "其他" };

function selectionText(selection?: TagSelection) {
  if (!selection) return "";
  return [...selection.optionIds.map(optionLabel), ...selection.customTags].join("、");
}

function ContactRow({ method, preferred }: { method: ContactMethod; preferred: boolean }) {
  return (
    <View className="list-item">
      <View className="split-row">
        <View>
          {method.type === "OTHER" ? method.label || contactLabel.OTHER : contactLabel[method.type]}
        </View>
        {preferred && <View className="pill">首选</View>}
      </View>
      <View className="subtitle">{method.value}</View>
    </View>
  );
}

export default function MatchingDetailPage() {
  const userId = getCurrentInstance().router?.params.userId ?? "";
  const [detail, setDetail] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      setDetail(await api.recommendationDetail(userId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    void load();
  }, [userId]);

  async function runAction(name: string, action: () => Promise<unknown>, success: string) {
    setBusy(name);
    setError("");
    try {
      await action();
      Taro.showToast({ title: success, icon: "success" });
      if (name === "invite") await load();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "操作失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function block() {
    const modal = await Taro.showModal({
      title: "不再匹配这位同学",
      content: "确认后，双方不会继续出现在彼此的推荐中。",
      confirmText: "确认"
    });
    if (
      modal.confirm &&
      (await runAction("block", () => api.block(userId), "已设为不再匹配"))
    )
      setTimeout(() => Taro.navigateBack(), 350);
  }

  async function report() {
    const modal = await Taro.showModal({
      title: "提交举报",
      content: "举报将交由管理员复核，请仅在资料确有问题时提交。",
      confirmText: "提交"
    });
    if (modal.confirm)
      await runAction("report", () => api.report(userId, "匹配资料需要管理员复核"), "举报已提交");
  }

  if (loading)
    return (
      <View className="page">
        <PageHeader title="匹配详情" subtitle="读取匹配解释" />
        <LoadingBlock rows={6} />
      </View>
    );
  if (error && !detail)
    return (
      <View className="page">
        <PageHeader title="匹配详情" />
        <StatePanel tone="error" actionLabel="重试" onAction={() => void load()}>
          {error}
        </StatePanel>
      </View>
    );

  const answers = detail.candidate.answers;
  const contacts = orderContactMethods(detail.candidate.contactSettings);
  const publicRows = [
    ["书院", answers.residentialCollege],
    ["意向专业", answers.intendedMajor],
    ["工作日起床", answers.weekdayWakeRange ? formatTimeRange(answers.weekdayWakeRange) : ""],
    ["工作日睡觉", answers.weekdaySleepRange ? formatTimeRange(answers.weekdaySleepRange) : ""],
    ["整洁程度", answers.tidiness ? `${answers.tidiness} / 5` : ""],
    ["兴趣", selectionText(answers.interests)],
    ["学习时段", selectionText(answers.studyTimes)],
    ["学习氛围", selectionText(answers.studyAtmospheres)],
    ["MBTI", answers.mbtiType],
    ["性格特征", selectionText(answers.personalityTraits)]
  ].filter(([, value]) => Boolean(value));

  return (
    <View className="page">
      <PageHeader
        title={detail.displayName ?? detail.candidate.realName ?? answers.nickname ?? "匹配同学"}
        subtitle={`匹配度 ${detail.score} · 信息覆盖 ${Math.round(detail.coverage * 100)}%`}
        trailing={<View className="metric-value">{detail.score}</View>}
      />
      {error && <StatePanel tone="error">{error}</StatePanel>}

      <View className="form-section">
        <View className="section-heading">分维度解释</View>
        {detail.dimensions.map((dimension: any) => (
          <View className="list-item" key={dimension.key}>
            <View className="split-row">
              <View>{dimension.label}</View>
              <View>{dimension.score}</View>
            </View>
            <View className="bar">
              <View className="bar-fill" style={{ width: `${dimension.score}%` }} />
            </View>
          </View>
        ))}
      </View>

      <View className="form-section">
        <View className="section-heading">推荐理由</View>
        {detail.reasons.map((reason: string) => (
          <View className="pill" key={reason}>
            {reason}
          </View>
        ))}
        <View className="section-heading" style={{ marginTop: 18 }}>
          需要沟通
        </View>
        {detail.conflicts.length === 0 ? (
          <StatePanel>暂未发现明显冲突，仍建议在接受邀请前充分沟通。</StatePanel>
        ) : (
          detail.conflicts.map((conflict: string) => (
            <View className="pill demo-badge" key={conflict}>
              {conflict}
            </View>
          ))
        )}
      </View>

      <View className="form-section">
        <View className="section-heading">公开档案</View>
        {answers.intro && <View className="subtitle">{answers.intro}</View>}
        {publicRows.map(([label, value]) => (
          <View className="list-item" key={label as string}>
            <View className="field-label">{label}</View>
            <View>{value}</View>
          </View>
        ))}
      </View>

      <View className="form-section">
        <View className="section-heading">联系方式</View>
        {contacts.length === 0 ? (
          <StatePanel tone="notice">对方暂未公开联系方式。</StatePanel>
        ) : (
          contacts.map((method) => (
            <ContactRow
              key={method.type}
              method={method}
              preferred={method.type === detail.candidate.contactSettings.preferredType}
            />
          ))
        )}
      </View>

      <View className="action-row">
        <Button
          className="button"
          loading={busy === "invite"}
          disabled={Boolean(busy)}
          onClick={() =>
            void runAction("invite", () => api.invite(userId, "你好，我想进一步了解舍友匹配。"), "邀请已发送")
          }
        >
          邀请
        </Button>
        <Button
          className="button secondary"
          loading={busy === "favorite"}
          disabled={Boolean(busy)}
          onClick={() => void runAction("favorite", () => api.favorite(userId), "已收藏")}
        >
          收藏
        </Button>
        <Button
          className="button ghost"
          loading={busy === "block"}
          disabled={Boolean(busy)}
          onClick={() => void block()}
        >
          不再匹配
        </Button>
        <Button
          className="button danger"
          loading={busy === "report"}
          disabled={Boolean(busy)}
          onClick={() => void report()}
        >
          举报
        </Button>
      </View>
    </View>
  );
}
