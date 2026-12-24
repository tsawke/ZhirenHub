import React from "react";
import Taro from "@tarojs/taro";
import { Button, View } from "@tarojs/components";
import type { AdminPermissionCode, MiniappAdminAccess } from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, StatePanel } from "../../components/ui";
import { api } from "../../services/api";

export function hasAdminPermission(
  access: MiniappAdminAccess | null,
  permission: AdminPermissionCode
) {
  return Boolean(access?.isAdmin && access.permissions.includes(permission));
}

export function useAdminAccess() {
  const [access, setAccess] = React.useState<MiniappAdminAccess | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const reload = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAccess(await api.adminAccess());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "管理员权限加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  return { access, loading, error, reload };
}

export function AdminGate({
  title,
  permission,
  children
}: {
  title: string;
  permission?: AdminPermissionCode | AdminPermissionCode[];
  children: (access: MiniappAdminAccess) => React.ReactNode;
}) {
  const { access, loading, error, reload } = useAdminAccess();
  if (loading)
    return (
      <View className="page">
        <PageHeader title={title} subtitle="正在校验管理员权限" />
        <LoadingBlock rows={4} />
      </View>
    );
  if (error)
    return (
      <View className="page">
        <PageHeader title={title} />
        <StatePanel tone="error" actionLabel="重试" onAction={() => void reload()}>
          {error}
        </StatePanel>
      </View>
    );
  const requiredPermissions = permission
    ? Array.isArray(permission)
      ? permission
      : [permission]
    : [];
  const canEnter =
    Boolean(access?.isAdmin) &&
    (requiredPermissions.length === 0 ||
      requiredPermissions.some((item) => hasAdminPermission(access, item)));
  if (!access || !canEnter)
    return (
      <View className="page">
        <PageHeader title={title} />
        <StatePanel tone="error">当前微信账号没有访问此管理模块的权限。</StatePanel>
        <Button className="button secondary" onClick={() => Taro.navigateBack()}>
          返回
        </Button>
      </View>
    );
  return <>{children(access)}</>;
}

export function AdminPageActions({ onRefresh }: { onRefresh: () => void }) {
  return (
    <Button className="button compact secondary" onClick={onRefresh}>
      刷新
    </Button>
  );
}

export function formatAdminDate(value: unknown) {
  if (!value) return "-";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "-";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}`;
}

export function formatAdminPreciseDate(value: unknown) {
  if (!value) return "-";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "-";
  const beijing = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (part: number, length = 2) => String(part).padStart(length, "0");
  return `${beijing.getUTCFullYear()}-${pad(beijing.getUTCMonth() + 1)}-${pad(
    beijing.getUTCDate()
  )} ${pad(beijing.getUTCHours())}:${pad(beijing.getUTCMinutes())}:${pad(
    beijing.getUTCSeconds()
  )}.${pad(beijing.getUTCMilliseconds(), 3)}`;
}
