import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Textarea, View } from "@tarojs/components";
import type { MiniappAdminAccess } from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, SegmentedTabs, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, formatAdminDate, hasAdminPermission } from "../shared";

type CodeFilter = "ALL" | "ACTIVE" | "USED" | "REVOKED" | "EXPIRED";

const statusLabels: Record<string, string> = {
  ACTIVE: "可使用",
  USED: "已使用",
  REVOKED: "已撤销",
  EXPIRED: "已过期"
};

function FreshmanCodes({ access }: { access: MiniappAdminAccess }) {
  const canWrite = hasAdminPermission(access, "admin:students:write");
  const [filter, setFilter] = React.useState<CodeFilter>("ALL");
  const [codes, setCodes] = React.useState<any[]>([]);
  const [realName, setRealName] = React.useState("");
  const [studentNumber, setStudentNumber] = React.useState("");
  const [expiresInDays, setExpiresInDays] = React.useState("30");
  const [reason, setReason] = React.useState("");
  const [revokeReasons, setRevokeReasons] = React.useState<Record<string, string>>({});
  const [generatedCode, setGeneratedCode] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setCodes(await api.adminFreshmanActivationCodes(filter));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "新生激活码列表加载失败");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function createCode() {
    setBusy("create");
    setError("");
    setGeneratedCode("");
    try {
      const result = await api.adminCreateFreshmanActivationCode({
        realName,
        studentNumber,
        expiresInDays: Number(expiresInDays),
        reason
      });
      setGeneratedCode(result.activationCode || "");
      setReason("");
      await load();
      Taro.showToast({ title: "激活码已生成", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "新生激活码生成失败");
    } finally {
      setBusy("");
    }
  }

  async function revokeCode(item: any) {
    const codeId = item.id ?? item._id;
    const revokeReason = String(revokeReasons[codeId] || "").trim();
    if (revokeReason.length < 4) {
      Taro.showToast({ title: "请填写至少 4 个字的撤销原因", icon: "none" });
      return;
    }
    const confirmation = await Taro.showModal({
      title: "撤销新生激活码",
      content: `撤销后，${item.realName} 将不能再使用该代码认证。`,
      confirmText: "确认撤销"
    });
    if (!confirmation.confirm) return;
    setBusy(codeId);
    setError("");
    try {
      await api.adminRevokeFreshmanActivationCode(codeId, revokeReason);
      await load();
      Taro.showToast({ title: "激活码已撤销", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "撤销失败");
    } finally {
      setBusy("");
    }
  }

  return (
    <View className="page admin-page">
      <PageHeader
        title="新生激活码"
        subtitle="为无法使用手机号或校园邮箱的新生生成一次性备用凭证。"
      />

      {canWrite && (
        <View className="form-section">
          <View className="section-heading">生成新生激活码</View>
          <View className="section-description">
            姓名与学号将写入新生资格数据库；同一学号新生成代码时，旧的未使用代码会自动撤销。
          </View>
          <View className="field-label">真实姓名</View>
          <Input
            className="input"
            maxlength={30}
            value={realName}
            placeholder="新生名单中的真实姓名"
            onInput={(event) => setRealName(event.detail.value.trim())}
          />
          <View className="field-label">2026 级学号</View>
          <Input
            className="input"
            type="number"
            maxlength={8}
            value={studentNumber}
            placeholder="1261xxxx"
            onInput={(event) =>
              setStudentNumber(event.detail.value.replace(/\D/gu, "").slice(0, 8))
            }
          />
          <View className="field-label">有效天数</View>
          <SegmentedTabs
            value={expiresInDays}
            items={[
              { value: "7", label: "7 天" },
              { value: "30", label: "30 天" },
              { value: "90", label: "90 天" }
            ]}
            onChange={setExpiresInDays}
          />
          <View className="field-label">生成原因</View>
          <Textarea
            className="textarea"
            maxlength={300}
            value={reason}
            placeholder="例如：新生无法使用微信绑定手机号和校园邮箱"
            onInput={(event) => setReason(event.detail.value)}
          />
          <Button
            className="button full-button"
            loading={busy === "create"}
            disabled={
              Boolean(busy) ||
              realName.length < 2 ||
              !/^1261\d{4}$/u.test(studentNumber) ||
              reason.trim().length < 4
            }
            onClick={() => void createCode()}
          >
            生成一次性激活码
          </Button>
          {generatedCode && (
            <StatePanel tone="notice">
              <View className="section-heading">{generatedCode}</View>
              <View>明文仅在本次生成后显示，请通过已确认的私密渠道发送给本人。</View>
              <Button
                className="button compact secondary"
                onClick={() => Taro.setClipboardData({ data: generatedCode })}
              >
                复制激活码
              </Button>
            </StatePanel>
          )}
        </View>
      )}

      <View className="form-section">
        <View className="section-heading">代码记录</View>
        <SegmentedTabs
          value={filter}
          items={[
            { value: "ALL", label: "全部" },
            { value: "ACTIVE", label: "可用" },
            { value: "USED", label: "已用" },
            { value: "REVOKED", label: "撤销" }
          ]}
          onChange={setFilter}
        />
        {loading && <LoadingBlock rows={4} />}
        {error && <StatePanel tone="error">{error}</StatePanel>}
        {!loading && codes.length === 0 && <StatePanel>当前筛选条件下没有激活码。</StatePanel>}
        {!loading &&
          codes.map((item) => {
            const codeId = item.id ?? item._id;
            return (
              <View className="list-item" key={codeId}>
                <View className="split-row">
                  <View>
                    <View className="section-heading">{item.realName}</View>
                    <View className="subtitle">学号 {item.studentNumber}</View>
                  </View>
                  <View className="pill">{statusLabels[item.status] || item.status}</View>
                </View>
                <View className="subtitle">生成：{formatAdminDate(item.createdAt)}</View>
                <View className="subtitle">失效：{formatAdminDate(item.expiresAt)}</View>
                {item.status === "ACTIVE" && canWrite && (
                  <>
                    <Input
                      className="input"
                      maxlength={300}
                      value={revokeReasons[codeId] || ""}
                      placeholder="填写撤销原因"
                      onInput={(event) =>
                        setRevokeReasons((current) => ({
                          ...current,
                          [codeId]: event.detail.value
                        }))
                      }
                    />
                    <Button
                      className="button compact danger"
                      loading={busy === codeId}
                      disabled={Boolean(busy)}
                      onClick={() => void revokeCode(item)}
                    >
                      撤销
                    </Button>
                  </>
                )}
              </View>
            );
          })}
      </View>
    </View>
  );
}

export default function FreshmanCodesPage() {
  return (
    <AdminGate title="新生激活码" permission="admin:students:read">
      {(access) => <FreshmanCodes access={access} />}
    </AdminGate>
  );
}
