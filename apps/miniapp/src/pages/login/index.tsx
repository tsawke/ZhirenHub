import React from "react";
import Taro from "@tarojs/taro";
import { Button, Checkbox, CheckboxGroup, Text, View } from "@tarojs/components";
import { brand } from "@zhiren-hub/design-tokens";
import {
  PRIVACY_POLICY_VERSION,
  USER_SERVICE_AGREEMENT_VERSION
} from "@zhiren-hub/contracts";
import { api } from "../../services/api";
import { isCloudBaseWeapp as shouldUseCloudBaseLogin } from "../../services/cloudbase";
import { useAuthStore } from "../../store/auth";
import { PageHeader, StatePanel } from "../../components/ui";

export default function LoginPage() {
  const login = useAuthStore((state) => state.login);
  const cloudLogin = useAuthStore((state) => state.cloudLogin);
  const [personas, setPersonas] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [agreed, setAgreed] = React.useState(false);
  const [verificationMethods, setVerificationMethods] = React.useState({
    idCard: true,
    campusEmail: true,
    activationCode: true,
    manualReview: true
  });
  const isCloudBaseWeapp = shouldUseCloudBaseLogin();

  React.useEffect(() => {
    if (isCloudBaseWeapp) {
      api
        .appConfig()
        .then((config) => {
          if (config?.verificationMethods) setVerificationMethods(config.verificationMethods);
        })
        .catch(() => undefined)
        .finally(() => setLoading(false));
      return;
    }

    let mounted = true;
    api
      .personas()
      .then((items) => {
        if (mounted) setPersonas(items);
      })
      .catch((err) => {
        if (mounted) setError(err.message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isCloudBaseWeapp]);

  async function choosePersona(personaId: string) {
    setError("");
    setLoading(true);
    try {
      await login(personaId);
      Taro.reLaunch({ url: "/pages/home/index" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  async function enterWithWeChat() {
    if (!agreed) {
      Taro.showToast({ title: "请先阅读并同意协议", icon: "none" });
      return;
    }
    setError("");
    setLoading(true);
    try {
      await new Promise<void>((resolve, reject) => {
        Taro.requirePrivacyAuthorize({
          success: () => resolve(),
          fail: () => reject(new Error("请同意微信隐私保护指引后再登录"))
        });
      });
      await cloudLogin({
        userServiceAgreementVersion: USER_SERVICE_AGREEMENT_VERSION,
        privacyPolicyVersion: PRIVACY_POLICY_VERSION
      });
      Taro.reLaunch({ url: "/pages/home/index" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "微信身份登录失败");
    } finally {
      setLoading(false);
    }
  }

  function updateAgreement(value: unknown) {
    const selected = Array.isArray(value) ? value.map(String) : [String(value || "")];
    const nextAgreed = selected.includes("accepted");
    setAgreed(nextAgreed);
    if (nextAgreed) setError("");
  }

  return (
    <View className="page">
      <View className="brand-row">
        <View className="brand-mark" />
        <PageHeader title={brand.chineseName} subtitle={brand.tagline} />
      </View>

      <View className="card">
        <View className="section-title">{isCloudBaseWeapp ? "微信身份入口" : "本地预览入口"}</View>
        <View className="subtitle">{brand.unofficialNotice}</View>
        {!isCloudBaseWeapp && <View className="pill demo-badge">本地预览</View>}
        <View className="subtitle">
          {isCloudBaseWeapp
            ? verificationMethods.idCard
              ? "进入后优先使用姓名和身份证号核验新生名单，也可使用激活码、校园邮箱或管理员人工复核。"
              : "进入后可通过新生激活码、校园邮箱或管理员人工复核完成认证。"
            : "选择测试身份进入预览。"}
        </View>
        {isCloudBaseWeapp && (
          <CheckboxGroup className="legal-consent" onChange={(event) => updateAgreement(event.detail.value)}>
            <Checkbox value="accepted" checked={agreed} color="#1F6F5F" />
            <Text>我已阅读并同意</Text>
            <Text
              className="text-link"
              onClick={() => Taro.navigateTo({ url: "/subpackages/tools/user-agreement/index" })}
            >
              《用户服务协议》
            </Text>
            <Text>和</Text>
            <Text
              className="text-link"
              onClick={() => Taro.navigateTo({ url: "/subpackages/tools/privacy/index" })}
            >
              《隐私保护指引》
            </Text>
          </CheckboxGroup>
        )}
        {isCloudBaseWeapp && (
          <Button className="button full-button" disabled={loading || !agreed} onClick={enterWithWeChat}>
            微信身份进入
          </Button>
        )}
      </View>

      {loading && (
        <View className="empty">{isCloudBaseWeapp ? "正在准备登录..." : "正在加载测试身份..."}</View>
      )}
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {!isCloudBaseWeapp &&
        !loading &&
        personas.map((persona) => (
          <View className="card" key={persona.id}>
            <View className="split-row">
              <View>
                <View className="section-title">{persona.displayName}</View>
                <View className="subtitle">
                  {persona.label} · {persona.description}
                </View>
              </View>
              <Button className="button" disabled={loading} onClick={() => choosePersona(persona.id)}>
                进入
              </Button>
            </View>
          </View>
        ))}
    </View>
  );
}
