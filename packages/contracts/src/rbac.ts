import {
  ADMIN_PERMISSION_CODES,
  type AdminPermissionCode,
  type AdminSystemRole,
  type AuthenticatedActor,
  type OrgRole,
  type PlatformRole
} from "./types";

export const ADMIN_SYSTEM_ROLE_PERMISSIONS: Record<AdminSystemRole, AdminPermissionCode[]> = {
  SUPER_ADMIN: [...ADMIN_PERMISSION_CODES],
  MATCHING_ADMIN: [
    "admin:dashboard:read",
    "admin:students:read",
    "admin:students:sensitive:read",
    "admin:questionnaires:read",
    "admin:questionnaires:write",
    "admin:matching:read",
    "admin:matching:write",
    "admin:allocation:read",
    "admin:allocation:write",
    "admin:analytics:read",
    "admin:reports:read",
    "admin:reports:write",
    "admin:exports:create"
  ],
  STUDENT_ADMIN: [
    "admin:dashboard:read",
    "admin:students:read",
    "admin:students:write",
    "admin:students:sensitive:read",
    "admin:allocation:read",
    "admin:analytics:read",
    "admin:reports:read",
    "admin:reports:write",
    "admin:exports:create"
  ],
  ANALYST: [
    "admin:dashboard:read",
    "admin:students:read",
    "admin:matching:read",
    "admin:allocation:read",
    "admin:analytics:read",
    "admin:exports:create"
  ],
  READ_ONLY_ADMIN: [
    "admin:dashboard:read",
    "admin:students:read",
    "admin:students:sensitive:read",
    "admin:questionnaires:read",
    "admin:matching:read",
    "admin:allocation:read",
    "admin:analytics:read",
    "admin:reports:read",
    "admin:roles:read",
    "admin:audit:read"
  ],
  AUDITOR: ["admin:dashboard:read", "admin:allocation:read", "admin:audit:read", "admin:roles:read"]
};

export const ADMIN_SYSTEM_ROLE_INFO: Record<
  AdminSystemRole,
  { level: number; label: string; description: string }
> = {
  SUPER_ADMIN: {
    level: 6,
    label: "最高管理员",
    description: "拥有全部权限，可新增管理员、分配角色和处理高风险操作。"
  },
  MATCHING_ADMIN: {
    level: 5,
    label: "匹配管理员",
    description: "维护问卷与算法、查看学生、审核分组和处理匹配举报。"
  },
  STUDENT_ADMIN: {
    level: 4,
    label: "学生管理员",
    description: "维护新生资格和学生档案，可只读查看完整分组情况。"
  },
  ANALYST: {
    level: 3,
    label: "数据分析员",
    description: "只读查看统计、匹配配置和分组，并可创建非敏感导出。"
  },
  READ_ONLY_ADMIN: {
    level: 2,
    label: "只读管理员",
    description: "可查看全部管理信息，但不能修改配置、学生、分组、权限或创建导出。"
  },
  AUDITOR: {
    level: 1,
    label: "审计员",
    description: "只读查看分组、管理员角色和审计记录，不可修改业务数据。"
  }
};

export function adminRoleCan(
  permissions: readonly AdminPermissionCode[],
  permission: AdminPermissionCode
): boolean {
  return permissions.includes(permission);
}

export function canDelegateAdminPermissions(
  granterPermissions: readonly AdminPermissionCode[],
  requestedPermissions: readonly AdminPermissionCode[]
): boolean {
  const allowed = new Set(granterPermissions);
  return requestedPermissions.every((permission) => allowed.has(permission));
}

export const PERMISSIONS = [
  "profile:read:self",
  "profile:update:self",
  "roommate:profile:write",
  "roommate:recommendations:read",
  "roommate:invitation:write",
  "organization:manage:self",
  "organization:members:read",
  "organization:members:write",
  "work-record:create",
  "organization:stats:read",
  "files:upload",
  "files:download",
  "files:permission:manage",
  "audit:organization:read",
  "reports:moderate",
  "matching:settings:write",
  "platform:organizations:manage",
  "admin:dashboard:read"
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type AccessContext = {
  ownerId?: string;
  organizationId?: string;
  departmentId?: string | null;
};

const platformRank: Record<PlatformRole, number> = {
  STUDENT: 1,
  PLATFORM_MODERATOR: 2,
  PLATFORM_ADMIN: 3
};

const orgRank: Record<OrgRole, number> = {
  OBSERVER: 1,
  MEMBER: 2,
  DEPARTMENT_LEAD: 3,
  ORG_ADMIN: 4,
  ORG_OWNER: 5
};

export function isPlatformAdmin(actor: AuthenticatedActor): boolean {
  return actor.platformRole === "PLATFORM_ADMIN";
}

export function hasPlatformRole(actor: AuthenticatedActor, role: PlatformRole): boolean {
  return platformRank[actor.platformRole] >= platformRank[role];
}

export function highestOrgRole(actor: AuthenticatedActor, organizationId?: string): OrgRole | undefined {
  const memberships = organizationId
    ? actor.memberships.filter((membership) => membership.organizationId === organizationId)
    : actor.memberships;
  return memberships.map((membership) => membership.role).sort((a, b) => orgRank[b] - orgRank[a])[0];
}

export function hasOrgRole(actor: AuthenticatedActor, organizationId: string, role: OrgRole): boolean {
  const current = highestOrgRole(actor, organizationId);
  return current ? orgRank[current] >= orgRank[role] : false;
}

export function can(actor: AuthenticatedActor, permission: Permission, context: AccessContext = {}): boolean {
  if (isPlatformAdmin(actor)) {
    return true;
  }

  switch (permission) {
    case "profile:read:self":
    case "profile:update:self":
      return context.ownerId === actor.id;
    case "roommate:profile:write":
    case "roommate:recommendations:read":
    case "roommate:invitation:write":
    case "files:upload":
      return true;
    case "files:download":
      return true;
    case "organization:members:read":
    case "organization:stats:read":
      return Boolean(context.organizationId && highestOrgRole(actor, context.organizationId));
    case "organization:manage:self":
    case "work-record:create":
    case "files:permission:manage":
    case "audit:organization:read":
      return Boolean(context.organizationId && hasOrgRole(actor, context.organizationId, "ORG_ADMIN"));
    case "organization:members:write": {
      if (!context.organizationId) return false;
      const role = highestOrgRole(actor, context.organizationId);
      if (!role) return false;
      if (orgRank[role] >= orgRank.ORG_ADMIN) return true;
      if (role === "DEPARTMENT_LEAD") {
        return actor.memberships.some(
          (membership) =>
            membership.organizationId === context.organizationId &&
            membership.role === "DEPARTMENT_LEAD" &&
            membership.departmentId === context.departmentId
        );
      }
      return false;
    }
    case "reports:moderate":
      return hasPlatformRole(actor, "PLATFORM_MODERATOR");
    case "matching:settings:write":
    case "platform:organizations:manage":
    case "admin:dashboard:read":
      return hasPlatformRole(actor, "PLATFORM_ADMIN");
    default:
      return false;
  }
}

export function forbidden(message = "你没有执行此操作的权限") {
  return {
    error: {
      code: "FORBIDDEN" as const,
      message,
      details: {}
    }
  };
}
