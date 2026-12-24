import React from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BedDouble,
  ClipboardCheck,
  Database,
  Download,
  FileClock,
  Gauge,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
  X
} from "lucide-react";
import {
  ADMIN_PERMISSION_CODES,
  EXPORT_DATASETS,
  MATCHING_FIELD_KEYS,
  type AdminDashboard,
  type AdminAccountProvisionResult,
  type AdminIdentityType,
  type AdminPermissionCode,
  type AdminRole,
  type AllocationProposal,
  type DormArrangementSnapshot,
  type ExportDataset,
  type ExportJob,
  type FeatureFlags,
  type MatchingConfiguration,
  type MatchingFieldKey,
  type QuestionnaireDefinition,
  type StudentAdminRecord
} from "@zhiren-hub/contracts/types";
import { APP_RELEASES, APP_VERSION } from "@zhiren-hub/contracts/releases";
import { brand } from "@zhiren-hub/design-tokens";
import { HashRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, clearSession, getSessionUser, getToken, setSession } from "./services/api";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false }
  }
});

const CURRENT_COHORT = "2026";

const dimensionLabels: Record<string, string> = {
  schedule: "作息",
  lifestyle: "生活习惯",
  environment: "宿舍环境",
  dormArea: "宿舍区",
  interests: "兴趣",
  academics: "学业",
  personality: "性格沟通"
};

const fieldLabels: Record<MatchingFieldKey, string> = {
  province: "省份共同背景",
  weekdayWakeRange: "工作日起床",
  weekendWakeRange: "周末起床",
  weekdaySleepRange: "工作日睡觉",
  weekendSleepRange: "周末睡觉",
  lightsOutRange: "熄灯时间",
  napHabits: "午睡习惯",
  easyToWake: "睡眠较浅",
  examWeekChanges: "考试周变化",
  oftenStayUpLate: "熬夜频率",
  tidiness: "整洁程度",
  cleaningFrequencies: "打扫频率",
  snoring: "打鼾",
  noiseSensitivity: "声音敏感度",
  lightSensitivity: "光线敏感度",
  acTemperature: "空调温度",
  acceptsSpeaker: "外放接受度",
  usesHeadphones: "耳机习惯",
  dormSoundHabit: "宿舍声音习惯",
  acceptableAreas: "可接受宿舍区",
  preferredAreas: "优先宿舍区",
  areaImportance: "宿舍区重要度",
  interests: "兴趣标签",
  sportFrequencies: "运动频率",
  gameFrequencies: "游戏频率",
  socialEnergy: "社交倾向",
  willingSharedMeals: "共同用餐",
  intendedMajor: "意向专业",
  studyTimes: "学习时段",
  studyAtmospheres: "学习氛围",
  mbtiType: "MBTI 自我描述",
  personalityTraits: "性格特征",
  conflictStyles: "沟通方式"
};

const permissionLabels: Record<AdminPermissionCode, string> = {
  "admin:dashboard:read": "查看仪表盘",
  "admin:students:read": "查看学生",
  "admin:students:write": "修改学生",
  "admin:students:sensitive:read": "查看敏感学生数据",
  "admin:questionnaires:read": "查看问卷配置",
  "admin:questionnaires:write": "修改问卷配置",
  "admin:matching:read": "查看推荐配置",
  "admin:matching:write": "修改推荐配置",
  "admin:allocation:read": "查看分寝草案",
  "admin:allocation:write": "修改分寝草案",
  "admin:analytics:read": "查看统计",
  "admin:reports:read": "查看举报",
  "admin:reports:write": "处置举报",
  "admin:roles:read": "查看权限",
  "admin:roles:write": "管理权限",
  "admin:audit:read": "查看审计",
  "admin:exports:create": "创建导出",
  "admin:exports:sensitive": "导出敏感数据"
};

const navItems = [
  { path: "/dashboard", label: "仪表盘", icon: Gauge, permission: "admin:dashboard:read" },
  { path: "/students", label: "学生管理", icon: Users, permission: "admin:students:read" },
  { path: "/analytics", label: "选择统计", icon: BarChart3, permission: "admin:analytics:read" },
  {
    path: "/questionnaires",
    label: "问卷配置",
    icon: ClipboardCheck,
    permission: "admin:questionnaires:read"
  },
  { path: "/matching", label: "推荐配置", icon: SlidersHorizontal, permission: "admin:matching:read" },
  { path: "/allocation", label: "分寝草案", icon: BedDouble, permission: "admin:allocation:read" },
  { path: "/dorm-areas", label: "宿舍资源", icon: Database, permission: "admin:allocation:read" },
  { path: "/reports", label: "举报处置", icon: AlertTriangle, permission: "admin:reports:read" },
  { path: "/roles", label: "账号权限", icon: UserCog, permission: "admin:roles:read" },
  { path: "/exports", label: "数据导出", icon: Download, permission: "admin:exports:create" },
  { path: "/features", label: "功能开关", icon: Settings, permission: "admin:matching:read" },
  { path: "/audit", label: "审计记录", icon: FileClock, permission: "admin:audit:read" },
  { path: "/about", label: "版本信息", icon: Activity, permission: null }
] as const;

