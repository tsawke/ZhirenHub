import React from "react";
import Taro, { useDidShow } from "@tarojs/taro";
import { Button, View } from "@tarojs/components";
import { brand } from "@zhiren-hub/design-tokens";
import {
  createDefaultRuntimeConfiguration,
  normalizeRuntimeConfiguration,
  type AppRuntimeConfiguration
} from "@zhiren-hub/contracts/runtime-config";
import { LoadingBlock, PageHeader, StatePanel } from "../../components/ui";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";

type HomeState = {
  me: any;
  verification: any;
  profile: any;
  invitations: any[];
  runtime: AppRuntimeConfiguration;
};

const initialState: HomeState = {
  me: null,
  verification: null,
  profile: null,
  invitations: [],
  runtime: createDefaultRuntimeConfiguration()
};

function runtimeText(value: string, cohort: string) {
  return value.replace(/\{cohort\}/gu, cohort);
}

export default function HomePage() {
  const user = useAuthStore((state) => state.user);
  const [data, setData] = React.useState<HomeState>(initialState);
  const [loading, setLoading] = React.useState(true);
  const [errors, setErrors] = React.useState<string[]>([]);

  async function load() {
    setLoading(true);
    setErrors([]);
    const entries = await Promise.allSettled([
      api.me(),
      api.freshmanVerification(),
      api.roommateProfile(),
      api.invitations(),
      api.appConfig()
    ]);
    const next: HomeState = { ...initialState };
    const nextErrors: string[] = [];
    const keys: Array<keyof HomeState | "appConfig"> = [
      "me",
      "verification",
      "profile",
      "invitations",
      "appConfig"
    ];
    entries.forEach((entry, index) => {
      const key = keys[index]!;
      if (entry.status === "fulfilled") {
        if (key === "appConfig")
          next.runtime = normalizeRuntimeConfiguration(
            (entry.value as any)?.runtime,
            (entry.value as any)?.currentCohort || "2026"
          );
        else next[key] = entry.value as never;
      } else nextErrors.push(entry.reason instanceof Error ? entry.reason.message : `${key} 加载失败`);
    });
    setData(next);
    setErrors([...new Set(nextErrors)]);
    setLoading(false);
  }

  useDidShow(() => {
    if (!user) {
      void Taro.reLaunch({ url: "/pages/login/index" });
      return;
    }
    void load();
  });

  const verified = Boolean(data.verification?.eligible);
  const profileStatus = data.profile?.status ?? "尚未建立";
  const pendingInvitations = data.invitations.filter(
    (invitation) => invitation.status === "PENDING" && invitation.recipientId === user?.id
  ).length;
  const cohort = data.verification?.verifiedCohort || data.runtime.cohort;
  const openItems = [...data.runtime.home.openItems]
    .filter((item) => item.enabled)
    .sort((left, right) => left.order - right.order);

  return (
    <View className="page">
      <PageHeader
        title={brand.chineseName}
        subtitle={user ? `你好，${user.displayName}` : brand.englishTagline}
      />
      {loading && <LoadingBlock rows={4} />}
      {errors.length > 0 && (
        <StatePanel tone="error" actionLabel="重试" onAction={() => void load()}>
          {errors.join("；")}
        </StatePanel>
      )}

      {data.runtime.maintenance.enabled && (
        <StatePanel tone="notice">
          {data.runtime.maintenance.title}：{data.runtime.maintenance.message}
        </StatePanel>
      )}

      {data.runtime.home.announcementEnabled && (
        <StatePanel tone="notice">
          {data.runtime.home.announcementTitle || "公告"}：{data.runtime.home.announcementBody}
        </StatePanel>
      )}

      {!loading && (
        <>
          <View className="form-section">
            <View className="split-row">
              <View>
                <View className="section-heading">{data.runtime.home.matchingTitle}</View>
                <View className="section-description">
                  {verified
                    ? runtimeText(data.runtime.home.verifiedDescription, cohort)
                    : runtimeText(data.runtime.home.unverifiedDescription, cohort)}
                </View>
              </View>
              <View className={`status-dot ${verified ? "ready" : ""}`} />
            </View>
            <View className="home-status-grid">
              <View>
                <View className="metric-value">{profileStatus}</View>
                <View className="subtitle">档案状态</View>
              </View>
              <View>
                <View className="metric-value">{pendingInvitations}</View>
                <View className="subtitle">待处理邀请</View>
              </View>
            </View>
            <Button
              className="button"
              disabled={data.runtime.maintenance.enabled}
              onClick={() => Taro.switchTab({ url: "/pages/matching/index" })}
            >
              {verified ? "进入匹配大厅" : "前往新生认证"}
            </Button>
          </View>

          <View className="form-section">
            <View className="section-heading">当前开放</View>
            {openItems.map((item) => (
              <View className="list-item" key={item.id}>
                <View>{item.title}</View>
                <View className="subtitle">{item.description}</View>
              </View>
            ))}
            {openItems.length === 0 && <StatePanel>当前没有开放中的匹配服务。</StatePanel>}
          </View>

          <View className="form-section coming-soon-band">
            <View className="split-row">
              <View>
                <View className="section-heading">{data.runtime.home.comingSoonTitle}</View>
                <View className="section-description">{data.runtime.home.comingSoonDescription}</View>
              </View>
              <View className="pill">敬请期待</View>
            </View>
          </View>
          <View className="subtitle home-notice">{brand.unofficialNotice}</View>
        </>
      )}
    </View>
  );
}
