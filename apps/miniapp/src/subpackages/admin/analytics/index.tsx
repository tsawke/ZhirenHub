import React from "react";
import { View } from "@tarojs/components";
import { defaultQuestionnaireDefinition } from "@zhiren-hub/contracts/questionnaire";
import { LoadingBlock, PageHeader, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate } from "../shared";

const funnelLabels: Record<string, string> = {
  eligible: "新生名单",
  verified: "完成认证",
  draft: "档案草稿",
  published: "已发布档案",
  pendingInvitations: "待处理邀请",
  formingGroups: "组建中小组",
  lockedGroups: "已锁定小组",
  ungroupedStudents: "未分组学生"
};

const timeLabels: Record<string, string> = {
  weekdayWakeRange: "工作日起床",
  weekendWakeRange: "周末起床",
  weekdaySleepRange: "工作日睡觉",
  weekendSleepRange: "周末睡觉",
  lightsOutRange: "熄灯时间"
};

const groupLabels = Object.fromEntries(
  defaultQuestionnaireDefinition.groups.map((group) => [group.key, group.label])
);
const scalarFieldLabels: Record<string, string> = {
  province: "省份",
  gender: "性别",
  mbtiType: "MBTI"
};
const scalarOptionLabels: Record<string, string> = { MALE: "男", FEMALE: "女" };
const optionLabels = Object.fromEntries(
  defaultQuestionnaireDefinition.groups.flatMap((group) =>
    group.options.map((option) => [`${group.key}:${option.id}`, option.label])
  )
);

function minuteLabel(value: number) {
  const minute = ((Math.round(value) % 1440) + 1440) % 1440;
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function Analytics() {
  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api.adminAnalytics());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "统计数据加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const optionGroups = Object.entries(data?.optionDistributions ?? {}) as Array<
    [string, Record<string, number>]
  >;
  const rangeGroups = Object.entries(data?.rangeSummaries ?? {}) as Array<
    [string, { count: number; averageStartMinute: number; averageEndMinute: number }]
  >;

  return (
    <View className="page admin-page">
      <PageHeader title="统计分析" subtitle={`${data?.cohort ?? "2026"} 届宿舍匹配概览`} />
      {loading && <LoadingBlock rows={6} />}
      {error && (
        <StatePanel tone="error" actionLabel="重试" onAction={() => void load()}>
          {error}
        </StatePanel>
      )}
      {!loading && data && (
        <>
          <View className="admin-metric-grid">
            {Object.entries(data.funnel ?? {}).map(([key, value]) => (
              <View className="metric admin-metric" key={key}>
                <View className="metric-value">{String(value ?? 0)}</View>
                <View className="subtitle">{funnelLabels[key] ?? key}</View>
              </View>
            ))}
          </View>

          <View className="form-section">
            <View className="section-heading">宿舍区选择</View>
            {(data.dormDemand ?? []).map((area: any) => {
              const capacity = Number(area.capacity || 0);
              const preferred = Number(area.preferredCount || 0);
              const percent = capacity ? Math.min(100, Math.round((preferred / capacity) * 100)) : 0;
              return (
                <View className="list-item" key={area.areaId}>
                  <View className="split-row">
                    <View>{area.name}</View>
                    <View className="subtitle">
                      首选 {preferred} · 可接受 {Number(area.acceptableCount || 0)}
                    </View>
                  </View>
                  <View className="bar">
                    <View className="bar-fill" style={{ width: `${percent}%` }} />
                  </View>
                  <View className="subtitle">
                    容量 {capacity || "未设置"} · 缺口 {Number(area.capacityGap || 0)}
                  </View>
                </View>
              );
            })}
          </View>

          <View className="form-section">
            <View className="section-heading">作息与温度区间</View>
            {rangeGroups.map(([field, summary]) => (
              <View className="list-item" key={field}>
                <View>{timeLabels[field] ?? groupLabels[field] ?? field}</View>
                <View className="subtitle">
                  平均 {minuteLabel(summary.averageStartMinute)}–{minuteLabel(summary.averageEndMinute)} · {summary.count} 人
                </View>
              </View>
            ))}
            <View className="list-item">
              <View>空调期望温度</View>
              <View className="subtitle">
                平均 {data.temperatureSummary?.average ?? "-"}℃ · 范围 {data.temperatureSummary?.minimum ?? "-"}–
                {data.temperatureSummary?.maximum ?? "-"}℃
              </View>
            </View>
          </View>

          <View className="form-section">
            <View className="section-heading">问卷选择分布</View>
            {optionGroups.length === 0 && <StatePanel>暂时没有可统计的问卷选择。</StatePanel>}
            {optionGroups.map(([field, values]) => (
              <View className="admin-distribution" key={field}>
                <View className="admin-menu-title">
                  {scalarFieldLabels[field] ?? groupLabels[field] ?? field}
                </View>
                <View className="chip-list">
                  {Object.entries(values)
                    .sort((left, right) => right[1] - left[1])
                    .map(([option, count]) => (
                      <View className="pill" key={option}>
                        {option.startsWith("自定义:")
                          ? option
                          : scalarOptionLabels[option] ?? optionLabels[`${field}:${option}`] ?? option}
                        · {count}
                      </View>
                    ))}
                </View>
              </View>
            ))}
          </View>

          <View className="form-section">
            <View className="section-heading">推荐分布</View>
            {(data.recommendationScoreDistribution ?? []).map((bucket: any) => (
              <View className="split-row list-item" key={bucket.label}>
                <View>{bucket.label} 分</View>
                <View className="subtitle">{bucket.count} 条推荐记录</View>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

export default function AdminAnalyticsPage() {
  return (
    <AdminGate title="统计分析" permission="admin:analytics:read">
      {() => <Analytics />}
    </AdminGate>
  );
}
