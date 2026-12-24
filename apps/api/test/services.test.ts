import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  defaultQuestionnaireDefinition,
  invitationCreateSchema,
  matchingWeightsSchema
} from "@zhiren-hub/contracts";
import { buildApp } from "../src/app";
import { isDevAuthAllowed } from "../src/env";
import { DownloadTokenService } from "../src/services/downloadTokens";
import {
  ADMIN_REAUTH_TTL_MS,
  adminIdentityProvider,
  adminSessionHasRecentReauthentication,
  authenticateAdmin,
  createAdminSession,
  decryptAdminSecret,
  encryptAdminSecret,
  hashAdminIdentifier,
  hashAdminPassword,
  maskAdminIdentifier,
  reauthenticateAdminSession,
  resolveAdminSession,
  totpCodeAt,
  verifyAdminPassword,
  verifyTotpCode
} from "../src/services/adminAuth";
import { neutralizeSpreadsheetValue } from "../src/services/adminExports";
import {
  generateFreshmanActivationCode,
  hashCampusEmail,
  hashFreshmanActivationCode,
  hashOtp,
  maskCampusEmail,
  normalizeFreshmanActivationCode,
  verifyOtp
} from "../src/services/freshmanVerification";

describe("download token service", () => {
  it("creates one-time download tokens", () => {
    const service = new DownloadTokenService();
    const token = service.create("file-1", "user-1", 1000);
    expect(service.consume(token)).toMatchObject({ fileId: "file-1", userId: "user-1" });
    expect(service.consume(token)).toBeNull();
  });
});

describe("api input schemas", () => {
  it("validates invitation recipient", () => {
    expect(invitationCreateSchema.safeParse({ recipientId: "" }).success).toBe(false);
    expect(invitationCreateSchema.safeParse({ recipientId: "user-2", message: "hello" }).success).toBe(true);
  });

  it("rejects all-zero matching weights", () => {
    expect(
      matchingWeightsSchema.safeParse({
        schedule: 0,
        lifestyle: 0,
        environment: 0,
        dormArea: 0,
        interests: 0,
        academics: 0,
        personality: 0
      }).success
    ).toBe(false);
  });
});

describe("freshman verification security", () => {
  it("normalizes and hashes email without retaining the address", () => {
    expect(hashCampusEmail(" 12610001@MAIL.SUSTECH.EDU.CN ", "pepper")).toBe(
      hashCampusEmail("12610001@mail.sustech.edu.cn", "pepper")
    );
    expect(hashCampusEmail("12610001@mail.sustech.edu.cn", "pepper")).not.toContain("12610001");
    expect(maskCampusEmail("12610001@mail.sustech.edu.cn")).toBe("12******@mail.sustech.edu.cn");
  });

  it("binds an OTP hash to its challenge and compares it safely", () => {
    const hashed = hashOtp("challenge-1", "123456", "secret");
    expect(verifyOtp("challenge-1", "123456", hashed, "secret")).toBe(true);
    expect(verifyOtp("challenge-1", "654321", hashed, "secret")).toBe(false);
    expect(verifyOtp("challenge-2", "123456", hashed, "secret")).toBe(false);
  });

  it("generates high-entropy freshman activation codes and stores only a domain-separated hash", () => {
    const code = generateFreshmanActivationCode();
    expect(code).toMatch(/^ZH26-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u);
    expect(normalizeFreshmanActivationCode(code)).toMatch(/^ZH26[A-HJ-NP-Z2-9]{12}$/u);
    const hash = hashFreshmanActivationCode(code, "test-secret-at-least-24-characters");
    expect(hash).toMatch(/^[a-f0-9]{64}$/u);
    expect(hash).not.toContain("ZH26");
  });
});

