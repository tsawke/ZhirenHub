import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Switch, Textarea, View } from "@tarojs/components";
import type { MiniappAdminAccess } from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, hasAdminPermission } from "../shared";

const accountStatuses = ["ACTIVE", "DISABLED", "DELETED"];
const verificationStatuses = ["UNVERIFIED", "PENDING", "VERIFIED", "EXPIRED"];
const profileStatuses = ["DRAFT", "PUBLISHED", "PAUSED", "DELETED"];
const studentPageSize = 40;
const contactFields: Array<{ key: "wechat" | "qq" | "phone" | "other"; type: string; label: string }> = [
  { key: "wechat", type: "WECHAT", label: "微信" },
  { key: "qq", type: "QQ", label: "QQ" },
  { key: "phone", type: "PHONE", label: "联系电话" },
  { key: "other", type: "OTHER", label: "其他联系方式" }
];
const statusLabels: Record<string, string> = {
  ACTIVE: "正常",
  DISABLED: "停用",
  DELETED: "已删除",
  UNVERIFIED: "未认证",
  PENDING: "待认证",
  VERIFIED: "已认证",
  EXPIRED: "已过届",
  DEMO_VERIFIED: "演示认证",
  DRAFT: "草稿",
  PUBLISHED: "已发布",
  PAUSED: "已暂停",
  FORMING: "组建中",
  LOCKED: "已锁组",
  UNGROUPED: "未分组",
  NONE: "无档案"
};

const filterOptions = {
  verificationStatus: ["", ...verificationStatuses],
  profileStatus: ["", ...profileStatuses],
  groupStatus: ["", "FORMING", "LOCKED", "UNGROUPED"]
};

function filterLabel(value: string, emptyLabel: string) {
  return value ? statusLabels[value] ?? value : emptyLabel;
}

function editableAnswers(value: any) {
  const answers = { ...(value ?? {}) };
  for (const key of ["accessibilityNeeds", "allergyNotes", "medicalInformation", "healthCondition"])
    delete answers[key];
  return answers;
}

function fieldIndex(options: string[], value: string) {
  return Math.max(0, options.indexOf(value));
}

function contactValue(settings: any, type: string) {
  return settings?.methods?.find((method: any) => method.type === type)?.value ?? "";
}

function contactLabel(settings: any, type: string) {
  return settings?.methods?.find((method: any) => method.type === type)?.label ?? "";
}

