import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, View } from "@tarojs/components";
import { LoadingBlock, PageHeader, SegmentedTabs, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";

type Mode = "root" | "invite" | "qualification";

export default function AdminActivationPage() {
  const [access, setAccess] = React.useState<any>(null);
  const [mode, setMode] = React.useState<Mode>("invite");
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [identityType, setIdentityType] = React.useState<"CAMPUS_EMAIL" | "WECHAT">("CAMPUS_EMAIL");
  const [identifier, setIdentifier] = React.useState("");
  const [testCode, setTestCode] = React.useState("");
  const [qualificationCode, setQualificationCode] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    api
      .adminAccess()
      .then((value) => {
        setAccess(value);
        if (value.bootstrapAvailable) setMode("root");
        else if (value.qualificationAvailable) setMode("qualification");
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "权限状态加载失败"))
      .finally(() => setLoading(false));
  }, []);

  async function requestCode() {
    setBusy("request");
    setError("");
    try {
      const result = await api.requestAdminBootstrapCode(email);
      setTestCode(result.testCode ?? "");
      Taro.showToast({ title: "验证码请求已受理", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "验证码发送失败");
    } finally {
      setBusy("");
    }
  }

  async function confirmRoot() {
    setBusy("confirm");
    setError("");
    try {
      await api.confirmAdminBootstrap(email, code);
      Taro.showToast({ title: "最高管理员已绑定", icon: "success" });
      await Taro.redirectTo({ url: "/subpackages/admin/index/index" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "管理员绑定失败");
    } finally {
      setBusy("");
    }
  }

  async function activateInvitation() {
    setBusy("activate");
    setError("");
    try {
      await api.activateAdminInvitation(identityType, identifier, code);
      Taro.showToast({ title: "管理员身份已激活", icon: "success" });
      await Taro.redirectTo({ url: "/subpackages/admin/index/index" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "管理员激活失败");
    } finally {
      setBusy("");
    }
  }

  async function activateQualification() {
    setBusy("qualification");
    setError("");
    try {
      await api.activateAdminQualification(qualificationCode.trim().toUpperCase());
      Taro.showToast({ title: "管理员资格已绑定", icon: "success" });
      await Taro.redirectTo({ url: "/subpackages/admin/index/index" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "资格码验证失败");
    } finally {
      setBusy("");
    }
  }

  if (loading)
    return (
      <View className="page">
        <PageHeader title="管理员激活" />
        <LoadingBlock rows={4} />
      </View>
    );

  if (access?.isAdmin)
    return (
      <View className="page">
        <PageHeader title="管理员激活" />
        <StatePanel tone="notice" actionLabel="进入管理页面" onAction={() => void Taro.redirectTo({ url: "/subpackages/admin/index/index" })}>
          当前微信已经绑定管理员身份。
        </StatePanel>
      </View>
    );

  const tabs = [
    ...(access?.bootstrapAvailable ? [{ value: "root" as const, label: "最高管理员" }] : []),
    ...(access?.qualificationAvailable
      ? [{ value: "qualification" as const, label: "资格码" }]
      : []),
    { value: "invite" as const, label: "受邀管理员" }
  ];

  return (
    <View className="page admin-page">
      <PageHeader title="管理员激活" subtitle="激活后，管理入口才会出现在“我的”页面。" />
      <SegmentedTabs value={mode} items={tabs} onChange={setMode} />
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {mode === "root" && access?.bootstrapAvailable && (
        <View className="form-section">
          <View className="section-heading">绑定最高管理员</View>
          <View className="section-description">
            使用部署配置中的最高管理员校园邮箱接收验证码，验证后绑定当前微信。
          </View>
          <View className="field-label">校园邮箱</View>
          <Input
            className="input"
            value={email}
            placeholder="八位学号@mail.sustech.edu.cn"
            onInput={(event) => setEmail(event.detail.value)}
          />
          <Button
            className="button secondary"
            loading={busy === "request"}
            disabled={Boolean(busy)}
            onClick={() => void requestCode()}
          >
            获取验证码
          </Button>
          {testCode && <View className="pill demo-badge">本地测试验证码：{testCode}</View>}
          <View className="field-label admin-field-label">验证码</View>
          <Input
            className="input"
            type="number"
            maxlength={6}
            value={code}
            onInput={(event) => setCode(event.detail.value)}
          />
          <Button
            className="button"
            loading={busy === "confirm"}
            disabled={Boolean(busy)}
            onClick={() => void confirmRoot()}
          >
            绑定当前微信
          </Button>
        </View>
      )}

      {mode === "invite" && (
        <View className="form-section">
          <View className="section-heading">激活管理员邀请</View>
          <View className="field-label">受邀身份</View>
          <Picker
            mode="selector"
            range={["校园邮箱", "微信号"]}
            value={identityType === "WECHAT" ? 1 : 0}
            onChange={(event) => {
              setIdentityType(Number(event.detail.value) === 1 ? "WECHAT" : "CAMPUS_EMAIL");
              setIdentifier("");
            }}
          >
            <View className="readonly-field">
              {identityType === "CAMPUS_EMAIL" ? "校园邮箱" : "微信号"}
            </View>
          </Picker>
          <Input
            className="input"
            value={identifier}
            placeholder={identityType === "CAMPUS_EMAIL" ? "受邀校园邮箱" : "受邀微信号"}
            onInput={(event) => setIdentifier(event.detail.value)}
          />
          <View className="field-label admin-field-label">六位激活码</View>
          <Input
            className="input"
            type="number"
            maxlength={6}
            value={code}
            onInput={(event) => setCode(event.detail.value)}
          />
          <Button
            className="button"
            loading={busy === "activate"}
            disabled={Boolean(busy)}
            onClick={() => void activateInvitation()}
          >
            激活并绑定当前微信
          </Button>
        </View>
      )}

      {mode === "qualification" && access?.qualificationAvailable && (
        <View className="form-section">
          <View className="section-heading">验证管理员资格码</View>
          <View className="section-description">
            资格码为一次性使用，仅授予预设业务角色；该角色不能新增、修改或提升其他管理员。
          </View>
          <View className="field-label">资格码</View>
          <Input
            className="input"
            value={qualificationCode}
            maxlength={20}
            placeholder="请输入管理员提供的资格码"
            onInput={(event) => setQualificationCode(event.detail.value.toUpperCase())}
          />
          <Button
            className="button"
            loading={busy === "qualification"}
            disabled={Boolean(busy) || qualificationCode.trim().length < 10}
            onClick={() => void activateQualification()}
          >
            验证并绑定当前微信
          </Button>
        </View>
      )}
    </View>
  );
}