describe("administrator security", () => {
  it("ignores demo credentials unless the development bypass is enabled", async () => {
    expect(isDevAuthAllowed()).toBe(false);
    const prisma = new PrismaClient({ datasourceUrl: "file:./dev.db" });
    const app = await buildApp({ prisma });
    try {
      const forgedHeader = await app.inject({
        method: "GET",
        url: "/api/v1/me",
        headers: { "x-demo-user-id": "user-admin" }
      });
      expect(forgedHeader.statusCode).toBe(401);
      expect(forgedHeader.json().error.code).toBe("UNAUTHORIZED");

      const forgedToken = await app.inject({
        method: "GET",
        url: "/api/v1/me",
        headers: { authorization: "Bearer dev:user-admin" }
      });
      expect(forgedToken.statusCode).toBe(401);
      expect(forgedToken.json().error.code).toBe("UNAUTHORIZED");
    } finally {
      await app.close();
      await prisma.$disconnect();
    }
  });

  it("hashes passwords and encrypts TOTP secrets", () => {
    const passwordHash = hashAdminPassword("a sufficiently long password");
    expect(passwordHash).not.toContain("sufficiently");
    expect(verifyAdminPassword("a sufficiently long password", passwordHash)).toBe(true);
    expect(verifyAdminPassword("a different long password", passwordHash)).toBe(false);

    const encrypted = encryptAdminSecret("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", "local-test-key-at-least-24-chars");
    expect(encrypted).not.toContain("GEZD");
    expect(decryptAdminSecret(encrypted, "local-test-key-at-least-24-chars")).toBe(
      "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    );
  });

  it("accepts RFC-compatible six-digit TOTP windows", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(verifyTotpCode(secret, "287082", 59_000)).toBe(true);
    expect(verifyTotpCode(secret, "000000", 59_000)).toBe(false);
  });

  it("expires sensitive-operation reauthentication after five minutes", () => {
    const now = Date.now();
    const session = {
      sessionId: "session-1",
      accountId: "account-1",
      userId: "user-1",
      username: "admin",
      displayName: "Admin",
      permissions: [],
      isRoot: false,
      expiresAt: new Date(now + 60_000),
      reauthenticatedAt: new Date(now - ADMIN_REAUTH_TTL_MS + 1)
    };
    expect(adminSessionHasRecentReauthentication(session, now)).toBe(true);
    expect(
      adminSessionHasRecentReauthentication(
        { ...session, reauthenticatedAt: new Date(now - ADMIN_REAUTH_TTL_MS - 1) },
        now
      )
    ).toBe(false);
  });

  it("hashes administrator identities and only exposes masked values", () => {
    const emailHash = hashAdminIdentifier(
      "CAMPUS_EMAIL",
      "12000001@mail.sustech.edu.cn",
      "local-test-identity-pepper-at-least-24-chars"
    );
    expect(emailHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(emailHash).not.toContain("12000001");
    expect(adminIdentityProvider("CAMPUS_EMAIL")).toBe("ADMIN_CAMPUS_EMAIL_HMAC");
    expect(maskAdminIdentifier("CAMPUS_EMAIL", "12000001@mail.sustech.edu.cn")).toBe(
      "12****01@mail.sustech.edu.cn"
    );
    expect(maskAdminIdentifier("WECHAT", "sample_wechat")).toBe("sa***at");
  });

  it("supports formal password and TOTP login followed by sensitive-operation reauthentication", async () => {
    const prisma = new PrismaClient({ datasourceUrl: "file:./dev.db" });
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const userId = `test-admin-user-${suffix}`;
    const accountId = `test-admin-account-${suffix}`;
    const password = "test administrator password";
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const encryptionSecret = "local-test-key-at-least-24-chars";
    try {
      const role = await prisma.adminRole.findFirst({ where: { systemRole: "SUPER_ADMIN" } });
      expect(role).toBeTruthy();
      await prisma.user.create({
        data: {
          id: userId,
          displayName: "Security Test Admin",
          role: "PLATFORM_ADMIN",
          status: "ACTIVE",
          isDemo: false
        }
      });
      await prisma.adminAccount.create({
        data: {
          id: accountId,
          userId,
          username: `security-${suffix}`,
          passwordHash: hashAdminPassword(password),
          totpSecretEncrypted: encryptAdminSecret(secret, encryptionSecret),
          status: "ACTIVE",
          roleBindings: {
            create: {
              id: `test-admin-binding-${suffix}`,
              roleId: role!.id
            }
          }
        }
      });

      const login = await authenticateAdmin(
        prisma,
        {
          username: `security-${suffix}`,
          password,
          totpCode: totpCodeAt(secret, Date.now())
        },
        encryptionSecret,
        { ip: "127.0.0.1", userAgent: "vitest" }
      );
      expect(login).toBeTruthy();
      expect(adminSessionHasRecentReauthentication(login!.context)).toBe(true);

      await prisma.adminSession.update({
        where: { id: login!.context.sessionId },
        data: { reauthenticatedAt: new Date(Date.now() - ADMIN_REAUTH_TTL_MS - 1) }
      });
      const stale = await resolveAdminSession(prisma, login!.token);
      expect(stale && adminSessionHasRecentReauthentication(stale)).toBe(false);

      const until = await reauthenticateAdminSession(
        prisma,
        login!.context.sessionId,
        { password, totpCode: totpCodeAt(secret, Date.now()) },
        encryptionSecret
      );
      expect(until?.getTime()).toBeGreaterThan(Date.now());
    } finally {
      await prisma.user.deleteMany({ where: { id: userId } });
      await prisma.$disconnect();
    }
  });

  it("enforces session permission codes on legacy administrator routes", async () => {
    const prisma = new PrismaClient({ datasourceUrl: "file:./dev.db" });
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const userId = `test-analyst-user-${suffix}`;
    const accountId = `test-analyst-account-${suffix}`;
    const password = "test analyst password";
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const encryptionSecret = "local-test-key-at-least-24-chars";
    let app: Awaited<ReturnType<typeof buildApp>> | null = null;
    try {
      const role = await prisma.adminRole.findFirst({ where: { systemRole: "ANALYST" } });
      expect(role).toBeTruthy();
      await prisma.user.create({
        data: {
          id: userId,
          displayName: "Permission Test Analyst",
          role: "PLATFORM_ADMIN",
          status: "ACTIVE",
          isDemo: false
        }
      });
      await prisma.adminAccount.create({
        data: {
          id: accountId,
          userId,
          username: `analyst-${suffix}`,
          passwordHash: hashAdminPassword(password),
          totpSecretEncrypted: encryptAdminSecret(secret, encryptionSecret),
          status: "ACTIVE",
          roleBindings: {
            create: {
              id: `test-analyst-binding-${suffix}`,
              roleId: role!.id
            }
          }
        }
      });
      const login = await authenticateAdmin(
        prisma,
        {
          username: `analyst-${suffix}`,
          password,
          totpCode: totpCodeAt(secret, Date.now())
        },
        encryptionSecret,
        { ip: "127.0.0.1", userAgent: "vitest" }
      );
      expect(login).toBeTruthy();
      app = await buildApp({ prisma });
      const headers = { authorization: `Bearer ${login!.token}` };
      expect(
        (await app.inject({ method: "GET", url: "/api/v1/admin/dashboard", headers }))
          .statusCode
      ).toBe(200);
      expect(
        (await app.inject({ method: "GET", url: "/api/v1/admin/reports", headers }))
          .statusCode
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: "PATCH",
            url: "/api/v1/admin/users/user-admin/status",
            headers,
            payload: { status: "DISABLED", reason: "permission boundary test" }
          })
        ).statusCode
      ).toBe(403);
    } finally {
      if (app) await app.close();
      await prisma.user.deleteMany({ where: { id: userId } });
      await prisma.$disconnect();
    }
  });

  it("validates sensitive admin mutations and persists the published questionnaire state", async () => {
    const prisma = new PrismaClient({ datasourceUrl: "file:./dev.db" });
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const userId = `test-config-admin-user-${suffix}`;
    const accountId = `test-config-admin-account-${suffix}`;
    const questionnaireVersion = `0.99.${Date.now()}`;
    const password = "test configuration administrator password";
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const encryptionSecret = "local-test-key-at-least-24-chars";
    let app: Awaited<ReturnType<typeof buildApp>> | null = null;
    try {
      const role = await prisma.adminRole.findFirst({ where: { systemRole: "SUPER_ADMIN" } });
      expect(role).toBeTruthy();
      await prisma.user.create({
        data: {
          id: userId,
          displayName: "Configuration Test Admin",
          role: "PLATFORM_ADMIN",
          status: "ACTIVE",
          isDemo: false
        }
      });
      await prisma.adminAccount.create({
        data: {
          id: accountId,
          userId,
          username: `config-${suffix}`,
          passwordHash: hashAdminPassword(password),
          totpSecretEncrypted: encryptAdminSecret(secret, encryptionSecret),
          status: "ACTIVE",
          roleBindings: {
            create: {
              id: `test-config-admin-binding-${suffix}`,
              roleId: role!.id
            }
          }
        }
      });
      const login = await authenticateAdmin(
        prisma,
        {
          username: `config-${suffix}`,
          password,
          totpCode: totpCodeAt(secret, Date.now())
        },
        encryptionSecret,
        { ip: "127.0.0.1", userAgent: "vitest" }
      );
      expect(login).toBeTruthy();
      app = await buildApp({ prisma });
      const headers = { authorization: `Bearer ${login!.token}` };

      const invalidFlags = await app.inject({
        method: "PUT",
        url: "/api/v1/admin/feature-flags",
        headers,
        payload: { files: "false" }
      });
      expect(invalidFlags.statusCode).toBe(400);

      const created = await app.inject({
        method: "POST",
        url: "/api/v1/admin/questionnaires",
        headers,
        payload: {
          ...defaultQuestionnaireDefinition,
          version: questionnaireVersion,
          cohort: "2099",
          status: "DRAFT"
        }
      });
      expect(created.statusCode, created.body).toBe(200);
      const questionnaireId = created.json().data.id as string;
      const published = await app.inject({
        method: "POST",
        url: `/api/v1/admin/questionnaires/${questionnaireId}/publish`,
        headers
      });
      expect(published.statusCode).toBe(200);
      const stored = await prisma.questionnaireConfigVersion.findUnique({
        where: { id: questionnaireId }
      });
      expect(stored?.status).toBe("PUBLISHED");
      expect(JSON.parse(stored!.definitionJson)).toMatchObject({
        status: "PUBLISHED",
        cohort: "2099",
        publishedAt: expect.any(String)
      });
    } finally {
      if (app) await app.close();
      await prisma.questionnaireConfigVersion.deleteMany({
        where: { version: questionnaireVersion, cohort: "2099" }
      });
      await prisma.user.deleteMany({ where: { id: userId } });
      await prisma.$disconnect();
    }
  });

  it("lets only the protected root administrator provision an identity-bound account", async () => {
    const prisma = new PrismaClient({ datasourceUrl: "file:./dev.db" });
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const username = `created-${suffix}`;
    const wechatId = `sample${suffix}`;
    let app: Awaited<ReturnType<typeof buildApp>> | null = null;
    let createdUserId = "";
    let createdAccountId = "";
    try {
      const [rootAccount, analystAccount, matchingRole] = await Promise.all([
        prisma.adminAccount.findUnique({
          where: { id: "admin-account-demo" },
          include: { user: true, roleBindings: { include: { role: true } } }
        }),
        prisma.adminAccount.findUnique({
          where: { id: "admin-account-analyst" },
          include: { user: true, roleBindings: { include: { role: true } } }
        }),
        prisma.adminRole.findFirst({ where: { systemRole: "MATCHING_ADMIN" } })
      ]);
      expect(rootAccount).toBeTruthy();
      expect(analystAccount).toBeTruthy();
      expect(matchingRole).toBeTruthy();
      const rootLogin = await createAdminSession(prisma, rootAccount!, {
        ip: "127.0.0.1",
        userAgent: "vitest"
      });
      const analystLogin = await createAdminSession(prisma, analystAccount!, {
        ip: "127.0.0.1",
        userAgent: "vitest"
      });
      expect(rootLogin.context.isRoot).toBe(true);
      expect(analystLogin.context.isRoot).toBe(false);

      app = await buildApp({ prisma });
      const payload = {
        identifierType: "WECHAT",
        identifier: wechatId,
        username,
        displayName: "新管理员",
        initialPassword: "InitialPassword2026",
        roleIds: [matchingRole!.id],
        reason: "负责本届匹配管理"
      };
      const denied = await app.inject({
        method: "POST",
        url: "/api/v1/admin/accounts",
        headers: { authorization: `Bearer ${analystLogin.token}` },
        payload
      });
      expect(denied.statusCode).toBe(403);

      const created = await app.inject({
        method: "POST",
        url: "/api/v1/admin/accounts",
        headers: { authorization: `Bearer ${rootLogin.token}` },
        payload
      });
      expect(created.statusCode).toBe(200);
      const response = created.json().data;
      createdAccountId = response.account.id;
      const account = await prisma.adminAccount.findUnique({ where: { id: createdAccountId } });
      createdUserId = account?.userId ?? "";
      expect(response.account).toMatchObject({
        username,
        identityType: "WECHAT",
        identityMasked: expect.stringContaining("***")
      });
      expect(response.setup.totpSecret).toMatch(/^[A-Z2-7]+$/u);
      expect(JSON.stringify(response)).not.toContain(wechatId);
      const identityLogin = await app.inject({
        method: "POST",
        url: "/api/v1/admin/auth/login",
        payload: {
          username: wechatId,
          password: payload.initialPassword,
          totpCode: totpCodeAt(response.setup.totpSecret, Date.now())
        }
      });
      expect(identityLogin.statusCode).toBe(200);
      expect(identityLogin.json().data.user.username).toBe(username);
      const auditEntry = await prisma.auditLog.findFirst({
        where: { action: "ADMIN_ACCOUNT_CREATE", targetId: createdAccountId },
        orderBy: { createdAt: "desc" }
      });
      expect(auditEntry?.metadataJson).not.toContain(wechatId);
    } finally {
      if (app) await app.close();
      if (createdAccountId)
        await prisma.auditLog.deleteMany({ where: { targetId: createdAccountId } });
      if (createdUserId) await prisma.user.deleteMany({ where: { id: createdUserId } });
      await prisma.adminSession.deleteMany({
        where: { accountId: { in: ["admin-account-demo", "admin-account-analyst"] } }
      });
      await prisma.$disconnect();
    }
  });

  it("neutralizes spreadsheet formula prefixes", () => {
    for (const value of [
      "=1+1",
      "+cmd",
      "-2+3",
      "@SUM(A1:A2)",
      "  =HYPERLINK(\"https://example.test\")",
      "\t@SUM(A1:A2)"
    ])
      expect(neutralizeSpreadsheetValue(value)).toBe(`'${value}`);
    expect(neutralizeSpreadsheetValue("ordinary text")).toBe("ordinary text");
  });
});