function useApiData<T>(path: string, enabled = true) {
  return useQuery({ queryKey: [path], queryFn: () => api.get<T>(path), enabled });
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function incrementPatchVersion(version: string) {
  const match = /^0\.(\d+)\.(\d+)$/u.exec(version);
  return match ? `0.${match[1]}.${Number(match[2]) + 1}` : "0.2.1";
}

function suggestedPatchVersion(items?: Array<{ version: string }>) {
  const latest = [...(items ?? [])]
    .filter((item) => /^0\.\d+\.\d+$/u.test(item.version))
    .sort((left, right) => {
      const leftParts = left.version.split(".").map(Number);
      const rightParts = right.version.split(".").map(Number);
      return rightParts[1]! - leftParts[1]! || rightParts[2]! - leftParts[2]!;
    })[0];
  return latest ? incrementPatchVersion(latest.version) : "0.2.1";
}

function formatDate(value?: string | null) {
  return value ? new Date(value).toLocaleString("zh-CN") : "-";
}

function LoginPage() {
  const navigate = useNavigate();
  const [credentials, setCredentials] = React.useState({
    username: "",
    password: "",
    totpCode: ""
  });
  const demoAccounts = useQuery({
    queryKey: ["admin-demo-accounts"],
    queryFn: api.demoAccounts,
    enabled: import.meta.env.DEV,
    retry: false
  });
  const [demoUsername, setDemoUsername] = React.useState("");
  React.useEffect(() => {
    if (!demoUsername && demoAccounts.data?.length) {
      setDemoUsername(demoAccounts.data.find((account) => account.isRoot)?.username ?? demoAccounts.data[0]!.username);
    }
  }, [demoAccounts.data, demoUsername]);
  const [error, setError] = React.useState("");
  const login = useMutation({
    mutationFn: () => api.login(credentials),
    onSuccess: (result) => {
      setSession(result.token, result.user);
      navigate("/dashboard");
    },
    onError: (caught) => setError(caught instanceof Error ? caught.message : "登录失败")
  });
  const demoLogin = useMutation({
    mutationFn: () => api.devLogin(demoUsername),
    onSuccess: (result) => {
      setSession(result.token, result.user);
      navigate("/dashboard");
    },
    onError: (caught) => setError(caught instanceof Error ? caught.message : "Demo 登录失败")
  });

  return (
    <main className="login">
      <form
        className="login-panel"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          login.mutate();
        }}
      >
        <BrandLockup />
        <div className="login-copy">
          <h1>管理控制台</h1>
          <p>ZhirenHub 宿舍匹配运营与分寝管理</p>
        </div>
        <label className="control">
          <span>管理员账号、校园邮箱或微信号</span>
          <input
            autoComplete="username"
            placeholder="输入用户名或已绑定身份"
            value={credentials.username}
            onChange={(event) => setCredentials((current) => ({ ...current, username: event.target.value }))}
          />
        </label>
        <label className="control">
          <span>密码</span>
          <input
            type="password"
            autoComplete="current-password"
            value={credentials.password}
            onChange={(event) => setCredentials((current) => ({ ...current, password: event.target.value }))}
          />
        </label>
        <label className="control">
          <span>六位动态验证码</span>
          <input
            inputMode="numeric"
            maxLength={6}
            autoComplete="one-time-code"
            value={credentials.totpCode}
            onChange={(event) =>
              setCredentials((current) => ({
                ...current,
                totpCode: event.target.value.replace(/\D/g, "").slice(0, 6)
              }))
            }
          />
        </label>
        {error && <Notice kind="error">{error}</Notice>}
        <button
          className="primary-action"
          type="submit"
          disabled={
            login.isPending ||
            credentials.username.length < 3 ||
            credentials.password.length < 12 ||
            credentials.totpCode.length !== 6
          }
        >
          <KeyRound />
          {login.isPending ? "正在验证" : "安全登录"}
        </button>
        {import.meta.env.DEV && demoAccounts.data?.length ? (
          <div className="demo-login">
            <label className="control">
              <span>开发演示权限</span>
              <select value={demoUsername} onChange={(event) => setDemoUsername(event.target.value)}>
                {demoAccounts.data.map((account) => (
                  <option key={account.username} value={account.username}>
                    {account.displayName} · {account.roles.join("、")}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => demoLogin.mutate()}
              disabled={demoLogin.isPending || !demoUsername}
            >
              开发环境 Demo 登录
            </button>
          </div>
        ) : null}
      </form>
    </main>
  );
}

function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-lockup${compact ? " compact" : ""}`}>
      <div className="hub-mark" />
      <div>
        <strong>{brand.englishName}</strong>
        <span>{compact ? "Admin" : brand.tagline}</span>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const [authenticated, setAuthenticated] = React.useState(Boolean(getToken()));
  React.useEffect(() => {
    const expire = () => setAuthenticated(false);
    window.addEventListener("zhirenhub:session-expired", expire);
    return () => window.removeEventListener("zhirenhub:session-expired", expire);
  }, []);
  return authenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const session = getSessionUser();
  const [reauthOpen, setReauthOpen] = React.useState(false);
  const [reauthCredentials, setReauthCredentials] = React.useState({
    password: "",
    totpCode: ""
  });
  const [reauthError, setReauthError] = React.useState("");
  const logout = useMutation({
    mutationFn: api.logout,
    onSettled: () => {
      clearSession();
      queryClient.clear();
      navigate("/login");
    }
  });
  const reauth = useMutation({
    mutationFn: () => api.reauth(reauthCredentials),
    onSuccess: (result) => {
      if (session) {
        setSession(getToken(), {
          ...session,
          reauthenticatedUntil: result.reauthenticatedUntil
        });
      }
      setReauthCredentials({ password: "", totpCode: "" });
      setReauthError("");
      setReauthOpen(false);
    },
    onError: (caught) => setReauthError(caught instanceof Error ? caught.message : "重新验证失败")
  });
  React.useEffect(() => {
    const openReauthentication = () => setReauthOpen(true);
    window.addEventListener("zhirenhub:reauth-required", openReauthentication);
    return () => window.removeEventListener("zhirenhub:reauth-required", openReauthentication);
  }, []);

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <BrandLockup compact />
        <nav>
          {navItems
            .filter(
              (item) =>
                !item.permission || session?.permissions.includes(item.permission as AdminPermissionCode)
            )
            .map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  className={location.pathname === item.path ? "active" : ""}
                  to={item.path}
                  key={item.path}
                >
                  <Icon />
                  <span>{item.label}</span>
                </Link>
              );
            })}
        </nav>
      </aside>
      <main className="content">
        <header className="topbar">
          <div className="identity">
            <strong>{session?.displayName ?? "管理员"}</strong>
            <span>
              {session?.username ?? "安全会话"} · {CURRENT_COHORT} 届
            </span>
          </div>
          <div className="topbar-actions">
            {session?.username !== "development" && (
              <button
                className="icon-button"
                title="重新验证敏感操作"
                aria-label="重新验证敏感操作"
                onClick={() => setReauthOpen(true)}
              >
                <KeyRound />
              </button>
            )}
            <button
              className="icon-button"
              title="退出登录"
              aria-label="退出登录"
              onClick={() => logout.mutate()}
            >
              <LogOut />
            </button>
          </div>
        </header>
        {reauthOpen && (
          <div className="dialog-backdrop" role="presentation">
            <form
              className="dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reauth-title"
              onSubmit={(event) => {
                event.preventDefault();
                setReauthError("");
                reauth.mutate();
              }}
            >
              <div className="dialog-heading">
                <div>
                  <h2 id="reauth-title">验证敏感操作</h2>
                  <p>验证通过后 5 分钟内可修改身份、权限、发布配置或导出敏感数据。</p>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  title="关闭"
                  aria-label="关闭重新验证"
                  onClick={() => setReauthOpen(false)}
                >
                  <X />
                </button>
              </div>
              <label className="control">
                <span>管理员密码</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={reauthCredentials.password}
                  onChange={(event) =>
                    setReauthCredentials((current) => ({
                      ...current,
                      password: event.target.value
                    }))
                  }
                />
              </label>
              <label className="control">
                <span>六位动态验证码</span>
                <input
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={reauthCredentials.totpCode}
                  onChange={(event) =>
                    setReauthCredentials((current) => ({
                      ...current,
                      totpCode: event.target.value.replace(/\D/g, "").slice(0, 6)
                    }))
                  }
                />
              </label>
              {reauthError && <Notice kind="error">{reauthError}</Notice>}
              <div className="dialog-actions">
                <button type="button" onClick={() => setReauthOpen(false)}>
                  取消
                </button>
                <button
                  className="primary-action"
                  type="submit"
                  disabled={
                    reauth.isPending ||
                    reauthCredentials.password.length < 12 ||
                    reauthCredentials.totpCode.length !== 6
                  }
                >
                  <ShieldCheck />
                  {reauth.isPending ? "正在验证" : "确认验证"}
                </button>
              </div>
            </form>
          </div>
        )}
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/students" element={<StudentsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/questionnaires" element={<QuestionnairesPage />} />
          <Route path="/matching" element={<MatchingPage />} />
          <Route path="/allocation" element={<AllocationPage />} />
          <Route path="/dorm-areas" element={<DormAreasPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/roles" element={<RolesPage />} />
          <Route path="/exports" element={<ExportsPage />} />
          <Route path="/features" element={<FeatureFlagsPage />} />
          <Route path="/audit" element={<AuditPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function DashboardPage() {
  const dashboard = useApiData<AdminDashboard>("/admin/dashboard");
  const analytics = useApiData<Analytics>("/admin/analytics");
  const metrics: Array<[string, number | undefined, string]> = [
    ["当届已认证", dashboard.data?.verifiedFreshmen, "有效新生身份"],
    ["已发布档案", dashboard.data?.publishedProfiles, "进入推荐大厅"],
    ["草稿档案", dashboard.data?.draftProfiles, "尚未发布"],
    ["待处理邀请", dashboard.data?.pendingInvitations, "学生组队沟通"],
    ["组建中小组", dashboard.data?.formingGroups, "尚未锁定"],
    ["锁定四/五人组", dashboard.data?.lockedGroups, "不可重复分组"],
    ["未分组学生", dashboard.data?.ungroupedStudents, "需要继续处理"],
    ["待处理举报", dashboard.data?.pendingReports, "需运营审核"]
  ];
  return (
    <Page>
      <PageTitle title="仪表盘" subtitle={`${CURRENT_COHORT} 届宿舍匹配运行状态`} />
      <QueryState query={dashboard} />
      <div className="metric-grid">
        {metrics.map(([label, value, note]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{value ?? "--"}</strong>
            <small>{note}</small>
          </article>
        ))}
      </div>
      <SectionTitle title="认证与发布转化" />
      <div className="progress-list">
        {analytics.data &&
          Object.entries(analytics.data.funnel).map(([key, value]) => (
            <div className="progress-row" key={key}>
              <span>{funnelLabels[key] ?? key}</span>
              <div>
                <i
                  style={{
                    width: `${Math.min(100, (Number(value) / Math.max(1, analytics.data!.funnel.eligible ?? 0)) * 100)}%`
                  }}
                />
              </div>
              <strong>{value}</strong>
            </div>
          ))}
      </div>
    </Page>
  );
}

type Analytics = {
  cohort: string;
  funnel: Record<string, number>;
  dormDemand: Array<{
    id: string;
    code: string;
    name: string;
    capacity: number;
    preferredCount: number;
    acceptableCount: number;
    capacityGap: number;
  }>;
  optionDistributions: Record<string, Record<string, number>>;
};

const funnelLabels: Record<string, string> = {
  eligible: "名单资格",
  verified: "完成认证",
  draft: "保存草稿",
  published: "发布档案",
  pendingInvitations: "待处理邀请",
  formingGroups: "组建中小组",
  lockedGroups: "锁定四/五人组"
};

function StudentsPage() {
  const [filters, setFilters] = React.useState({
    q: "",
    cohort: CURRENT_COHORT,
    verificationStatus: "",
    profileStatus: "",
    groupStatus: ""
  });
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => Boolean(value))
  ).toString();
  const students = useApiData<StudentAdminRecord[]>(`/admin/students?${params}`);

  return (
    <Page>
      <PageTitle title="学生管理" subtitle="按学号、认证、档案和分组状态管理当届学生" />
      <div className="filter-bar">
        <label className="search-control">
          <Search />
          <input
            placeholder="学号或姓名"
            value={filters.q}
            onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))}
          />
        </label>
        <FilterSelect
          label="认证状态"
          value={filters.verificationStatus}
          options={["VERIFIED", "UNVERIFIED", "PENDING", "EXPIRED"]}
          onChange={(verificationStatus) => setFilters((current) => ({ ...current, verificationStatus }))}
        />
        <FilterSelect
          label="档案状态"
          value={filters.profileStatus}
          options={["DRAFT", "PUBLISHED", "PAUSED", "DELETED"]}
          onChange={(profileStatus) => setFilters((current) => ({ ...current, profileStatus }))}
        />
        <FilterSelect
          label="分组状态"
          value={filters.groupStatus}
          options={["LOCKED", "UNGROUPED"]}
          onChange={(groupStatus) => setFilters((current) => ({ ...current, groupStatus }))}
        />
      </div>
      <QueryState query={students} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>学号</th>
              <th>学生</th>
              <th>届别</th>
              <th>认证</th>
              <th>档案</th>
              <th>分组</th>
              <th>宿舍区偏好</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {(students.data ?? []).map((student) => (
              <tr key={student.userId}>
                <td className="mono">{student.studentNumber ?? "-"}</td>
                <td>{student.displayName}</td>
                <td>{student.cohort ?? "-"}</td>
                <td>
                  <Status value={student.verificationStatus} />
                </td>
                <td>
                  <Status value={student.profileStatus ?? "NONE"} />
                </td>
                <td>
                  <Status value={student.groupStatus ?? "UNGROUPED"} />
                </td>
                <td>{student.preferredAreas?.join("、") || "-"}</td>
                <td>
                  <button onClick={() => setSelectedId(student.userId)}>查看与编辑</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {students.data?.length === 0 && <Empty text="没有符合条件的学生" />}
      {selectedId && <StudentDrawer userId={selectedId} onClose={() => setSelectedId(null)} />}
    </Page>
  );
}

type StudentDetail = {
  user: { id: string; displayName: string; status: string };
  identity: { studentNumber?: string; cohort?: string } | null;
  studentProfile: {
    verificationStatus?: string;
    contactSettings?: unknown;
  } | null;
  roommateProfile: {
    status?: string;
    answers?: Record<string, unknown>;
  } | null;
};

function StudentDrawer({ userId, onClose }: { userId: string; onClose: () => void }) {
  const client = useQueryClient();
  const detail = useApiData<StudentDetail>(`/admin/students/${userId}`);
  const [form, setForm] = React.useState({
    displayName: "",
    studentNumber: "",
    cohort: CURRENT_COHORT,
    accountStatus: "ACTIVE",
    verificationStatus: "UNVERIFIED",
    profileStatus: "DRAFT",
    answersJson: "{}",
    contactsJson: "{}",
    reason: ""
  });
  const [message, setMessage] = React.useState("");
  React.useEffect(() => {
    if (!detail.data) return;
    const answers = clone(detail.data.roommateProfile?.answers ?? {});
    for (const key of ["accessibilityNeeds", "allergyNotes", "medicalInformation", "healthCondition"])
      delete answers[key];
    setForm({
      displayName: detail.data.user.displayName,
      studentNumber: detail.data.identity?.studentNumber ?? "",
      cohort: detail.data.identity?.cohort ?? CURRENT_COHORT,
      accountStatus: detail.data.user.status,
      verificationStatus: detail.data.studentProfile?.verificationStatus ?? "UNVERIFIED",
      profileStatus: detail.data.roommateProfile?.status ?? "DRAFT",
      answersJson: JSON.stringify(answers, null, 2),
      contactsJson: JSON.stringify(detail.data.studentProfile?.contactSettings ?? {}, null, 2),
      reason: ""
    });
  }, [detail.data]);
  const save = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = {
        displayName: form.displayName,
        accountStatus: form.accountStatus,
        reason: form.reason
      };
      if (form.studentNumber.trim()) payload.studentNumber = form.studentNumber.trim();
      if (detail.data?.studentProfile || form.studentNumber.trim()) {
        payload.cohort = form.cohort || null;
        payload.verificationStatus = form.verificationStatus;
        payload.contactSettings = JSON.parse(form.contactsJson);
      }
      if (detail.data?.roommateProfile) {
        payload.profileStatus = form.profileStatus;
        payload.answers = JSON.parse(form.answersJson);
      }
      return api.patch(`/admin/students/${userId}`, payload);
    },
    onSuccess: async () => {
      setMessage("学生资料已更新并通知本人");
      await client.invalidateQueries({ queryKey: ["/admin/students"] });
      await client.invalidateQueries({ queryKey: [`/admin/students/${userId}`] });
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "保存失败")
  });

  return (
    <div className="drawer-backdrop" role="presentation">
      <aside className="drawer" aria-label="学生详情">
        <header>
          <div>
            <h3>学生详情</h3>
            <span className="mono">{userId}</span>
          </div>
          <button className="icon-button" title="关闭" onClick={onClose}>
            <X />
          </button>
        </header>
        <QueryState query={detail} />
        {detail.data && (
          <div className="drawer-body">
            <div className="form-grid">
              <TextControl
                label="姓名"
                value={form.displayName}
                onChange={(displayName) => setForm((current) => ({ ...current, displayName }))}
              />
              <TextControl
                label="八位学号"
                value={form.studentNumber}
                onChange={(studentNumber) => setForm((current) => ({ ...current, studentNumber }))}
              />
              <TextControl
                label="届别"
                value={form.cohort}
                onChange={(cohort) => setForm((current) => ({ ...current, cohort }))}
              />
              <SelectControl
                label="账号状态"
                value={form.accountStatus}
                options={["ACTIVE", "DISABLED", "DELETED"]}
                onChange={(accountStatus) => setForm((current) => ({ ...current, accountStatus }))}
              />
              <SelectControl
                label="认证状态"
                value={form.verificationStatus}
                options={["UNVERIFIED", "PENDING", "VERIFIED", "EXPIRED", "DEMO_VERIFIED"]}
                onChange={(verificationStatus) => setForm((current) => ({ ...current, verificationStatus }))}
              />
              <SelectControl
                label="档案状态"
                value={form.profileStatus}
                options={["DRAFT", "PUBLISHED", "PAUSED", "DELETED"]}
                onChange={(profileStatus) => setForm((current) => ({ ...current, profileStatus }))}
              />
            </div>
            <label className="control">
              <span>问卷答案</span>
              <textarea
                rows={12}
                value={form.answersJson}
                onChange={(event) => setForm((current) => ({ ...current, answersJson: event.target.value }))}
              />
            </label>
            <label className="control">
              <span>联系方式与公开设置</span>
              <textarea
                rows={8}
                value={form.contactsJson}
                onChange={(event) => setForm((current) => ({ ...current, contactsJson: event.target.value }))}
              />
            </label>
            <TextControl
              label="修改原因"
              value={form.reason}
              placeholder="必填，将写入审计并通知学生"
              onChange={(reason) => setForm((current) => ({ ...current, reason }))}
            />
            {message && <Notice kind={save.isError ? "error" : "success"}>{message}</Notice>}
            <button
              className="primary-action"
              disabled={save.isPending || form.reason.trim().length < 4}
              onClick={() => save.mutate()}
            >
              <Save />
              {save.isPending ? "保存中" : "保存修改"}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

function AnalyticsPage() {
  const analytics = useApiData<Analytics>("/admin/analytics");
  return (
    <Page>
      <PageTitle title="选择统计" subtitle="汇总宿舍需求、问卷选择与容量缺口" />
      <QueryState query={analytics} />
      {analytics.data && (
        <>
          <div className="metric-grid compact-metrics">
            {Object.entries(analytics.data.funnel).map(([key, value]) => (
              <article className="metric-card" key={key}>
                <span>{funnelLabels[key] ?? key}</span>
                <strong>{value}</strong>
              </article>
            ))}
          </div>
          <SectionTitle title="宿舍区需求与容量" />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>宿舍区</th>
                  <th>首选人数</th>
                  <th>可接受人数</th>
                  <th>容量</th>
                  <th>容量余缺</th>
                </tr>
              </thead>
              <tbody>
                {analytics.data.dormDemand.map((area) => (
                  <tr key={area.id}>
                    <td>{area.name}</td>
                    <td>{area.preferredCount}</td>
                    <td>{area.acceptableCount}</td>
                    <td>{area.capacity}</td>
                    <td className={area.capacityGap < 0 ? "danger-text" : "success-text"}>
                      {area.capacityGap}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SectionTitle title="问卷选项分布" />
          <div className="distribution-grid">
            {Object.entries(analytics.data.optionDistributions).map(([field, values]) => (
              <section className="distribution" key={field}>
                <h3>{fieldLabels[field as MatchingFieldKey] ?? field}</h3>
                {Object.entries(values)
                  .sort(([, left], [, right]) => right - left)
                  .slice(0, 12)
                  .map(([option, count]) => (
                    <div key={option}>
                      <span>{option}</span>
                      <strong>{count}</strong>
                    </div>
                  ))}
              </section>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}

type QuestionnaireVersion = {
  id: string;
  version: string;
  cohort: string;
  status: string;
  definition: QuestionnaireDefinition;
  publishedAt?: string;
  updatedAt?: string;
};

function QuestionnairesPage() {
  const client = useQueryClient();
  const versions = useApiData<QuestionnaireVersion[]>("/admin/questionnaires");
  const [selectedId, setSelectedId] = React.useState("");
  const [draft, setDraft] = React.useState<QuestionnaireDefinition | null>(null);
  const [nextVersion, setNextVersion] = React.useState("0.2.1");
  const initializedNextVersion = React.useRef(false);
  const [newOptions, setNewOptions] = React.useState<Record<string, { id: string; label: string }>>({});
  const [message, setMessage] = React.useState("");
  const selected = versions.data?.find((item) => item.id === selectedId) ?? versions.data?.[0];
  React.useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
    if (selected) setDraft(clone(selected.definition));
  }, [selected?.id]);
  React.useEffect(() => {
    if (!initializedNextVersion.current && versions.data) {
      setNextVersion(suggestedPatchVersion(versions.data));
      initializedNextVersion.current = true;
    }
  }, [versions.data]);
  const refresh = () => client.invalidateQueries({ queryKey: ["/admin/questionnaires"] });
  const save = useMutation({
    mutationFn: () => api.put(`/admin/questionnaires/${selected!.id}`, draft),
    onSuccess: async () => {
      setMessage("问卷草稿已保存");
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "保存失败")
  });
  const create = useMutation({
    mutationFn: () =>
      api.post("/admin/questionnaires", {
        ...draft,
        version: nextVersion,
        status: "DRAFT",
        cohort: CURRENT_COHORT
      }),
    onSuccess: async () => {
      setMessage(`已创建 ${nextVersion} 草稿`);
      setNextVersion((current) => incrementPatchVersion(current));
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "创建失败")
  });
  const publish = useMutation({
    mutationFn: () => api.post(`/admin/questionnaires/${selected!.id}/publish`),
    onSuccess: async () => {
      setMessage("问卷版本已发布");
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "发布失败")
  });
  const updateGroup = (
    groupIndex: number,
    updater: (group: QuestionnaireDefinition["groups"][number]) => void
  ) => {
    if (!draft) return;
    const next = clone(draft);
    updater(next.groups[groupIndex]!);
    setDraft(next);
  };

  return (
    <Page>
      <PageTitle title="问卷配置" subtitle="稳定选项 ID 只允许新增、改名、排序、启用或退役" />
      <QueryState query={versions} />
      <div className="version-toolbar">
        <label>
          <span>当前版本</span>
          <select value={selected?.id ?? ""} onChange={(event) => setSelectedId(event.target.value)}>
            {(versions.data ?? []).map((version) => (
              <option key={version.id} value={version.id}>
                {version.version} · {statusLabel(version.status)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>新草稿版本</span>
          <input value={nextVersion} onChange={(event) => setNextVersion(event.target.value)} />
        </label>
        <button onClick={() => create.mutate()} disabled={!draft || create.isPending}>
          <Plus />
          复制为新草稿
        </button>
        <button
          className="primary-action"
          onClick={() => save.mutate()}
          disabled={selected?.status !== "DRAFT" || save.isPending}
        >
          <Save />
          保存草稿
        </button>
        <button
          onClick={() => publish.mutate()}
          disabled={!selected || selected.status === "PUBLISHED" || publish.isPending}
        >
          发布
        </button>
      </div>
      {message && (
        <Notice kind={save.isError || create.isError || publish.isError ? "error" : "success"}>
          {message}
        </Notice>
      )}
      {draft?.groups
        .sort((left, right) => left.order - right.order)
        .map((group, groupIndex) => (
          <section className="config-section" key={group.key}>
            <header>
              <div>
                <span className="mono">{group.key}</span>
                <input
                  aria-label="题组名称"
                  value={group.label}
                  disabled={selected?.status !== "DRAFT"}
                  onChange={(event) =>
                    updateGroup(groupIndex, (target) => {
                      target.label = event.target.value;
                    })
                  }
                />
              </div>
              <label className="check-control">
                <input
                  type="checkbox"
                  checked={group.allowCustom}
                  disabled={selected?.status !== "DRAFT"}
                  onChange={(event) =>
                    updateGroup(groupIndex, (target) => {
                      target.allowCustom = event.target.checked;
                    })
                  }
                />
                允许自定义标签
              </label>
            </header>
            <div className="option-list">
              {group.options.map((option, optionIndex) => (
                <div className="option-row" key={option.id}>
                  <span className="mono">{option.id}</span>
                  <input
                    value={option.label}
                    disabled={selected?.status !== "DRAFT"}
                    onChange={(event) =>
                      updateGroup(groupIndex, (target) => {
                        target.options[optionIndex]!.label = event.target.value;
                      })
                    }
                  />
                  <label className="check-control">
                    <input
                      type="checkbox"
                      checked={option.enabled}
                      disabled={selected?.status !== "DRAFT"}
                      onChange={(event) =>
                        updateGroup(groupIndex, (target) => {
                          target.options[optionIndex]!.enabled = event.target.checked;
                          target.options[optionIndex]!.retiredAt = event.target.checked
                            ? null
                            : new Date().toISOString();
                        })
                      }
                    />
                    启用
                  </label>
                  <div className="icon-actions">
                    <button
                      className="icon-button"
                      title="上移"
                      disabled={selected?.status !== "DRAFT" || optionIndex === 0}
                      onClick={() =>
                        updateGroup(groupIndex, (target) => {
                          [target.options[optionIndex - 1], target.options[optionIndex]] = [
                            target.options[optionIndex]!,
                            target.options[optionIndex - 1]!
                          ];
                        })
                      }
                    >
                      <ArrowUp />
                    </button>
                    <button
                      className="icon-button"
                      title="下移"
                      disabled={selected?.status !== "DRAFT" || optionIndex === group.options.length - 1}
                      onClick={() =>
                        updateGroup(groupIndex, (target) => {
                          [target.options[optionIndex + 1], target.options[optionIndex]] = [
                            target.options[optionIndex]!,
                            target.options[optionIndex + 1]!
                          ];
                        })
                      }
                    >
                      <ArrowDown />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {selected?.status === "DRAFT" && (
              <div className="inline-create">
                <input
                  placeholder="稳定 ID，例如 interest_robotics"
                  value={newOptions[group.key]?.id ?? ""}
                  onChange={(event) =>
                    setNewOptions((current) => ({
                      ...current,
                      [group.key]: {
                        id: event.target.value.toLowerCase().replace(/[^a-z0-9_:-]/g, ""),
                        label: current[group.key]?.label ?? ""
                      }
                    }))
                  }
                />
                <input
                  placeholder="显示名称"
                  value={newOptions[group.key]?.label ?? ""}
                  onChange={(event) =>
                    setNewOptions((current) => ({
                      ...current,
                      [group.key]: {
                        id: current[group.key]?.id ?? "",
                        label: event.target.value
                      }
                    }))
                  }
                />
                <button
                  disabled={
                    !newOptions[group.key]?.id ||
                    !newOptions[group.key]?.label ||
                    group.options.some((option) => option.id === newOptions[group.key]?.id)
                  }
                  onClick={() => {
                    const option = newOptions[group.key]!;
                    updateGroup(groupIndex, (target) => {
                      target.options.push({ ...option, enabled: true });
                    });
                    setNewOptions((current) => ({ ...current, [group.key]: { id: "", label: "" } }));
                  }}
                >
                  <Plus />
                  新增选项
                </button>
              </div>
            )}
          </section>
        ))}
    </Page>
  );
}

type MatchingVersion = {
  id: string;
  version: string;
  cohort: string;
  status: string;
  configuration: MatchingConfiguration;
  publishedAt?: string;
};

function MatchingPage() {
  const client = useQueryClient();
  const versions = useApiData<MatchingVersion[]>("/admin/matching-configs");
  const [selectedId, setSelectedId] = React.useState("");
  const [draft, setDraft] = React.useState<MatchingConfiguration | null>(null);
  const [nextVersion, setNextVersion] = React.useState("0.2.1");
  const initializedNextVersion = React.useRef(false);
  const [newField, setNewField] = React.useState<MatchingFieldKey>("napHabits");
  const [message, setMessage] = React.useState("");
  const [preview, setPreview] = React.useState<Record<string, number | null> | null>(null);
  const selected = versions.data?.find((item) => item.id === selectedId) ?? versions.data?.[0];
  React.useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
    if (selected) setDraft(clone(selected.configuration));
  }, [selected?.id]);
  React.useEffect(() => {
    if (!initializedNextVersion.current && versions.data) {
      setNextVersion(suggestedPatchVersion(versions.data));
      initializedNextVersion.current = true;
    }
  }, [versions.data]);
  const refresh = () => client.invalidateQueries({ queryKey: ["/admin/matching-configs"] });
  const action = useMutation({
    mutationFn: async (kind: "save" | "create" | "publish" | "rollback" | "preview") => {
      if (!draft || !selected) return null;
      if (kind === "save") return api.put(`/admin/matching-configs/${selected.id}`, draft);
      if (kind === "create")
        return api.post("/admin/matching-configs", {
          ...draft,
          version: nextVersion,
          cohort: CURRENT_COHORT,
          status: "DRAFT"
        });
      if (kind === "preview")
        return api.post<Record<string, number | null>>("/admin/matching-configs/preview", draft);
      return api.post(`/admin/matching-configs/${selected.id}/${kind}`);
    },
    onSuccess: async (result, kind) => {
      if (kind === "preview") {
        setPreview(result as Record<string, number | null>);
        setMessage("历史数据预演完成");
      } else {
        setMessage(kind === "save" ? "草稿已保存" : kind === "create" ? "新草稿已创建" : "配置状态已更新");
        if (kind === "create") setNextVersion((current) => incrementPatchVersion(current));
        await refresh();
      }
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "操作失败")
  });
  const update = (updater: (configuration: MatchingConfiguration) => void) => {
    if (!draft) return;
    const next = clone(draft);
    updater(next);
    setDraft(next);
  };

  return (
    <Page>
      <PageTitle title="推荐配置" subtitle="版本化管理权重、字段容差、硬约束与四人分组目标" />
      <QueryState query={versions} />
      <div className="version-toolbar">
        <label>
          <span>当前版本</span>
          <select value={selected?.id ?? ""} onChange={(event) => setSelectedId(event.target.value)}>
            {(versions.data ?? []).map((version) => (
              <option key={version.id} value={version.id}>
                {version.version} · {statusLabel(version.status)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>新草稿版本</span>
          <input value={nextVersion} onChange={(event) => setNextVersion(event.target.value)} />
        </label>
        <button onClick={() => action.mutate("create")} disabled={!draft}>
          <Plus />
          复制为草稿
        </button>
        <button onClick={() => action.mutate("preview")} disabled={!draft}>
          历史数据预演
        </button>
        <button
          className="primary-action"
          onClick={() => action.mutate("save")}
          disabled={selected?.status !== "DRAFT"}
        >
          <Save />
          保存草稿
        </button>
        <button
          onClick={() => action.mutate("publish")}
          disabled={!selected || selected.status === "PUBLISHED"}
        >
          发布
        </button>
        <button
          onClick={() => action.mutate("rollback")}
          disabled={!selected || selected.status !== "ARCHIVED"}
        >
          回滚至此版本
        </button>
      </div>
      {message && <Notice kind={action.isError ? "error" : "success"}>{message}</Notice>}
      {preview && (
        <div className="preview-strip">
          {Object.entries(preview).map(([key, value]) => (
            <span key={key}>
              <small>{key}</small>
              <strong>{value ?? "-"}</strong>
            </span>
          ))}
        </div>
      )}
      {draft && (
        <>
          <SectionTitle title="维度权重" />
          <div className="settings-grid">
            {Object.entries(draft.dimensionWeights).map(([key, value]) => (
              <NumberControl
                key={key}
                label={dimensionLabels[key] ?? key}
                value={value}
                min={0}
                onChange={(nextValue) =>
                  update((configuration) => {
                    configuration.dimensionWeights[key as keyof typeof configuration.dimensionWeights] =
                      nextValue;
                  })
                }
              />
            ))}
          </div>
          <SectionTitle title="字段权重与容差" />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>字段</th>
                  <th>启用</th>
                  <th>字段权重</th>
                  <th>时间容差（分钟）</th>
                  <th>最大差值</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(draft.fieldRules).map(([field, rule]) => (
                  <tr key={field}>
                    <td>{fieldLabels[field as MatchingFieldKey] ?? field}</td>
                    <td>
                      <input
                        type="checkbox"
                        checked={rule?.enabled ?? false}
                        onChange={(event) =>
                          update((configuration) => {
                            configuration.fieldRules[field as MatchingFieldKey]!.enabled =
                              event.target.checked;
                          })
                        }
                      />
                    </td>
                    <td>
                      <CompactNumber
                        value={rule?.weight ?? 1}
                        min={0}
                        max={20}
                        onChange={(value) =>
                          update((configuration) => {
                            configuration.fieldRules[field as MatchingFieldKey]!.weight = value;
                          })
                        }
                      />
                    </td>
                    <td>
                      <CompactNumber
                        value={rule?.toleranceMinutes ?? 15}
                        min={15}
                        max={720}
                        onChange={(value) =>
                          update((configuration) => {
                            configuration.fieldRules[field as MatchingFieldKey]!.toleranceMinutes = value;
                          })
                        }
                      />
                    </td>
                    <td>
                      <CompactNumber
                        value={rule?.maxDifference ?? 1}
                        min={1}
                        max={100}
                        onChange={(value) =>
                          update((configuration) => {
                            configuration.fieldRules[field as MatchingFieldKey]!.maxDifference = value;
                          })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="inline-create">
            <select
              value={newField}
              onChange={(event) => setNewField(event.target.value as MatchingFieldKey)}
            >
              {MATCHING_FIELD_KEYS.filter((field) => !draft.fieldRules[field]).map((field) => (
                <option key={field} value={field}>
                  {fieldLabels[field]}
                </option>
              ))}
            </select>
            <button
              disabled={Boolean(draft.fieldRules[newField])}
              onClick={() =>
                update((configuration) => {
                  configuration.fieldRules[newField] = { enabled: true, weight: 1 };
                })
              }
            >
              <Plus />
              添加字段规则
            </button>
          </div>
          <SectionTitle title="硬约束" />
          <div className="toggle-grid">
            {Object.entries(draft.hardConstraints).map(([key, value]) => (
              <label className="toggle-row" key={key}>
                <span>{hardConstraintLabels[key] ?? key}</span>
                <input
                  type="checkbox"
                  checked={value}
                  onChange={(event) =>
                    update((configuration) => {
                      configuration.hardConstraints[key as keyof typeof configuration.hardConstraints] =
                        event.target.checked;
                    })
                  }
                />
              </label>
            ))}
          </div>
          <SectionTitle title="推荐与四人分组" />
          <div className="settings-grid">
            <NumberControl
              label="最低推荐分"
              value={draft.recommendation.minimumScore}
              min={0}
              max={100}
              onChange={(value) =>
                update((configuration) => {
                  configuration.recommendation.minimumScore = value;
                })
              }
            />
            <NumberControl
              label="推荐人数"
              value={draft.recommendation.limit}
              min={1}
              max={100}
              onChange={(value) =>
                update((configuration) => {
                  configuration.recommendation.limit = value;
                })
              }
            />
            <NumberControl
              label="最低答案覆盖度"
              value={draft.recommendation.minimumCoverage}
              min={0}
              max={1}
              step={0.05}
              onChange={(value) =>
                update((configuration) => {
                  configuration.recommendation.minimumCoverage = value;
                })
              }
            />
            <NumberControl
              label="最低两人分"
              value={draft.grouping.minimumPairScore}
              min={0}
              max={100}
              onChange={(value) =>
                update((configuration) => {
                  configuration.grouping.minimumPairScore = value;
                })
              }
            />
            <NumberControl
              label="平均分目标权重"
              value={draft.grouping.averageScoreWeight}
              min={0}
              max={1}
              step={0.05}
              onChange={(value) =>
                update((configuration) => {
                  configuration.grouping.averageScoreWeight = value;
                  configuration.grouping.lowestPairWeight = Number((1 - value).toFixed(2));
                })
              }
            />
            <NumberControl
              label="候选池大小"
              value={draft.grouping.candidatePoolSize}
              min={4}
              max={30}
              onChange={(value) =>
                update((configuration) => {
                  configuration.grouping.candidatePoolSize = value;
                })
              }
            />
          </div>
        </>
      )}
    </Page>
  );
}

const hardConstraintLabels: Record<string, string> = {
  requirePublished: "只推荐已发布档案",
  excludeLocked: "排除已锁定分组学生",
  respectBlocks: "双向尊重不再匹配关系",
  requireDormAreaIntersection: "宿舍区必须有交集"
};

function AllocationPage() {
  const client = useQueryClient();
  const proposals = useApiData<AllocationProposal[]>("/admin/allocation-proposals");
  const [selectedId, setSelectedId] = React.useState("");
  const [message, setMessage] = React.useState("");
  const selected = proposals.data?.find((proposal) => proposal.id === selectedId) ?? proposals.data?.[0];
  React.useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected?.id]);
  const refresh = () => client.invalidateQueries({ queryKey: ["/admin/allocation-proposals"] });
  const create = useMutation({
    mutationFn: () =>
      api.post("/admin/allocation-proposals", {
        cohort: CURRENT_COHORT,
        lockedGroups: [],
        pinnedPairs: [],
        forbiddenPairs: []
      }),
    onSuccess: async () => {
      setMessage("新的四或五人分组草案已生成");
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "生成失败")
  });
  const updateGroup = useMutation({
    mutationFn: ({
      proposalId,
      groupId,
      assignedDormArea,
      assignedDormRoomId,
      roomCode
    }: {
      proposalId: string;
      groupId: string;
      assignedDormArea: string;
      assignedDormRoomId: string | null;
      roomCode: string;
    }) =>
      api.patch(`/admin/allocation-proposals/${proposalId}/groups/${groupId}`, {
        assignedDormArea: assignedDormArea || null,
        assignedDormRoomId,
        roomCode: roomCode || null,
        reason: "管理后台调整分组宿舍"
      }),
    onSuccess: refresh
  });
  const confirm = useMutation({
    mutationFn: () => api.post(`/admin/allocation-proposals/${selected!.id}/confirm`),
    onSuccess: async () => {
      setMessage("分组草案已确认为正式锁定小组");
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "确认失败")
  });

  return (
    <Page>
      <PageTitle
        title="分寝草案"
        subtitle="系统生成四或五人分组与具体房间建议，最终结果由管理员检查确认"
        actions={
          <button className="primary-action" onClick={() => create.mutate()} disabled={create.isPending}>
            <RefreshCw />
            生成新草案
          </button>
        }
      />
      <QueryState query={proposals} />
      {message && <Notice kind={create.isError || confirm.isError ? "error" : "success"}>{message}</Notice>}
      {proposals.data?.length ? (
        <>
          <div className="version-toolbar">
            <label>
              <span>草案</span>
              <select value={selected?.id ?? ""} onChange={(event) => setSelectedId(event.target.value)}>
                {proposals.data.map((proposal) => (
                  <option value={proposal.id} key={proposal.id}>
                    {formatDate(proposal.createdAt)} · {statusLabel(proposal.status)}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <>
                <Status value={selected.status} />
                <span>配置 {selected.configurationVersion}</span>
                <span>目标分 {selected.score}</span>
                <span>待处理 {selected.unassignedUserIds.length} 人</span>
                <span>宿舍安排 {selected.dormArrangementId ?? "未关联"}</span>
                <button
                  onClick={() => {
                    if (window.confirm("确认后会创建正式锁定小组，是否继续？")) confirm.mutate();
                  }}
                  disabled={selected.status !== "DRAFT" || confirm.isPending}
                >
                  确认分组
                </button>
              </>
            )}
          </div>
          <div className="allocation-grid">
            {selected?.groups.map((group, index) => (
              <AllocationGroupEditor
                key={group.id}
                index={index}
                proposalId={selected.id}
                group={group}
                disabled={selected.status !== "DRAFT"}
                onSave={(assignedDormArea, assignedDormRoomId, roomCode) =>
                  updateGroup.mutate({
                    proposalId: selected.id,
                    groupId: group.id,
                    assignedDormArea,
                    assignedDormRoomId,
                    roomCode
                  })
                }
              />
            ))}
          </div>
          {selected?.unassignedUserIds.length ? (
            <Notice kind="warning">待人工处理：{selected.unassignedUserIds.join("、")}</Notice>
          ) : null}
        </>
      ) : (
        <Empty text="尚未生成分寝草案" />
      )}
    </Page>
  );
}

function AllocationGroupEditor({
  index,
  proposalId,
  group,
  disabled,
  onSave
}: {
  index: number;
  proposalId: string;
  group: AllocationProposal["groups"][number];
  disabled: boolean;
  onSave: (area: string, roomId: string | null, room: string) => void;
}) {
  const [area, setArea] = React.useState(group.assignedDormArea ?? "");
  const [roomId, setRoomId] = React.useState<string | null>(group.assignedDormRoomId ?? null);
  const [room, setRoom] = React.useState(group.roomCode ?? "");
  React.useEffect(() => {
    setArea(group.assignedDormArea ?? "");
    setRoomId(group.assignedDormRoomId ?? null);
    setRoom(group.roomCode ?? "");
  }, [group.assignedDormArea, group.assignedDormRoomId, group.roomCode]);
  return (
    <section className="allocation-group">
      <header>
        <div>
          <strong>第 {index + 1} 组</strong>
          <span className="mono">{proposalId.slice(-10)}</span>
        </div>
        <span>
          {group.averageScore} 平均 / {group.lowestPairScore} 最低
        </span>
      </header>
      <div className="member-grid">
        {(
          group.members?.length
            ? group.members
            : group.memberIds.map((userId) => ({
                userId,
                realName: null,
                studentNumber: null,
                gender: null,
                mbtiType: null
              }))
        ).map((member) => (
            <span key={member.userId}>
              <strong>{member.realName || member.userId}</strong>
              {member.studentNumber ? ` · ${member.studentNumber}` : ""}
              {member.gender === "MALE" ? " · 男" : member.gender === "FEMALE" ? " · 女" : ""}
              {member.mbtiType ? ` · ${member.mbtiType}` : ""}
            </span>
          ))}
      </div>
      <p>宿舍区交集：{group.dormAreaIntersection.join("、") || "无"}</p>
      {group.recommendedDorm ? (
        <>
          <Notice kind="success">
            推荐宿舍：{group.recommendedDorm.areaName} · {group.recommendedDorm.displayRoomCode} · 容量 {group.recommendedDorm.capacity} 人 · 推荐分 {group.recommendedDorm.score}
          </Notice>
          {group.recommendedDorm.reasons.map((reason) => (
            <p key={reason}>推荐依据：{reason}</p>
          ))}
          {!disabled && (
            <button
              onClick={() => {
                setArea(group.recommendedDorm!.areaId);
                setRoomId(group.recommendedDorm!.roomId);
                setRoom(group.recommendedDorm!.displayRoomCode);
              }}
            >
              采用推荐
            </button>
          )}
        </>
      ) : (
        <p>当前草案没有可用的具体房间推荐。</p>
      )}
      {group.warnings.map((warning) => (
        <Notice kind="warning" key={warning}>
          {warning}
        </Notice>
      ))}
      <div className="inline-create">
        <input
          placeholder="宿舍区代码"
          value={area}
          onChange={(event) => {
            setArea(event.target.value);
            setRoomId(null);
          }}
          disabled={disabled}
        />
        <input
          placeholder="房间号"
          value={room}
          onChange={(event) => {
            setRoom(event.target.value);
            setRoomId(null);
          }}
          disabled={disabled}
        />
        <button onClick={() => onSave(area, roomId, room)} disabled={disabled}>
          <Save />
          保存
        </button>
      </div>
    </section>
  );
}

type DormArea = {
  id: string;
  code: string;
  name: string;
  cohort: string;
  capacity: number;
  status: string;
  sortOrder: number;
  notes?: string | null;
};

function DormAreasPage() {
  const client = useQueryClient();
  const areas = useApiData<DormArea[]>("/admin/dorm-areas");
  const arrangement = useApiData<DormArrangementSnapshot | null>("/admin/dorm-arrangement");
  const [rows, setRows] = React.useState<DormArea[]>([]);
  React.useEffect(() => {
    if (areas.data) setRows(clone(areas.data));
  }, [areas.data]);
  const save = useMutation({
    mutationFn: (area: DormArea) =>
      api.put(`/admin/dorm-areas/${area.id}`, {
        name: area.name,
        capacity: area.capacity,
        status: area.status,
        sortOrder: area.sortOrder,
        notes: area.notes
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["/admin/dorm-areas"] })
  });
  return (
    <Page>
      <PageTitle title="宿舍资源" subtitle="维护宿舍区开放状态、届别容量、顺序和备注" />
      <SectionTitle title="当前基线安排" />
      <QueryState query={arrangement} />
      {arrangement.data ? (
        <DormArrangementBaseline snapshot={arrangement.data} />
      ) : arrangement.isSuccess ? (
        <Notice kind="warning">尚未导入脱敏宿舍安排基线。</Notice>
      ) : null}
      <SectionTitle title="宿舍区配置" />
      <QueryState query={areas} />
      <div className="table-wrap">
        <table className="editable-table">
          <thead>
            <tr>
              <th>代码</th>
              <th>名称</th>
              <th>容量</th>
              <th>状态</th>
              <th>顺序</th>
              <th>备注</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((area, index) => (
              <tr key={area.id}>
                <td className="mono">{area.code}</td>
                <td>
                  <input
                    value={area.name}
                    onChange={(event) =>
                      setRows((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, name: event.target.value } : row
                        )
                      )
                    }
                  />
                </td>
                <td>
                  <CompactNumber
                    value={area.capacity}
                    min={0}
                    onChange={(capacity) =>
                      setRows((current) =>
                        current.map((row, rowIndex) => (rowIndex === index ? { ...row, capacity } : row))
                      )
                    }
                  />
                </td>
                <td>
                  <select
                    value={area.status}
                    onChange={(event) =>
                      setRows((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, status: event.target.value } : row
                        )
                      )
                    }
                  >
                    <option value="OPEN">开放</option>
                    <option value="CLOSED">关闭</option>
                  </select>
                </td>
                <td>
                  <CompactNumber
                    value={area.sortOrder}
                    min={0}
                    onChange={(sortOrder) =>
                      setRows((current) =>
                        current.map((row, rowIndex) => (rowIndex === index ? { ...row, sortOrder } : row))
                      )
                    }
                  />
                </td>
                <td>
                  <input
                    value={area.notes ?? ""}
                    onChange={(event) =>
                      setRows((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, notes: event.target.value } : row
                        )
                      )
                    }
                  />
                </td>
                <td>
                  <button
                    className="icon-button"
                    title="保存"
                    disabled={save.isPending}
                    onClick={() => save.mutate(area)}
                  >
                    <Save />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {save.isError ? (
        <Notice kind="error">{save.error instanceof Error ? save.error.message : "保存失败"}</Notice>
      ) : null}
      {save.isSuccess ? <Notice kind="success">宿舍区配置已保存。</Notice> : null}
    </Page>
  );
}

function DormArrangementBaseline({ snapshot }: { snapshot: DormArrangementSnapshot }) {
  const exceptions = snapshot.rooms.filter((room) => room.vacancyBeds > 0 || room.overCapacityBeds > 0);
  return (
    <>
      <div className="version-toolbar">
        <span>{snapshot.sourceFileName}</span>
        <span>{formatDate(snapshot.importedAt)}</span>
        <Status value={snapshot.privacyMode} />
      </div>
      <div className="metric-grid compact-metrics">
        {[
          ["已安排学生", snapshot.assignmentCount, "仅保存聚合人数"],
          ["房间", snapshot.roomCount, `固定 ${snapshot.roomCapacity} 人/间`],
          ["总床位", snapshot.summary.totalCapacity, "导入房间容量"],
          ["最少迁移", snapshot.summary.minimumMoves, "待管理员选择具体学生"]
        ].map(([label, value, note]) => (
          <article className="metric-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{note}</small>
          </article>
        ))}
      </div>
      {snapshot.summary.minimumMoves > 0 ? (
        <Notice kind="warning">
          当前有 {snapshot.summary.overCapacityBeds} 个超额床位和 {snapshot.summary.vacancyBeds}{" "}
          个空床位。系统只给出容量迁移方向，不会仅凭姓名决定具体学生。
          {snapshot.summary.remainingOverCapacityBeds > 0
            ? ` 现有总容量仍不足 ${snapshot.summary.remainingOverCapacityBeds} 个床位，无法仅靠内部迁移解决。`
            : ""}
        </Notice>
      ) : (
        <Notice kind="success">当前安排已满足湖畔四人房、荔园五人房容量。</Notice>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>宿舍区</th>
              <th>房间</th>
              <th>容量</th>
              <th>当前人数</th>
              <th>空床</th>
              <th>超额</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.areaSummaries.map((area) => (
              <tr key={area.areaId}>
                <td>{area.areaName}</td>
                <td>{area.roomCount}</td>
                <td>{area.capacity}</td>
                <td>{area.baselineOccupancy}</td>
                <td>{area.vacancyBeds}</td>
                <td className={area.overCapacityBeds > 0 ? "danger-text" : ""}>{area.overCapacityBeds}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {exceptions.length ? (
        <>
          <SectionTitle title="容量异常房间" />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>宿舍区</th>
                  <th>楼栋房号</th>
                  <th>当前人数</th>
                  <th>容量差</th>
                </tr>
              </thead>
              <tbody>
                {exceptions.map((room) => (
                  <tr key={room.id}>
                    <td>{room.areaName}</td>
                    <td>
                      {room.buildingName} {room.roomCode}
                    </td>
                    <td>{room.baselineOccupancy}</td>
                    <td className={room.overCapacityBeds > 0 ? "danger-text" : "success-text"}>
                      {room.overCapacityBeds > 0 ? `超 ${room.overCapacityBeds}` : `空 ${room.vacancyBeds}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {snapshot.summary.overCapacityBeds > 0 ? (
            <>
              <SectionTitle title="容量迁移建议" />
              {snapshot.moveRecommendations.length ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>迁出</th>
                        <th>迁入</th>
                        <th>人数</th>
                        <th>状态</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.moveRecommendations.map((move) => (
                        <tr key={move.id}>
                          <td>
                            {move.sourceBuildingName} {move.sourceRoomCode}
                          </td>
                          <td>
                            {move.destinationBuildingName} {move.destinationRoomCode}
                          </td>
                          <td>{move.beds}</td>
                          <td>
                            <Status value={move.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Notice kind="error">当前没有可迁入空床，需要先补充宿舍容量。</Notice>
              )}
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}

type RoleResponse = {
  roles: AdminRole[];
  accounts: Array<{
    id: string;
    username: string;
    displayName: string;
    status: string;
    isRoot: boolean;
    identityTypes: AdminIdentityType[];
    lastLoginAt?: string;
    roles: Array<{ id: string; name: string; systemRole?: string }>;
  }>;
};

function RolesPage() {
  const client = useQueryClient();
  const session = getSessionUser();
  const data = useApiData<RoleResponse>("/admin/roles");
  const [roleName, setRoleName] = React.useState("");
  const [permissions, setPermissions] = React.useState<AdminPermissionCode[]>([]);
  const [binding, setBinding] = React.useState<{
    accountId: string;
    roleIds: string[];
    reason: string;
  } | null>(null);
  const [accountForm, setAccountForm] = React.useState<{
    identifierType: AdminIdentityType;
    identifier: string;
    username: string;
    displayName: string;
    initialPassword: string;
    roleIds: string[];
    reason: string;
  }>({
    identifierType: "CAMPUS_EMAIL",
    identifier: "",
    username: "",
    displayName: "",
    initialPassword: "",
    roleIds: [],
    reason: ""
  });
  const [provisioned, setProvisioned] = React.useState<AdminAccountProvisionResult | null>(null);
  const [message, setMessage] = React.useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["/admin/roles"] });
  const create = useMutation({
    mutationFn: () => api.post("/admin/roles", { name: roleName, permissions }),
    onSuccess: async () => {
      setRoleName("");
      setPermissions([]);
      setMessage("自定义角色已创建");
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "创建失败")
  });
  const bind = useMutation({
    mutationFn: () =>
      api.put(`/admin/accounts/${binding!.accountId}/roles`, {
        roleIds: binding!.roleIds,
        reason: binding!.reason
      }),
    onSuccess: async () => {
      setMessage("管理员角色已更新");
      setBinding(null);
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "授权失败")
  });
  const provision = useMutation({
    mutationFn: () => api.post<AdminAccountProvisionResult>("/admin/accounts", accountForm),
    onSuccess: async (result) => {
      setProvisioned(result);
      setAccountForm((current) => ({
        ...current,
        identifier: "",
        username: "",
        displayName: "",
        initialPassword: "",
        roleIds: [],
        reason: ""
      }));
      setMessage("管理员账号已创建，请立即交付一次性 TOTP 配置");
      await refresh();
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "管理员创建失败")
  });

  return (
    <Page>
      <PageTitle title="账号权限" subtitle="固定权限码、系统角色与自定义角色统一管理" />
      <QueryState query={data} />
      {message && (
        <Notice kind={create.isError || bind.isError || provision.isError ? "error" : "success"}>
          {message}
        </Notice>
      )}
      {session?.isRoot && (
        <section className="config-section">
          <header>
            <div>
              <h3>添加管理员</h3>
              <p>通过校园邮箱或微信号建立唯一身份，并分配一个或多个固定角色。</p>
            </div>
          </header>
          <div className="form-grid">
            <SelectControl
              label="身份类型"
              value={accountForm.identifierType}
              options={["CAMPUS_EMAIL", "WECHAT"]}
              onChange={(identifierType) =>
                setAccountForm((current) => ({
                  ...current,
                  identifierType: identifierType as AdminIdentityType,
                  identifier: ""
                }))
              }
            />
            <TextControl
              label={accountForm.identifierType === "CAMPUS_EMAIL" ? "校园邮箱" : "微信号"}
              value={accountForm.identifier}
              placeholder={
                accountForm.identifierType === "CAMPUS_EMAIL"
                  ? "八位学号@mail.sustech.edu.cn"
                  : "微信号"
              }
              onChange={(identifier) => setAccountForm((current) => ({ ...current, identifier }))}
            />
            <TextControl
              label="管理员用户名"
              value={accountForm.username}
              placeholder="字母、数字、点、下划线或连字符"
              onChange={(username) => setAccountForm((current) => ({ ...current, username }))}
            />
            <TextControl
              label="显示名称"
              value={accountForm.displayName}
              onChange={(displayName) => setAccountForm((current) => ({ ...current, displayName }))}
            />
            <label className="control">
              <span>初始密码</span>
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={accountForm.initialPassword}
                onChange={(event) =>
                  setAccountForm((current) => ({ ...current, initialPassword: event.target.value }))
                }
              />
            </label>
            <TextControl
              label="添加原因"
              value={accountForm.reason}
              onChange={(reason) => setAccountForm((current) => ({ ...current, reason }))}
            />
          </div>
          <span className="control-label">管理员角色</span>
          <div className="permission-grid">
            {(data.data?.roles ?? []).map((role) => (
              <label className="check-control" key={`provision-${role.id}`}>
                <input
                  type="checkbox"
                  checked={accountForm.roleIds.includes(role.id)}
                  onChange={(event) =>
                    setAccountForm((current) => ({
                      ...current,
                      roleIds: event.target.checked
                        ? [...current.roleIds, role.id]
                        : current.roleIds.filter((id) => id !== role.id)
                    }))
                  }
                />
                {role.name}
              </label>
            ))}
          </div>
          <button
            className="primary-action page-action"
            disabled={
              provision.isPending ||
              accountForm.identifier.trim().length < 3 ||
              accountForm.username.trim().length < 3 ||
              accountForm.displayName.trim().length < 1 ||
              accountForm.initialPassword.length < 12 ||
              accountForm.roleIds.length === 0 ||
              accountForm.reason.trim().length < 4
            }
            onClick={() => {
              setProvisioned(null);
              provision.mutate();
            }}
          >
            <UserCog />
            {provision.isPending ? "正在创建" : "创建管理员"}
          </button>
          {provisioned && (
            <Notice kind="warning">
              <strong>一次性 TOTP 配置</strong>
              <p>
                {provisioned.account.displayName}（{provisioned.account.username}） ·{" "}
                {provisioned.account.identityMasked}
              </p>
              <code className="setup-secret">{provisioned.setup.totpSecret}</code>
              <p>该密钥不会再次返回，请通过安全渠道交付并立即加入身份验证器。</p>
            </Notice>
          )}
        </section>
      )}
      <SectionTitle title="管理员账号" />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>账号</th>
              <th>姓名</th>
              <th>绑定身份</th>
              <th>状态</th>
              <th>角色</th>
              <th>最近登录</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {(data.data?.accounts ?? []).map((account) => (
              <tr key={account.id}>
                <td className="mono">{account.username}</td>
                <td>
                  {account.displayName}
                  {account.isRoot ? " · 最高管理员" : ""}
                </td>
                <td>
                  {account.identityTypes.length
                    ? account.identityTypes.map((type) => statusLabel(type)).join("、")
                    : "未绑定"}
                </td>
                <td>
                  <Status value={account.status} />
                </td>
                <td>{account.roles.map((role) => role.name).join("、")}</td>
                <td>{formatDate(account.lastLoginAt)}</td>
                <td>
                  <button
                    disabled={account.isRoot}
                    onClick={() =>
                      setBinding({
                        accountId: account.id,
                        roleIds: account.roles.map((role) => role.id),
                        reason: ""
                      })
                    }
                  >
                    调整角色
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {binding && (
        <section className="config-section">
          <header>
            <strong>调整账号角色</strong>
            <button className="icon-button" title="关闭" onClick={() => setBinding(null)}>
              <X />
            </button>
          </header>
          <div className="permission-grid">
            {(data.data?.roles ?? []).map((role) => (
              <label className="check-control" key={role.id}>
                <input
                  type="checkbox"
                  checked={binding.roleIds.includes(role.id)}
                  onChange={(event) =>
                    setBinding((current) =>
                      current
                        ? {
                            ...current,
                            roleIds: event.target.checked
                              ? [...current.roleIds, role.id]
                              : current.roleIds.filter((id) => id !== role.id)
                          }
                        : null
                    )
                  }
                />
                {role.name}
              </label>
            ))}
          </div>
          <TextControl
            label="授权原因"
            value={binding.reason}
            onChange={(reason) => setBinding((current) => (current ? { ...current, reason } : null))}
          />
          <button
            className="primary-action"
            disabled={binding.roleIds.length === 0 || binding.reason.trim().length < 4}
            onClick={() => bind.mutate()}
          >
            <ShieldCheck />
            保存授权
          </button>
        </section>
      )}
      <SectionTitle title="创建自定义角色" />
      <div className="role-create">
        <TextControl label="角色名称" value={roleName} onChange={setRoleName} />
        <div className="permission-grid">
          {ADMIN_PERMISSION_CODES.map((permission) => (
            <label className="check-control" key={permission}>
              <input
                type="checkbox"
                checked={permissions.includes(permission)}
                onChange={(event) =>
                  setPermissions((current) =>
                    event.target.checked
                      ? [...current, permission]
                      : current.filter((item) => item !== permission)
                  )
                }
              />
              {permissionLabels[permission]}
            </label>
          ))}
        </div>
        <button
          className="primary-action"
          disabled={roleName.trim().length < 2 || permissions.length === 0}
          onClick={() => create.mutate()}
        >
          <Plus />
          创建角色
        </button>
      </div>
    </Page>
  );
}

function ExportsPage() {
  const client = useQueryClient();
  const jobs = useApiData<ExportJob[]>("/admin/exports");
  const [form, setForm] = React.useState<{
    dataset: ExportDataset;
    format: "CSV" | "XLSX" | "ZIP";
    cohort: string;
    includeSensitive: boolean;
    purpose: string;
  }>({
    dataset: "COMPLETE_WORKBOOK",
    format: "XLSX",
    cohort: CURRENT_COHORT,
    includeSensitive: false,
    purpose: ""
  });
  const [message, setMessage] = React.useState("");
  const create = useMutation({
    mutationFn: () => api.post<ExportJob>("/admin/exports", form),
    onSuccess: async () => {
      setMessage("导出文件已生成，下载链接将在 24 小时后失效");
      await client.invalidateQueries({ queryKey: ["/admin/exports"] });
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "导出失败")
  });
  return (
    <Page>
      <PageTitle title="数据导出" subtitle="导出用途、筛选、操作者和文件哈希均写入审计" />
      <div className="export-form">
        <SelectControl
          label="数据集"
          value={form.dataset}
          options={[...EXPORT_DATASETS]}
          onChange={(dataset) => setForm((current) => ({ ...current, dataset: dataset as ExportDataset }))}
        />
        <SelectControl
          label="格式"
          value={form.format}
          options={["XLSX", "CSV", "ZIP"]}
          onChange={(format) => setForm((current) => ({ ...current, format: format as typeof form.format }))}
        />
        <TextControl
          label="届别"
          value={form.cohort}
          onChange={(cohort) => setForm((current) => ({ ...current, cohort }))}
        />
        <label className="check-control sensitive-check">
          <input
            type="checkbox"
            checked={form.includeSensitive}
            onChange={(event) =>
              setForm((current) => ({ ...current, includeSensitive: event.target.checked }))
            }
          />
          单独包含联系方式和备注
        </label>
        <TextControl
          label="导出用途"
          value={form.purpose}
          placeholder="必填"
          onChange={(purpose) => setForm((current) => ({ ...current, purpose }))}
        />
        <button
          className="primary-action"
          disabled={form.purpose.trim().length < 4 || create.isPending}
          onClick={() => create.mutate()}
        >
          <Download />
          创建导出
        </button>
      </div>
      {message && <Notice kind={create.isError ? "error" : "success"}>{message}</Notice>}
      <QueryState query={jobs} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>创建时间</th>
              <th>数据集</th>
              <th>格式</th>
              <th>状态</th>
              <th>用途</th>
              <th>敏感数据</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {(jobs.data ?? []).map((job) => (
              <tr key={job.id}>
                <td>{formatDate(job.createdAt)}</td>
                <td>{statusLabel(job.dataset)}</td>
                <td>{job.format}</td>
                <td>
                  <Status value={job.status} />
                </td>
                <td>{job.purpose}</td>
                <td>{job.includeSensitive ? "是" : "否"}</td>
                <td>
                  <button
                    disabled={job.status !== "READY" || !job.downloadUrl}
                    onClick={() =>
                      api
                        .download(job.downloadUrl!, `ZhirenHub-${job.dataset}.${job.format.toLowerCase()}`)
                        .catch((caught) => setMessage(caught instanceof Error ? caught.message : "下载失败"))
                    }
                  >
                    <Download />
                    下载
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

function FeatureFlagsPage() {
  const client = useQueryClient();
  const flags = useApiData<FeatureFlags>("/admin/feature-flags");
  const [form, setForm] = React.useState<FeatureFlags | null>(null);
  const [message, setMessage] = React.useState("");
  React.useEffect(() => {
    if (flags.data) setForm(flags.data);
  }, [flags.data]);
  const save = useMutation({
    mutationFn: () => api.put("/admin/feature-flags", form),
    onSuccess: async () => {
      setMessage("用户端功能开关已更新");
      await client.invalidateQueries({ queryKey: ["/admin/feature-flags"] });
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "保存失败")
  });
  const labels: Record<keyof FeatureFlags, string> = {
    roommateMatching: "宿舍匹配",
    organizations: "学生组织",
    workRecords: "工作记录",
    files: "文件空间",
    notifications: "通知中心"
  };
  return (
    <Page>
      <PageTitle title="功能开关" subtitle="关闭的用户端模块保留代码和数据并统一显示敬请期待" />
      <QueryState query={flags} />
      {form && (
        <div className="toggle-grid">
          {(Object.keys(form) as Array<keyof FeatureFlags>).map((key) => (
            <label className="toggle-row" key={key}>
              <span>{labels[key]}</span>
              <input
                type="checkbox"
                checked={form[key]}
                onChange={(event) =>
                  setForm((current) => (current ? { ...current, [key]: event.target.checked } : current))
                }
              />
            </label>
          ))}
        </div>
      )}
      {message && <Notice kind={save.isError ? "error" : "success"}>{message}</Notice>}
      <button
        className="primary-action page-action"
        disabled={!form || save.isPending}
        onClick={() => save.mutate()}
      >
        <Save />
        保存开关
      </button>
    </Page>
  );
}

type AdminReportRecord = {
  id: string;
  category: string;
  reason: string;
  status: string;
  moderatorNote?: string | null;
  createdAt: string;
  reporter: { displayName: string };
  target: { displayName: string; isDemo?: boolean };
};

function ReportsPage() {
  const client = useQueryClient();
  const session = getSessionUser();
  const reports = useApiData<AdminReportRecord[]>("/admin/reports");
  const [selectedId, setSelectedId] = React.useState("");
  const [form, setForm] = React.useState({
    status: "INVESTIGATING",
    action: "NOTE",
    moderatorNote: ""
  });
  const [message, setMessage] = React.useState("");
  const selected = reports.data?.find((report) => report.id === selectedId);
  React.useEffect(() => {
    if (!selected) return;
    setForm({
      status: selected.status === "PENDING" ? "INVESTIGATING" : selected.status,
      action: "NOTE",
      moderatorNote: selected.moderatorNote ?? ""
    });
    setMessage("");
  }, [selectedId]);
  const handle = useMutation({
    mutationFn: () => api.patch(`/admin/reports/${selectedId}`, form),
    onSuccess: async () => {
      setMessage("举报处置已保存并写入审计");
      await client.invalidateQueries({ queryKey: ["/admin/reports"] });
      await client.invalidateQueries({ queryKey: ["/admin/dashboard"] });
    },
    onError: (caught) => setMessage(caught instanceof Error ? caught.message : "处置失败")
  });
  const canWrite = session?.permissions.includes("admin:reports:write") ?? false;

  return (
    <Page>
      <PageTitle title="举报处置" subtitle="复核匹配资料与用户举报，所有处置均需复核验证并留痕" />
      <QueryState query={reports} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>举报人</th>
              <th>对象</th>
              <th>类别</th>
              <th>原因</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {(reports.data ?? []).map((report) => (
              <tr key={report.id}>
                <td>{formatDate(report.createdAt)}</td>
                <td>{report.reporter.displayName}</td>
                <td>{report.target.displayName}</td>
                <td>{statusLabel(report.category)}</td>
                <td>{report.reason}</td>
                <td>
                  <Status value={report.status} />
                </td>
                <td>
                  <button onClick={() => setSelectedId(report.id)}>查看处置</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reports.data?.length === 0 && <Empty text="当前没有举报记录" />}
      {selected && (
        <section className="config-section">
          <header>
            <div>
              <h3>{selected.target.displayName}</h3>
              <p>{selected.reason}</p>
            </div>
            <button
              className="icon-button"
              title="关闭处置面板"
              aria-label="关闭处置面板"
              onClick={() => setSelectedId("")}
            >
              <X />
            </button>
          </header>
          <div className="form-grid">
            <SelectControl
              label="处理状态"
              value={form.status}
              options={["PENDING", "INVESTIGATING", "RESOLVED", "REJECTED"]}
              onChange={(status) => setForm((current) => ({ ...current, status }))}
            />
            <SelectControl
              label="处置动作"
              value={form.action}
              options={["NOTE", "HIDE_INTRO", "PAUSE_PROFILE", "WARN_USER", "BAN_DEMO_USER", "RESTORE_USER"]}
              onChange={(action) => setForm((current) => ({ ...current, action }))}
            />
          </div>
          <label className="control">
            <span>处置说明</span>
            <textarea
              rows={4}
              maxLength={400}
              value={form.moderatorNote}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  moderatorNote: event.target.value
                }))
              }
            />
          </label>
          {message && <Notice kind={handle.isError ? "error" : "success"}>{message}</Notice>}
          <button
            className="primary-action page-action"
            disabled={!canWrite || handle.isPending || form.moderatorNote.trim().length < 4}
            onClick={() => handle.mutate()}
          >
            <ShieldCheck />
            {handle.isPending ? "处理中" : "确认处置"}
          </button>
        </section>
      )}
    </Page>
  );
}

function AuditPage() {
  const logs = useApiData<Array<Record<string, unknown>>>("/admin/audit-logs");
  return (
    <Page>
      <PageTitle title="审计记录" subtitle="敏感操作、配置发布、权限变更和导出均留痕" />
      <QueryState query={logs} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>操作者</th>
              <th>动作</th>
              <th>对象</th>
              <th>对象 ID</th>
            </tr>
          </thead>
          <tbody>
            {(logs.data ?? []).map((log, index) => (
              <tr key={String(log.id ?? index)}>
                <td>{formatDate(String(log.createdAt ?? ""))}</td>
                <td>
                  {String(
                    (log.actor as { displayName?: string } | undefined)?.displayName ?? log.actorId ?? "-"
                  )}
                </td>
                <td>{statusLabel(String(log.action ?? "-"))}</td>
                <td>{statusLabel(String(log.targetType ?? "-"))}</td>
                <td className="mono">{String(log.targetId ?? "-")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

function AboutPage() {
  return (
    <Page>
      <PageTitle title="版本信息" subtitle={`${brand.englishName} 管理控制台`} />
      <div className="version-summary">
        <span>当前版本</span>
        <strong>{APP_VERSION}</strong>
        <small>{brand.unofficialNotice}</small>
      </div>
      <div className="release-list">
        {APP_RELEASES.map((release) => (
          <section key={release.version}>
            <header>
              <strong>{release.version}</strong>
              <span>{release.date}</span>
            </header>
            <h3>{release.title}</h3>
            <ul>
              {release.changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <section className="page">{children}</section>;
}

function PageTitle({
  title,
  subtitle,
  actions
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <h3 className="section-title">{title}</h3>;
}

function QueryState({ query }: { query: { isLoading: boolean; error: unknown; refetch: () => unknown } }) {
  if (query.isLoading)
    return (
      <div className="skeleton">
        <i />
        <i />
        <i />
      </div>
    );
  if (query.error)
    return (
      <Notice kind="error">
        {query.error instanceof Error ? query.error.message : "加载失败"}
        <button onClick={() => query.refetch()}>重试</button>
      </Notice>
    );
  return null;
}

function Notice({ kind, children }: { kind: "error" | "warning" | "success"; children: React.ReactNode }) {
  return <div className={`notice notice-${kind}`}>{children}</div>;
}

function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}

function Status({ value }: { value: string }) {
  return (
    <span className={`status status-${value.toLowerCase().replace(/_/g, "-")}`}>
      {statusLabel(value)}
    </span>
  );
}

const statusLabels: Record<string, string> = {
  ACTIVE: "启用",
  DISABLED: "停用",
  VERIFIED: "已认证",
  DEMO_VERIFIED: "演示已认证",
  UNVERIFIED: "未认证",
  PUBLISHED: "已发布",
  DRAFT: "草稿",
  PAUSED: "已暂停",
  DELETED: "已删除",
  NONE: "未填写",
  FORMING: "组建中",
  LOCKED: "已锁定",
  UNGROUPED: "未分组",
  OPEN: "开放",
  CLOSED: "关闭",
  AGGREGATE_ONLY: "仅聚合数据",
  PENDING_STUDENT_SELECTION: "待选择学生",
  ASSIGNED: "已指定",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
  PENDING: "待处理",
  INVESTIGATING: "调查中",
  PROCESSING: "处理中",
  QUEUED: "排队中",
  READY: "可下载",
  FAILED: "失败",
  EXPIRED: "已过期",
  CONFIRMED: "已确认",
  ARCHIVED: "已归档",
  RESOLVED: "已处理",
  DISMISSED: "已驳回",
  REJECTED: "已驳回",
  PROFILE: "匹配档案",
  INVITATION: "组队邀请",
  MESSAGE: "消息内容",
  OTHER: "其他",
  NOTE: "仅记录",
  HIDE_INTRO: "隐藏简介",
  PAUSE_PROFILE: "暂停档案",
  WARN_USER: "警告用户",
  BAN_DEMO_USER: "停用演示用户",
  RESTORE_USER: "恢复用户",
  CAMPUS_EMAIL: "校园邮箱",
  WECHAT: "微信号",
  SUMMARY: "汇总",
  STUDENTS: "学生",
  QUESTIONNAIRE: "问卷选择",
  DORM_CHOICES: "宿舍需求",
  RECOMMENDATIONS: "推荐结果",
  INVITATIONS: "邀请记录",
  GROUPS: "小组",
  ALLOCATION: "分寝草案",
  COMPLETE_WORKBOOK: "完整工作簿",
  DEV_LOGIN: "开发登录",
  PROFILE_UPDATE: "档案更新",
  INVITATION_ACCEPT: "接受邀请",
  FILE_DOWNLOAD_TOKEN: "文件下载授权",
  REPORT_REVIEW: "举报复核",
  REPORT_PATCH: "举报处置",
  ROOMMATE_DETAIL_VIEW: "查看匹配详情",
  UserReport: "用户举报"
};

function statusLabel(value: string) {
  return statusLabels[value] ?? value;
}

function FilterSelect({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{label}：全部</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {statusLabel(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

function TextControl({
  label,
  value,
  onChange,
  placeholder
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="control">
      <span>{label}</span>
      <input value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function SelectControl({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="control">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {statusLabel(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberControl({
  label,
  value,
  onChange,
  min,
  max,
  step = 1
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="control">
      <span>{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function CompactNumber({
  value,
  onChange,
  min,
  max
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <input
      className="compact-number"
      type="number"
      value={value}
      min={min}
      max={max}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  );
}

function Root() {
  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/*"
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          />
        </Routes>
      </HashRouter>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Root />);
