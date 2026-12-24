import React from "react";
import Taro from "@tarojs/taro";
import { Button, Textarea, View } from "@tarojs/components";
import type { MiniappAdminAccess } from "@zhiren-hub/contracts/types";
import { LoadingBlock, PageHeader, SegmentedTabs, StatePanel } from "../../../components/ui";
import { api } from "../../../services/api";
import { AdminGate, formatAdminDate, hasAdminPermission } from "../shared";

type ReviewFilter = "PENDING" | "APPROVED" | "REJECTED" | "ALL";

function approvalBlockReason(review: any) {
  if (!review.eligibilityMatched) return "当前申请尚未命中新生名单。";
  if (!review.eligibilityActive) return "对应名单资格未生效、已停用或已过期。";
  if (review.eligibilityBound) return "对应名单资格已绑定其他微信账号。";
  return "";
}

function VerificationReviews({ access }: { access: MiniappAdminAccess }) {
  const canWrite = hasAdminPermission(access, "admin:students:write");
  const [filter, setFilter] = React.useState<ReviewFilter>("PENDING");
  const [reviews, setReviews] = React.useState<any[]>([]);
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setReviews(await api.adminFreshmanVerificationReviews(filter));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "人工复核列表加载失败");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function decide(review: any, decision: "APPROVE" | "REJECT") {
    const reviewId = review.id ?? review._id;
    try {
      const reviewNote = String(notes[reviewId] || "").trim();
      if (reviewNote.length < 4) {
        await Taro.showToast({ title: "请先填写至少 4 个字的核验说明", icon: "none" });
        return;
      }
      if (decision === "APPROVE") {
        const blockReason = approvalBlockReason(review);
        if (review.eligibilityBound) {
          await Taro.showModal({
            title: "不能覆盖已有绑定",
            content: `${blockReason} 请先核查并处理原绑定关系。`,
            showCancel: false
          });
          return;
        }
        const confirmation = await Taro.showModal({
          title: blockReason ? "确认人工兜底审批" : "确认通过新生认证",
          content: blockReason
            ? `${blockReason} 请确认已核验申请人的姓名、学号和本人身份。系统会补录资格并绑定当前微信。`
            : "请确认已核验申请人的姓名、学号和本人身份。批准后将立即绑定其当前微信。",
          confirmText: blockReason ? "人工通过" : "确认通过"
        });
        if (!confirmation.confirm) return;
      }
      setBusy(reviewId);
      setError("");
      await api.adminDecideFreshmanVerificationReview(reviewId, decision, reviewNote);
      await load();
      await Taro.showToast({
        title: decision === "APPROVE" ? "复核已通过" : "申请已驳回",
        icon: "success"
      });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "人工复核处理失败";
      setError(message);
      try {
        await Taro.showModal({ title: "处理失败", content: message, showCancel: false });
      } catch {
        await Taro.showToast({ title: "操作失败，请查看页面提示", icon: "none" }).catch(() => undefined);
      }
    } finally {
      setBusy("");
    }
  }

  return (
    <View className="page admin-page">
      <PageHeader title="新生认证复核" subtitle="管理员核验申请信息后处理认证。" />
      <SegmentedTabs
        value={filter}
        items={[
          { value: "PENDING", label: "待处理" },
          { value: "APPROVED", label: "已通过" },
          { value: "REJECTED", label: "未通过" },
          { value: "ALL", label: "全部" }
        ]}
        onChange={setFilter}
      />
      {loading && <LoadingBlock rows={5} />}
      {error && <StatePanel tone="error">{error}</StatePanel>}
      {!loading && reviews.length === 0 && <StatePanel>当前筛选条件下没有复核申请。</StatePanel>}

      {!loading &&
        reviews.map((review) => {
          const reviewId = review.id ?? review._id;
          const canApprove =
            review.eligibilityMatched && review.eligibilityActive && !review.eligibilityBound;
          const blockReason = approvalBlockReason(review);
          return (
            <View className="form-section" key={reviewId}>
              <View className="split-row">
                <View>
                  <View className="section-heading">{review.realName}</View>
                  <View className="subtitle">学号 {review.studentNumber}</View>
                </View>
                <View className="pill">{review.status}</View>
              </View>
              <View className="subtitle">提交时间：{formatAdminDate(review.submittedAt)}</View>
              <View className="section-description">申请原因：{review.reason}</View>
              <StatePanel tone={canApprove ? "notice" : "error"}>
                {canApprove
                  ? "姓名、学号与当前届有效名单一致。"
                  : review.eligibilityBound
                    ? blockReason
                    : `${blockReason} 完成身份核验后可由管理员处理。`}
              </StatePanel>
              {review.status === "PENDING" && canWrite && (
                <>
                  <View className="field-label">核验说明</View>
                  <Textarea
                    className="textarea"
                    maxlength={500}
                    value={notes[reviewId] || ""}
                    placeholder="请填写核验结论；请勿记录身份证号等额外敏感信息。"
                    onInput={(event) =>
                      setNotes((current) => ({ ...current, [reviewId]: event.detail.value }))
                    }
                  />
                  <View className="action-row">
                    <Button
                      className="button compact"
                      loading={busy === reviewId}
                      disabled={busy === reviewId}
                      onClick={() => void decide(review, "APPROVE")}
                    >
                      核验通过
                    </Button>
                    <Button
                      className="button compact secondary"
                      disabled={busy === reviewId}
                      onClick={() => void decide(review, "REJECT")}
                    >
                      驳回申请
                    </Button>
                  </View>
                </>
              )}
              {review.reviewNote && (
                <View className="section-description">处理说明：{review.reviewNote}</View>
              )}
            </View>
          );
        })}
    </View>
  );
}

export default function VerificationReviewsPage() {
  return (
    <AdminGate title="新生认证复核" permission="admin:students:read">
      {(access) => <VerificationReviews access={access} />}
    </AdminGate>
  );
}
