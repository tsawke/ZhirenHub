import { describe, expect, it } from "vitest";
import { adminAccountCreateSchema, adminDemoLoginSchema } from "../src";

describe("admin account contracts", () => {
  it("accepts campus email and WeChat identity provisioning requests", () => {
    const base = {
      username: "matching-admin",
      displayName: "匹配管理员",
      initialPassword: "StrongPassword2026",
      roleIds: ["admin-role-matching-admin"],
      reason: "负责本届宿舍匹配"
    };

    expect(
      adminAccountCreateSchema.safeParse({
        ...base,
        identifierType: "CAMPUS_EMAIL",
        identifier: "12000001@mail.sustech.edu.cn"
      }).success
    ).toBe(true);
    expect(
      adminAccountCreateSchema.safeParse({
        ...base,
        identifierType: "WECHAT",
        identifier: "demoowner"
      }).success
    ).toBe(true);
  });

  it("rejects malformed identities and weak initial passwords", () => {
    expect(
      adminAccountCreateSchema.safeParse({
        identifierType: "WECHAT",
        identifier: "12",
        username: "admin",
        displayName: "管理员",
        initialPassword: "passwordonly",
        roleIds: ["role"],
        reason: "测试管理员账号"
      }).success
    ).toBe(false);
    expect(adminDemoLoginSchema.safeParse({ username: "matching-admin" }).success).toBe(true);
  });
});
