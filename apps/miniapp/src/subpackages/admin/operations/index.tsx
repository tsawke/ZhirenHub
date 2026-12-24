import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Switch, View } from "@tarojs/components";
import type { AdminPermissionCode, MiniappAdminAccess } from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, SegmentedTabs, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, formatAdminDate, hasAdminPermission } from "../shared";

type Tab = "exports" | "reports" | "audit";

type ReportStatus = "PENDING" | "INVESTIGATING" | "RESOLVED" | "REJECTED";
type ReportAction =
  | "NOTE"
  | "HIDE_INTRO"
  | "PAUSE_PROFILE"
  | "WARN_USER"
  | "BAN_DEMO_USER"
  | "RESTORE_USER";

const reportStatuses: Array<[ReportStatus, string]> = [
  ["PENDING", "待处理"],
  ["INVESTIGATING", "核查中"],
  ["RESOLVED", "已处理"],
  ["REJECTED", "不成立"]
];

const reportActions: Array<[ReportAction, string]> = [
  ["NOTE", "仅记录处理说明"],
  ["WARN_USER", "提醒被举报学生"],
  ["HIDE_INTRO", "隐藏档案自我介绍"],
  ["PAUSE_PROFILE", "暂停匹配档案"],
  ["RESTORE_USER", "恢复学生账号"],
  ["BAN_DEMO_USER", "停用 Demo 账号"]
];

const datasets: Array<[string, string]> = [
  ["SUMMARY", "汇总"],
  ["STUDENTS", "学生"],
  ["QUESTIONNAIRE", "问卷选择"],
  ["DORM_CHOICES", "宿舍需求"],
  ["RECOMMENDATIONS", "推荐结果"],
  ["INVITATIONS", "邀请"],
  ["GROUPS", "分组"],
  ["ALLOCATION", "分寝草案"],
  ["COMPLETE_WORKBOOK", "完整工作簿"]
];

