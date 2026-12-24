import { describe, expect, it } from "vitest";
import {
  ADMIN_SYSTEM_ROLE_INFO,
  ADMIN_SYSTEM_ROLE_PERMISSIONS,
  can,
  canDelegateAdminPermissions,
  type AuthenticatedActor
} from "../src";

const student: AuthenticatedActor = {
  id: "user-1",
  displayName: "Student",
  platformRole: "STUDENT",
  memberships: [{ organizationId: "org-1", departmentId: "dept-1", role: "DEPARTMENT_LEAD" }]
};

describe("rbac", () => {
  it("allows self profile reads only for self", () => {
    expect(can(student, "profile:read:self", { ownerId: "user-1" })).toBe(true);
    expect(can(student, "profile:read:self", { ownerId: "user-2" })).toBe(false);
  });

  it("limits department leads to their department", () => {
    expect(
      can(student, "organization:members:write", { organizationId: "org-1", departmentId: "dept-1" })
    ).toBe(true);
    expect(
      can(student, "organization:members:write", { organizationId: "org-1", departmentId: "dept-2" })
    ).toBe(false);
  });

  it("prevents administrators from delegating permissions they do not hold", () => {
    expect(
      canDelegateAdminPermissions(
        ["admin:roles:write", "admin:students:read"],
        ["admin:students:read"]
      )
    ).toBe(true);
    expect(
      canDelegateAdminPermissions(
        ["admin:roles:write"],
        ["admin:roles:write", "admin:exports:sensitive"]
      )
    ).toBe(false);
  });

  it("defines six administrator levels and gives every built-in role group visibility", () => {
    expect(Object.values(ADMIN_SYSTEM_ROLE_INFO).map((role) => role.level).sort()).toEqual([
      1, 2, 3, 4, 5, 6
    ]);
    for (const permissions of Object.values(ADMIN_SYSTEM_ROLE_PERMISSIONS)) {
      expect(permissions).toContain("admin:allocation:read");
    }
  });
});
