import React from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Switch, Textarea, View } from "@tarojs/components";
import { optionLabel } from "@zhiren-hub/contracts/questionnaire";
import type {
  DormClaimAvailability,
  DormClaimControl,
  MiniappAdminAccess
} from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, SegmentedTabs, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, formatAdminDate, formatAdminPreciseDate, hasAdminPermission } from "../shared";

type Tab = "resources" | "groups" | "proposals";

const groupStatusLabels: Record<string, string> = {
  FORMING: "组建中",
  LOCKED: "已锁定",
  DISSOLVED: "已解散"
};

const proposalStatusLabels: Record<string, string> = {
  DRAFT: "草稿",
  CONFIRMED: "已确认",
  ARCHIVED: "已归档"
};

function itemId(item: any) {
  return String(item.id ?? item._id ?? "");
}

function parsePairs(value: string) {
  return value
    .split(/[;\n]+/u)
    .map((line) =>
      line
        .trim()
        .split(/[,，\s]+/u)
        .filter(Boolean)
    )
    .filter((pair) => pair.length === 2) as Array<[string, string]>;
}

function parseMemberIds(value: string) {
  return [
    ...new Set(
      value
        .split(/[,，\s]+/u)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  ];
}

function Allocation({ access }: { access: MiniappAdminAccess }) {
  const canWrite = hasAdminPermission(access, "admin:allocation:write");
  const [tab, setTab] = React.useState<Tab>("resources");
  const [areas, setAreas] = React.useState<any[]>([]);
  const [dormAvailability, setDormAvailability] = React.useState<DormClaimAvailability | null>(null);
  const [claimControl, setClaimControl] = React.useState<DormClaimControl | null>(null);
  const [activeGroups, setActiveGroups] = React.useState<any[]>([]);
  const [proposals, setProposals] = React.useState<any[]>([]);
  const [areaForms, setAreaForms] = React.useState<Record<string, any>>({});
  const [groupMembers, setGroupMembers] = React.useState<Record<string, string>>({});
  const [unlockReasons, setUnlockReasons] = React.useState<Record<string, string>>({});
  const [proposalForm, setProposalForm] = React.useState({
    pinnedPairs: "",
    forbiddenPairs: "",
    note: ""
  });
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    const results = await Promise.allSettled([
      api.adminDormAreas(),
      api.adminRoommateGroups(),
      api.adminAllocationProposals(),
      api.adminDormAvailability("2026"),
      api.adminDormClaimControl("2026")
    ]);

    if (results[0].status === "fulfilled") {
      const values = results[0].value as any[];
      setAreas(values);
      setAreaForms(
        Object.fromEntries(
          values.map((area) => [
            itemId(area),
            {
              name: area.name ?? "",
              groupLimit: String(area.groupLimit ?? 0),
              status: area.status ?? (area.enabled === false ? "CLOSED" : "OPEN"),
              sortOrder: String(area.sortOrder ?? area.order ?? 0),
              notes: area.notes ?? area.note ?? ""
            }
          ])
        )
      );
    }
    if (results[1].status === "fulfilled") setActiveGroups(results[1].value as any[]);
    if (results[2].status === "fulfilled") setProposals(results[2].value as any[]);
    if (results[3].status === "fulfilled") {
      setDormAvailability(results[3].value as DormClaimAvailability);
    }
    if (results[4].status === "fulfilled") setClaimControl(results[4].value as DormClaimControl);

    const failure = results.find((result) => result.status === "rejected") as
      | PromiseRejectedResult
      | undefined;
    if (failure) {
      setError(failure.reason instanceof Error ? failure.reason.message : "宿舍管理数据加载失败");
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    const refresh = () => {
      void api
        .adminDormAvailability("2026")
        .then(setDormAvailability)
        .catch(() => undefined);
    };
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, []);

  async function saveClaimControl(next: Partial<DormClaimControl>, toastTitle: string) {
    const current = claimControl ?? {
      cohort: "2026",
      enabled: false,
      closedMessage: "当前不在抢宿舍时间，请等待管理员开放"
    };
    setBusy("claim-control");
    setError("");
    try {
      const updated = await api.adminUpdateDormClaimControl({
        enabled: next.enabled ?? current.enabled,
        closedMessage: next.closedMessage ?? current.closedMessage
      });
      setClaimControl(updated);
      setDormAvailability(await api.adminDormAvailability("2026"));
      Taro.showToast({ title: toastTitle, icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "抢宿舍设置保存失败");
    } finally {
      setBusy("");
    }
  }

  async function saveArea(area: any) {
    const id = itemId(area);
    const form = areaForms[id];
    if (!form?.name.trim()) {
      setError("宿舍区名称不能为空");
      return;
    }
    setBusy(`area-${id}`);
    setError("");
    try {
      const updated = await api.adminUpdateDormArea(id, {
        groupLimit: Math.max(0, Math.floor(Number(form.groupLimit) || 0)),
        status: form.status,
        sortOrder: Number(form.sortOrder) || 0,
        notes: form.notes,
        reason: "小程序管理端更新寝室类型名额上限"
      });
      const availability = await api.adminDormAvailability("2026");
      setAreas((current) => current.map((item) => (itemId(item) === id ? updated : item)));
      setAreaForms((current) => ({
        ...current,
        [id]: {
          name: updated.name ?? form.name,
          groupLimit: String(updated.groupLimit ?? form.groupLimit),
          status: updated.status ?? (updated.enabled === false ? "CLOSED" : "OPEN"),
          sortOrder: String(updated.sortOrder ?? updated.order ?? form.sortOrder ?? 0),
          notes: updated.notes ?? updated.note ?? form.notes ?? ""
        }
      }));
      setDormAvailability(availability);
      Taro.showToast({ title: "宿舍区已更新", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "宿舍区保存失败");
    } finally {
      setBusy("");
    }
  }

  async function createProposal() {
    setBusy("proposal-create");
    setError("");
    try {
      await api.adminCreateAllocationProposal({
        cohort: "2026",
        pinnedPairs: parsePairs(proposalForm.pinnedPairs),
        forbiddenPairs: parsePairs(proposalForm.forbiddenPairs),
        note: proposalForm.note || "小程序管理端生成"
      });
      await load();
      setTab("proposals");
      Taro.showToast({ title: "分组草案已生成", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "分组草案生成失败");
    } finally {
      setBusy("");
    }
  }

  async function updateGroup(proposal: any, group: any) {
    const proposalId = itemId(proposal);
    const groupId = itemId(group);
    const memberIds = parseMemberIds(groupMembers[groupId] ?? (group.memberIds ?? []).join(","));
    if (![4, 5].includes(memberIds.length)) {
      setError("正式分组必须包含四名或五名不同学生");
      return;
    }
    setBusy(`group-${groupId}`);
    setError("");
    try {
      await api.adminUpdateAllocationGroup(proposalId, groupId, {
        memberIds,
        assignedDormArea: memberIds.length === 5 ? "liyuan" : "hupan",
        assignedDormRoomId: null,
        roomCode: "",
        reason: "小程序管理端调整分组成员与寝室类型"
      });
      await load();
      Taro.showToast({ title: "分组信息已更新", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "分组保存失败");
    } finally {
      setBusy("");
    }
  }

  async function confirmProposal(proposal: any) {
    const modal = await Taro.showModal({
      title: "确认正式分组",
      content: "确认后将建立四人或五人小组，但不会预占宿舍；仍需全体成员分别确认锁定。",
      confirmText: "确认分组"
    });
    if (!modal.confirm) return;
    const id = itemId(proposal);
    setBusy(`confirm-${id}`);
    setError("");
    try {
      await api.adminConfirmAllocationProposal(id, "小程序管理端确认正式分组");
      await load();
      Taro.showToast({ title: "分组已确认", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "分组确认失败");
    } finally {
      setBusy("");
    }
  }

  async function unlockGroup(groupResult: any) {
    const group = groupResult.group ?? groupResult;
    const groupId = itemId(group);
    const reason = String(unlockReasons[groupId] ?? "").trim();
    if (reason.length < 4) {
      setError("解除锁定必须填写至少 4 个字的原因");
      return;
    }
    const modal = await Taro.showModal({
      title: "解除小组锁定",
      content: `确认解除“${group.title || "舍友小组"}”的锁定吗？该操作会清除全部成员的锁定确认。`,
      confirmText: "解除锁定"
    });
    if (!modal.confirm) return;
    setBusy(`unlock-${groupId}`);
    setError("");
    try {
      await api.adminUnlockRoommateGroup(groupId, reason);
      await load();
      Taro.showToast({ title: "已解除锁定", icon: "success" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "解除锁定失败");
    } finally {
      setBusy("");
    }
  }

  return (
    <View className="page admin-page">
      <PageHeader title="分组与宿舍" subtitle="管理四人寝与五人寝名额，生成并审核分组草案。" />
      <SegmentedTabs
        value={tab}
        items={[
          { value: "resources", label: "宿舍资源" },
          { value: "groups", label: "学生小组" },
          { value: "proposals", label: "分组草案" }
        ]}
        onChange={setTab}
      />
      {loading && <LoadingBlock rows={5} />}
      {error && <StatePanel tone="error">{error}</StatePanel>}

      {!loading && tab === "resources" && (
        <>
          <View className="form-section">
            <View className="split-row">
              <View>
                <View className="section-heading">抢宿舍状态</View>
                <View className="subtitle">开关立即生效；最后一名成员确认时占用一个对应寝室类型名额。</View>
              </View>
              <View className={`pill ${claimControl?.enabled ? "" : "danger"}`}>
                {claimControl?.enabled ? "开放中" : "未开放"}
              </View>
            </View>
            <View className="switch-row">
              <View>
                <View>允许小组确认并抢占宿舍</View>
                <View className="subtitle">关闭后已形成的小组和确认记录不会被删除。</View>
              </View>
              <Switch
                checked={claimControl?.enabled === true}
                disabled={!canWrite || busy === "claim-control"}
                color="#1F6F5F"
                onChange={(event) =>
                  void saveClaimControl(
                    { enabled: event.detail.value },
                    event.detail.value ? "抢宿舍已开放" : "抢宿舍已关闭"
                  )
                }
              />
            </View>
            <View className="admin-metric-grid">
              {(dormAvailability?.areas ?? []).map((area) => (
                <View className="metric admin-metric" key={area.areaId}>
                  <View className="metric-value">{area.remainingRooms}</View>
                  <View className="subtitle">
                    {area.areaName}剩余（上限 {area.totalRooms} 组，已锁定 {area.claimedRooms} 组）
                  </View>
                </View>
              ))}
            </View>
            {!dormAvailability?.inventoryConfigured && (
              <StatePanel tone="notice">尚未配置四人寝和五人寝的小组数量上限。</StatePanel>
            )}
            <View className="field-label admin-field-label">关闭时提示</View>
            <Input
              className="input"
              maxlength={120}
              value={claimControl?.closedMessage ?? ""}
              disabled={!canWrite}
              placeholder="当前不在抢宿舍时间，请等待管理员开放"
              onInput={(event) =>
                setClaimControl((current) => ({
                  cohort: current?.cohort ?? "2026",
                  enabled: current?.enabled ?? false,
                  closedMessage: event.detail.value
                }))
              }
            />
            {canWrite && (
              <Button
                className="button compact secondary"
                loading={busy === "claim-control"}
                disabled={Boolean(busy)}
                onClick={() => void saveClaimControl({}, "提示语已保存")}
              >
                保存提示语
              </Button>
            )}
          </View>
          {areas.length === 0 && <StatePanel>暂无可用宿舍区。</StatePanel>}
          {areas.map((area) => {
            const id = itemId(area);
            const form = areaForms[id] ?? {};
            return (
              <View className="form-section" key={id}>
                <View className="split-row">
                  <View className="section-heading">{area.name}</View>
                  <View className="pill">{form.status === "OPEN" ? "开放" : "关闭"}</View>
                </View>
                <View className="field-label">寝室类型</View>
                <Input
                  className="input"
                  value={form.name}
                  disabled
                />
                <View className="admin-two-column">
                  <View>
                    <View className="field-label">小组数量上限</View>
                    <Input
                      className="input"
                      type="number"
                      value={form.groupLimit}
                      disabled={!canWrite}
                      onInput={(event) =>
                        setAreaForms({
                          ...areaForms,
                          [id]: { ...form, groupLimit: event.detail.value }
                        })
                      }
                    />
                  </View>
                  <View>
                    <View className="field-label">显示顺序</View>
                    <Input
                      className="input"
                      type="number"
                      value={form.sortOrder}
                      disabled={!canWrite}
                      onInput={(event) =>
                        setAreaForms({
                          ...areaForms,
                          [id]: { ...form, sortOrder: event.detail.value }
                        })
                      }
                    />
                    <View className="subtitle">数字越小越靠前，仅影响管理员页面展示。</View>
                  </View>
                </View>
                <View className="field-label admin-field-label">开放状态</View>
                <Picker
                  mode="selector"
                  range={["开放", "关闭"]}
                  value={form.status === "CLOSED" ? 1 : 0}
                  disabled={!canWrite}
                  onChange={(event) =>
                    setAreaForms({
                      ...areaForms,
                      [id]: {
                        ...form,
                        status: Number(event.detail.value) === 1 ? "CLOSED" : "OPEN"
                      }
                    })
                  }
                >
                  <View className="readonly-field">{form.status === "OPEN" ? "开放" : "关闭"}</View>
                </Picker>
                <View className="field-label admin-field-label">备注</View>
                <Input
                  className="input"
                  value={form.notes}
                  disabled={!canWrite}
                  onInput={(event) =>
                    setAreaForms({ ...areaForms, [id]: { ...form, notes: event.detail.value } })
                  }
                />
                {canWrite && (
                  <Button
                    className="button compact secondary"
                    loading={busy === `area-${id}`}
                    onClick={() => void saveArea(area)}
                  >
                    保存并刷新名额
                  </Button>
                )}
              </View>
            );
          })}
        </>
      )}

      {!loading && tab === "groups" && (
        <>
          {activeGroups.length === 0 && <StatePanel>暂无学生小组。</StatePanel>}
          {activeGroups.map((groupResult) => {
            const group = groupResult.group ?? groupResult;
            const groupId = itemId(group);
            const memberCount = group.members?.length ?? group.memberIds?.length ?? 0;
            return (
              <View className="form-section" key={groupId}>
                <View className="split-row">
                  <View>
                    <View className="section-heading">{group.title || "舍友小组"}</View>
                    <View className="subtitle">
                      {memberCount} 人 · 更新于 {formatAdminDate(group.updatedAt)}
                    </View>
                  </View>
                  <View className="pill">{groupStatusLabels[group.status] || group.status}</View>
                </View>
                <View className="subtitle">小组 ID：{groupId}</View>
                <View className="subtitle">
                  创建于 {formatAdminDate(group.createdAt)}
                  {group.lockedAt ? ` · 云端锁定于 ${formatAdminPreciseDate(group.lockedAt)}` : ""}
                </View>
                {group.status === "LOCKED" && (
                  <View className="list-item">
                    <View className="admin-menu-title">已锁定寝室类型</View>
                    <View className="subtitle">
                      {group.dormAreaId === "liyuan" ? "荔园2栋五人寝" : "湖畔四人寝"}
                    </View>
                  </View>
                )}
                {group.status !== "LOCKED" && groupResult.recommendedDormType && (
                  <View className="list-item">
                    <View className="split-row">
                      <View>
                        <View className="admin-menu-title">对应寝室类型</View>
                        <View className="subtitle">
                          {groupResult.recommendedDormType.areaName} · {groupResult.recommendedDormType.groupSize} 人寝
                        </View>
                      </View>
                      <View className="metric-value">余 {groupResult.recommendedDormType.remainingRooms}</View>
                    </View>
                    <View className="subtitle">
                      上限 {groupResult.recommendedDormType.totalRooms} 组 · 已锁定{" "}
                      {groupResult.recommendedDormType.claimedRooms} 组
                      {memberCount < 4 ? " · 当前按四人寝预估" : ""}
                    </View>
                  </View>
                )}
                {group.status === "FORMING" && (
                  <View className="subtitle">
                    {memberCount >= 4
                      ? memberCount === 4
                        ? "已可锁定，也可再加入 1 人"
                        : "已达到 5 人上限"
                      : `距离可锁定还差 ${4 - memberCount} 人`}
                  </View>
                )}
                {(group.members ?? []).map((member: any) => (
                  <View className="list-item" key={member.userId}>
                    <View className="split-row">
                      <View>
                        <View className="admin-menu-title">
                          {member.realName || member.displayName || member.userId}
                        </View>
                        <View className="subtitle">
                          学号 {member.studentNumber || "未绑定"} ·{" "}
                          {member.gender === "MALE" ? "男" : member.gender === "FEMALE" ? "女" : "性别待补充"}
                          {member.province ? ` · ${member.province}` : ""}
                        </View>
                        <View className="subtitle">
                          手机 {member.maskedPhone || "未提供"} · 档案 {member.profileStatus || "NONE"}
                        </View>
                        <View className="subtitle">
                          MBTI {member.mbtiType || "未填写"}
                          {member.intendedMajor ? ` · 意向专业 ${member.intendedMajor}` : ""}
                        </View>
                        {(member.preferredAreas ?? []).length > 0 && (
                          <View className="subtitle">
                            偏好宿舍区 {(member.preferredAreas ?? []).map(optionLabel).join("、")}
                          </View>
                        )}
                        <View className="subtitle">
                          加入于 {formatAdminDate(member.joinedAt)}
                          {member.lockConfirmedAt
                            ? ` · 云端确认于 ${formatAdminPreciseDate(member.lockConfirmedAt)}`
                            : ""}
                        </View>
                      </View>
                      <View className="pill">{member.lockConfirmedAt ? "已确认" : "待确认"}</View>
                    </View>
                  </View>
                ))}
                <View className="split-row">
                  <View>小组平均匹配分</View>
                  <View className="metric-value">{groupResult.groupMatch?.averageScore ?? "--"}</View>
                </View>
                {groupResult.groupMatch && (
                  <View className="subtitle">
                    最低两两匹配 {groupResult.groupMatch.lowestPairScore} · 配置 v
                    {groupResult.groupMatch.configurationVersion}
                  </View>
                )}
                {(groupResult.groupMatch?.warnings ?? []).map((warning: string) => (
                  <StatePanel tone="notice" key={warning}>
                    {warning}
                  </StatePanel>
                ))}
                {group.status === "FORMING" && (
                  <View className="subtitle">
                    锁定确认 {groupResult.lockConfirmationCount ?? 0}/
                    {groupResult.lockRequiredCount ?? group.members?.length ?? 0}
                  </View>
                )}
                {canWrite && group.status === "LOCKED" && (
                  <>
                    <View className="field-label admin-field-label">解除锁定原因</View>
                    <Input
                      className="input"
                      maxlength={200}
                      value={unlockReasons[groupId] ?? ""}
                      placeholder="至少 4 个字，操作将写入审计记录"
                      onInput={(event) =>
                        setUnlockReasons({ ...unlockReasons, [groupId]: event.detail.value })
                      }
                    />
                    <Button
                      className="button danger"
                      loading={busy === `unlock-${groupId}`}
                      disabled={Boolean(busy)}
                      onClick={() => void unlockGroup(groupResult)}
                    >
                      解除锁定
                    </Button>
                  </>
                )}
              </View>
            );
          })}
        </>
      )}

      {!loading && tab === "proposals" && (
        <>
          {canWrite && (
            <View className="form-section">
              <View className="section-heading">新分组草案</View>
              <View className="field-label">指定搭档</View>
              <Textarea
                className="textarea"
                value={proposalForm.pinnedPairs}
                placeholder="每行一对学生 ID，以逗号分隔"
                onInput={(event) => setProposalForm({ ...proposalForm, pinnedPairs: event.detail.value })}
              />
              <View className="field-label admin-field-label">禁止搭档</View>
              <Textarea
                className="textarea"
                value={proposalForm.forbiddenPairs}
                placeholder="每行一对学生 ID，以逗号分隔"
                onInput={(event) => setProposalForm({ ...proposalForm, forbiddenPairs: event.detail.value })}
              />
              <View className="field-label admin-field-label">草案备注</View>
              <Input
                className="input"
                value={proposalForm.note}
                onInput={(event) => setProposalForm({ ...proposalForm, note: event.detail.value })}
              />
              <Button
                className="button"
                loading={busy === "proposal-create"}
                onClick={() => void createProposal()}
              >
                生成新分组草案
              </Button>
            </View>
          )}

          {proposals.length === 0 && <StatePanel>尚未生成分组草案。</StatePanel>}
          {proposals.map((proposal) => (
            <View className="form-section" key={itemId(proposal)}>
              <View className="split-row">
                <View>
                  <View className="section-heading">配置 v{proposal.configurationVersion}</View>
                  <View className="subtitle">
                    {proposal.groups?.length ?? 0} 组 · 未分组 {proposal.unassignedUserIds?.length ?? 0} 人
                  </View>
                </View>
                <View className="pill">{proposalStatusLabels[proposal.status] || proposal.status}</View>
              </View>
              <View className="subtitle">草案 ID：{itemId(proposal)}</View>
              <View className="subtitle">
                生成于 {formatAdminDate(proposal.createdAt)} · 综合目标分 {proposal.score ?? "--"}
                {proposal.confirmedAt ? ` · 确认于 ${formatAdminDate(proposal.confirmedAt)}` : ""}
              </View>
              <View className="subtitle">
                寝室类型按人数固定：四人组为湖畔，五人组为荔园2栋。
              </View>

              {(proposal.groups ?? []).map((group: any, index: number) => {
                const groupId = itemId(group);
                const groupSize = (group.memberIds ?? []).length;
                const targetArea = dormAvailability?.areas.find(
                  (area) => area.areaId === (groupSize === 5 ? "liyuan" : "hupan")
                );
                return (
                  <View className="admin-allocation-group" key={groupId}>
                    <View className="split-row">
                      <View>
                        <View className="admin-menu-title">第 {index + 1} 组</View>
                        <View className="subtitle">分组 ID：{groupId}</View>
                      </View>
                      <View className="subtitle">
                        均分 {group.averageScore} · 最低 {group.lowestPairScore}
                      </View>
                    </View>
                    {(group.members ?? []).length > 0 ? (
                      (group.members ?? []).map((member: any) => (
                        <View className="list-item" key={member.userId}>
                          <View className="admin-menu-title">{member.realName || member.userId}</View>
                          <View className="subtitle">
                            学号 {member.studentNumber || "未绑定"} ·{" "}
                            {member.gender === "MALE"
                              ? "男"
                              : member.gender === "FEMALE"
                                ? "女"
                                : "性别待补充"}
                            {member.province ? ` · ${member.province}` : ""}
                          </View>
                          <View className="subtitle">
                            MBTI {member.mbtiType || "未填写"}
                            {member.intendedMajor ? ` · ${member.intendedMajor}` : ""}
                          </View>
                          <View className="subtitle">
                            手机 {member.maskedPhone || "未提供"}
                            {(member.preferredAreas ?? []).length > 0
                              ? ` · 首选 ${(member.preferredAreas ?? []).map(optionLabel).join("、")}`
                              : " · 未填写宿舍区首选"}
                          </View>
                        </View>
                      ))
                    ) : (
                      <View className="subtitle">成员 ID：{(group.memberIds ?? []).join("、")}</View>
                    )}
                    <View className="subtitle">
                      宿舍区交集：{(group.dormAreaIntersection ?? []).map(optionLabel).join("、") || "无"}
                    </View>
                    {(group.dormPreferenceSummary ?? []).map((summary: any) => (
                      <View className="subtitle" key={summary.areaId}>
                        {optionLabel(summary.areaId)}：首选 {summary.preferredCount} 人，可接受{" "}
                        {summary.acceptableCount}/{summary.answeredCount || group.memberIds?.length || 0} 人
                      </View>
                    ))}
                    <View className="list-item">
                      <View className="admin-menu-title">
                        {groupSize === 5 ? "荔园2栋五人寝" : "湖畔四人寝"}
                      </View>
                      <View className="subtitle">
                        当前剩余 {targetArea?.remainingRooms ?? 0} 组名额；草案不会提前占用名额。
                      </View>
                    </View>
                    {(group.warnings ?? []).map((warning: string) => (
                      <StatePanel tone="notice" key={warning}>
                        {warning}
                      </StatePanel>
                    ))}
                    <View className="field-label admin-field-label">成员 ID（四人或五人）</View>
                    <Input
                      className="input"
                      value={groupMembers[groupId] ?? (group.memberIds ?? []).join(",")}
                      placeholder="以逗号分隔学生 ID"
                      disabled={!canWrite || proposal.status !== "DRAFT"}
                      onInput={(event) => setGroupMembers({ ...groupMembers, [groupId]: event.detail.value })}
                    />
                    {canWrite && proposal.status === "DRAFT" && (
                      <Button
                        className="button compact secondary"
                        loading={busy === `group-${groupId}`}
                        onClick={() => void updateGroup(proposal, group)}
                      >
                        保存成员调整
                      </Button>
                    )}
                  </View>
                );
              })}

              {(proposal.unassignedUserIds ?? []).length > 0 && (
                <StatePanel tone="notice">
                  待人工处理：
                  {(proposal.unassignedMembers ?? []).length > 0
                    ? proposal.unassignedMembers
                        .map(
                          (member: any) =>
                            `${member.realName || member.userId}${member.studentNumber ? `（${member.studentNumber}）` : ""}`
                        )
                        .join("、")
                    : proposal.unassignedUserIds.join("、")}
                </StatePanel>
              )}

              {proposal.status === "DRAFT" && (
                <StatePanel>
                  确认草案只建立小组，不预占寝室名额。全体成员分别确认后，系统才按当前四人寝或五人寝剩余名额锁定。
                </StatePanel>
              )}

              {canWrite && proposal.status === "DRAFT" && (
                <Button
                  className="button danger"
                  loading={busy === `confirm-${itemId(proposal)}`}
                  onClick={() => void confirmProposal(proposal)}
                >
                  确认正式分组
                </Button>
              )}
            </View>
          ))}
        </>
      )}
    </View>
  );
}

export default function AdminAllocationPage() {
  return (
    <AdminGate title="分组与宿舍" permission="admin:allocation:read">
      {(access) => <Allocation access={access} />}
    </AdminGate>
  );
}
