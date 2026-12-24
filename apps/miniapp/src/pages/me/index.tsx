import React from "react";
import Taro from "@tarojs/taro";
import { Button, View } from "@tarojs/components";
import { brand } from "@zhiren-hub/design-tokens";
import { LoadingBlock, PageHeader, StatePanel } from "../../components/ui";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";

const verificationLabels: Record<string, string> = {
  VERIFIED: "当届新生已认证",
  DEMO_VERIFIED: "演示身份已认证",
  UNVERIFIED: "未认证"
};

export default function MePage() {
  const logout = useAuthStore((state) => state.logout);
  const [me, setMe] = React.useState<any>(null);
  const [adminAccess, setAdminAccess] = React.useState<any>(null);
  const [error, setError] = React.useState("");
  const [deletionBusy, setDeletionBusy] = React.useState(false);

  React.useEffect(() => {
    Promise.allSettled([api.me(), api.adminAccess()]).then(([meResult, adminResult]) => {
      if (meResult.status === "fulfilled") setMe(meResult.value);
      else setError(meResult.reason instanceof Error ? meResult.reason.message : "加载失败");
      if (adminResult.status === "fulfilled") setAdminAccess(adminResult.value);
    });
  }, []);

  async function deletionRequest() {
    const result = await Taro.showModal({
      title: "申请删除账号",
      content: "提交后管理员会按项目数据管理规则处理账号及关联数据。",
      confirmText: "提交申请"
    });
    if (!result.confirm) return;
    setDeletionBusy(true);
    setError("");
    try {
      await api.deletionRequest();
      Taro.showToast({ title: "申请已提交", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "账号删除申请提交失败");
    } finally {
      setDeletionBusy(false);
    }
  }

  return (
    <View className="page">
      <PageHeader title={me?.user?.displayName ?? "我的"} subtitle={brand.unofficialNotice} />
      {!me && !error && <LoadingBlock rows={4} />}
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {me && (
        <View className="form-section">
          <View className="section-heading">身份状态</View>
          <View className="list-item">
            <View>新生认证</View>
            <View className="subtitle">
              {verificationLabels[me.studentProfile?.verificationStatus] ?? "未认证"} ·{" "}
              {me.studentProfile?.maskedPhone ?? "手机号未绑定"}
            </View>
          </View>
          <View className="list-item">
            <View>真实姓名</View>
            <View className="subtitle">{me.studentProfile?.realName ?? "认证后显示"}</View>
          </View>
          <View className="list-item">
            <View>书院</View>
            <View className="subtitle">{me.studentProfile?.residentialCollege ?? "未填写"}</View>
          </View>
        </View>
      )}

      <View className="form-section">
        <View className="section-heading">功能与设置</View>
        <View className="grid">
          {adminAccess?.isAdmin && (
            <Button
              className="button"
              onClick={() => Taro.navigateTo({ url: "/subpackages/admin/index/index" })}
            >
              管理与统计
            </Button>
          )}
          {!adminAccess?.isAdmin && adminAccess?.qualificationAvailable && (
            <Button
              className="button secondary"
              onClick={() => Taro.navigateTo({ url: "/subpackages/admin/activate/index" })}
            >
              管理员资格验证
            </Button>
          )}
          <Button
            className="button secondary"
            onClick={() => Taro.navigateTo({ url: "/subpackages/tools/profile/index" })}
          >
            资料与联系方式
          </Button>
          <Button
            className="button secondary"
            onClick={() => Taro.navigateTo({ url: "/subpackages/tools/about/index" })}
          >
            关于
          </Button>
          <Button
            className="button ghost"
            onClick={() => Taro.navigateTo({ url: "/subpackages/tools/user-agreement/index" })}
          >
            用户服务协议
          </Button>
          <Button
            className="button ghost"
            onClick={() => Taro.navigateTo({ url: "/subpackages/tools/privacy/index" })}
          >
            隐私保护指引
          </Button>
        </View>
      </View>

      <View className="form-section coming-soon-band">
        <View className="split-row">
          <View>
            <View className="section-heading">组织、文件与通用通知</View>
            <View className="section-description">当前版本暂不开放。</View>
          </View>
          <View className="pill">敬请期待</View>
        </View>
      </View>

      <View className="form-section">
        <View className="section-heading">账号操作</View>
        <Button
          className="button ghost"
          loading={deletionBusy}
          disabled={deletionBusy}
          onClick={() => void deletionRequest()}
        >
          提交账号删除请求
        </Button>
        <Button className="button danger" onClick={() => void logout()}>
          退出登录
        </Button>
      </View>
    </View>
  );
}
