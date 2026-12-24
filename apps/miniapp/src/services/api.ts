import Taro from "@tarojs/taro";
import { initCloudBase, isCloudBaseWeapp } from "./cloudbase";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

type ApiResponse<T> = {
  data?: T;
  meta?: Record<string, unknown>;
  error?: { code: string; message: string; details?: Record<string, unknown> };
};

const apiBase = process.env.TARO_APP_API_BASE_URL;

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
  }
}

function token() {
  return Taro.getStorageSync("zhirenhub.token") || "";
}

async function request<T>(method: Method, path: string, data?: unknown): Promise<T> {
  const currentToken = token();
  const requestData = data ?? (method === "GET" ? undefined : {});
  if (isCloudBaseWeapp()) {
    initCloudBase();
    const response = await Taro.cloud.callFunction({
      name: "zhirenHubApi",
      data: { method, path, data: requestData, token: currentToken }
    });
    const payload = response.result as ApiResponse<T>;
    if (payload.error)
      throw new ApiClientError(payload.error.code, payload.error.message, payload.error.details);
    return payload.data as T;
  }

  const response = await Taro.request<ApiResponse<T>>({
    url: `${apiBase}${path}`,
    method,
    data: requestData,
    header: {
      Authorization: currentToken ? `Bearer ${currentToken}` : "",
      "Content-Type": "application/json"
    }
  });
  if (response.data.error)
    throw new ApiClientError(
      response.data.error.code,
      response.data.error.message,
      response.data.error.details
    );
  return response.data.data as T;
}

