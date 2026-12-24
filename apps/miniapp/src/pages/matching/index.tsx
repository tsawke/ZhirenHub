import React from "react";
import Taro, { useDidShow, useReachBottom } from "@tarojs/taro";
import { Button, Input, Textarea, View } from "@tarojs/components";
import { formatTimeRange, optionLabel } from "@zhiren-hub/contracts/questionnaire";
import type { DormClaimAvailability } from "@zhiren-hub/contracts/types";
import {
  createDefaultRuntimeConfiguration,
  normalizeRuntimeConfiguration,
  type AppRuntimeConfiguration
} from "@zhiren-hub/contracts/runtime-config";
import { LoadingBlock, PageHeader, SegmentedTabs, StatePanel } from "../../components/ui";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";

type Tab = "profile" | "recommendations" | "invitations" | "groups" | "saved";
type VerificationMode = "idCard" | "activation" | "email" | "manual";

function cloudTimestampMillis(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "object") {
    const timestamp = value as {
      $date?: string | number;
      seconds?: number;
      _seconds?: number;
      nanoseconds?: number;
      _nanoseconds?: number;
    };
    if (timestamp.$date !== undefined) return cloudTimestampMillis(timestamp.$date);
    const seconds = timestamp.seconds ?? timestamp._seconds;
    if (typeof seconds === "number")
      return seconds * 1000 + Math.floor((timestamp.nanoseconds ?? timestamp._nanoseconds ?? 0) / 1_000_000);
  }
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? null : parsed;
}

function formatCloudTimestamp(value: unknown) {
  const milliseconds = cloudTimestampMillis(value);
  if (milliseconds === null) return "时间待同步";
  const beijing = new Date(milliseconds + 8 * 60 * 60 * 1000);
  const pad = (part: number, length = 2) => String(part).padStart(length, "0");
  return `${beijing.getUTCFullYear()}-${pad(beijing.getUTCMonth() + 1)}-${pad(beijing.getUTCDate())} ${pad(
    beijing.getUTCHours()
  )}:${pad(beijing.getUTCMinutes())}:${pad(beijing.getUTCSeconds())}.${pad(
    beijing.getUTCMilliseconds(),
    3
  )}`;
}