function Operations({ access }: { access: MiniappAdminAccess }) {
  const availableTabs = [
    ...(hasAdminPermission(access, "admin:exports:create")
      ? [{ value: "exports" as const, label: "数据导出" }]
      : []),
    ...(hasAdminPermission(access, "admin:reports:read")
      ? [{ value: "reports" as const, label: "举报处理" }]
      : []),
    ...(hasAdminPermission(access, "admin:audit:read")
      ? [{ value: "audit" as const, label: "审计记录" }]
      : [])
  ];
  const [tab, setTab] = React.useState<Tab>(availableTabs[0]?.value ?? "exports");
  const [jobs, setJobs] = React.useState<any[]>([]);
  const [reports, setReports] = React.useState<any[]>([]);
  const [reportForms, setReportForms] = React.useState<
    Record<string, { status: ReportStatus; action: ReportAction; moderatorNote: string }>
  >({});
  const [logs, setLogs] = React.useState<any[]>([]);
  const [datasetIndex, setDatasetIndex] = React.useState(0);
  const [format, setFormat] = React.useState<"CSV" | "XLSX" | "ZIP">("XLSX");
  const [purpose, setPurpose] = React.useState("宿舍匹配管理统计");
  const [includeSensitive, setIncludeSensitive] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    const requests: Array<Promise<any>> = [
      hasAdminPermission(access, "admin:exports:create") ? api.adminExports() : Promise.resolve([]),
      hasAdminPermission(access, "admin:reports:read") ? api.adminReports() : Promise.resolve([]),
      hasAdminPermission(access, "admin:audit:read") ? api.adminAuditLogs() : Promise.resolve([])
    ];
    const results = await Promise.allSettled(requests);
    const jobsResult = results[0];
    const reportsResult = results[1];
    const logsResult = results[2];
    if (jobsResult?.status === "fulfilled") setJobs(jobsResult.value);
    if (reportsResult?.status === "fulfilled") {
      setReports(reportsResult.value);
      setReportForms(
        Object.fromEntries(
          (reportsResult.value as any[]).map((report) => {
            const id = String(report.id ?? report._id);
            return [
              id,
              {
                status: (report.status === "DISMISSED" ? "REJECTED" : report.status) as ReportStatus,
                action: (report.moderationAction ?? "NOTE") as ReportAction,
                moderatorNote: report.moderatorNote ?? ""
              }
            ];
          })
        )
      );
    }
    if (logsResult?.status === "fulfilled") setLogs(logsResult.value);
    const failure = results.find((result) => result.status === "rejected") as
      | PromiseRejectedResult
      | undefined;
    if (failure)
      setError(failure.reason instanceof Error ? failure.reason.message : "运营数据加载失败");
    setLoading(false);
  }, [access]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function createExport() {
    if (!purpose.trim()) {
      Taro.showToast({ title: "请填写导出用途", icon: "none" });
      return;
    }
    setBusy("export");
    try {
      const dataset = datasets[datasetIndex]![0];
      await api.adminCreateExport({
        dataset,
        datasets: [dataset],
        format,
        includeSensitive,
        purpose,
        filters: { cohort: "2026" }
      });
      await load();
      Taro.showToast({ title: "导出任务已创建", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "导出任务创建失败");
    } finally {
      setBusy("");
    }
  }

  async function saveReport(report: any) {
    const reportId = String(report.id ?? report._id);
    const form = reportForms[reportId];
    if (!form || form.moderatorNote.trim().length < 4) {
      Taro.showToast({ title: "请填写至少四个字的处理说明", icon: "none" });
      return;
    }
    const selectedAction =
      form.action === "BAN_DEMO_USER" && report.target?.isDemo !== true ? "NOTE" : form.action;
    const modal = await Taro.showModal({
      title: "确认举报处置",
      content: `${reportActions.find(([value]) => value === selectedAction)?.[1] ?? "更新记录"}，并将状态改为${
        reportStatuses.find(([value]) => value === form.status)?.[1] ?? form.status
      }。`,
      confirmText: "确认执行"
    });
    if (!modal.confirm) return;
    setBusy(`report-${reportId}`);
    try {
      await api.adminUpdateReport(reportId, {
        status: form.status,
        action: selectedAction,
        moderatorNote: form.moderatorNote.trim()
      });
      await load();
      Taro.showToast({ title: "举报处置已保存", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "举报处理失败");
    } finally {
      setBusy("");
    }
  }

  async function processExport(job: any) {
    const jobId = String(job.id ?? job._id);
    if (job.includeSensitive) {
      const modal = await Taro.showModal({
        title: "确认生成敏感导出",
        content: `用途：${job.purpose}\n文件将包含联系方式或备注，请确认仅用于已声明用途。`,
        confirmText: "确认生成"
      });
      if (!modal.confirm) return;
    }
    setBusy(`process-${jobId}`);
    setError("");
    try {
      await api.adminProcessExport(jobId, job.includeSensitive === true);
      await load();
      Taro.showToast({ title: "导出文件已生成", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "导出文件生成失败");
      await load();
    } finally {
      setBusy("");
    }
  }

  async function downloadExport(job: any) {
    const jobId = job.id ?? job._id;
    setBusy(`download-${jobId}`);
    setError("");
    try {
      const file = await api.adminExportDownload(jobId);
      if (job.format === "XLSX") {
        const downloaded = await Taro.downloadFile({ url: file.downloadUrl });
        await Taro.openDocument({ filePath: downloaded.tempFilePath, showMenu: true });
      } else {
        await Taro.setClipboardData({ data: file.downloadUrl });
        Taro.showToast({ title: "下载地址已复制", icon: "success" });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "导出文件下载失败");
    } finally {
      setBusy("");
    }
  }

  if (availableTabs.length === 0)
    return (
      <View className="page admin-page">
        <PageHeader title="运营与审计" />
        <StatePanel tone="error">当前账号没有导出、举报或审计权限。</StatePanel>
      </View>
    );

  return (
    <View className="page admin-page">
      <PageHeader title="导出与审计" subtitle="敏感导出和管理操作均由云端鉴权并记录。" />
      <SegmentedTabs value={tab} items={availableTabs} onChange={setTab} />
      {loading && <LoadingBlock rows={5} />}
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {!loading && tab === "exports" && (
        <>
          <View className="form-section">
            <View className="section-heading">新建导出</View>
            <View className="admin-two-column">
              <View>
                <View className="field-label">数据表</View>
                <Picker
                  mode="selector"
                  range={datasets.map((item) => item[1])}
                  value={datasetIndex}
                  onChange={(event) => setDatasetIndex(Number(event.detail.value))}
                >
                  <View className="readonly-field">{datasets[datasetIndex]![1]}</View>
                </Picker>
              </View>
              <View>
                <View className="field-label">格式</View>
                <Picker
                  mode="selector"
                  range={["XLSX", "CSV", "CSV ZIP"]}
                  value={format === "CSV" ? 1 : format === "ZIP" ? 2 : 0}
                  onChange={(event) => {
                    const selected = Number(event.detail.value);
                    setFormat(selected === 1 ? "CSV" : selected === 2 ? "ZIP" : "XLSX");
                    if (selected === 1) setIncludeSensitive(false);
                  }}
                >
                  <View className="readonly-field">
                    {format === "ZIP" ? "CSV ZIP" : format}
                  </View>
                </Picker>
              </View>
            </View>
            <View className="field-label admin-field-label">导出用途</View>
            <Input
              className="input"
              value={purpose}
              onInput={(event) => setPurpose(event.detail.value)}
            />
            {hasAdminPermission(access, "admin:exports:sensitive") && format !== "CSV" && (
              <View className="switch-row">
                <View>
                  <View>包含联系方式与备注</View>
                  <View className="subtitle">仅用于经过授权的独立敏感文件</View>
                </View>
                <Switch
                  checked={includeSensitive}
                  color="#1F6F5F"
                  onChange={(event) => setIncludeSensitive(event.detail.value)}
                />
              </View>
            )}
            <Button className="button" loading={busy === "export"} onClick={() => void createExport()}>
              创建导出任务
            </Button>
          </View>
          <View className="form-section">
            <View className="section-heading">导出记录</View>
            {jobs.length === 0 && <StatePanel>暂无导出任务。</StatePanel>}
            {jobs.map((job) => (
              <View className="list-item" key={job.id ?? job._id}>
                <View className="split-row">
                  <View>{job.format}</View>
                  <View className="pill">{job.status}</View>
                </View>
                <View className="subtitle">
                  {job.purpose} · {formatAdminDate(job.createdAt)}
                </View>
                {["QUEUED", "FAILED"].includes(job.status) && (
                  <Button
                    className="button compact"
                    loading={busy === `process-${job.id ?? job._id}`}
                    disabled={Boolean(busy)}
                    onClick={() => void processExport(job)}
                  >
                    {job.status === "FAILED" ? "重新生成" : "生成文件"}
                  </Button>
                )}
                {job.status === "READY" && (
                  <Button
                    className="button compact secondary"
                    loading={busy === `download-${job.id ?? job._id}`}
                    onClick={() => void downloadExport(job)}
                  >
                    获取文件
                  </Button>
                )}
              </View>
            ))}
          </View>
        </>
      )}

      {!loading && tab === "reports" && (
        <View className="form-section">
          <View className="section-heading">举报记录</View>
          {reports.length === 0 && <StatePanel>暂无举报记录。</StatePanel>}
          {reports.map((report) => (
            <View className="admin-account" key={report.id ?? report._id}>
              <View className="split-row">
                <View className="admin-menu-title">{report.category || "档案举报"}</View>
                <View className="pill">
                  {reportStatuses.find(([value]) => value === report.status)?.[1] ?? report.status}
                </View>
              </View>
              <View className="subtitle">{report.reason}</View>
              <View className="subtitle">
                举报人：{report.reporter?.displayName || report.reporterId} · 被举报：
                {report.target?.displayName || report.targetUserId}
              </View>
              {hasAdminPermission(access, "admin:reports:write") && (() => {
                const reportId = String(report.id ?? report._id);
                const form = reportForms[reportId] ?? {
                  status: "PENDING" as ReportStatus,
                  action: "NOTE" as ReportAction,
                  moderatorNote: ""
                };
                const actions = report.target?.isDemo
                  ? reportActions
                  : reportActions.filter(([value]) => value !== "BAN_DEMO_USER");
                return (
                  <View className="admin-report-form">
                    <View className="admin-two-column">
                      <View>
                        <View className="field-label">处理状态</View>
                        <Picker
                          mode="selector"
                          range={reportStatuses.map(([, label]) => label)}
                          value={Math.max(0, reportStatuses.findIndex(([value]) => value === form.status))}
                          onChange={(event) =>
                            setReportForms({
                              ...reportForms,
                              [reportId]: {
                                ...form,
                                status: reportStatuses[Number(event.detail.value)]![0]
                              }
                            })
                          }
                        >
                          <View className="readonly-field">
                            {reportStatuses.find(([value]) => value === form.status)?.[1]}
                          </View>
                        </Picker>
                      </View>
                      <View>
                        <View className="field-label">处置动作</View>
                        <Picker
                          mode="selector"
                          range={actions.map(([, label]) => label)}
                          value={Math.max(0, actions.findIndex(([value]) => value === form.action))}
                          onChange={(event) =>
                            setReportForms({
                              ...reportForms,
                              [reportId]: {
                                ...form,
                                action: actions[Number(event.detail.value)]![0]
                              }
                            })
                          }
                        >
                          <View className="readonly-field">
                            {actions.find(([value]) => value === form.action)?.[1] ?? "仅记录处理说明"}
                          </View>
                        </Picker>
                      </View>
                    </View>
                    <View className="field-label admin-field-label">处理说明</View>
                    <Input
                      className="input"
                      maxlength={400}
                      value={form.moderatorNote}
                      placeholder="必填，将通知相关学生并写入审计"
                      onInput={(event) =>
                        setReportForms({
                          ...reportForms,
                          [reportId]: { ...form, moderatorNote: event.detail.value }
                        })
                      }
                    />
                    <Button
                      className="button compact"
                      loading={busy === `report-${reportId}`}
                      onClick={() => void saveReport(report)}
                    >
                      保存处置
                    </Button>
                  </View>
                );
              })()}
              {!hasAdminPermission(access, "admin:reports:write") && report.moderatorNote && (
                <View className="subtitle">处理说明：{report.moderatorNote}</View>
              )}
            </View>
          ))}
        </View>
      )}

      {!loading && tab === "audit" && (
        <View className="form-section">
          <View className="section-heading">最近操作</View>
          {logs.length === 0 && <StatePanel>暂无审计记录。</StatePanel>}
          {logs.map((log) => (
            <View className="list-item" key={log.id ?? log._id}>
              <View className="split-row">
                <View>{log.action}</View>
                <View className="subtitle">{formatAdminDate(log.createdAt)}</View>
              </View>
              <View className="subtitle">
                {log.targetType} · {log.targetId} · 操作者 {log.actorId}
              </View>
              {log.reason && <View className="subtitle">{log.reason}</View>}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default function AdminOperationsPage() {
  const gatePermission: AdminPermissionCode[] = [
    "admin:exports:create",
    "admin:reports:read",
    "admin:audit:read"
  ];
  return (
    <AdminGate title="导出与审计" permission={gatePermission}>
      {(access) => <Operations access={access} />}
    </AdminGate>
  );
}