function Students({ access }: { access: MiniappAdminAccess }) {
  const canWrite = hasAdminPermission(access, "admin:students:write");
  const canReadSensitive = hasAdminPermission(access, "admin:students:sensitive:read");
  const [query, setQuery] = React.useState("");
  const [filters, setFilters] = React.useState({
    cohort: "2026",
    verificationStatus: "",
    profileStatus: "",
    groupStatus: ""
  });
  const [students, setStudents] = React.useState<any[]>([]);
  const [selectedId, setSelectedId] = React.useState("");
  const [detail, setDetail] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [hasMore, setHasMore] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [form, setForm] = React.useState<any>({});

  const load = React.useCallback(async (offset = 0) => {
    if (offset === 0) setLoading(true);
    else setLoadingMore(true);
    setError("");
    try {
      const rows = await api.adminStudents({
          q: query,
          query,
          cohort: filters.cohort,
          verificationStatus: filters.verificationStatus,
          profileStatus: filters.profileStatus,
          groupStatus: filters.groupStatus,
          offset: String(offset),
          limit: String(studentPageSize)
        });
      setStudents((current) => {
        if (offset === 0) return rows;
        const existing = new Set(current.map((student) => student.userId));
        return [...current, ...rows.filter((student) => !existing.has(student.userId))];
      });
      setHasMore(rows.length === studentPageSize);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "学生列表加载失败");
    } finally {
      if (offset === 0) setLoading(false);
      else setLoadingMore(false);
    }
  }, [filters, query]);

  React.useEffect(() => {
    void load();
  }, []);

  async function openStudent(userId: string) {
    setSelectedId(userId);
    setDetail(null);
    setError("");
    try {
      const next = await api.adminStudent(userId);
      const student = next.studentProfile ?? next.student ?? {};
      const profile = next.roommateProfile ?? next.profile ?? null;
      const contacts = student.contactSettings ?? {};
      setDetail(next);
      setForm({
        displayName: next.user?.displayName ?? "",
        studentNumber: next.identity?.studentNumber ?? "",
        cohort: next.identity?.cohort ?? student.freshmanCohort ?? "2026",
        accountStatus: next.user?.status ?? "ACTIVE",
        verificationStatus: student.verificationStatus ?? "UNVERIFIED",
        profileStatus: profile?.status ?? "DRAFT",
        wechat: contactValue(contacts, "WECHAT"),
        qq: contactValue(contacts, "QQ"),
        phone: contactValue(contacts, "PHONE"),
        other: contactValue(contacts, "OTHER"),
        otherLabel: contactLabel(contacts, "OTHER"),
        preferredType: contacts.preferredType ?? "WECHAT",
        visibility: contacts.visibility ?? "VERIFIED_FRESHMEN",
        consentedAt: contacts.consentedAt ?? null,
        answersJson: JSON.stringify(editableAnswers(profile?.answers), null, 2),
        reason: ""
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "学生详情加载失败");
    }
  }

  async function save() {
    if (!selectedId || form.reason?.trim().length < 4) {
      Taro.showToast({ title: "请填写至少四个字的修改原因", icon: "none" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      const answers = (detail?.roommateProfile ?? detail?.profile)
        ? JSON.parse(form.answersJson || "{}")
        : undefined;
      if (answers && (Array.isArray(answers) || typeof answers !== "object"))
        throw new Error("问卷答案必须是 JSON 对象");
      const methods = contactFields
        .filter((field) => String(form[field.key] ?? "").trim())
        .map((field) => ({
          type: field.type,
          value: String(form[field.key]).trim(),
          ...(field.type === "OTHER"
            ? { label: String(form.otherLabel || "其他").trim() || "其他" }
            : {})
        }));
      const preferredType = methods.some((method) => method.type === form.preferredType)
        ? form.preferredType
        : methods[0]?.type ?? null;
      await api.adminUpdateStudent(selectedId, {
        displayName: form.displayName,
        ...(String(form.studentNumber || "").trim()
          ? { studentNumber: String(form.studentNumber).trim() }
          : {}),
        accountStatus: form.accountStatus,
        verificationStatus: form.verificationStatus,
        cohort: form.cohort,
        ...((detail?.roommateProfile ?? detail?.profile)
          ? { profileStatus: form.profileStatus, answers }
          : {}),
        contactSettings: {
          methods,
          preferredType,
          visibility: form.visibility,
          consentedAt: form.consentedAt
        },
        reason: form.reason
      });
      await Promise.all([load(0), openStudent(selectedId)]);
      Taro.showToast({ title: "学生资料已更新", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "学生资料保存失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="page admin-page">
      <PageHeader title="学生管理" subtitle="按学号或姓名查询，修改会记录原因并通知学生。" />
      <View className="form-section">
        <View className="inline-input admin-search-row">
          <Input
            className="input"
            value={query}
            placeholder="输入八位学号或姓名"
            onInput={(event) => setQuery(event.detail.value)}
          />
          <Button className="button compact" onClick={() => void load(0)}>
            查询
          </Button>
        </View>
        <View className="admin-filter-grid">
          <View>
            <View className="field-label">届别</View>
            <Input
              className="input"
              maxlength={4}
              value={filters.cohort}
              onInput={(event) => setFilters({ ...filters, cohort: event.detail.value })}
            />
          </View>
          {(
            [
              ["verificationStatus", "认证状态", "全部认证状态"],
              ["profileStatus", "档案状态", "全部档案状态"],
              ["groupStatus", "分组状态", "全部分组状态"]
            ] as const
          ).map(([key, label, emptyLabel]) => {
            const options = filterOptions[key];
            return (
              <View key={key}>
                <View className="field-label">{label}</View>
                <Picker
                  mode="selector"
                  range={options.map((value) => filterLabel(value, emptyLabel))}
                  value={Math.max(0, options.indexOf(filters[key]))}
                  onChange={(event) =>
                    setFilters({ ...filters, [key]: options[Number(event.detail.value)] })
                  }
                >
                  <View className="readonly-field">{filterLabel(filters[key], emptyLabel)}</View>
                </Picker>
              </View>
            );
          })}
        </View>
        <Button className="button secondary" onClick={() => void load(0)}>
          应用筛选
        </Button>
      </View>
      {loading && <LoadingBlock rows={4} />}
      {error && <StatePanel tone="error">{error}</StatePanel>}
      {!loading && students.length === 0 && <StatePanel>没有符合条件的学生。</StatePanel>}
      {!loading && students.length > 0 && (
        <View className="form-section">
          <View className="section-heading">查询结果 · {students.length}</View>
          {students.map((student) => (
            <Button
              className={`admin-record ${selectedId === student.userId ? "selected" : ""}`}
              key={student.userId}
              disabled={!canReadSensitive}
              onClick={() => canReadSensitive && void openStudent(student.userId)}
            >
              <View className="split-row">
                <View className="admin-record-copy">
                  <View className="admin-menu-title">{student.displayName}</View>
                  <View className="subtitle">
                    {student.studentNumber || "未绑定学号"} · {student.cohort || "未定届别"}
                  </View>
                </View>
                <View className="pill">{statusLabels[student.profileStatus] || student.profileStatus}</View>
              </View>
              <View className="subtitle">
                {statusLabels[student.verificationStatus] || student.verificationStatus} ·{" "}
                {statusLabels[student.groupStatus] || student.groupStatus}
              </View>
            </Button>
          ))}
          {hasMore && (
            <Button
              className="button secondary"
              loading={loadingMore}
              disabled={loadingMore}
              onClick={() => void load(students.length)}
            >
              加载更多学生
            </Button>
          )}
        </View>
      )}

      {selectedId && !detail && <LoadingBlock rows={3} />}
      {detail && (
        <View className="form-section">
          <View className="section-heading">详细资料</View>
          <View className="field-label">姓名或昵称</View>
          <Input
            className="input"
            value={form.displayName}
            disabled={!canWrite}
            onInput={(event) => setForm({ ...form, displayName: event.detail.value })}
          />
          <View className="field-label admin-field-label">八位学号</View>
          <Input
            className="input"
            type="number"
            maxlength={8}
            value={form.studentNumber}
            disabled={!canWrite}
            onInput={(event) => setForm({ ...form, studentNumber: event.detail.value })}
          />
          <View className="field-label admin-field-label">届别</View>
          <Input
            className="input"
            value={form.cohort}
            disabled={!canWrite}
            maxlength={4}
            onInput={(event) => setForm({ ...form, cohort: event.detail.value })}
          />
          <View className="admin-two-column">
            <View>
              <View className="field-label admin-field-label">账号状态</View>
              <Picker
                mode="selector"
                range={accountStatuses.map((status) => statusLabels[status] ?? status)}
                value={fieldIndex(accountStatuses, form.accountStatus)}
                disabled={!canWrite}
                onChange={(event) =>
                  setForm({ ...form, accountStatus: accountStatuses[Number(event.detail.value)] })
                }
              >
                <View className="readonly-field">{statusLabels[form.accountStatus]}</View>
              </Picker>
            </View>
            <View>
              <View className="field-label admin-field-label">认证状态</View>
              <Picker
                mode="selector"
                range={verificationStatuses.map((status) => statusLabels[status] ?? status)}
                value={fieldIndex(verificationStatuses, form.verificationStatus)}
                disabled={!canWrite}
                onChange={(event) =>
                  setForm({
                    ...form,
                    verificationStatus: verificationStatuses[Number(event.detail.value)]
                  })
                }
              >
                <View className="readonly-field">{statusLabels[form.verificationStatus]}</View>
              </Picker>
            </View>
          </View>
          {(detail.roommateProfile ?? detail.profile) && (
            <>
              <View className="field-label admin-field-label">匹配档案状态</View>
              <Picker
                mode="selector"
                range={profileStatuses.map((status) => statusLabels[status] ?? status)}
                value={fieldIndex(profileStatuses, form.profileStatus)}
                disabled={!canWrite}
                onChange={(event) =>
                  setForm({ ...form, profileStatus: profileStatuses[Number(event.detail.value)] })
                }
              >
                <View className="readonly-field">{statusLabels[form.profileStatus]}</View>
              </Picker>
            </>
          )}
          <View className="section-heading admin-subheading">联系方式</View>
          {contactFields.map((field) => (
            <View className="contact-field" key={field.key}>
              <View className="field-label">{field.label}</View>
              {field.type === "OTHER" && (
                <Input
                  className="input"
                  maxlength={20}
                  value={form.otherLabel}
                  placeholder="方式名称，例如邮箱"
                  disabled={!canWrite}
                  onInput={(event) => setForm({ ...form, otherLabel: event.detail.value })}
                />
              )}
              <Input
                className="input"
                value={form[field.key]}
                placeholder={field.type === "OTHER" ? "账号或联系地址" : undefined}
                disabled={!canWrite}
                onInput={(event) => setForm({ ...form, [field.key]: event.detail.value })}
              />
            </View>
          ))}
          <View className="admin-two-column">
            <View>
              <View className="field-label admin-field-label">首选联系方式</View>
              <Picker
                mode="selector"
                range={contactFields.map((field) => field.label)}
                value={Math.max(
                  0,
                  contactFields.findIndex((field) => field.type === form.preferredType)
                )}
                disabled={!canWrite}
                onChange={(event) =>
                  setForm({
                    ...form,
                    preferredType: contactFields[Number(event.detail.value)]!.type
                  })
                }
              >
                <View className="readonly-field">
                  {contactFields.find((field) => field.type === form.preferredType)?.label ?? "未设置"}
                </View>
              </Picker>
            </View>
            <View className="admin-consent-control">
              <View className="field-label admin-field-label">向当届认证新生公开</View>
              <Switch
                checked={form.visibility === "VERIFIED_FRESHMEN"}
                color="#1F6F5F"
                disabled={!canWrite}
                onChange={(event) =>
                  setForm({
                    ...form,
                    visibility: event.detail.value ? "VERIFIED_FRESHMEN" : "HIDDEN",
                    consentedAt: event.detail.value ? form.consentedAt ?? new Date().toISOString() : null
                  })
                }
              />
            </View>
          </View>
          {(detail.roommateProfile ?? detail.profile) && (
            <>
              <View className="section-heading admin-subheading">完整问卷维护</View>
              <View className="subtitle">
                高级维护入口。保存前会按当前问卷协议校验，历史敏感字段不会显示或恢复。
              </View>
              <Textarea
                className="textarea admin-json-editor"
                maxlength={20000}
                value={form.answersJson}
                disabled={!canWrite}
                onInput={(event) => setForm({ ...form, answersJson: event.detail.value })}
              />
            </>
          )}
          {canWrite && (
            <>
              <View className="field-label admin-field-label">修改原因</View>
              <Input
                className="input"
                value={form.reason}
                placeholder="必填，将写入审计记录"
                onInput={(event) => setForm({ ...form, reason: event.detail.value })}
              />
              <Button className="button" loading={busy} disabled={busy} onClick={() => void save()}>
                保存学生资料
              </Button>
            </>
          )}
        </View>
      )}
    </View>
  );
}

export default function AdminStudentsPage() {
  return (
    <AdminGate title="学生管理" permission="admin:students:read">
      {(access) => <Students access={access} />}
    </AdminGate>
  );
}