function FreshmanGate({
  status,
  runtime,
  onVerified
}: {
  status: any;
  runtime: AppRuntimeConfiguration;
  onVerified: (status: any) => void;
}) {
  const [mode, setMode] = React.useState<VerificationMode>("idCard");
  const [realName, setRealName] = React.useState("");
  const [idCardNumber, setIdCardNumber] = React.useState("");
  const [studentNumber, setStudentNumber] = React.useState("");
  const [code, setCode] = React.useState("");
  const [activationCode, setActivationCode] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [seconds, setSeconds] = React.useState(0);
  const [testCode, setTestCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const verificationTabs = React.useMemo<Array<{ value: VerificationMode; label: string }>>(
    () => [
      ...(runtime.verification.idCardEnabled && status?.availableMethods?.idCard !== false
        ? [{ value: "idCard" as const, label: "身份证" }]
        : []),
      ...(runtime.verification.activationCodeEnabled
        ? [{ value: "activation" as const, label: "激活码" }]
        : []),
      ...(runtime.verification.campusEmailEnabled ? [{ value: "email" as const, label: "校园邮箱" }] : []),
      ...(runtime.verification.manualReviewEnabled ? [{ value: "manual" as const, label: "人工复核" }] : [])
    ],
    [
      runtime.verification.activationCodeEnabled,
      runtime.verification.campusEmailEnabled,
      runtime.verification.idCardEnabled,
      runtime.verification.manualReviewEnabled,
      status?.availableMethods?.idCard
    ]
  );
  const modeEnabled = verificationTabs.some((item) => item.value === mode);

  React.useEffect(() => {
    if (!modeEnabled && verificationTabs[0]) setMode(verificationTabs[0].value);
  }, [modeEnabled, verificationTabs]);

  React.useEffect(() => {
    if (seconds <= 0) return undefined;
    const timer = setTimeout(() => setSeconds((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function verifyIdCard() {
    setBusy(true);
    setError("");
    try {
      onVerified(await api.verifyFreshmanIdCard(realName, idCardNumber));
      Taro.showToast({ title: "新生身份已验证", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "身份证认证失败");
    } finally {
      setBusy(false);
    }
  }

  async function requestEmailCode() {
    setBusy(true);
    setError("");
    try {
      const result = await api.requestFreshmanEmailCode(realName, studentNumber);
      setSent(true);
      setSeconds(result.resendAfterSeconds ?? 60);
      setTestCode(result.testCode ?? "");
      Taro.showToast({ title: "邮件验证码请求已受理", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "邮件验证码发送失败");
    } finally {
      setBusy(false);
    }
  }

  async function confirmEmail() {
    setBusy(true);
    setError("");
    try {
      onVerified(await api.confirmFreshmanEmailCode(realName, studentNumber, code));
      Taro.showToast({ title: "新生身份已验证", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "校园邮箱认证失败");
    } finally {
      setBusy(false);
    }
  }

  async function activateWithCode() {
    setBusy(true);
    setError("");
    try {
      onVerified(await api.activateFreshmanCode(realName, activationCode));
      Taro.showToast({ title: "新生身份已验证", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "新生激活码认证失败");
    } finally {
      setBusy(false);
    }
  }

  async function submitManualReview() {
    const normalizedName = realName.trim();
    const normalizedReason = reason.trim();
    if (normalizedName.length < 2) {
      setError("请填写名单中的真实姓名");
      return;
    }
    if (!/^1261\d{4}$/u.test(studentNumber)) {
      setError("请填写 2026 级八位学号（1261xxxx）");
      return;
    }
    if (normalizedReason.length < 8) {
      setError("请用至少 8 个字简要说明无法自助认证的原因");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.requestFreshmanManualReview(normalizedName, studentNumber, normalizedReason);
      onVerified(await api.freshmanVerification());
      Taro.showToast({ title: "人工复核申请已提交", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "人工复核申请提交失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="form-section">
      <View className="section-heading">当届新生认证</View>
      <View className="section-description">
        {runtime.verification.guidance.replace(/\{cohort\}/gu, status?.currentCohort ?? runtime.cohort)}
      </View>
      {status?.review && ["PENDING", "REVIEWING"].includes(status.review.status) && (
        <StatePanel tone="notice">人工复核申请正在处理中。你也可以使用其他可用方式完成认证。</StatePanel>
      )}
      {status?.review?.status === "REJECTED" && status.review.reviewNote && (
        <StatePanel tone="error">上次复核未通过：{status.review.reviewNote}</StatePanel>
      )}
      <View className="label">真实姓名</View>
      <Input
        className="input"
        value={realName}
        maxlength={30}
        placeholder="请输入名单中的姓名"
        onInput={(event) => setRealName(event.detail.value.trim())}
      />

      {verificationTabs.length > 0 ? (
        <SegmentedTabs
          value={mode}
          items={verificationTabs}
          onChange={(nextMode) => {
            setMode(nextMode);
            setError("");
          }}
        />
      ) : (
        <StatePanel tone="notice">新生自助认证暂未开放，请联系管理员。</StatePanel>
      )}

      {modeEnabled && mode === "idCard" && (
        <>
          <View className="section-description">
            姓名和身份证号须与管理员导入的新生名单一致。身份证原文仅用于本次核验，不会保存。
          </View>
          <View className="label">身份证号</View>
          <Input
            className="input"
            value={idCardNumber}
            password
            maxlength={18}
            placeholder="18 位居民身份证号"
            onInput={(event) =>
              setIdCardNumber(
                event.detail.value
                  .toUpperCase()
                  .replace(/[^\dX]/gu, "")
                  .slice(0, 18)
              )
            }
          />
          <Button
            className="button full-button"
            loading={busy}
            disabled={busy || realName.length < 2 || !/^\d{17}[\dX]$/u.test(idCardNumber)}
            onClick={() => void verifyIdCard()}
          >
            核验并绑定当前微信
          </Button>
        </>
      )}

      {modeEnabled && mode === "activation" && (
        <>
          <View className="section-description">
            激活码是管理员为特定新生生成的一次性备用凭证。验证成功后将绑定当前微信，不能转让或重复使用。
          </View>
          {status?.availableMethods?.activationCode === false ? (
            <StatePanel tone="error">激活码认证暂不可用，请改用其他认证方式。</StatePanel>
          ) : (
            <>
              <View className="label">新生激活码</View>
              <Input
                className="input"
                value={activationCode}
                maxlength={22}
                placeholder="ZH26-XXXX-XXXX-XXXX"
                onInput={(event) =>
                  setActivationCode(
                    event.detail.value
                      .toUpperCase()
                      .replace(/[^A-HJ-NP-Z2-9-]/gu, "")
                      .slice(0, 22)
                  )
                }
              />
              <Button
                className="button full-button"
                loading={busy}
                disabled={busy || realName.length < 2 || activationCode.replace(/[\s-]/gu, "").length !== 16}
                onClick={() => void activateWithCode()}
              >
                使用激活码认证
              </Button>
            </>
          )}
        </>
      )}

      {modeEnabled && (mode === "email" || mode === "manual") && (
        <>
          <View className="label">学号</View>
          <Input
            className="input"
            type="number"
            value={studentNumber}
            maxlength={8}
            placeholder="1261xxxx"
            onInput={(event) => setStudentNumber(event.detail.value.replace(/\D/gu, "").slice(0, 8))}
          />
        </>
      )}

      {modeEnabled && mode === "email" && (
        <>
          <View className="section-description">
            验证码将发送至 {studentNumber || "1261xxxx"}@mail.sustech.edu.cn。
          </View>
          {status?.availableMethods?.campusEmail === false ? (
            <StatePanel tone="error">校园邮箱认证暂不可用，请改用其他认证方式。</StatePanel>
          ) : (
            <Button
              className="button secondary"
              loading={busy && !sent}
              disabled={busy || seconds > 0 || realName.length < 2 || studentNumber.length !== 8}
              onClick={() => void requestEmailCode()}
            >
              {seconds > 0 ? `${seconds} 秒后可重发` : "发送校园邮箱验证码"}
            </Button>
          )}
          {sent && (
            <>
              <View className="label">邮箱验证码</View>
              <Input
                className="input"
                type="number"
                value={code}
                maxlength={6}
                placeholder="6 位验证码"
                onInput={(event) => setCode(event.detail.value.replace(/\D/gu, "").slice(0, 6))}
              />
              {testCode && <View className="pill demo-badge">本地测试验证码：{testCode}</View>}
              <Button
                className="button"
                loading={busy}
                disabled={busy || code.length !== 6}
                onClick={() => void confirmEmail()}
              >
                确认新生身份
              </Button>
            </>
          )}
        </>
      )}

      {modeEnabled && mode === "manual" && (
        <>
          <View className="label">无法自助认证的原因</View>
          <Textarea
            className="textarea"
            value={reason}
            maxlength={500}
            placeholder="例如：微信绑定手机号与名单不一致，且暂时无法登录校园邮箱。请勿填写身份证号、家庭住址或医疗信息。"
            onInput={(event) => setReason(event.detail.value)}
          />
          <View className="section-description">请至少填写 8 个字，当前 {reason.trim().length} 个字。</View>
          <View className="section-description">管理员核验姓名、学号和新生身份后处理申请。</View>
          <Button
            className="button full-button"
            loading={busy}
            disabled={busy}
            onClick={() => void submitManualReview()}
          >
            提交人工复核
          </Button>
        </>
      )}
      {error && <StatePanel tone="error">{error}</StatePanel>}
    </View>
  );
}

const invitationStatus: Record<string, string> = {
  PENDING: "待处理",
  ACCEPTED: "已接受",
  REJECTED: "已拒绝",
  WITHDRAWN: "已撤回"
};

const profileStatus: Record<string, string> = {
  DRAFT: "草稿",
  PUBLISHED: "已发布",
  PAUSED: "已暂停",
  DELETED: "已删除"
};

const contactLabels: Record<string, string> = {
  WECHAT: "微信",
  QQ: "QQ",
  PHONE: "电话",
  OTHER: "其他"
};

export default function MatchingPage() {
  const currentUser = useAuthStore((state) => state.user);
  const [tab, setTab] = React.useState<Tab>("profile");
  const [verification, setVerification] = React.useState<any>(null);
  const [consented, setConsented] = React.useState(false);
  const [profile, setProfile] = React.useState<any>(null);
  const [recommendations, setRecommendations] = React.useState<any[]>([]);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [hasMore, setHasMore] = React.useState(false);
  const [recommendationTotal, setRecommendationTotal] = React.useState(0);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [invitations, setInvitations] = React.useState<any[]>([]);
  const [favorites, setFavorites] = React.useState<any[]>([]);
  const [blocks, setBlocks] = React.useState<any[]>([]);
  const [groupResult, setGroupResult] = React.useState<any>(null);
  const [dormAvailability, setDormAvailability] = React.useState<DormClaimAvailability | null>(null);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [panelLoading, setPanelLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busyAction, setBusyAction] = React.useState("");
  const [studentQuery, setStudentQuery] = React.useState("");
  const [studentResults, setStudentResults] = React.useState<any[]>([]);
  const [studentSearchBusy, setStudentSearchBusy] = React.useState(false);
  const [studentSearchAttempted, setStudentSearchAttempted] = React.useState(false);
  const [runtime, setRuntime] = React.useState<AppRuntimeConfiguration>(createDefaultRuntimeConfiguration());
  const acceptedUserIds = React.useMemo(() => {
    const userId = currentUser?.id;
    if (!userId) return new Set<string>();
    return new Set(
      invitations
        .filter((invitation) => invitation.status === "ACCEPTED" && !invitation.joinedGroupId)
        .map((invitation) =>
          invitation.requesterId === userId ? invitation.recipientId : invitation.requesterId
        )
        .filter(Boolean)
    );
  }, [currentUser?.id, invitations]);

  async function bootstrap() {
    setLoading(true);
    setError("");
    const [verificationResult, consentResult, profileResult, configResult] = await Promise.allSettled([
      api.freshmanVerification(),
      api.consents(),
      api.roommateProfile(),
      api.appConfig()
    ]);
    if (verificationResult.status === "fulfilled") setVerification(verificationResult.value);
    else
      setError(
        verificationResult.reason instanceof Error ? verificationResult.reason.message : "认证状态加载失败"
      );
    if (consentResult.status === "fulfilled") {
      setConsented(
        consentResult.value.some(
          (item: any) => item.policyKey === "roommate_matching" && item.acceptedAt && !item.revokedAt
        )
      );
    }
    if (profileResult.status === "fulfilled") setProfile(profileResult.value);
    if (configResult.status === "fulfilled")
      setRuntime(
        normalizeRuntimeConfiguration(
          configResult.value?.runtime,
          configResult.value?.currentCohort || "2026"
        )
      );
    setLoading(false);
  }

  useDidShow(() => {
    void Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
    void bootstrap();
  });

  useReachBottom(() => {
    if (runtime.matching.lobbyEnabled && tab === "recommendations" && hasMore && !loadingMore)
      void loadMoreRecommendations();
  });

  async function loadRecommendations(reset = true) {
    const result = await api.recommendations(
      reset ? undefined : (nextCursor ?? undefined),
      runtime.matching.lobbyPageSize
    );
    const items = (Array.isArray(result) ? result : (result.items ?? [])).sort(
      (left: any, right: any) => right.score - left.score
    );
    setRecommendations((current) => {
      const merged = reset ? items : [...current, ...items];
      return [...new Map(merged.map((item: any) => [item.candidateId, item])).values()].sort(
        (left: any, right: any) => right.score - left.score
      );
    });
    setNextCursor(Array.isArray(result) ? null : (result.nextCursor ?? null));
    setHasMore(Array.isArray(result) ? false : Boolean(result.hasMore));
    setRecommendationTotal(Array.isArray(result) ? items.length : (result.total ?? items.length));
  }

  async function loadMoreRecommendations() {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      await loadRecommendations(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "更多推荐加载失败");
    } finally {
      setLoadingMore(false);
    }
  }

  async function loadTab(nextTab: Tab) {
    if (!verification?.eligible || !consented) return;
    setPanelLoading(true);
    setError("");
    try {
      if (nextTab === "recommendations") await loadRecommendations(true);
      if (nextTab === "invitations") setInvitations(await api.invitations());
      if (nextTab === "groups") {
        const [groupResult, invitationResult, availabilityResult] = await Promise.allSettled([
          api.groups(),
          api.invitations(),
          api.dormAvailability()
        ]);
        if (groupResult.status === "rejected") throw groupResult.reason;
        if (invitationResult.status === "rejected") throw invitationResult.reason;
        setGroupResult(groupResult.value[0] ?? null);
        setInvitations(invitationResult.value);
        if (availabilityResult.status === "fulfilled") setDormAvailability(availabilityResult.value);
        if (recommendations.length === 0) await loadRecommendations(true);
      }
      if (nextTab === "saved") {
        const [favoriteResult, blockResult] = await Promise.allSettled([
          runtime.matching.favoritesEnabled ? api.favorites() : Promise.resolve([]),
          api.blocks()
        ]);
        if (favoriteResult.status === "fulfilled") setFavorites(favoriteResult.value);
        if (blockResult.status === "fulfilled") setBlocks(blockResult.value);
        const failures = [
          favoriteResult.status === "rejected" ? "收藏列表" : "",
          blockResult.status === "rejected" ? "不再匹配列表" : ""
        ].filter(Boolean);
        if (failures.length) throw new Error(`${failures.join("、")}加载失败`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "加载失败");
    } finally {
      setPanelLoading(false);
    }
  }

  function chooseTab(nextTab: Tab) {
    setTab(nextTab);
    void loadTab(nextTab);
  }

  React.useEffect(() => {
    if (tab !== "groups" || !verification?.eligible || !consented) return undefined;
    const refreshAvailability = () => {
      void api
        .dormAvailability()
        .then(setDormAvailability)
        .catch(() => undefined);
    };
    refreshAvailability();
    const timer = setInterval(refreshAvailability, 10_000);
    return () => clearInterval(timer);
  }, [consented, tab, verification?.eligible]);

  async function agree() {
    setBusyAction("consent");
    setError("");
    try {
      await api.consent("roommate_matching");
      setConsented(true);
      setTab("profile");
      Taro.showToast({ title: "匹配规则已同意", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "匹配规则确认失败");
    } finally {
      setBusyAction("");
    }
  }

  async function publish() {
    setBusyAction("publish");
    try {
      setProfile(await api.publishRoommateProfile());
      Taro.showToast({ title: "档案已发布", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "发布失败");
    } finally {
      setBusyAction("");
    }
  }

  async function pause() {
    const result = await Taro.showModal({
      title: "暂停匹配",
      content: "暂停后不会继续出现在新推荐中，档案仍会保留。",
      confirmText: "暂停"
    });
    if (!result.confirm) return;
    setBusyAction("pause");
    setError("");
    try {
      setProfile(await api.pauseRoommateProfile());
      Taro.showToast({ title: "匹配已暂停", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "暂停失败");
    } finally {
      setBusyAction("");
    }
  }

  async function removeProfile() {
    const result = await Taro.showModal({
      title: "删除匹配档案",
      content: "档案将退出大厅并停止推荐。之后仍可重新创建，已锁定分组不会自动解散。",
      confirmText: "确认删除"
    });
    if (!result.confirm) return;
    setBusyAction("delete-profile");
    setError("");
    try {
      await api.deleteRoommateProfile();
      setProfile(null);
      setRecommendations([]);
      setFavorites([]);
      Taro.showToast({ title: "档案已删除", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "删除档案失败");
    } finally {
      setBusyAction("");
    }
  }

  async function invite(userId: string) {
    setBusyAction(`invite-${userId}`);
    try {
      await api.invite(userId, "你好，我觉得我们的作息和宿舍偏好比较接近，可以互相了解一下。");
      Taro.showToast({ title: "邀请已发送", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "邀请发送失败");
    } finally {
      setBusyAction("");
    }
  }

  async function searchStudent() {
    const query = studentQuery.trim();
    if (query.length < 2) return Taro.showToast({ title: "请输入完整姓名或手机号", icon: "none" });
    setStudentSearchAttempted(true);
    setStudentSearchBusy(true);
    setError("");
    try {
      setStudentResults(await api.searchRoommateStudent(query));
    } catch (caught) {
      setStudentResults([]);
      setError(caught instanceof Error ? caught.message : "同学搜索失败");
    } finally {
      setStudentSearchBusy(false);
    }
  }

  function openStudentDetail(userId: string) {
    Taro.navigateTo({ url: `/subpackages/matching/detail/index?userId=${userId}` });
  }

  async function changeInvitation(id: string, action: "accept" | "reject" | "withdraw") {
    setBusyAction(`${action}-${id}`);
    setError("");
    try {
      if (action === "accept") await api.acceptInvitation(id);
      else if (action === "reject") await api.rejectInvitation(id);
      else await api.withdrawInvitation(id);
      setInvitations(await api.invitations());
      Taro.showToast({
        title: action === "accept" ? "邀请已接受" : action === "reject" ? "邀请已拒绝" : "邀请已撤回",
        icon: "success"
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "邀请操作失败");
    } finally {
      setBusyAction("");
    }
  }

  function toggleSelected(userId: string) {
    setSelected((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : current.length < 4
          ? [...current, userId]
          : current
    );
  }

  async function createGroup() {
    if (selected.length < 1) return Taro.showToast({ title: "至少选择 1 位同学", icon: "none" });
    setBusyAction("group");
    try {
      const result = await api.createGroup(selected, "我的舍友小组");
      setGroupResult(result);
      setInvitations(await api.invitations());
      setSelected([]);
      Taro.showToast({ title: "小组已创建", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "建组失败");
    } finally {
      setBusyAction("");
    }
  }

  async function lockGroup() {
    const groupId = groupResult?.group?.id ?? groupResult?.group?._id;
    if (!groupId) return;
    const memberCount = groupResult?.group?.members?.length ?? groupResult?.group?.memberIds?.length ?? 0;
    const targetAreaId = memberCount === 4 ? "hupan" : memberCount === 5 ? "liyuan" : "";
    const targetArea = dormAvailability?.areas.find((area) => area.areaId === targetAreaId);
    if (!dormAvailability?.enabled) {
      Taro.showToast({
        title: dormAvailability?.closedMessage || "当前不在抢宿舍时间，请等待管理员开放",
        icon: "none",
        duration: 3000
      });
      return;
    }
    if (!dormAvailability.inventoryConfigured) {
      Taro.showToast({ title: "寝室类型名额尚未配置，请联系管理员", icon: "none" });
      return;
    }
    if (targetArea && targetArea.remainingRooms <= 0) {
      Taro.showToast({ title: `${targetArea.areaName}名额已满`, icon: "none" });
      return;
    }
    const modal = await Taro.showModal({
      title: "确认锁定意愿",
      content: `当前 ${memberCount} 人小组对应${targetArea?.areaName || "相应寝室类型"}，剩余 ${targetArea?.remainingRooms ?? "--"} 组名额。全员分别确认后才会正式锁定名额。`,
      confirmText: "我确认"
    });
    if (!modal.confirm) return;
    setBusyAction("lock");
    setError("");
    try {
      const nextGroup = await api.lockGroup(groupId);
      setGroupResult(nextGroup);
      void api
        .dormAvailability()
        .then(setDormAvailability)
        .catch(() => undefined);
      Taro.showToast({
        title: nextGroup?.group?.status === "LOCKED" ? "小组已锁定" : "已确认，等待其他成员",
        icon: "success"
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "锁定小组失败");
    } finally {
      setBusyAction("");
    }
  }

  async function addGroupMember(userId: string) {
    const groupId = groupResult?.group?.id ?? groupResult?.group?._id;
    if (!groupId) return;
    setBusyAction(`add-${userId}`);
    try {
      await api.addGroupMember(groupId, userId);
      const [nextGroup, nextInvitations] = await Promise.all([api.group(groupId), api.invitations()]);
      setGroupResult(nextGroup);
      setInvitations(nextInvitations);
      void api
        .dormAvailability()
        .then(setDormAvailability)
        .catch(() => undefined);
      Taro.showToast({ title: "成员已加入", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "添加成员失败");
    } finally {
      setBusyAction("");
    }
  }

  async function favorite(userId: string) {
    setBusyAction(`favorite-${userId}`);
    setError("");
    try {
      await api.favorite(userId);
      Taro.showToast({ title: "已收藏", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "收藏失败");
    } finally {
      setBusyAction("");
    }
  }

  async function unfavorite(userId: string) {
    setBusyAction(`unfavorite-${userId}`);
    setError("");
    try {
      await api.unfavorite(userId);
      setFavorites((current) => current.filter((item) => item.targetId !== userId));
      Taro.showToast({ title: "已取消收藏", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "取消收藏失败");
    } finally {
      setBusyAction("");
    }
  }

  async function unblock(userId: string) {
    setBusyAction(`unblock-${userId}`);
    setError("");
    try {
      await api.unblock(userId);
      setBlocks((current) => current.filter((item) => item.targetId !== userId));
      Taro.showToast({ title: "已恢复匹配", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "恢复匹配失败");
    } finally {
      setBusyAction("");
    }
  }

  async function leaveGroup() {
    const groupId = groupResult?.group?.id ?? groupResult?.group?._id;
    if (!groupId || !currentUser?.id) return;
    const modal = await Taro.showModal({
      title: "退出舍友小组",
      content: "退出后，若小组不足两人将自动解散；其余成员此前的锁定确认也会取消。",
      confirmText: "确认退出"
    });
    if (!modal.confirm) return;
    setBusyAction("leave-group");
    setError("");
    try {
      await api.removeGroupMember(groupId, currentUser.id);
      setGroupResult(null);
      void api
        .dormAvailability()
        .then(setDormAvailability)
        .catch(() => undefined);
      Taro.showToast({ title: "已退出小组", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "退出小组失败");
    } finally {
      setBusyAction("");
    }
  }

  const tabs = React.useMemo<Array<{ value: Tab; label: string }>>(
    () => [
      { value: "profile", label: "档案" },
      ...(!runtime.maintenance.enabled && runtime.matching.lobbyEnabled
        ? [{ value: "recommendations" as const, label: "推荐" }]
        : []),
      ...(!runtime.maintenance.enabled && runtime.matching.invitationsEnabled
        ? [{ value: "invitations" as const, label: "邀请" }]
        : []),
      ...(!runtime.maintenance.enabled && runtime.matching.groupsEnabled
        ? [{ value: "groups" as const, label: "小组" }]
        : []),
      { value: "saved", label: runtime.matching.favoritesEnabled ? "收藏与管理" : "不再匹配" }
    ],
    [
      runtime.maintenance.enabled,
      runtime.matching.favoritesEnabled,
      runtime.matching.groupsEnabled,
      runtime.matching.invitationsEnabled,
      runtime.matching.lobbyEnabled
    ]
  );

  React.useEffect(() => {
    if (!tabs.some((item) => item.value === tab)) setTab("profile");
  }, [tab, tabs]);

  if (loading)
    return (
      <View className="page">
        <PageHeader title={runtime.home.matchingTitle} subtitle="检查认证与档案状态" />
        <LoadingBlock rows={5} />
      </View>
    );

  return (
    <View className="page">
      <PageHeader title={runtime.home.matchingTitle} subtitle="先认证，再发布档案；匹配结果用于沟通参考。" />
      {error && (
        <StatePanel tone="error" actionLabel="重试" onAction={() => void bootstrap()}>
          {error}
        </StatePanel>
      )}

      {runtime.maintenance.enabled && (
        <StatePanel tone="notice">
          {runtime.maintenance.title}：{runtime.maintenance.message}
        </StatePanel>
      )}

      {runtime.matching.noticeEnabled && (
        <StatePanel tone="notice">
          {runtime.matching.noticeTitle || "匹配公告"}：{runtime.matching.noticeBody}
        </StatePanel>
      )}

      {runtime.matching.deadline && (
        <StatePanel tone="notice">
          截止时间：{new Date(runtime.matching.deadline).toLocaleString("zh-CN")}
          {runtime.matching.deadlineMessage ? `。${runtime.matching.deadlineMessage}` : ""}
        </StatePanel>
      )}

      {!runtime.maintenance.enabled && !verification?.eligible && (
        <FreshmanGate
          status={verification}
          runtime={runtime}
          onVerified={(next) => {
            setVerification(next);
            setError("");
          }}
        />
      )}

      {!runtime.maintenance.enabled && verification?.eligible && !consented && (
        <View className="form-section">
          <View className="section-heading">匹配规则确认</View>
          <View className="section-description">
            匹配只使用作息、生活、环境、宿舍区、兴趣、学业和性格七类偏好；MBTI
            与省份仅作低权重参考。未填写项目不扣分，备注、联系方式及敏感信息不参与评分。
          </View>
          <View className="pill">联系方式仅向已认证同届新生展示</View>
          <View className="pill">满四/五人后可锁定</View>
          <Button
            className="button"
            loading={busyAction === "consent"}
            disabled={busyAction === "consent"}
            onClick={agree}
          >
            同意并继续
          </Button>
        </View>
      )}

      {verification?.eligible && consented && (
        <>
          <SegmentedTabs value={tab} items={tabs} onChange={chooseTab} />
          {panelLoading && <LoadingBlock rows={4} />}

          {!panelLoading && tab === "profile" && (
            <View className="form-section">
              <View className="split-row">
                <View>
                  <View className="section-heading">
                    {verification?.realName || profile?.answers?.nickname || "尚未创建档案"}
                  </View>
                  <View className="section-description">
                    状态：{profileStatus[profile?.status] ?? "未创建"} · 4–5 人宿舍
                  </View>
                </View>
                {runtime.matching.profileEditingEnabled && !runtime.maintenance.enabled && (
                  <Button
                    className="button compact secondary"
                    onClick={() => Taro.navigateTo({ url: "/subpackages/matching/edit/index" })}
                  >
                    {profile ? "编辑" : "创建"}
                  </Button>
                )}
              </View>
              {profile ? (
                <>
                  {(!profile.answers.province || !profile.answers.gender) && (
                    <StatePanel tone="notice">请编辑基本信息，补充省份和性别后再参与推荐与组队。</StatePanel>
                  )}
                  <View className="subtitle">{profile.answers.intro || "暂未填写自我介绍"}</View>
                  <View className="pill">{formatTimeRange(profile.answers.weekdayWakeRange)} 起床</View>
                  <View className="pill">{formatTimeRange(profile.answers.weekdaySleepRange)} 睡觉</View>
                  {(profile.answers.acceptableAreas ?? []).map((area: string) => (
                    <View className="pill" key={area}>
                      {optionLabel(area)}
                    </View>
                  ))}
                  <View className="action-row">
                    {runtime.matching.profilePublishingEnabled && !runtime.maintenance.enabled && (
                      <Button
                        className="button"
                        loading={busyAction === "publish"}
                        disabled={busyAction !== "" || profile.status === "PUBLISHED"}
                        onClick={publish}
                      >
                        {profile.status === "PUBLISHED" ? "已发布" : "发布推荐"}
                      </Button>
                    )}
                    <Button
                      className="button secondary"
                      loading={busyAction === "pause"}
                      disabled={busyAction !== "" || profile.status === "PAUSED"}
                      onClick={pause}
                    >
                      暂停
                    </Button>
                    <Button
                      className="button danger"
                      loading={busyAction === "delete-profile"}
                      disabled={busyAction !== ""}
                      onClick={removeProfile}
                    >
                      删除档案
                    </Button>
                  </View>
                </>
              ) : (
                <StatePanel>
                  {runtime.matching.profileEditingEnabled
                    ? "完成七步档案后即可发布并查看推荐。"
                    : "匹配档案创建暂未开放。"}
                </StatePanel>
              )}
            </View>
          )}

          {!panelLoading && tab === "recommendations" && (
            <>
              {recommendationTotal > 0 && (
                <View className="section-description">
                  已按匹配度从高到低展示 {recommendations.length}/{recommendationTotal} 位同学
                </View>
              )}
              {recommendations.length === 0 && (
                <StatePanel actionLabel="刷新推荐" onAction={() => void loadTab("recommendations")}>
                  暂无推荐，请确认档案已发布。
                </StatePanel>
              )}
              {recommendations.map((item) => {
                const preferredContact = item.candidate.contactSettings?.methods?.[0];
                return (
                  <View className="card" key={item.candidateId}>
                    <View className="split-row">
                      <View>
                        <View className="section-heading">
                          {item.displayName ??
                            item.candidate.realName ??
                            item.candidate.answers.nickname ??
                            "匹配同学"}
                        </View>
                        <View className="section-description">
                          信息覆盖 {Math.round(item.coverage * 100)}%
                        </View>
                      </View>
                      <View className="metric-value">{item.score}</View>
                    </View>
                    <View className="bar">
                      <View className="bar-fill" style={{ width: `${item.score}%` }} />
                    </View>
                    {(item.dormAreaIntersection ?? []).map((area: string) => (
                      <View className="pill" key={area}>
                        {area}
                      </View>
                    ))}
                    {item.candidate.answers.mbtiType && (
                      <View className="pill">MBTI · {item.candidate.answers.mbtiType}</View>
                    )}
                    <View className="subtitle">{item.reasons.slice(0, 2).join("；")}</View>
                    {preferredContact && (
                      <View className="contact-preview">
                        <View className="field-label">首选联系方式</View>
                        <View>
                          {preferredContact.type === "OTHER"
                            ? preferredContact.label || "其他"
                            : contactLabels[preferredContact.type] || preferredContact.type}
                          ：{preferredContact.value}
                        </View>
                      </View>
                    )}
                    {item.coverageNotice && <View className="pill demo-badge">{item.coverageNotice}</View>}
                    <View className="action-row">
                      <Button
                        className="button compact"
                        onClick={() =>
                          Taro.navigateTo({
                            url: `/subpackages/matching/detail/index?userId=${item.candidateId}`
                          })
                        }
                      >
                        查看详情
                      </Button>
                      {runtime.matching.favoritesEnabled && (
                        <Button
                          className="button compact secondary"
                          loading={busyAction === `favorite-${item.candidateId}`}
                          disabled={Boolean(busyAction)}
                          onClick={() => void favorite(item.candidateId)}
                        >
                          收藏
                        </Button>
                      )}
                      {runtime.matching.invitationsEnabled && (
                        <Button
                          className="button compact secondary"
                          loading={busyAction === `invite-${item.candidateId}`}
                          disabled={Boolean(busyAction)}
                          onClick={() => void invite(item.candidateId)}
                        >
                          邀请
                        </Button>
                      )}
                    </View>
                  </View>
                );
              })}
              {hasMore && (
                <Button
                  className="button secondary full-button"
                  loading={loadingMore}
                  disabled={loadingMore}
                  onClick={() => void loadMoreRecommendations()}
                >
                  加载更多
                </Button>
              )}
              {!hasMore && recommendations.length > 0 && (
                <View className="section-description">已展示全部可匹配同学</View>
              )}
            </>
          )}

          {!panelLoading && tab === "invitations" && (
            <>
              {runtime.matching.searchEnabled && (
                <View className="form-section">
                  <View className="section-heading">查找同学并邀请组队</View>
                  <View className="section-description">
                    输入完整真实姓名或完整 11 位手机号，仅返回已认证且已发布档案的同届同学。
                  </View>
                  <Input
                    className="input"
                    value={studentQuery}
                    maxlength={30}
                    placeholder="真实姓名或 11 位手机号"
                    onInput={(event) => {
                      setStudentQuery(event.detail.value.trim());
                      setStudentResults([]);
                      setStudentSearchAttempted(false);
                    }}
                    onConfirm={() => void searchStudent()}
                  />
                  <Button
                    className="button secondary"
                    loading={studentSearchBusy}
                    disabled={studentSearchBusy || studentQuery.trim().length < 2}
                    onClick={() => void searchStudent()}
                  >
                    搜索
                  </Button>
                  {studentResults.map((student) => (
                    <View className="list-item" key={student.userId}>
                      <View>
                        <View className="section-heading">{student.displayName}</View>
                        <View className="section-description">
                          {student.gender === "MALE"
                            ? "男"
                            : student.gender === "FEMALE"
                              ? "女"
                              : "性别待补充"}
                          {student.province ? ` · ${student.province}` : ""} · 手机号：{student.maskedPhone}
                        </View>
                      </View>
                      <View className="action-row">
                        {student.canViewProfile && (
                          <Button
                            className="button compact secondary"
                            disabled={Boolean(busyAction)}
                            onClick={() => openStudentDetail(student.userId)}
                          >
                            查看详情
                          </Button>
                        )}
                        <Button
                          className="button compact"
                          loading={busyAction === `invite-${student.userId}`}
                          disabled={Boolean(busyAction) || !student.canInvite}
                          onClick={() => void invite(student.userId)}
                        >
                          {student.canInvite ? "邀请组队" : "不可邀请"}
                        </Button>
                      </View>
                    </View>
                  ))}
                  {!studentSearchBusy && studentSearchAttempted && studentResults.length === 0 && (
                    <View className="section-description">未找到符合条件的已发布档案。</View>
                  )}
                </View>
              )}
              {invitations.length === 0 && (
                <StatePanel actionLabel="刷新" onAction={() => void loadTab("invitations")}>
                  暂无舍友邀请。
                </StatePanel>
              )}
              {invitations.map((invitation) => {
                const invitationId = invitation.id ?? invitation._id;
                const counterpart =
                  invitation.requesterId === currentUser?.id ? invitation.recipient : invitation.requester;
                const counterpartId =
                  invitation.requesterId === currentUser?.id
                    ? invitation.recipientId
                    : invitation.requesterId;
                const canRespond =
                  invitation.status === "PENDING" && invitation.recipientId === currentUser?.id;
                const canWithdraw =
                  invitation.status === "PENDING" && invitation.requesterId === currentUser?.id;
                return (
                  <View className="card" key={invitationId}>
                    <View className="split-row">
                      <View className="section-heading">
                        {invitation.requester?.realName ??
                          invitation.requester?.displayName ??
                          invitation.requesterId}{" "}
                        →{" "}
                        {invitation.recipient?.realName ??
                          invitation.recipient?.displayName ??
                          invitation.recipientId}
                      </View>
                      <View className="pill">{invitationStatus[invitation.status] ?? invitation.status}</View>
                    </View>
                    <View className="subtitle">{invitation.message || "对方未填写附言"}</View>
                    {counterpart?.canViewProfile && counterpartId && (
                      <Button
                        className="button compact secondary"
                        disabled={Boolean(busyAction)}
                        onClick={() => openStudentDetail(counterpartId)}
                      >
                        查看对方档案
                      </Button>
                    )}
                    {canRespond && (
                      <View className="action-row">
                        <Button
                          className="button compact"
                          loading={busyAction === `accept-${invitationId}`}
                          disabled={Boolean(busyAction)}
                          onClick={() => void changeInvitation(invitationId, "accept")}
                        >
                          接受
                        </Button>
                        <Button
                          className="button compact danger"
                          loading={busyAction === `reject-${invitationId}`}
                          disabled={Boolean(busyAction)}
                          onClick={() => void changeInvitation(invitationId, "reject")}
                        >
                          拒绝
                        </Button>
                      </View>
                    )}
                    {canWithdraw && (
                      <Button
                        className="button compact secondary"
                        loading={busyAction === `withdraw-${invitationId}`}
                        disabled={Boolean(busyAction)}
                        onClick={() => void changeInvitation(invitationId, "withdraw")}
                      >
                        撤回邀请
                      </Button>
                    )}
                  </View>
                );
              })}
            </>
          )}

          {!panelLoading && tab === "groups" && (
            <View className="form-section">
              <View className="section-heading">逐步组队</View>
              <View className="section-description">
                双方先发送并接受舍友邀请，再逐步组队。四人锁定湖畔；五人仅限全男生并锁定荔园2栋。
              </View>
              {dormAvailability && (
                <View className="list-item">
                  <View className="split-row">
                    {dormAvailability.areas.map((area) => (
                      <View key={area.areaId}>
                        <View className="section-heading">{area.areaName}</View>
                        <View className="metric-value">剩余 {area.remainingRooms} 组</View>
                        <View className="section-description">
                          {area.groupSize} 人寝 · 上限 {area.totalRooms} 组
                        </View>
                      </View>
                    ))}
                  </View>
                  {!dormAvailability.enabled && (
                    <StatePanel tone="notice">{dormAvailability.closedMessage}</StatePanel>
                  )}
                  {!dormAvailability.inventoryConfigured && (
                    <StatePanel tone="error">寝室类型名额尚未配置，暂时不能锁定小组。</StatePanel>
                  )}
                  <View className="section-description">剩余数量每 10 秒自动刷新，以最终锁定成功为准。</View>
                </View>
              )}
              {runtime.matching.searchEnabled && (
                <View className="list-item">
                  <View className="field-label">按姓名或手机号查找同学</View>
                  <Input
                    className="input"
                    value={studentQuery}
                    maxlength={30}
                    placeholder="完整姓名或 11 位手机号"
                    onInput={(event) => {
                      setStudentQuery(event.detail.value.trim());
                      setStudentResults([]);
                      setStudentSearchAttempted(false);
                    }}
                    onConfirm={() => void searchStudent()}
                  />
                  <Button
                    className="button secondary"
                    loading={studentSearchBusy}
                    disabled={studentSearchBusy || studentQuery.trim().length < 2}
                    onClick={() => void searchStudent()}
                  >
                    搜索
                  </Button>
                  {studentResults.map((student) => {
                    const memberIds =
                      groupResult?.group?.memberIds ??
                      groupResult?.group?.members?.map((member: any) => member.userId) ??
                      [];
                    const accepted = acceptedUserIds.has(student.userId);
                    const canAdd =
                      Boolean(groupResult) &&
                      accepted &&
                      !memberIds.includes(student.userId) &&
                      (groupResult.remainingSeats ?? 0) > 0;
                    return (
                      <View className="list-item" key={`group-search-${student.userId}`}>
                        <View className="split-row">
                          <View>
                            <View className="section-heading">{student.displayName}</View>
                            <View className="section-description">
                              {student.gender === "MALE"
                                ? "男"
                                : student.gender === "FEMALE"
                                  ? "女"
                                  : "性别待补充"}
                              {student.province ? ` · ${student.province}` : ""} · {student.maskedPhone}
                            </View>
                          </View>
                          <Button
                            className="button compact secondary"
                            onClick={() => openStudentDetail(student.userId)}
                          >
                            详情
                          </Button>
                        </View>
                        <View className="action-row">
                          {!accepted && (
                            <Button
                              className="button compact"
                              loading={busyAction === `invite-${student.userId}`}
                              disabled={Boolean(busyAction) || !student.canInvite}
                              onClick={() => void invite(student.userId)}
                            >
                              {student.canInvite ? "发送邀请" : "不可邀请"}
                            </Button>
                          )}
                          {accepted && !groupResult && (
                            <Button
                              className={`button compact ${selected.includes(student.userId) ? "secondary" : ""}`}
                              disabled={Boolean(busyAction)}
                              onClick={() => toggleSelected(student.userId)}
                            >
                              {selected.includes(student.userId) ? "取消选择" : "加入建组选择"}
                            </Button>
                          )}
                          {canAdd && (
                            <Button
                              className="button compact"
                              loading={busyAction === `add-${student.userId}`}
                              disabled={Boolean(busyAction)}
                              onClick={() => void addGroupMember(student.userId)}
                            >
                              加入当前小组
                            </Button>
                          )}
                          {accepted && groupResult && !canAdd && (
                            <View className="pill">已在小组或暂无席位</View>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
              {!groupResult && recommendations.length === 0 && (
                <Button
                  className="button secondary"
                  onClick={() => {
                    setTab("recommendations");
                    void loadTab("recommendations");
                  }}
                >
                  先加载推荐
                </Button>
              )}
              {!groupResult && (
                <>
                  <View className="chip-list">
                    {recommendations
                      .filter((item) => acceptedUserIds.has(item.candidateId))
                      .map((item) => (
                        <Button
                          key={item.candidateId}
                          className={`choice-chip ${selected.includes(item.candidateId) ? "selected" : ""}`}
                          disabled={Boolean(busyAction)}
                          onClick={() => toggleSelected(item.candidateId)}
                        >
                          {item.displayName ?? item.candidate.realName ?? item.candidate.answers.nickname} ·{" "}
                          {item.score}
                        </Button>
                      ))}
                  </View>
                  {acceptedUserIds.size === 0 && (
                    <StatePanel>暂无已接受的舍友邀请，请先在推荐页发送邀请并等待对方接受。</StatePanel>
                  )}
                  <View className="readonly-field">
                    已选择 {selected.length} 人，建组后共 {selected.length + 1} 人
                  </View>
                  <Button
                    className="button"
                    loading={busyAction === "group"}
                    disabled={busyAction !== "" || selected.length < 1}
                    onClick={createGroup}
                  >
                    创建小组
                  </Button>
                </>
              )}
              {groupResult && (
                <View className="list-item">
                  <View className="section-heading">{groupResult.group.title || "我的舍友小组"}</View>
                  {groupResult.group.status === "LOCKED" && (
                    <StatePanel tone="notice">
                      <View>
                        已锁定：
                        {groupResult.group.dormAreaId === "hupan" ? "湖畔四人寝" : "荔园2栋五人寝"}
                      </View>
                      <View className="cloud-receipt-time">
                        云端锁定时间（北京时间）：
                        {formatCloudTimestamp(
                          groupResult.lockReceipt?.priorityAt ?? groupResult.group.lockedAt
                        )}
                      </View>
                      <View className="cloud-receipt-note">名额结果以该云端锁定事务为准</View>
                    </StatePanel>
                  )}
                  {(groupResult.group.members ?? []).map((member: any) => (
                    <View className="group-member-entry" key={member.userId}>
                      <View className="split-row">
                        <View>
                          <View>{member.realName || member.displayName || member.userId}</View>
                          <View className="section-description">
                            {member.gender === "MALE"
                              ? "男"
                              : member.gender === "FEMALE"
                                ? "女"
                                : "性别待补充"}
                            {member.province ? ` · ${member.province}` : ""}
                          </View>
                        </View>
                        <View className="pill">{member.lockConfirmedAt ? "已确认锁定" : "待确认"}</View>
                      </View>
                      {member.lockConfirmedAt && (
                        <View className="group-confirmation-time">
                          云端确认：{formatCloudTimestamp(member.lockConfirmedAt)}
                        </View>
                      )}
                    </View>
                  ))}
                  <View className="split-row">
                    <View>平均匹配分</View>
                    <View className="metric-value">{groupResult.groupMatch?.averageScore ?? "--"}</View>
                  </View>
                  <View className="subtitle">
                    最低两人分：{groupResult.groupMatch?.lowestPairScore ?? "--"}
                  </View>
                  <View className="pill demo-badge">剩余 {groupResult.remainingSeats ?? 0} 个席位</View>
                  {[4, 5].includes(
                    groupResult.group.members?.length ?? groupResult.group.memberIds?.length ?? 0
                  ) &&
                    groupResult.group.status === "FORMING" && (
                      <View className="pill">
                        锁定确认 {groupResult.lockConfirmationCount ?? 0}/
                        {groupResult.lockRequiredCount ?? groupResult.group.members?.length ?? 0}
                      </View>
                    )}
                  {(groupResult.groupMatch?.warnings ?? []).map((warning: string) => (
                    <View className="pill demo-badge" key={warning}>
                      {warning}
                    </View>
                  ))}
                  {(groupResult.remainingSeats ?? 0) > 0 && (
                    <>
                      <View className="field-label" style={{ marginTop: 16 }}>
                        继续邀请推荐同学加入
                      </View>
                      <View className="chip-list">
                        {recommendations
                          .filter((item) => {
                            const memberIds =
                              groupResult.group.memberIds ??
                              groupResult.group.members?.map((member: any) => member.userId) ??
                              [];
                            return !memberIds.includes(item.candidateId);
                          })
                          .filter((item) => {
                            return acceptedUserIds.has(item.candidateId);
                          })
                          .map((item) => (
                            <Button
                              key={item.candidateId}
                              className="choice-chip"
                              loading={busyAction === `add-${item.candidateId}`}
                              disabled={Boolean(busyAction)}
                              onClick={() => void addGroupMember(item.candidateId)}
                            >
                              +{" "}
                              {item.displayName ?? item.candidate.realName ?? item.candidate.answers.nickname}
                            </Button>
                          ))}
                      </View>
                    </>
                  )}
                  {groupResult.canLock && (
                    <Button
                      className="button danger"
                      loading={busyAction === "lock"}
                      disabled={Boolean(busyAction)}
                      onClick={lockGroup}
                    >
                      确认锁定意愿
                    </Button>
                  )}
                  {groupResult.group.status === "FORMING" &&
                    groupResult.currentMemberConfirmed &&
                    [4, 5].includes(
                      groupResult.group.members?.length ?? groupResult.group.memberIds?.length ?? 0
                    ) && <StatePanel>你已确认锁定，正在等待其余成员确认。</StatePanel>}
                  {groupResult.group.status === "FORMING" && (
                    <Button
                      className="button secondary"
                      loading={busyAction === "leave-group"}
                      disabled={Boolean(busyAction)}
                      onClick={() => void leaveGroup()}
                    >
                      退出小组
                    </Button>
                  )}
                </View>
              )}
            </View>
          )}

          {!panelLoading && tab === "saved" && (
            <>
              {runtime.matching.favoritesEnabled && (
                <View className="form-section">
                  <View className="section-heading">我的收藏</View>
                  <View className="section-description">收藏仅自己可见，可随时取消。</View>
                  {favorites.length === 0 ? (
                    <StatePanel>暂无收藏的匹配档案。</StatePanel>
                  ) : (
                    favorites.map((item) => (
                      <View className="list-item" key={item.id ?? item.targetId}>
                        <View className="split-row">
                          <View>
                            <View className="section-heading">
                              {item.displayName ??
                                item.candidate?.realName ??
                                item.candidate?.answers?.nickname ??
                                "匹配同学"}
                            </View>
                            <View className="section-description">
                              {item.candidate?.answers?.intro || "暂未填写简介"}
                            </View>
                          </View>
                          <Button
                            className="button compact secondary"
                            loading={busyAction === `unfavorite-${item.targetId}`}
                            disabled={Boolean(busyAction)}
                            onClick={() => void unfavorite(item.targetId)}
                          >
                            取消收藏
                          </Button>
                        </View>
                        <Button
                          className="button compact"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            Taro.navigateTo({
                              url: `/subpackages/matching/detail/index?userId=${item.targetId}`
                            })
                          }
                        >
                          查看详情
                        </Button>
                      </View>
                    ))
                  )}
                </View>
              )}

              <View className="form-section">
                <View className="section-heading">不再匹配管理</View>
                <View className="section-description">
                  选择不再匹配后，双方不会出现在彼此推荐中，也不会展示联系方式。
                </View>
                {blocks.length === 0 ? (
                  <StatePanel>当前没有设为不再匹配的同学。</StatePanel>
                ) : (
                  blocks.map((item) => (
                    <View className="list-item split-row" key={item.id ?? item.targetId}>
                      <View>
                        <View>{item.displayName || "已设为不再匹配的同学"}</View>
                        <View className="section-description">状态：{item.targetStatus}</View>
                      </View>
                      <Button
                        className="button compact secondary"
                        loading={busyAction === `unblock-${item.targetId}`}
                        disabled={Boolean(busyAction)}
                        onClick={() => void unblock(item.targetId)}
                      >
                        恢复匹配
                      </Button>
                    </View>
                  ))
                )}
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}
