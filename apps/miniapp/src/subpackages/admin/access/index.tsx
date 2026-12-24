import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, View } from "@tarojs/components";
import {
  ADMIN_PERMISSION_CODES,
  type AdminPermissionCode,
  type MiniappAdminAccess
} from "@zhiren-hub/contracts/types";
import { ADMIN_SYSTEM_ROLE_INFO } from "@zhiren-hub/contracts";
import { LoadingBlock, PageHeader, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, hasAdminPermission } from "../shared";

const permissionLabels: Record<AdminPermissionCode, string> = {
  "admin:dashboard:read": "管理概览",
  "admin:students:read": "学生列表",
  "admin:students:write": "修改学生",
  "admin:students:sensitive:read": "敏感学生资料",
  "admin:questionnaires:read": "查看问卷",
  "admin:questionnaires:write": "修改问卷",
  "admin:matching:read": "查看算法",
  "admin:matching:write": "修改算法",
  "admin:allocation:read": "查看分组",
  "admin:allocation:write": "调整分组",
  "admin:analytics:read": "统计分析",
  "admin:reports:read": "查看举报",
  "admin:reports:write": "处理举报",
  "admin:roles:read": "查看权限",
  "admin:roles:write": "管理权限",
  "admin:audit:read": "查看审计",
  "admin:exports:create": "创建导出",
  "admin:exports:sensitive": "敏感导出"
};

