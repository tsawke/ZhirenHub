import React from "react";
import Taro from "@tarojs/taro";
import { Button, View } from "@tarojs/components";
import type { AdminPermissionCode, MiniappAdminAccess } from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, AdminPageActions, hasAdminPermission } from "../shared";

const modules: Array<{
  title: string;
  description: string;
  permissions: AdminPermissionCode[];
  url: string;
}> = [
  {
    title: "统计分析",
    description: "认证转化、选择分布与容量缺口",
    permissions: ["admin:analytics:read"],
    url: "/subpackages/admin/analytics/index"
  },
  {
    title: "学生管理",
    description: "按学号查询、维护身份与匹配档案",
    permissions: ["admin:students:read"],
    url: "/subpackages/admin/students/index"
  },
  {
    title: "新生认证复核",
    description: "处理无法自助认证的学生申请",
    permissions: ["admin:students:read"],
    url: "/subpackages/admin/verification-reviews/index"
  },
  {
    title: "新生激活码",
    description: "生成、查询和撤销一次性备用认证码",
    permissions: ["admin:students:read"],
    url: "/subpackages/admin/freshman-codes/index"
  },
  {
    title: "运行、问卷与算法",
    description: "运行配置、功能开关、问卷选项与匹配算法",
    permissions: ["admin:matching:read", "admin:questionnaires:read"],
    url: "/subpackages/admin/configuration/index"
  },
  {
    title: "分组与宿舍",
    description: "寝室名额、分组草案与正式确认",
    permissions: ["admin:allocation:read"],
    url: "/subpackages/admin/allocation/index"
  },
  {
    title: "管理员权限",
    description: "账号邀请、角色与权限绑定",
    permissions: ["admin:roles:read"],
    url: "/subpackages/admin/access/index"
  },
  {
    title: "导出与审计",
    description: "数据任务、举报与操作记录",
    permissions: ["admin:exports:create", "admin:reports:read", "admin:audit:read"],
    url: "/subpackages/admin/operations/index"
  }
];

function Dashboard({ access }: { access: MiniappAdminAccess }) {
  const [dashboard, setDashboard] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    if (!hasAdminPermission(access, "admin:dashboard:read")) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setDashboard(await api.adminDashboard());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "管理概览加载失败");
    } finally {
      setLoading(false);
    }
  }, [access]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const metrics = [
    ["当届已认证", dashboard?.verifiedFreshmen],
    ["已发布档案", dashboard?.publishedProfiles],
    ["组建中小组", dashboard?.formingGroups],
    ["已锁定小组", dashboard?.lockedGroups],
    ["未分组学生", dashboard?.ungroupedStudents],
    ["待认证复核", dashboard?.pendingVerificationReviews],
    ["待处理举报", dashboard?.pendingReports]
  ];

  return (
    <View className="page admin-page">
      <PageHeader
        title="管理与统计"
        subtitle={`${access.displayName || "管理员"} · ${access.roles.map((role) => role.name).join("、")}`}
        trailing={<AdminPageActions onRefresh={() => void load()} />}
      />
      {loading && <LoadingBlock rows={5} />}
      {error && (
        <StatePanel tone="error" actionLabel="重试" onAction={() => void load()}>
          {error}
        </StatePanel>
      )}
      {!loading && dashboard && hasAdminPermission(access, "admin:dashboard:read") && (
        <>
          <View className="admin-metric-grid">
            {metrics.map(([label, value]) => (
              <View className="metric admin-metric" key={String(label)}>
                <View className="metric-value">{String(value ?? 0)}</View>
                <View className="subtitle">{label}</View>
              </View>
            ))}
          </View>

          <View className="form-section">
            <View className="section-heading">宿舍区需求</View>
            {(dashboard.dormDemand ?? []).map((area: any) => {
              const capacity = Number(area.capacity || 0);
              const demand = Number(area.demand || 0);
              const percent = capacity > 0 ? Math.min(100, Math.round((demand / capacity) * 100)) : 0;
              return (
                <View className="list-item" key={area.areaId}>
                  <View className="split-row">
                    <View>{area.name}</View>
                    <View className="subtitle">
                      {demand} / {capacity || "未设容量"}
                    </View>
                  </View>
                  <View className="bar">
                    <View className="bar-fill" style={{ width: `${percent}%` }} />
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}

      <View className="form-section">
        <View className="section-heading">管理模块</View>
        {modules
          .filter((item) => item.permissions.some((permission) => hasAdminPermission(access, permission)))
          .map((item) => (
            <Button
              className="admin-menu-item"
              key={item.url}
              onClick={() => Taro.navigateTo({ url: item.url })}
            >
              <View className="admin-menu-copy">
                <View className="admin-menu-title">{item.title}</View>
                <View className="subtitle">{item.description}</View>
              </View>
              <View className="admin-chevron">›</View>
            </Button>
          ))}
      </View>
    </View>
  );
}

export default function AdminDashboardPage() {
  return (
    <AdminGate title="管理与统计">
      {(access) => <Dashboard access={access} />}
    </AdminGate>
  );
}