export const api = {
  personas: () => request<any[]>("GET", "/auth/personas"),
  devLogin: (personaId: string) =>
    request<{ token: string; user: any; personas: any[] }>("POST", "/auth/dev-login", { personaId }),
  cloudLogin: (
    profile?: { displayName?: string },
    policyConsents?: { userServiceAgreementVersion: string; privacyPolicyVersion: string }
  ) =>
    request<{ token: string; user: any; onboarding?: any }>("POST", "/auth/cloud-login", {
      profile,
      policyConsents
    }),
  logout: () => request("POST", "/auth/logout"),
  me: () => request<any>("GET", "/me"),
  patchMe: (data: any) => request("PATCH", "/me/profile", data),
  consents: () => request<any[]>("GET", "/me/consents"),
  consent: (policyKey: string, policyVersion = "0.5.0") =>
    request("POST", "/me/consents", { policyKey, policyVersion, accepted: true }),
  freshmanVerification: () => request<any>("GET", "/me/freshman-verification"),
  verifyFreshmanIdCard: (realName: string, idCardNumber: string) =>
    request<any>("POST", "/me/freshman-verification/id-card", { realName, idCardNumber }),
  requestFreshmanEmailCode: (realName: string, studentNumber: string) =>
    request<any>("POST", "/me/freshman-verification/email/request-code", {
      realName,
      studentNumber
    }),
  confirmFreshmanEmailCode: (realName: string, studentNumber: string, code: string) =>
    request<any>("POST", "/me/freshman-verification/email/confirm", {
      realName,
      studentNumber,
      code
    }),
  activateFreshmanCode: (realName: string, code: string) =>
    request<any>("POST", "/me/freshman-verification/activation-code", {
      realName,
      code
    }),
  requestFreshmanManualReview: (realName: string, studentNumber: string, reason: string) =>
    request<any>("POST", "/me/freshman-verification/manual-review", {
      realName,
      studentNumber,
      reason
    }),
  releases: () => request<any[]>("GET", "/app/releases"),
  appConfig: () => request<any>("GET", "/app/config"),
  runtimeConfig: () => request<any>("GET", "/app/runtime-config"),
  questionnaire: () => request<any>("GET", "/app/questionnaire"),
  deletionRequest: () => request("POST", "/me/account-deletion-request"),
  roommateProfile: () => request<any>("GET", "/roommate/profile"),
  saveRoommateProfile: (data: any) => request<any>("PUT", "/roommate/profile", data),
  publishRoommateProfile: () => request<any>("POST", "/roommate/profile/publish"),
  pauseRoommateProfile: () => request<any>("POST", "/roommate/profile/pause"),
  deleteRoommateProfile: () => request("DELETE", "/roommate/profile"),
  recommendations: (cursor?: string, limit = 20) => request<any>("GET", "/roommate/lobby", { cursor, limit }),
  searchRoommateStudent: (query: string) => request<any[]>("GET", "/roommate/students/search", { q: query }),
  recommendationDetail: (userId: string) => request<any>("GET", `/roommate/recommendations/${userId}`),
  favorites: () => request<any[]>("GET", "/roommate/favorites"),
  favorite: (userId: string) => request("POST", `/roommate/favorites/${userId}`),
  unfavorite: (userId: string) => request("DELETE", `/roommate/favorites/${userId}`),
  invite: (recipientId: string, message?: string) =>
    request("POST", "/roommate/invitations", { recipientId, message }),
  invitations: () => request<any[]>("GET", "/roommate/invitations"),
  acceptInvitation: (id: string) => request("POST", `/roommate/invitations/${id}/accept`),
  rejectInvitation: (id: string) => request("POST", `/roommate/invitations/${id}/reject`),
  withdrawInvitation: (id: string) => request("POST", `/roommate/invitations/${id}/withdraw`),
  blocks: () => request<any[]>("GET", "/roommate/blocks"),
  block: (userId: string) => request("POST", `/roommate/blocks/${userId}`),
  unblock: (userId: string) => request("DELETE", `/roommate/blocks/${userId}`),
  report: (targetUserId: string, reason: string) =>
    request("POST", "/roommate/reports", { targetUserId, category: "PROFILE", reason }),
  createGroup: (memberIds: string[], title: string) =>
    request("POST", "/roommate/groups", { memberIds, title }),
  dormAvailability: () => request<any>("GET", "/roommate/dorm-availability"),
  groups: () => request<any[]>("GET", "/roommate/groups"),
  group: (id: string) => request<any>("GET", `/roommate/groups/${id}`),
  addGroupMember: (id: string, userId: string) =>
    request<any>("POST", `/roommate/groups/${id}/members`, { userId }),
  lockGroup: (id: string) => request<any>("POST", `/roommate/groups/${id}/lock`),
  removeGroupMember: (id: string, userId: string) =>
    request<any>("DELETE", `/roommate/groups/${id}/members/${userId}`),
  organizations: () => request<any[]>("GET", "/organizations"),
  organization: (id: string) => request<any>("GET", `/organizations/${id}`),
  organizationMembers: (id: string) => request<any[]>("GET", `/organizations/${id}/members`),
  organizationStats: (id: string) => request<any>("GET", `/organizations/${id}/stats`),
  workRecords: (organizationId?: string) =>
    request<any[]>("GET", `/work-records${organizationId ? `?organizationId=${organizationId}` : ""}`),
  files: () => request<any[]>("GET", "/files"),
  uploadDemoFile: () =>
    request<any>("POST", "/files/upload", {
      filename: "miniapp-demo-note.txt",
      mimeType: "text/plain",
      visibility: "PRIVATE"
    }),
  downloadToken: (id: string) => request<any>("POST", `/files/${id}/download-token`),
  storageHealth: () => request<any>("GET", "/storage/health"),
  notifications: () => request<any[]>("GET", "/notifications"),
  readNotification: (id: string) => request("POST", `/notifications/${id}/read`),
  readAllNotifications: () => request("POST", "/notifications/read-all"),
  adminAccess: () => request<any>("GET", "/admin/access"),
  requestAdminBootstrapCode: (email: string) =>
    request<any>("POST", "/admin/bootstrap/request-code", { email }),
  confirmAdminBootstrap: (email: string, code: string) =>
    request<any>("POST", "/admin/bootstrap/confirm", { email, code }),
  activateAdminInvitation: (identifierType: "CAMPUS_EMAIL" | "WECHAT", identifier: string, code: string) =>
    request<any>("POST", "/admin/activate", { identifierType, identifier, code }),
  activateAdminQualification: (code: string) =>
    request<any>("POST", "/admin/qualification/activate", { code }),
  adminDashboard: () => request<any>("GET", "/admin/dashboard"),
  adminAnalytics: () => request<any>("GET", "/admin/analytics"),
  adminStudents: (filters: Record<string, string> = {}) => request<any[]>("GET", "/admin/students", filters),
  adminFreshmanVerificationReviews: (status = "PENDING") =>
    request<any[]>("GET", "/admin/freshman-verification-reviews", { status }),
  adminFreshmanActivationCodes: (status = "ALL") =>
    request<any[]>("GET", "/admin/freshman-activation-codes", { status }),
  adminCreateFreshmanActivationCode: (data: {
    studentNumber: string;
    realName: string;
    expiresInDays: number;
    reason: string;
  }) => request<any>("POST", "/admin/freshman-activation-codes", data),
  adminRevokeFreshmanActivationCode: (id: string, reason: string) =>
    request<any>("POST", `/admin/freshman-activation-codes/${id}/revoke`, { reason }),
  adminDecideFreshmanVerificationReview: (id: string, decision: "APPROVE" | "REJECT", reviewNote: string) =>
    request<any>("POST", `/admin/freshman-verification-reviews/${id}`, {
      decision,
      reviewNote,
      confirmedOffline: decision === "APPROVE"
    }),
  adminStudent: (userId: string) => request<any>("GET", `/admin/students/${userId}`),
  adminUpdateStudent: (userId: string, data: any) => request<any>("PATCH", `/admin/students/${userId}`, data),
  adminRuntimeConfigs: () => request<any[]>("GET", "/admin/runtime-configs"),
  adminCreateRuntimeConfig: (data: any) => request<any>("POST", "/admin/runtime-configs", data),
  adminUpdateRuntimeConfig: (id: string, data: any) =>
    request<any>("PUT", `/admin/runtime-configs/${id}`, data),
  adminPublishRuntimeConfig: (id: string, reason: string) =>
    request<any>("POST", `/admin/runtime-configs/${id}/publish`, { reason }),
  adminRollbackRuntimeConfig: (id: string, reason: string) =>
    request<any>("POST", `/admin/runtime-configs/${id}/rollback`, { reason }),
  adminMatchingConfigs: () => request<any[]>("GET", "/admin/matching-configs"),
  adminCreateMatchingConfig: (data: any) => request<any>("POST", "/admin/matching-configs", data),
  adminUpdateMatchingConfig: (id: string, data: any) =>
    request<any>("PUT", `/admin/matching-configs/${id}`, data),
  adminPreviewMatchingConfig: (data: any) => request<any>("POST", "/admin/matching-configs/preview", data),
  adminPublishMatchingConfig: (id: string, reason: string) =>
    request<any>("POST", `/admin/matching-configs/${id}/publish`, { reason }),
  adminRollbackMatchingConfig: (id: string, reason: string) =>
    request<any>("POST", `/admin/matching-configs/${id}/rollback`, { reason }),
  adminQuestionnaires: () => request<any[]>("GET", "/admin/questionnaires"),
  adminCreateQuestionnaire: (data: any) => request<any>("POST", "/admin/questionnaires", data),
  adminUpdateQuestionnaire: (id: string, data: any) =>
    request<any>("PUT", `/admin/questionnaires/${id}`, data),
  adminPublishQuestionnaire: (id: string, reason: string) =>
    request<any>("POST", `/admin/questionnaires/${id}/publish`, { reason }),
  adminDormAreas: () => request<any[]>("GET", "/admin/dorm-areas"),
  adminDormArrangement: (cohort: string) => request<any>("GET", "/admin/dorm-arrangement", { cohort }),
  adminDormAvailability: (cohort: string) => request<any>("GET", "/admin/dorm-availability", { cohort }),
  adminDormClaimControl: (cohort: string) => request<any>("GET", "/admin/dorm-claim-control", { cohort }),
  adminUpdateDormClaimControl: (data: { enabled?: boolean; closedMessage?: string }) =>
    request<any>("PUT", "/admin/dorm-claim-control", data),
  adminUpdateDormArea: (id: string, data: any) => request<any>("PUT", `/admin/dorm-areas/${id}`, data),
  adminRoommateGroups: () => request<any[]>("GET", "/admin/roommate-groups"),
  adminUnlockRoommateGroup: (id: string, reason: string) =>
    request<any>("POST", `/admin/roommate-groups/${id}/unlock`, { reason }),
  adminAllocationProposals: () => request<any[]>("GET", "/admin/allocation-proposals"),
  adminCreateAllocationProposal: (data: any) => request<any>("POST", "/admin/allocation-proposals", data),
  adminUpdateAllocationGroup: (proposalId: string, groupId: string, data: any) =>
    request<any>("PATCH", `/admin/allocation-proposals/${proposalId}/groups/${groupId}`, data),
  adminConfirmAllocationProposal: (id: string, reason: string) =>
    request<any>("POST", `/admin/allocation-proposals/${id}/confirm`, { reason }),
  adminRoles: () => request<any>("GET", "/admin/roles"),
  adminCreateRole: (data: any) => request<any>("POST", "/admin/roles", data),
  adminAccounts: () => request<any[]>("GET", "/admin/accounts"),
  adminInviteAccount: (data: any) => request<any>("POST", "/admin/accounts", data),
  adminUpdateAccountRoles: (id: string, roleIds: string[], reason: string) =>
    request<any>("PUT", `/admin/accounts/${id}/roles`, { roleIds, reason }),
  adminUpdateAccountStatus: (id: string, status: "ACTIVE" | "DISABLED", reason: string) =>
    request<any>("PATCH", `/admin/accounts/${id}/status`, { status, reason }),
  adminFeatureFlags: () => request<any>("GET", "/admin/feature-flags"),
  adminUpdateFeatureFlags: (data: any) => request<any>("PUT", "/admin/feature-flags", data),
  adminExports: () => request<any[]>("GET", "/admin/exports"),
  adminCreateExport: (data: any) => request<any>("POST", "/admin/exports", data),
  adminProcessExport: (id: string, confirmSensitiveExport = false) =>
    request<any>("POST", `/admin/exports/${id}/process`, { confirmSensitiveExport }),
  adminExportDownload: (id: string) => request<any>("GET", `/admin/exports/${id}/download`),
  adminReports: () => request<any[]>("GET", "/admin/reports"),
  adminUpdateReport: (id: string, data: any) => request<any>("PATCH", `/admin/reports/${id}`, data),
  adminAuditLogs: () => request<any[]>("GET", "/admin/audit-logs")
};