function AccessManagement({ access }: { access: MiniappAdminAccess }) {
  const canWrite =
    hasAdminPermission(access, "admin:roles:write") &&
    (access.isRoot || access.roles.some((role) => role.systemRole === "SUPER_ADMIN"));
  const [roles, setRoles] = React.useState<any[]>([]);
  const [accounts, setAccounts] = React.useState<any[]>([]);
  const [selectedRoles, setSelectedRoles] = React.useState<string[]>([]);
  const [accountRoles, setAccountRoles] = React.useState<Record<string, string[]>>({});
  const [form, setForm] = React.useState({
    identifierType: "CAMPUS_EMAIL" as "CAMPUS_EMAIL" | "WECHAT",
    identifier: "",
    displayName: "",
    reason: "添加宿舍匹配管理员"
  });
  const [activationCode, setActivationCode] = React.useState("");
  const [roleForm, setRoleForm] = React.useState({
    name: "",
    permissions: ["admin:dashboard:read"] as AdminPermissionCode[]
  });
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.adminRoles();
      const nextRoles = result.roles ?? [];
      const nextAccounts = result.accounts ?? [];
      setRoles(nextRoles);
      setAccounts(nextAccounts);
      setSelectedRoles((current) =>
        current.length ? current : nextRoles.slice(0, 1).map((role: any) => role.id)
      );
      setAccountRoles(
        Object.fromEntries(
          nextAccounts.map((account: any) => [account.id, (account.roles ?? []).map((role: any) => role.id)])
        )
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "管理员账号加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  function toggleRole(roleId: string) {
    setSelectedRoles((current) =>
      current.includes(roleId) ? current.filter((id) => id !== roleId) : [...current, roleId]
    );
  }

  function toggleAccountRole(accountId: string, roleId: string) {
    setAccountRoles((current) => {
      const values = current[accountId] ?? [];
      return {
        ...current,
        [accountId]: values.includes(roleId) ? values.filter((id) => id !== roleId) : [...values, roleId]
      };
    });
  }

  function togglePermission(permission: AdminPermissionCode) {
    setRoleForm((current) => ({
      ...current,
      permissions: current.permissions.includes(permission)
        ? current.permissions.filter((item) => item !== permission)
        : [...current.permissions, permission]
    }));
  }

  async function createRole() {
    if (roleForm.name.trim().length < 2 || roleForm.permissions.length === 0) {
      Taro.showToast({ title: "请填写角色名并选择权限", icon: "none" });
      return;
    }
    setBusy("role-create");
    setError("");
    try {
      await api.adminCreateRole({
        name: roleForm.name,
        permissions: roleForm.permissions,
        reason: "最高管理员创建自定义角色"
      });
      setRoleForm({ name: "", permissions: ["admin:dashboard:read"] });
      await load();
      Taro.showToast({ title: "自定义角色已创建", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "自定义角色创建失败");
    } finally {
      setBusy("");
    }
  }

  async function invite() {
    if (!form.identifier || !form.displayName || selectedRoles.length === 0) {
      Taro.showToast({ title: "请完整填写邀请信息", icon: "none" });
      return;
    }
    setBusy("invite");
    setActivationCode("");
    try {
      const result = await api.adminInviteAccount({ ...form, roleIds: selectedRoles });
      setActivationCode(result.activationCode ?? "");
      setForm({ ...form, identifier: "", displayName: "" });
      await load();
      Taro.showToast({
        title: result.delivery === "EMAIL" ? "邀请邮件已发送" : "邀请码已生成",
        icon: "success"
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "管理员邀请创建失败");
    } finally {
      setBusy("");
    }
  }

  async function saveRoles(account: any) {
    const roleIds = accountRoles[account.id] ?? [];
    if (!roleIds.length) {
      Taro.showToast({ title: "至少保留一个角色", icon: "none" });
      return;
    }
    setBusy(`roles-${account.id}`);
    try {
      await api.adminUpdateAccountRoles(account.id, roleIds, "最高管理员调整角色权限");
      await load();
      Taro.showToast({ title: "角色已更新", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "角色更新失败");
    } finally {
      setBusy("");
    }
  }

  async function changeStatus(account: any) {
    const nextStatus = account.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const modal = await Taro.showModal({
      title: nextStatus === "DISABLED" ? "停用管理员" : "启用管理员",
      content: `${account.displayName} 将${nextStatus === "DISABLED" ? "无法" : "可以"}进入管理页面。`,
      confirmText: "确认"
    });
    if (!modal.confirm) return;
    setBusy(`status-${account.id}`);
    try {
      await api.adminUpdateAccountStatus(account.id, nextStatus, "最高管理员调整账号状态");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "账号状态更新失败");
    } finally {
      setBusy("");
    }
  }

  return (
    <View className="page admin-page">
      <PageHeader title="管理员权限" subtitle="管理员与当前微信绑定，权限由云端角色控制。" />
      {loading && <LoadingBlock rows={5} />}
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {!loading && (
        <View className="form-section">
          <View className="section-heading">内置管理员等级</View>
          <View className="section-description">
            等级决定默认权限范围；自定义角色仍按具体权限码授权，服务端会再次校验每项操作。
          </View>
          {Object.entries(ADMIN_SYSTEM_ROLE_INFO)
            .sort(([, left], [, right]) => right.level - left.level)
            .map(([systemRole, info]) => {
              const assigned = access.roles.some((role) => role.systemRole === systemRole);
              return (
                <View className="list-item" key={systemRole}>
                  <View className="split-row">
                    <View className="admin-menu-title">
                      L{info.level} · {info.label}
                    </View>
                    {assigned && <View className="pill">当前账号</View>}
                  </View>
                  <View className="subtitle">{info.description}</View>
                </View>
              );
            })}
        </View>
      )}

      {!loading && canWrite && (
        <View className="form-section">
          <View className="section-heading">创建自定义角色</View>
          <View className="field-label">角色名称</View>
          <Input
            className="input"
            value={roleForm.name}
            placeholder="例如：宿舍分配审核员"
            onInput={(event) => setRoleForm({ ...roleForm, name: event.detail.value })}
          />
          <View className="field-label admin-field-label">权限范围</View>
          <View className="chip-list">
            {ADMIN_PERMISSION_CODES.map((permission) => (
              <Button
                className={`choice-chip ${roleForm.permissions.includes(permission) ? "selected" : ""}`}
                key={permission}
                onClick={() => togglePermission(permission)}
              >
                {permissionLabels[permission]}
              </Button>
            ))}
          </View>
          <Button className="button" loading={busy === "role-create"} onClick={() => void createRole()}>
            创建角色
          </Button>
        </View>
      )}

      {!loading && canWrite && (
        <View className="form-section">
          <View className="section-heading">邀请管理员</View>
          <View className="field-label">身份类型</View>
          <Picker
            mode="selector"
            range={["校园邮箱", "微信号"]}
            value={form.identifierType === "WECHAT" ? 1 : 0}
            onChange={(event) =>
              setForm({
                ...form,
                identifierType: Number(event.detail.value) === 1 ? "WECHAT" : "CAMPUS_EMAIL",
                identifier: ""
              })
            }
          >
            <View className="readonly-field">
              {form.identifierType === "CAMPUS_EMAIL" ? "校园邮箱" : "微信号"}
            </View>
          </Picker>
          <View className="field-label admin-field-label">显示名称</View>
          <Input
            className="input"
            value={form.displayName}
            onInput={(event) => setForm({ ...form, displayName: event.detail.value })}
          />
          <View className="field-label admin-field-label">
            {form.identifierType === "CAMPUS_EMAIL" ? "校园邮箱" : "微信号"}
          </View>
          <Input
            className="input"
            value={form.identifier}
            placeholder={
              form.identifierType === "CAMPUS_EMAIL"
                ? "八位学号@mail.sustech.edu.cn"
                : "用于核验管理员身份的微信号"
            }
            onInput={(event) => setForm({ ...form, identifier: event.detail.value })}
          />
          <View className="field-label admin-field-label">分配角色</View>
          <View className="chip-list">
            {roles.map((role) => (
              <Button
                className={`choice-chip ${selectedRoles.includes(role.id) ? "selected" : ""}`}
                key={role.id}
                onClick={() => toggleRole(role.id)}
              >
                {role.name}
              </Button>
            ))}
          </View>
          <View className="field-label admin-field-label">添加原因</View>
          <Input
            className="input"
            value={form.reason}
            onInput={(event) => setForm({ ...form, reason: event.detail.value })}
          />
          <Button className="button" loading={busy === "invite"} onClick={() => void invite()}>
            创建管理员邀请
          </Button>
          {activationCode && (
            <StatePanel tone="notice">
              一次性激活码：{activationCode}。请通过已确认的微信会话单独发送给受邀人。
            </StatePanel>
          )}
        </View>
      )}

      {!loading && (
        <View className="form-section">
          <View className="section-heading">管理员账号 · {accounts.length}</View>
          {accounts.map((account) => (
            <View className="admin-account" key={account.id}>
              <View className="split-row">
                <View>
                  <View className="admin-menu-title">
                    {account.displayName}{" "}
                    {account.isRoot ||
                    account.roles?.some((role: any) => role.systemRole === "SUPER_ADMIN")
                      ? "· 最高管理员"
                      : ""}
                  </View>
                  <View className="subtitle">
                    {account.identityMasked || account.username || "已绑定身份"} · {account.status}
                  </View>
                </View>
                <View className={`status-dot ${account.status === "ACTIVE" ? "ready" : ""}`} />
              </View>
              <View className="chip-list">
                {roles.map((role) => (
                  <Button
                    className={`choice-chip ${(accountRoles[account.id] ?? []).includes(role.id) ? "selected" : ""}`}
                    key={role.id}
                    disabled={!canWrite || account.isRoot}
                    onClick={() => toggleAccountRole(account.id, role.id)}
                  >
                    {role.name}
                  </Button>
                ))}
              </View>
              {canWrite && !account.isRoot && (
                <View className="action-row">
                  <Button
                    className="button compact secondary"
                    loading={busy === `roles-${account.id}`}
                    onClick={() => void saveRoles(account)}
                  >
                    保存角色
                  </Button>
                  <Button
                    className={`button compact ${account.status === "ACTIVE" ? "danger" : "secondary"}`}
                    loading={busy === `status-${account.id}`}
                    onClick={() => void changeStatus(account)}
                  >
                    {account.status === "ACTIVE" ? "停用" : "启用"}
                  </Button>
                </View>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default function AdminAccessPage() {
  return (
    <AdminGate title="管理员权限" permission="admin:roles:read">
      {(access) => <AccessManagement access={access} />}
    </AdminGate>
  );
}
