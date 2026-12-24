import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Module, { createRequire } from "node:module";
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

// Each case reloads the bundled cloud function, whose XLSX dependency registers an exit hook.
process.setMaxListeners(Math.max(process.getMaxListeners(), 40));

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const cloudFunctionPath = resolve(__dirname, "../cloudfunctions/zhirenHubApi/index.js");
const originalDemoAuth = process.env.ZHIRENHUB_ENABLE_DEMO_AUTH;
const securityEnvironmentKeys = [
  "CAMPUS_EMAIL_HASH_PEPPER",
  "FRESHMAN_PHONE_HASH_PEPPER",
  "ADMIN_IDENTITY_HASH_PEPPER",
  "OTP_HASH_SECRET",
  "ZHIRENHUB_ROOT_ADMIN_EMAIL_HASH",
  "ZHIRENHUB_ROOT_ADMIN_WECHAT_HASH",
  "FRESHMAN_ID_CARD_HASH_PEPPER",
  "ZHIRENHUB_TENCENT_SECRET_ID",
  "ZHIRENHUB_TENCENT_SECRET_KEY",
  "TENCENT_SES_FROM",
  "TENCENT_SES_TEMPLATE_ID"
];
const originalSecurityEnvironment = Object.fromEntries(
  securityEnvironmentKeys.map((key) => [key, process.env[key]])
);
const originalModuleLoad = Module._load;
const policyVersions = {
  user_service_agreement: "2026-08-03",
  privacy_policy: "2026-08-03"
};
const policyConsents = {
  userServiceAgreementVersion: "2026-08-03",
  privacyPolicyVersion: "2026-08-03"
};

function createMockCloud(options = {}) {
  const context = {
    OPENID: options.openid || "openid-test-user",
    UNIONID: options.unionid || "",
    APPID: options.appid || "wx-test-app"
  };
  const collections = new Map();
  const uploads = new Map();

  function collectionStore(name) {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  }

  function matchesQuery(document, query) {
    return Object.entries(query).every(([key, value]) => document[key] === value);
  }

  function queryResult(store, query = null) {
    let offset = 0;
    let limit = options.pageSize ?? Number.POSITIVE_INFINITY;
    const builder = {
      skip(value) {
        offset = value;
        return builder;
      },
      limit(value) {
        limit = value;
        return builder;
      },
      get() {
        const values = Array.from(store.values()).filter(
          (document) => !query || matchesQuery(document, query)
        );
        return Promise.resolve({ data: values.slice(offset, offset + limit) });
      }
    };
    return builder;
  }

  return {
    collections,
    uploads,
    setContext(next) {
      Object.assign(context, next);
    },
    sdk: {
      DYNAMIC_CURRENT_ENV: "mock-env",
      init: vi.fn(),
      getWXContext: () => context,
      openapi: {
        phonenumber: {
          getPhoneNumber: vi.fn(async () => ({
            errCode: options.phoneAuthorizationErrorCode || 0,
            phoneInfo: options.authorizedPhone
              ? {
                  phoneNumber: options.authorizedPhone,
                  purePhoneNumber: options.authorizedPhone,
                  countryCode: "86"
                }
              : undefined
          }))
        },
        security: {
          msgSecCheck: vi.fn(async () => ({
            errCode: options.contentCheckErrorCode || 0,
            errMsg: options.contentCheckErrorCode ? "content check failed" : "ok",
            result: { suggest: options.contentSuggestion || "pass" }
          }))
        }
      },
      uploadFile: vi.fn(async ({ cloudPath, fileContent }) => {
        const fileID = `cloud://mock-env/${cloudPath}`;
        uploads.set(fileID, Buffer.from(fileContent));
        return { fileID };
      }),
      getTempFileURL: vi.fn(async ({ fileList }) => ({
        fileList: fileList.map((fileID) => ({
          fileID,
          tempFileURL: `https://mock-cloud.example/${encodeURIComponent(fileID)}`,
          status: 0
        }))
      })),
      database: () => {
        const databaseApi = {
          collection(name) {
            const store = collectionStore(name);
            return {
              doc(id) {
                return {
                  set({ data }) {
                    if (Object.prototype.hasOwnProperty.call(data, "_id")) {
                      return Promise.reject(new Error("_id is immutable"));
                    }
                    store.set(id, { ...data, _id: id });
                    return Promise.resolve({ updated: 1 });
                  },
                  update({ data }) {
                    const existing = store.get(id);
                    if (!existing) return Promise.reject(new Error("document not found"));
                    store.set(id, { ...existing, ...data });
                    return Promise.resolve({ updated: 1 });
                  },
                  get() {
                    const existing = store.get(id);
                    if (!existing) return Promise.reject(new Error("document not found"));
                    return Promise.resolve({ data: existing });
                  },
                  remove() {
                    const deleted = store.delete(id);
                    return deleted
                      ? Promise.resolve({ deleted: 1 })
                      : Promise.reject(new Error("document not found"));
                  }
                };
              },
              where(query) {
                const builder = queryResult(store, query);
                builder.update = ({ data }) => {
                  let updated = 0;
                  for (const [id, document] of store.entries()) {
                    if (!matchesQuery(document, query)) continue;
                    store.set(id, { ...document, ...data });
                    updated += 1;
                  }
                  return Promise.resolve({ updated, stats: { updated } });
                };
                return builder;
              },
              count() {
                return Promise.resolve({ total: store.size });
              },
              ...queryResult(store)
            };
          }
        };
        databaseApi.runTransaction = async (callback) => {
          const snapshots = new Map(
            [...collections.entries()].map(([name, store]) => [
              name,
              new Map([...store.entries()].map(([id, document]) => [id, { ...document }]))
            ])
          );
          try {
            return await callback(databaseApi);
          } catch (error) {
            collections.clear();
            for (const [name, store] of snapshots) collections.set(name, store);
            throw error;
          }
        };
        return databaseApi;
      }
    }
  };
}

function loadCloudFunction(mockCloud, { demoAuth = false } = {}) {
  process.env.ZHIRENHUB_ENABLE_DEMO_AUTH = demoAuth ? "true" : "false";
  delete require.cache[cloudFunctionPath];
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "wx-server-sdk") return mockCloud.sdk;
    return originalModuleLoad.call(this, request, parent, isMain);
  };
  const loaded = require(cloudFunctionPath);
  Module._load = originalModuleLoad;
  return loaded;
}

function seedAcceptedInvitation(mockCloud, requesterId, recipientId, suffix) {
  const invitations = mockCloud.collections.get("zhiren_match_invitations") ?? new Map();
  const invitationId = `accepted-invitation-${suffix}`;
  invitations.set(invitationId, {
    _id: invitationId,
    requesterId,
    recipientId,
    status: "ACCEPTED",
    respondedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date()
  });
  mockCloud.collections.set("zhiren_match_invitations", invitations);
}

function testDormArrangement() {
  return {
    id: "dorm-arrangement-2026-test",
    cohort: "2026",
    sourceFileName: "test-arrangement.xlsx",
    sourceSha256: "a".repeat(64),
    importedAt: "2026-08-04T00:00:00.000Z",
    roomCapacity: 4,
    roomCapacityRange: { min: 4, max: 5 },
    assignmentCount: 9,
    roomCount: 2,
    privacyMode: "AGGREGATE_ONLY",
    rooms: [
      {
        id: "2026:hupan:1:421",
        cohort: "2026",
        areaId: "hupan",
        areaName: "湖畔",
        buildingName: "湖畔1栋",
        roomCode: "421",
        capacity: 4,
        baselineOccupancy: 4,
        vacancyBeds: 0,
        overCapacityBeds: 0
      },
      {
        id: "2026:liyuan:2:203",
        cohort: "2026",
        areaId: "liyuan",
        areaName: "荔园",
        buildingName: "荔园2栋",
        roomCode: "203",
        capacity: 5,
        baselineOccupancy: 5,
        vacancyBeds: 0,
        overCapacityBeds: 0
      }
    ],
    areaSummaries: [
      {
        areaId: "hupan",
        areaName: "湖畔",
        roomCount: 1,
        capacity: 4,
        baselineOccupancy: 4,
        vacancyBeds: 0,
        overCapacityBeds: 0
      },
      {
        areaId: "liyuan",
        areaName: "荔园",
        roomCount: 1,
        capacity: 5,
        baselineOccupancy: 5,
        vacancyBeds: 0,
        overCapacityBeds: 0
      }
    ],
    moveRecommendations: [],
    summary: {
      totalCapacity: 9,
      vacancyBeds: 0,
      overCapacityBeds: 0,
      minimumMoves: 0,
      remainingVacancyBeds: 0,
      remainingOverCapacityBeds: 0,
      balancedAfterMoves: true
    }
  };
}

function configureDormClaims(mockCloud, { enabled = true } = {}) {
  const dormAreas = mockCloud.collections.get("zhiren_dorm_areas") ?? new Map();
  dormAreas.set("dorm-area-hupan", {
    _id: "dorm-area-hupan",
    areaId: "hupan",
    name: "湖畔",
    cohort: "2026",
    capacity: 4,
    groupLimit: 1,
    enabled: true,
    order: 0
  });
  dormAreas.set("dorm-area-liyuan", {
    _id: "dorm-area-liyuan",
    areaId: "liyuan",
    name: "荔园2栋",
    cohort: "2026",
    capacity: 5,
    groupLimit: 1,
    enabled: true,
    order: 1
  });
  mockCloud.collections.set("zhiren_dorm_areas", dormAreas);
  const settings = mockCloud.collections.get("zhiren_system_settings") ?? new Map();
  settings.set("dorm-arrangement-2026", {
    _id: "dorm-arrangement-2026",
    key: "dorm.arrangement.2026",
    value: testDormArrangement(),
    updatedAt: new Date()
  });
  settings.set("dorm-claim-control-2026", {
    _id: "dorm-claim-control-2026",
    key: "dorm.claim.control.2026",
    cohort: "2026",
    enabled,
    closedMessage: "测试时段未开放",
    updatedAt: new Date()
  });
  mockCloud.collections.set("zhiren_system_settings", settings);
}

afterEach(() => {
  Module._load = originalModuleLoad;
  delete require.cache[cloudFunctionPath];
  if (originalDemoAuth === undefined) {
    delete process.env.ZHIRENHUB_ENABLE_DEMO_AUTH;
  } else {
    process.env.ZHIRENHUB_ENABLE_DEMO_AUTH = originalDemoAuth;
  }
  for (const key of securityEnvironmentKeys) {
    const value = originalSecurityEnvironment[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("zhirenHubApi CloudBase auth bridge", () => {
  it("paginates CloudBase collections and deduplicates release versions", async () => {
    const mockCloud = createMockCloud();
    const releases = new Map();
    for (let index = 0; index < 125; index += 1) {
      releases.set(`history-${index}`, {
        _id: `history-${index}`,
        version: `0.0.${1000 + index}`,
        date: `2025-01-${String((index % 28) + 1).padStart(2, "0")}`,
        type: "patch",
        title: `历史版本 ${index}`,
        changes: ["分页测试"]
      });
    }
    releases.set("duplicate-current", {
      _id: "duplicate-current",
      version: "0.4.0",
      date: "2020-01-01",
      type: "patch",
      title: "不应覆盖内置清单",
      changes: ["重复版本"]
    });
    mockCloud.collections.set("zhiren_app_releases", releases);
    const cloudFunction = loadCloudFunction(mockCloud);

    const response = await cloudFunction.main({
      method: "GET",
      path: "/app/releases"
    });

    expect(response.data.filter((release) => release.version === "0.4.0")).toHaveLength(1);
    expect(response.data.find((release) => release.version === "0.4.0").title).not.toBe("不应覆盖内置清单");
    expect(response.data.some((release) => release.version === "0.0.1124")).toBe(true);
  });

  it("creates a WeChat OpenID user and validates cloud tokens against the current OpenID", async () => {
    const mockCloud = createMockCloud({ openid: "openid-prod-1" });
    const cloudFunction = loadCloudFunction(mockCloud);

    await expect(cloudFunction.main({ path: "/auth/personas" })).resolves.toMatchObject({
      data: [],
      meta: { demoOnly: false, productionLogin: "/auth/cloud-login" }
    });

    const legacyLogin = await cloudFunction.main({ method: "POST", path: "/auth/cloud-login" });
    expect(legacyLogin.error).toMatchObject({ code: "POLICY_CONSENT_REQUIRED" });
    expect(mockCloud.collections.get("zhiren_users")).toBeUndefined();

    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    expect(login.data.token).toBe("cloud:wx-user-openid-prod-1");
    expect(login.data.user).toMatchObject({
      id: "wx-user-openid-prod-1",
      platformRole: "STUDENT"
    });

    const outdatedConsent = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: {
        policyConsents: { ...policyConsents, privacyPolicyVersion: "2026-08-01" }
      }
    });
    expect(outdatedConsent.data).toMatchObject({
      token: "cloud:wx-user-openid-prod-1",
      onboarding: { policyConsentRequired: true }
    });
    expect(
      Array.from(mockCloud.collections.get("zhiren_consents").values()).find(
        (consent) => consent.policyKey === "privacy_policy"
      )
    ).toMatchObject({
      policyVersion: policyVersions.privacy_policy,
      consentSource: "CLIENT_EXPLICIT"
    });

    const identities = Array.from(mockCloud.collections.get("zhiren_auth_identities").values());
    expect(identities).toHaveLength(1);
    expect(identities[0]).toMatchObject({
      userId: "wx-user-openid-prod-1",
      provider: "WECHAT_OPENID",
      providerUserId: "openid-prod-1"
    });

    await expect(cloudFunction.main({ path: "/me", token: login.data.token })).resolves.toMatchObject({
      data: {
        user: { id: "wx-user-openid-prod-1", isDemo: false },
        studentProfile: { verificationStatus: "UNVERIFIED" }
      }
    });

    await expect(
      cloudFunction.main({ path: "/me", token: "cloud:wx-user-someone-else" })
    ).resolves.toMatchObject({
      error: { code: "UNAUTHORIZED" }
    });
  });

  it("does not reactivate disabled users on repeated OpenID login", async () => {
    const mockCloud = createMockCloud({ openid: "openid-disabled-1" });
    const cloudFunction = loadCloudFunction(mockCloud);
    const firstLogin = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });

    mockCloud.collections.get("zhiren_users").get(firstLogin.data.user.id).status = "DISABLED";

    await expect(
      cloudFunction.main({ method: "POST", path: "/auth/cloud-login", data: { policyConsents } })
    ).resolves.toMatchObject({ error: { code: "FORBIDDEN" } });
  });

  it("keeps demo persona login behind an explicit cloud function environment flag", async () => {
    const disabledMock = createMockCloud({ openid: "openid-demo-off" });
    const disabledFunction = loadCloudFunction(disabledMock);

    await expect(
      disabledFunction.main({
        method: "POST",
        path: "/auth/dev-login",
        data: { personaId: "ordinary-student-1" }
      })
    ).resolves.toMatchObject({
      error: { code: "AUTH_NOT_CONFIGURED" }
    });

    const enabledMock = createMockCloud({ openid: "openid-demo-on" });
    const enabledFunction = loadCloudFunction(enabledMock, { demoAuth: true });
    const login = await enabledFunction.main({
      method: "POST",
      path: "/auth/dev-login",
      data: { personaId: "ordinary-student-1" }
    });

    expect(login.data.token).toBe("dev:cloud-user-lin");
    await expect(enabledFunction.main({ path: "/me", token: login.data.token })).resolves.toMatchObject({
      data: { user: { id: "cloud-user-lin", isDemo: true } }
    });
  });

  it("does not enable production ID-card verification when the hashing pepper is missing", async () => {
    delete process.env.FRESHMAN_ID_CARD_HASH_PEPPER;

    const mockCloud = createMockCloud({ openid: "openid-missing-otp-secrets" });
    const cloudFunction = loadCloudFunction(mockCloud);
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    for (const policyKey of ["user_service_agreement", "privacy_policy"]) {
      await cloudFunction.main({
        method: "POST",
        path: "/me/consents",
        token: login.data.token,
        data: { policyKey, policyVersion: policyVersions[policyKey], accepted: true }
      });
    }
    const response = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/id-card",
      token: login.data.token,
      data: { realName: "测试新生", idCardNumber: "990000200801010010" }
    });

    expect(response).toMatchObject({
      error: { code: "SERVICE_NOT_CONFIGURED" }
    });
  });

  it("applies a new demo seed revision when an older release marker already exists", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-seed-revision" });
    mockCloud.collections.set(
      "zhiren_system_settings",
      new Map([
        [
          "demo-seed-0_1_0-r2",
          {
            _id: "demo-seed-0_1_0-r2",
            key: "demo-seed-0_1_0-r2",
            version: "0.1.0",
            isDemo: true
          }
        ]
      ])
    );
    mockCloud.collections.set(
      "zhiren_roommate_profiles",
      new Map([
        [
          "cloud-user-lin",
          {
            _id: "cloud-user-lin",
            userId: "cloud-user-lin",
            status: "PUBLISHED",
            answers: { acceptableAreas: ["荔园", "欣园"] }
          }
        ]
      ])
    );
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });

    await cloudFunction.main({ path: "/auth/personas" });

    expect(mockCloud.collections.get("zhiren_roommate_profiles").has("cloud-user-xu")).toBe(true);
    expect(mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-lin")).toMatchObject({
      isDemo: true,
      answers: { acceptableAreas: ["liyuan", "hupan"] }
    });
    expect(mockCloud.collections.get("zhiren_consents").has("demo-consent-cloud-user-lin")).toBe(true);
    expect(mockCloud.collections.get("zhiren_freshman_eligibility").size).toBeGreaterThanOrEqual(4);
    expect(
      [...mockCloud.collections.get("zhiren_system_settings").keys()].some((key) =>
        /^demo-seed-.+-r11$/u.test(key)
      )
    ).toBe(true);
  });

  it("preserves defaults previously seeded by the deployment script", async () => {
    const mockCloud = createMockCloud({ openid: "openid-seeded-defaults" });
    mockCloud.collections.set(
      "zhiren_admin_roles",
      new Map([
        [
          "deployment-role-auditor",
          {
            _id: "deployment-role-auditor",
            name: "AUDITOR",
            systemRole: "AUDITOR",
            permissions: ["admin:audit:read"],
            source: "deployment"
          }
        ]
      ])
    );
    mockCloud.collections.set(
      "zhiren_matching_configs",
      new Map([
        [
          "deployment-matching-config",
          {
            _id: "deployment-matching-config",
            version: "0.2.0",
            cohort: "2026",
            status: "PUBLISHED",
            source: "deployment"
          }
        ]
      ])
    );
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });

    const result = await cloudFunction.main({ path: "/auth/personas" });

    expect(result.error).toBeUndefined();
    const auditorRoles = Array.from(mockCloud.collections.get("zhiren_admin_roles").values()).filter(
      (role) => role.systemRole === "AUDITOR"
    );
    expect(auditorRoles).toEqual([
      expect.objectContaining({
        _id: "deployment-role-auditor",
        source: "deployment"
      })
    ]);
    expect(
      mockCloud.collections.get("zhiren_matching_configs").get("deployment-matching-config")
    ).toMatchObject({ source: "deployment" });
    expect(
      [...mockCloud.collections.get("zhiren_system_settings").keys()].some((key) =>
        /^demo-seed-.+-r11$/u.test(key)
      )
    ).toBe(true);
  });

  it("verifies a real WeChat user against the current-cohort name and ID-card roster", async () => {
    const mockCloud = createMockCloud({ openid: "openid-freshman-1" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    const token = login.data.token;
    const realName = "测试新生";
    const idCardNumber = "990000200801010010";
    const idCardHash = createHmac("sha256", "zhirenhub-cloud-prototype-id-card-pepper")
      .update(`ID_CARD:${idCardNumber}`)
      .digest("hex");
    for (const policyKey of ["user_service_agreement", "privacy_policy"]) {
      await cloudFunction.main({
        method: "POST",
        path: "/me/consents",
        token,
        data: { policyKey, policyVersion: policyVersions[policyKey], accepted: true }
      });
    }
    mockCloud.collections.get("zhiren_freshman_eligibility").set("test-eligibility-6", {
      _id: "test-eligibility-6",
      realName,
      nameNormalized: realName,
      idCardHash,
      idCardLast4: idCardNumber.slice(-4),
      studentNumber: "12610007",
      cohort: "2026",
      active: true,
      boundUserId: null,
      importedAt: new Date()
    });

    const confirmed = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/id-card",
      token,
      data: { realName, idCardNumber }
    });
    expect(confirmed.data).toMatchObject({
      status: "VERIFIED",
      eligible: true,
      verifiedCohort: "2026",
      verificationMethod: "ID_CARD"
    });
    const storedProfile = mockCloud.collections.get("zhiren_student_profiles").get(login.data.user.id);
    const storedIdentity = mockCloud.collections
      .get("zhiren_student_identities")
      .get(`student-identity-${login.data.user.id}`);
    expect(storedProfile.realName).toBe(realName);
    expect(storedProfile.idCardLast4).toBeUndefined();
    expect(storedIdentity.idCardLast4).toBe("0010");
    expect(storedIdentity.idCardHash).toBe(idCardHash);
    expect(JSON.stringify({ storedProfile, storedIdentity })).not.toContain(idCardNumber);
  });

  it("does not expose the removed WeChat phone verification route", async () => {
    const mockCloud = createMockCloud({ openid: "openid-wechat-phone-removed" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });

    const summary = await cloudFunction.main({
      method: "GET",
      path: "/me/freshman-verification",
      token: login.data.token
    });
    expect(summary.data.availableMethods.idCard).toBe(true);
    expect(summary.data.availableMethods.wechatPhone).toBeUndefined();

    const attempted = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/phone-authorize",
      token: login.data.token,
      data: { realName: "微信认证新生", phoneCode: "unused-phone-code" }
    });
    expect(attempted.error).toMatchObject({ code: "NOT_FOUND" });
    expect(mockCloud.sdk.openapi.phonenumber.getPhoneNumber).not.toHaveBeenCalled();
  });

  it("falls back to the derived campus email without exposing roster membership", async () => {
    const realName = "邮箱认证新生";
    const studentNumber = "12610009";
    const phone = "13800138002";
    const mockCloud = createMockCloud({ openid: "openid-campus-email" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    for (const policyKey of ["user_service_agreement", "privacy_policy"]) {
      await cloudFunction.main({
        method: "POST",
        path: "/me/consents",
        token: login.data.token,
        data: { policyKey, policyVersion: policyVersions[policyKey], accepted: true }
      });
    }
    mockCloud.collections.get("zhiren_freshman_eligibility").set("eligibility-campus-email", {
      _id: "eligibility-campus-email",
      realName,
      nameNormalized: realName,
      phoneHash: createHmac("sha256", "zhirenhub-cloud-prototype-phone-pepper")
        .update(`PHONE:${phone}`)
        .digest("hex"),
      phoneLast4: phone.slice(-4),
      studentNumber,
      cohort: "2026",
      active: true,
      boundUserId: null
    });

    const requested = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/email/request-code",
      token: login.data.token,
      data: { realName, studentNumber }
    });
    expect(requested.data).toMatchObject({ accepted: true, maskedEmail: "12******@mail.sustech.edu.cn" });
    const verified = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/email/confirm",
      token: login.data.token,
      data: { realName, studentNumber, code: requested.data.testCode }
    });
    expect(verified.data).toMatchObject({ eligible: true, verificationMethod: "CAMPUS_EMAIL" });
  });

  it("lets a student administrator issue a one-time freshman activation code", async () => {
    const realName = "激活码新生";
    const studentNumber = "12610011";
    const mockCloud = createMockCloud({ openid: "openid-freshman-activation" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    for (const policyKey of ["user_service_agreement", "privacy_policy"]) {
      await cloudFunction.main({
        method: "POST",
        path: "/me/consents",
        token: login.data.token,
        data: { policyKey, policyVersion: policyVersions[policyKey], accepted: true }
      });
    }

    const issued = await cloudFunction.main({
      method: "POST",
      path: "/admin/freshman-activation-codes",
      token: "dev:cloud-user-admin",
      data: {
        realName,
        studentNumber,
        expiresInDays: 30,
        reason: "学生无法使用手机号和校园邮箱认证"
      }
    });
    expect(issued.data.activationCode).toMatch(
      /^ZH26-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u
    );
    const storedCode = [...mockCloud.collections.get("zhiren_freshman_activation_codes").values()][0];
    expect(storedCode.codeHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(JSON.stringify(storedCode)).not.toContain(issued.data.activationCode);
    const eligibility = [...mockCloud.collections.get("zhiren_freshman_eligibility").values()].find(
      (record) => record.studentNumber === studentNumber
    );
    eligibility.isTest = true;
    eligibility.initialRoommateAnswers = {
      intro: "用于验证激活后预填档案的测试学生。",
      preferredAreas: ["hupan"],
      acceptableAreas: ["hupan", "liyuan"],
      weekdayWakeRange: { startMinute: 420, endMinute: 450 },
      weekdaySleepRange: { startMinute: 1380, endMinute: 1410 },
      tidiness: 5,
      noiseSensitivity: 4,
      interests: { optionIds: ["interest_1"], customTags: [] }
    };

    const verified = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/activation-code",
      token: login.data.token,
      data: { realName, code: issued.data.activationCode }
    });
    expect(verified.data).toMatchObject({ eligible: true, verificationMethod: "ACTIVATION_CODE" });
    expect(storedCode.status).toBe("ACTIVE");
    expect([...mockCloud.collections.get("zhiren_freshman_activation_codes").values()][0].status).toBe(
      "USED"
    );
    expect(mockCloud.collections.get("zhiren_roommate_profiles").get(login.data.user.id)).toMatchObject({
      status: "DRAFT",
      nickname: realName,
      isTest: true,
      answers: {
        nickname: realName,
        residentialCollege: "致仁书院",
        preferredAreas: ["hupan"],
        tidiness: 5
      }
    });

    const reused = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/activation-code",
      token: login.data.token,
      data: { realName, code: issued.data.activationCode }
    });
    expect(reused.error.code).toBe("ACTIVATION_CODE_INVALID");
  });

  it("requires a student administrator to explicitly approve manual freshman verification", async () => {
    const realName = "人工复核新生";
    const studentNumber = "12610010";
    const phone = "13800138003";
    const mockCloud = createMockCloud({ openid: "openid-manual-review" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    for (const policyKey of ["user_service_agreement", "privacy_policy"]) {
      await cloudFunction.main({
        method: "POST",
        path: "/me/consents",
        token: login.data.token,
        data: { policyKey, policyVersion: policyVersions[policyKey], accepted: true }
      });
    }
    const submitted = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/manual-review",
      token: login.data.token,
      data: { realName, studentNumber, reason: "微信手机号已更换，暂时无法登录校园邮箱" }
    });
    expect(submitted.data.status).toBe("PENDING");

    const beforeImport = await cloudFunction.main({
      method: "GET",
      path: "/admin/freshman-verification-reviews",
      token: "dev:cloud-user-admin",
      data: { status: "PENDING" }
    });
    expect(beforeImport.data.find((review) => review.id === submitted.data.id)).toMatchObject({
      eligibilityMatched: false,
      eligibilityActive: false
    });

    mockCloud.collections.get("zhiren_freshman_eligibility").set("eligibility-manual-review", {
      _id: "eligibility-manual-review",
      realName,
      nameNormalized: realName,
      phoneHash: createHmac("sha256", "zhirenhub-cloud-prototype-phone-pepper")
        .update(`PHONE:${phone}`)
        .digest("hex"),
      phoneLast4: phone.slice(-4),
      studentNumber,
      cohort: "2026",
      active: true,
      boundUserId: null
    });
    const afterImport = await cloudFunction.main({
      method: "GET",
      path: "/admin/freshman-verification-reviews",
      token: "dev:cloud-user-admin",
      data: { status: "PENDING" }
    });
    expect(afterImport.data.find((review) => review.id === submitted.data.id)).toMatchObject({
      eligibilityMatched: true,
      eligibilityActive: true,
      eligibilityBound: false
    });

    const decided = await cloudFunction.main({
      method: "POST",
      path: `/admin/freshman-verification-reviews/${submitted.data.id}`,
      token: "dev:cloud-user-admin",
      data: {
        decision: "APPROVE",
        reviewNote: "已通过书院迎新现场核验本人",
        confirmedOffline: true
      }
    });
    expect(decided.error).toBeUndefined();
    expect(decided.data.status).toBe("APPROVED");
    expect(
      mockCloud.collections.get("zhiren_freshman_verification_reviews").get(submitted.data.id).eligibilityId
    ).toBe("eligibility-manual-review");
    const summary = await cloudFunction.main({
      method: "GET",
      path: "/me/freshman-verification",
      token: login.data.token
    });
    expect(summary.data).toMatchObject({ eligible: true, verificationMethod: "ADMIN_REVIEW" });
  });

  it("allows an administrator to approve a verified applicant outside the imported roster", async () => {
    const realName = "名单外复核新生";
    const studentNumber = "12610012";
    const mockCloud = createMockCloud({ openid: "openid-manual-override" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    for (const policyKey of ["user_service_agreement", "privacy_policy"]) {
      await cloudFunction.main({
        method: "POST",
        path: "/me/consents",
        token: login.data.token,
        data: { policyKey, policyVersion: policyVersions[policyKey], accepted: true }
      });
    }

    const submitted = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/manual-review",
      token: login.data.token,
      data: { realName, studentNumber, reason: "名单暂未同步，已携带书院材料申请人工核验" }
    });
    const missingConfirmation = await cloudFunction.main({
      method: "POST",
      path: `/admin/freshman-verification-reviews/${submitted.data.id}`,
      token: "dev:cloud-user-admin",
      data: {
        decision: "APPROVE",
        reviewNote: "已通过书院迎新现场核验本人",
        confirmedOffline: false
      }
    });
    expect(missingConfirmation.error).toMatchObject({ code: "VALIDATION_ERROR" });

    const decided = await cloudFunction.main({
      method: "POST",
      path: `/admin/freshman-verification-reviews/${submitted.data.id}`,
      token: "dev:cloud-user-admin",
      data: {
        decision: "APPROVE",
        reviewNote: "已通过书院迎新现场核验本人",
        confirmedOffline: true
      }
    });
    expect(decided.error).toBeUndefined();
    expect(decided.data.status).toBe("APPROVED");
    const eligibility = [...mockCloud.collections.get("zhiren_freshman_eligibility").values()].find(
      (item) => item.studentNumber === studentNumber
    );
    expect(eligibility).toMatchObject({
      realName,
      cohort: "2026",
      active: true,
      source: "ADMIN_REVIEW",
      boundUserId: login.data.user.id
    });
    expect(
      [...mockCloud.collections.get("zhiren_audit_logs").values()].find(
        (item) => item.action === "FRESHMAN_REVIEW_APPROVE" && item.targetId === submitted.data.id
      )?.after
    ).toMatchObject({ manualOverride: true, eligibilityId: eligibility._id });
    const summary = await cloudFunction.main({
      method: "GET",
      path: "/me/freshman-verification",
      token: login.data.token
    });
    expect(summary.data).toMatchObject({ eligible: true, verificationMethod: "ADMIN_REVIEW" });
  });

  it("does not let manual approval replace an existing WeChat binding", async () => {
    const mockCloud = createMockCloud({ openid: "openid-manual-override-conflict" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    for (const policyKey of ["user_service_agreement", "privacy_policy"]) {
      await cloudFunction.main({
        method: "POST",
        path: "/me/consents",
        token: login.data.token,
        data: { policyKey, policyVersion: policyVersions[policyKey], accepted: true }
      });
    }
    mockCloud.collections.get("zhiren_freshman_eligibility").set("eligibility-bound-conflict", {
      _id: "eligibility-bound-conflict",
      studentNumber: "12610013",
      realName: "原绑定新生",
      nameNormalized: "原绑定新生",
      cohort: "2026",
      active: false,
      boundUserId: "another-wechat-user",
      boundAt: new Date()
    });
    const submitted = await cloudFunction.main({
      method: "POST",
      path: "/me/freshman-verification/manual-review",
      token: login.data.token,
      data: {
        realName: "冲突申请人",
        studentNumber: "12610013",
        reason: "申请管理员核查当前学号的已有绑定关系"
      }
    });
    const decision = await cloudFunction.main({
      method: "POST",
      path: `/admin/freshman-verification-reviews/${submitted.data.id}`,
      token: "dev:cloud-user-admin",
      data: {
        decision: "APPROVE",
        reviewNote: "已核查但存在原有微信绑定冲突",
        confirmedOffline: true
      }
    });
    expect(decision.error).toMatchObject({ code: "CONFLICT" });
    expect(
      mockCloud.collections.get("zhiren_freshman_verification_reviews").get(submitted.data.id).status
    ).toBe("PENDING");
    expect(
      mockCloud.collections.get("zhiren_freshman_eligibility").get("eligibility-bound-conflict")
    ).toMatchObject({ realName: "原绑定新生", boundUserId: "another-wechat-user" });
  });

  it("persists one pending account-deletion work item across repeated submissions", async () => {
    const mockCloud = createMockCloud();
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const login = await cloudFunction.main({
      method: "POST",
      path: "/auth/dev-login",
      data: { personaId: "ordinary-student-1" }
    });
    const request = { method: "POST", path: "/me/account-deletion-request", token: login.data.token };

    const first = await cloudFunction.main(request);
    const second = await cloudFunction.main(request);

    expect(second.data).toEqual(first.data);
    const requests = [...mockCloud.collections.get("zhiren_reports").values()].filter(
      (item) => item.category === "ACCOUNT_DELETION" && item.status === "PENDING"
    );
    expect(requests).toHaveLength(1);
  });

  it("shows verified same-cohort contacts without requiring invitation acceptance", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-flow" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const linToken = "dev:cloud-user-lin";
    const chenToken = "dev:cloud-user-chen";

    const before = await cloudFunction.main({
      path: "/roommate/recommendations/cloud-user-chen",
      token: linToken
    });
    expect(before.data.candidate.contactSettings.methods[0]).toMatchObject({ type: "WECHAT" });
    expect(before.data.candidate.contactSettings.methods).toHaveLength(2);

    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/invitations",
      token: linToken,
      data: { recipientId: "cloud-user-chen", message: "一起组队" }
    });
    expect(created.data.status).toBe("PENDING");

    const accepted = await cloudFunction.main({
      method: "POST",
      path: `/roommate/invitations/${created.data.id}/accept`,
      token: chenToken
    });
    expect(accepted.data.status).toBe("ACCEPTED");
    const repeated = await cloudFunction.main({
      method: "POST",
      path: `/roommate/invitations/${created.data.id}/accept`,
      token: chenToken
    });
    expect(repeated.error).toMatchObject({ code: "CONFLICT" });

    const after = await cloudFunction.main({
      path: "/roommate/recommendations/cloud-user-chen",
      token: linToken
    });
    expect(after.data.candidate.contactSettings.methods[0]).toMatchObject({ type: "WECHAT" });
  });

  it("keeps the lobby and invitations same-gender and excludes locked students independently of config", async () => {
    const mockCloud = createMockCloud({ openid: "openid-lobby-eligibility" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });

    const pending = await cloudFunction.main({
      method: "POST",
      path: "/roommate/invitations",
      token: "dev:cloud-user-lin",
      data: { recipientId: "cloud-user-chen", message: "先建立待处理邀请" }
    });
    expect(pending.data.status).toBe("PENDING");

    for (const userId of ["cloud-user-chen", "cloud-user-zhou"]) {
      mockCloud.collections.get("zhiren_student_profiles").get(userId).gender = "FEMALE";
      mockCloud.collections.get("zhiren_roommate_profiles").get(userId).answers.gender = "FEMALE";
    }
    mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-xu").lockedGroupId =
      "locked-elsewhere";
    const publishedConfig = [...mockCloud.collections.get("zhiren_matching_configs").values()].find(
      (config) => config.status === "PUBLISHED"
    );
    publishedConfig.hardConstraints.requireSameGender = false;
    publishedConfig.hardConstraints.excludeLocked = false;

    const lobby = await cloudFunction.main({
      method: "GET",
      path: "/roommate/lobby",
      token: "dev:cloud-user-lin"
    });
    expect(lobby.error).toBeUndefined();
    expect(lobby.data.items.map((item) => item.candidateId)).not.toEqual(
      expect.arrayContaining(["cloud-user-chen", "cloud-user-zhou", "cloud-user-xu"])
    );

    const oppositeDetail = await cloudFunction.main({
      method: "GET",
      path: "/roommate/recommendations/cloud-user-chen",
      token: "dev:cloud-user-lin"
    });
    expect(oppositeDetail.error).toMatchObject({ code: "NOT_FOUND" });
    const lockedDetail = await cloudFunction.main({
      method: "GET",
      path: "/roommate/recommendations/cloud-user-xu",
      token: "dev:cloud-user-lin"
    });
    expect(lockedDetail.error).toMatchObject({ code: "NOT_FOUND" });

    const oppositeInvitation = await cloudFunction.main({
      method: "POST",
      path: "/roommate/invitations",
      token: "dev:cloud-user-lin",
      data: { recipientId: "cloud-user-zhou", message: "不应发送" }
    });
    expect(oppositeInvitation.error).toMatchObject({
      code: "BAD_REQUEST",
      message: "仅同性同学可以发送组队邀请"
    });
    const staleAcceptance = await cloudFunction.main({
      method: "POST",
      path: `/roommate/invitations/${pending.data.id}/accept`,
      token: "dev:cloud-user-chen"
    });
    expect(staleAcceptance.error).toMatchObject({
      code: "BAD_REQUEST",
      message: "仅同性同学可以接受组队邀请"
    });
  });

  it("keeps personal details and the matching profile synchronized in both directions", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-profile-sync" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    const token = "dev:cloud-user-lin";
    const original = mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-lin");

    const saved = await cloudFunction.main({
      method: "PUT",
      path: "/roommate/profile",
      token,
      data: {
        schemaVersion: 2,
        answers: {
          ...original.answers,
          nickname: "匹配同步昵称",
          intendedMajor: "计算机科学",
          intro: "从匹配档案同步"
        },
        visibility: original.visibility || {},
        status: "DRAFT"
      }
    });
    expect(saved.error).toBeUndefined();

    const meAfterMatchingSave = await cloudFunction.main({ path: "/me", token });
    expect(meAfterMatchingSave.data).toMatchObject({
      user: { displayName: "测试1" },
      studentProfile: {
        intendedMajor: "计算机科学",
        intro: "从匹配档案同步"
      }
    });

    const personalSave = await cloudFunction.main({
      method: "PATCH",
      path: "/me/profile",
      token,
      data: {
        displayName: "资料同步昵称",
        intendedMajor: "数学",
        intro: "从个人资料同步"
      }
    });
    expect(personalSave.error).toBeUndefined();

    const matchingAfterPersonalSave = await cloudFunction.main({
      path: "/roommate/profile",
      token
    });
    expect(matchingAfterPersonalSave.data).toMatchObject({
      answers: {
        nickname: "测试1",
        intendedMajor: "数学",
        intro: "从个人资料同步"
      }
    });
    expect(mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-lin").nickname).toBe(
      "测试1"
    );
  });

  it("rejects unsafe user text before it reaches the database", async () => {
    const mockCloud = createMockCloud({
      openid: "openid-demo-content-check",
      contentSuggestion: "risky"
    });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    const profile = mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-lin");
    const before = profile.answers.intro;

    const result = await cloudFunction.main({
      method: "PUT",
      path: "/roommate/profile",
      token: "dev:cloud-user-lin",
      data: {
        schemaVersion: 2,
        answers: { ...profile.answers, intro: "待安全检查的用户输入" },
        visibility: profile.visibility || {},
        status: "DRAFT"
      }
    });

    expect(result).toMatchObject({ error: { code: "CONTENT_REJECTED" } });
    expect(mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-lin").answers.intro).toBe(
      before
    );
  });

  it("manages favorites and blocks without leaking blocked profiles", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-saved" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    const token = "dev:cloud-user-lin";
    const targetId = "cloud-user-chen";

    await expect(
      cloudFunction.main({
        method: "POST",
        path: `/roommate/favorites/${targetId}`,
        token
      })
    ).resolves.toMatchObject({ data: { ok: true } });

    const favorites = await cloudFunction.main({
      method: "GET",
      path: "/roommate/favorites",
      token
    });
    expect(favorites.data).toHaveLength(1);
    expect(favorites.data[0]).toMatchObject({
      targetId,
      candidate: {
        contactSettings: {
          methods: [{ type: "WECHAT" }]
        }
      }
    });

    await cloudFunction.main({
      method: "POST",
      path: `/roommate/blocks/${targetId}`,
      token
    });
    const afterBlock = await cloudFunction.main({
      method: "GET",
      path: "/roommate/favorites",
      token
    });
    expect(afterBlock.data).toEqual([]);

    const blocks = await cloudFunction.main({
      method: "GET",
      path: "/roommate/blocks",
      token
    });
    expect(blocks.data).toEqual([expect.objectContaining({ targetId, displayName: expect.any(String) })]);

    const hiddenDetail = await cloudFunction.main({
      method: "GET",
      path: `/roommate/recommendations/${targetId}`,
      token
    });
    expect(hiddenDetail.error).toMatchObject({ code: "NOT_FOUND" });

    await cloudFunction.main({
      method: "DELETE",
      path: `/roommate/blocks/${targetId}`,
      token
    });
    const afterUnblock = await cloudFunction.main({
      method: "GET",
      path: "/roommate/blocks",
      token
    });
    expect(afterUnblock.data).toEqual([]);
  });

  it("allows a deleted matching profile to be recreated cleanly", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-recreate" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    const token = "dev:cloud-user-lin";
    const original = structuredClone(
      mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-lin")
    );

    await cloudFunction.main({
      method: "DELETE",
      path: "/roommate/profile",
      token
    });
    const deleted = await cloudFunction.main({
      method: "GET",
      path: "/roommate/profile",
      token
    });
    expect(deleted.data).toBeNull();

    const recreated = await cloudFunction.main({
      method: "PUT",
      path: "/roommate/profile",
      token,
      data: {
        schemaVersion: 2,
        answers: original.answers,
        visibility: original.visibility || {},
        status: "DRAFT"
      }
    });
    expect(recreated.data.status).toBe("DRAFT");
    const stored = mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-lin");
    expect(stored.deletedAt).toBeUndefined();
    expect(stored.publishedAt).toBeNull();
  });

  it("fails closed when a verified profile has no active identity record", async () => {
    const mockCloud = createMockCloud({ openid: "openid-missing-identity" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    mockCloud.collections.get("zhiren_student_identities").delete("demo-identity-cloud-user-lin");

    const result = await cloudFunction.main({
      path: "/roommate/recommendations/cloud-user-chen",
      token: "dev:cloud-user-lin"
    });
    expect(result.error).toMatchObject({ code: "VERIFICATION_REQUIRED" });
  });

  it("binds the protected root administrator and enforces invited role permissions", async () => {
    const identityPepper = "test-admin-identity-pepper-123456789";
    const otpSecret = "test-admin-otp-secret-123456789012";
    const rootEmail = "12413104@mail.sustech.edu.cn";
    const rootIdentityHash = createHmac("sha256", identityPepper)
      .update(`CAMPUS_EMAIL:${rootEmail}`)
      .digest("hex");
    const rootWechatHash = createHmac("sha256", identityPepper).update("WECHAT:demoowner").digest("hex");
    process.env.CAMPUS_EMAIL_HASH_PEPPER = "test-campus-email-pepper-123456789";
    process.env.ADMIN_IDENTITY_HASH_PEPPER = identityPepper;
    process.env.OTP_HASH_SECRET = otpSecret;
    process.env.ZHIRENHUB_ROOT_ADMIN_EMAIL_HASH = rootIdentityHash;
    process.env.ZHIRENHUB_ROOT_ADMIN_WECHAT_HASH = rootWechatHash;
    process.env.ZHIRENHUB_TENCENT_SECRET_ID = "test-secret-id";
    process.env.ZHIRENHUB_TENCENT_SECRET_KEY = "test-secret-key";
    process.env.TENCENT_SES_FROM = "verify@example.com";
    process.env.TENCENT_SES_TEMPLATE_ID = "12345";

    const mockCloud = createMockCloud({ openid: "openid-root-admin" });
    const cloudFunction = loadCloudFunction(mockCloud);
    const rootLogin = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    const challengeId = "root-admin-test-challenge";
    const code = "246810";
    mockCloud.collections.set(
      "zhiren_verification_challenges",
      new Map([
        [
          challengeId,
          {
            _id: challengeId,
            purpose: "ADMIN_BOOTSTRAP",
            userId: rootLogin.data.user.id,
            identityType: "CAMPUS_EMAIL",
            identityHash: rootIdentityHash,
            identityMasked: "12****04@mail.sustech.edu.cn",
            codeHash: createHmac("sha256", otpSecret).update(`${challengeId}:${code}`).digest("hex"),
            attemptCount: 0,
            maxAttempts: 5,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            consumedAt: null
          }
        ]
      ])
    );

    const activatedRoot = await cloudFunction.main({
      method: "POST",
      path: "/admin/bootstrap/confirm",
      token: rootLogin.data.token,
      data: { email: rootEmail, code }
    });
    expect(activatedRoot.data).toMatchObject({ isAdmin: true, isRoot: true });

    const protectedAlias = await cloudFunction.main({
      method: "POST",
      path: "/admin/accounts",
      token: rootLogin.data.token,
      data: {
        identifierType: "WECHAT",
        identifier: "demoowner",
        displayName: "重复最高管理员",
        roleIds: ["system-role-analyst"],
        reason: "验证最高管理员微信号不可复用"
      }
    });
    expect(protectedAlias.error).toMatchObject({ code: "CONFLICT" });

    const customRole = await cloudFunction.main({
      method: "POST",
      path: "/admin/roles",
      token: rootLogin.data.token,
      data: {
        name: "测试宿舍审核员",
        permissions: ["admin:dashboard:read", "admin:allocation:read"],
        reason: "测试创建自定义角色"
      }
    });
    expect(customRole.data).toMatchObject({
      name: "测试宿舍审核员",
      permissions: ["admin:dashboard:read", "admin:allocation:read"]
    });

    const invitation = await cloudFunction.main({
      method: "POST",
      path: "/admin/accounts",
      token: rootLogin.data.token,
      data: {
        identifierType: "WECHAT",
        identifier: "analyst_test",
        displayName: "数据分析员",
        roleIds: ["system-role-analyst"],
        reason: "测试分级管理员邀请"
      }
    });
    expect(invitation.data).toMatchObject({ delivery: "MANUAL" });
    expect(invitation.data.activationCode).toMatch(/^\d{6}$/u);

    mockCloud.setContext({ OPENID: "openid-analyst-admin" });
    const analystLogin = await cloudFunction.main({
      method: "POST",
      path: "/auth/cloud-login",
      data: { policyConsents }
    });
    const activatedAnalyst = await cloudFunction.main({
      method: "POST",
      path: "/admin/activate",
      token: analystLogin.data.token,
      data: {
        identifierType: "WECHAT",
        identifier: "analyst_test",
        code: invitation.data.activationCode
      }
    });
    expect(activatedAnalyst.data).toMatchObject({ isAdmin: true, isRoot: false });
    expect(activatedAnalyst.data.permissions).toContain("admin:analytics:read");
    expect(activatedAnalyst.data.permissions).not.toContain("admin:students:write");

    const denied = await cloudFunction.main({
      method: "PATCH",
      path: "/admin/students/any-student",
      token: analystLogin.data.token,
      data: { accountStatus: "DISABLED", reason: "权限测试" }
    });
    expect(denied.error).toMatchObject({ code: "FORBIDDEN" });
    const deniedRoleCreation = await cloudFunction.main({
      method: "POST",
      path: "/admin/roles",
      token: analystLogin.data.token,
      data: { name: "越权角色", permissions: ["admin:roles:write"] }
    });
    expect(deniedRoleCreation.error).toMatchObject({ code: "FORBIDDEN" });
    expect(
      JSON.stringify(Array.from(mockCloud.collections.get("zhiren_admin_accounts").values()))
    ).not.toContain("analyst_test");
  });

  it("binds a one-time qualification code to a restricted administrator role", async () => {
    const mockCloud = createMockCloud({ openid: "openid-qualified-admin" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    const code = "MATCH226ABC";
    const codeHash = createHmac("sha256", "zhirenhub-cloud-prototype-otp-secret")
      .update(`ADMIN_QUALIFICATION:${code}`)
      .digest("hex");
    mockCloud.collections.set("zhiren_admin_qualification_codes", new Map());
    mockCloud.collections.get("zhiren_admin_qualification_codes").set("qualification-analyst", {
      _id: "qualification-analyst",
      codeHash,
      label: "测试分析员",
      systemRole: "ANALYST",
      status: "ACTIVE",
      maxUses: 1,
      useCount: 0,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
      updatedAt: new Date()
    });

    const activated = await cloudFunction.main({
      method: "POST",
      path: "/admin/qualification/activate",
      token: "dev:cloud-user-lin",
      data: { code }
    });
    expect(activated.error).toBeUndefined();
    expect(activated.data).toMatchObject({ isAdmin: true, isRoot: false });
    expect(activated.data.permissions).toContain("admin:analytics:read");
    expect(activated.data.permissions).not.toContain("admin:accounts:write");
    expect(
      mockCloud.collections.get("zhiren_admin_qualification_codes").get("qualification-analyst")
    ).toMatchObject({ status: "USED", useCount: 1, usedByUserId: "cloud-user-lin" });

    const reused = await cloudFunction.main({
      method: "POST",
      path: "/admin/qualification/activate",
      token: "dev:cloud-user-chen",
      data: { code }
    });
    expect(reused.error).toMatchObject({ code: "OTP_INVALID" });
  });

  it("supports one-time highest and strictly read-only administrator qualification codes", async () => {
    const mockCloud = createMockCloud({ openid: "openid-tiered-qualified-admin" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    const qualifications = new Map();
    mockCloud.collections.set("zhiren_admin_qualification_codes", qualifications);
    const addCode = (id, code, systemRole) => {
      qualifications.set(id, {
        _id: id,
        codeHash: createHmac("sha256", "zhirenhub-cloud-prototype-otp-secret")
          .update(`ADMIN_QUALIFICATION:${code}`)
          .digest("hex"),
        label: `${systemRole} 测试资格`,
        systemRole,
        status: "ACTIVE",
        maxUses: 1,
        useCount: 0,
        expiresAt: new Date(Date.now() + 60_000)
      });
    };
    addCode("qualification-read-only", "READ226ABCDE", "READ_ONLY_ADMIN");
    addCode("qualification-super", "SUPER26ABCDE", "SUPER_ADMIN");

    const readOnly = await cloudFunction.main({
      method: "POST",
      path: "/admin/qualification/activate",
      token: "dev:cloud-user-lin",
      data: { code: "READ226ABCDE" }
    });
    expect(readOnly.error).toBeUndefined();
    expect(readOnly.data.permissions).toContain("admin:students:sensitive:read");
    expect(readOnly.data.permissions).not.toContain("admin:students:write");
    expect(readOnly.data.permissions).not.toContain("admin:exports:create");
    const readOnlyWrite = await cloudFunction.main({
      method: "PUT",
      path: "/admin/dorm-areas/dorm-area-hupan",
      token: "dev:cloud-user-lin",
      data: { groupLimit: 3, reason: "只读权限校验" }
    });
    expect(readOnlyWrite.error).toMatchObject({ code: "FORBIDDEN" });

    const highest = await cloudFunction.main({
      method: "POST",
      path: "/admin/qualification/activate",
      token: "dev:cloud-user-chen",
      data: { code: "SUPER26ABCDE" }
    });
    expect(highest.error).toBeUndefined();
    expect(highest.data.roles).toEqual(
      expect.arrayContaining([expect.objectContaining({ systemRole: "SUPER_ADMIN" })])
    );
    const createdRole = await cloudFunction.main({
      method: "POST",
      path: "/admin/roles",
      token: "dev:cloud-user-chen",
      data: {
        name: "最高管理员创建的测试角色",
        permissions: ["admin:dashboard:read"],
        reason: "验证最高管理员资格码权限"
      }
    });
    expect(createdRole.error).toBeUndefined();
  });

  it("generates protected Cloud Storage exports and returns a temporary download URL", async () => {
    const mockCloud = createMockCloud({ openid: "openid-export-admin" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    const users = mockCloud.collections.get("zhiren_users");
    users.set("cloud-user-lin", { ...users.get("cloud-user-lin"), displayName: "=FORMULA_TEST" });

    const analytics = await cloudFunction.main({
      method: "GET",
      path: "/admin/analytics",
      token: "dev:cloud-user-admin"
    });
    expect(analytics.data.funnel.published).toBeGreaterThan(0);
    expect(Object.keys(analytics.data.optionDistributions).length).toBeGreaterThan(0);
    expect(analytics.data.temperatureSummary.count).toBeGreaterThan(0);

    const created = await cloudFunction.main({
      method: "POST",
      path: "/admin/exports",
      token: "dev:cloud-user-admin",
      data: {
        dataset: "STUDENTS",
        format: "CSV",
        includeSensitive: false,
        purpose: "测试云端学生导出",
        filters: { cohort: "2026" }
      }
    });
    expect(created.data).toMatchObject({ status: "QUEUED", dataset: "STUDENTS", format: "CSV" });
    const processed = await cloudFunction.main({
      method: "POST",
      path: `/admin/exports/${created.data._id}/process`,
      token: "dev:cloud-user-admin"
    });
    expect(processed.data).toMatchObject({ status: "READY", dataset: "STUDENTS", format: "CSV" });
    expect(processed.data.sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(mockCloud.uploads.size).toBe(1);
    expect([...mockCloud.uploads.values()][0].toString("utf8")).toContain("'=FORMULA_TEST");

    const storedJob = mockCloud.collections.get("zhiren_export_jobs").get(created.data._id);
    storedJob.requestedById = "another-admin";
    const forbiddenDownload = await cloudFunction.main({
      method: "GET",
      path: `/admin/exports/${created.data._id}/download`,
      token: "dev:cloud-user-admin"
    });
    expect(forbiddenDownload.error).toMatchObject({ code: "FORBIDDEN" });
    storedJob.requestedById = "cloud-user-admin";

    const download = await cloudFunction.main({
      method: "GET",
      path: `/admin/exports/${created.data._id}/download`,
      token: "dev:cloud-user-admin"
    });
    expect(download.data.downloadUrl).toMatch(/^https:\/\/mock-cloud\.example\//u);
    expect(download.data.sha256).toBe(processed.data.sha256);

    const unknownAdminRoute = await cloudFunction.main({
      method: "GET",
      path: "/admin/not-a-real-route",
      token: "dev:cloud-user-admin"
    });
    expect(unknownAdminRoute.error).toMatchObject({ code: "NOT_FOUND" });
  });

  it("supports complete report moderation from the mini program administrator API", async () => {
    const mockCloud = createMockCloud({ openid: "openid-report-admin" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });

    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/reports",
      token: "dev:cloud-user-lin",
      data: {
        targetUserId: "cloud-user-chen",
        category: "PROFILE",
        reason: "自我介绍内容需要管理员核查处理"
      }
    });
    expect(created.error).toBeUndefined();

    const listed = await cloudFunction.main({
      method: "GET",
      path: "/admin/reports",
      token: "dev:cloud-user-admin"
    });
    expect(listed.data.find((report) => report._id === created.data.id)).toMatchObject({
      target: { id: "cloud-user-chen", isDemo: true },
      reporter: { id: "cloud-user-lin" }
    });

    const investigating = await cloudFunction.main({
      method: "PATCH",
      path: `/admin/reports/${created.data.id}`,
      token: "dev:cloud-user-admin",
      data: {
        status: "INVESTIGATING",
        action: "WARN_USER",
        moderatorNote: "已提醒学生修改相关内容"
      }
    });
    expect(investigating.data).toMatchObject({
      status: "INVESTIGATING",
      moderationAction: "WARN_USER"
    });
    expect(
      [...mockCloud.collections.get("zhiren_notifications").values()].some(
        (notification) => notification.userId === "cloud-user-chen" && notification.type === "ADMIN_WARNING"
      )
    ).toBe(true);

    const resolved = await cloudFunction.main({
      method: "PATCH",
      path: `/admin/reports/${created.data.id}`,
      token: "dev:cloud-user-admin",
      data: {
        status: "RESOLVED",
        action: "HIDE_INTRO",
        moderatorNote: "已隐藏不合适的自我介绍"
      }
    });
    expect(resolved.data).toMatchObject({ status: "RESOLVED", moderationAction: "HIDE_INTRO" });
    expect(
      mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-chen").answers.intro
    ).toBeUndefined();

    const invalidLegacyStatus = await cloudFunction.main({
      method: "PATCH",
      path: `/admin/reports/${created.data.id}`,
      token: "dev:cloud-user-admin",
      data: {
        status: "DISMISSED",
        action: "NOTE",
        moderatorNote: "旧状态不应继续写入"
      }
    });
    expect(invalidLegacyStatus.error).toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("filters and updates complete student matching records through the administrator API", async () => {
    const mockCloud = createMockCloud({ openid: "openid-student-admin" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });

    const filtered = await cloudFunction.main({
      method: "GET",
      path: "/admin/students",
      token: "dev:cloud-user-admin",
      data: {
        cohort: "2026",
        verificationStatus: "DEMO_VERIFIED",
        profileStatus: "PUBLISHED",
        groupStatus: "UNGROUPED"
      }
    });
    expect(filtered.error).toBeUndefined();
    expect(filtered.data.length).toBeGreaterThan(0);
    expect(filtered.data.every((student) => student.profileStatus === "PUBLISHED")).toBe(true);

    const original = mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-chen");
    const updated = await cloudFunction.main({
      method: "PATCH",
      path: "/admin/students/cloud-user-chen",
      token: "dev:cloud-user-admin",
      data: {
        displayName: "陈同学（已复核）",
        studentNumber: mockCloud.collections
          .get("zhiren_student_identities")
          .get("demo-identity-cloud-user-chen").studentNumber,
        accountStatus: "ACTIVE",
        verificationStatus: "DEMO_VERIFIED",
        cohort: "2026",
        profileStatus: "PUBLISHED",
        answers: { ...original.answers, intro: "管理员复核后的自我介绍" },
        contactSettings: mockCloud.collections.get("zhiren_student_profiles").get("cloud-user-chen")
          .contactSettings,
        reason: "测试小程序完整学生维护"
      }
    });
    expect(updated.error).toBeUndefined();
    expect(updated.data.user.displayName).toBe("陈同学（已复核）");
    expect(updated.data.profile.answers).toMatchObject({
      intro: "管理员复核后的自我介绍",
      residentialCollege: "致仁书院"
    });
    expect(
      [...mockCloud.collections.get("zhiren_audit_logs").values()].some(
        (log) => log.action === "STUDENT_UPDATE" && log.targetId === "cloud-user-chen"
      )
    ).toBe(true);

    const eligibility = mockCloud.collections.get("zhiren_freshman_eligibility");
    const oldNumber = mockCloud.collections
      .get("zhiren_student_identities")
      .get("demo-identity-cloud-user-chen").studentNumber;
    const oldEligibility = [...eligibility.values()].find((entry) => entry.studentNumber === oldNumber);
    oldEligibility.boundUserId = "cloud-user-chen";
    oldEligibility.boundAt = new Date();
    eligibility.set("eligibility-admin-rebind", {
      _id: "eligibility-admin-rebind",
      studentNumber: "12619999",
      realName: "陈同学",
      nameNormalized: "陈同学",
      cohort: "2026",
      active: true,
      importedAt: new Date()
    });
    const rebound = await cloudFunction.main({
      method: "PATCH",
      path: "/admin/students/cloud-user-chen",
      token: "dev:cloud-user-admin",
      data: {
        studentNumber: "12619999",
        verificationStatus: "DEMO_VERIFIED",
        cohort: "2026",
        reason: "测试管理员安全改绑学号"
      }
    });
    expect(rebound.error).toBeUndefined();
    expect(rebound.data.identity.studentNumber).toBe("12619999");
    expect(eligibility.get(oldEligibility._id)).toMatchObject({ boundUserId: null, boundAt: null });
    expect(eligibility.get("eligibility-admin-rebind")).toMatchObject({
      boundUserId: "cloud-user-chen"
    });
  });

  it("forms groups progressively and locks at four while leaving room for a fifth", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-group" });
    configureDormClaims(mockCloud);
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    const linToken = "dev:cloud-user-lin";
    const invitationStore = mockCloud.collections.get("zhiren_match_invitations") ?? new Map();
    mockCloud.collections.set("zhiren_match_invitations", invitationStore);
    for (const [invitationId, invitation] of invitationStore.entries()) {
      const participants = new Set([invitation.requesterId, invitation.recipientId]);
      if (
        invitation.status === "ACCEPTED" &&
        participants.has("cloud-user-lin") &&
        participants.has("cloud-user-chen")
      )
        invitationStore.delete(invitationId);
    }
    const forcedGroup = await cloudFunction.main({
      method: "POST",
      path: "/roommate/groups",
      token: linToken,
      data: { title: "无同意小组", memberIds: ["cloud-user-chen"] }
    });
    expect(forcedGroup.error).toMatchObject({ code: "INVITATION_REQUIRED" });
    seedAcceptedInvitation(mockCloud, "cloud-user-lin", "cloud-user-chen", "group-chen");
    seedAcceptedInvitation(mockCloud, "cloud-user-lin", "cloud-user-zhou", "group-zhou");
    seedAcceptedInvitation(mockCloud, "cloud-user-lin", "cloud-user-xu", "group-xu");

    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/groups",
      token: linToken,
      data: { title: "四人间 Demo", memberIds: ["cloud-user-chen"] }
    });
    expect(created.data).toMatchObject({ remainingSeats: 3, canLock: false });
    const groupId = created.data.group.id;

    const earlyLock = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${groupId}/lock`,
      token: linToken
    });
    expect(earlyLock.error).toMatchObject({ code: "BAD_REQUEST" });

    const thirdMember = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${groupId}/members`,
      token: linToken,
      data: { userId: "cloud-user-zhou" }
    });
    expect(thirdMember.data).toMatchObject({ remainingSeats: 2, canLock: false });

    const fourthMember = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${groupId}/members`,
      token: linToken,
      data: { userId: "cloud-user-xu" }
    });
    expect(fourthMember.data).toMatchObject({ remainingSeats: 1, canLock: true });

    const firstConfirmation = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${groupId}/lock`,
      token: linToken
    });
    expect(firstConfirmation.data).toMatchObject({
      group: { status: "FORMING" },
      lockConfirmationCount: 1,
      currentMemberConfirmed: true
    });
    const firstConfirmedAt = mockCloud.collections
      .get("zhiren_roommate_group_memberships")
      .get("cloud-user-lin").lockConfirmedAt;
    expect(firstConfirmedAt).toBeInstanceOf(Date);
    await new Promise((resolve) => setTimeout(resolve, 5));
    for (const memberId of ["cloud-user-chen", "cloud-user-zhou"]) {
      const confirmation = await cloudFunction.main({
        method: "POST",
        path: `/roommate/groups/${groupId}/lock`,
        token: `dev:${memberId}`
      });
      expect(confirmation.data.group.status).toBe("FORMING");
    }
    const locked = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${groupId}/lock`,
      token: "dev:cloud-user-xu"
    });
    expect(locked.data).toMatchObject({
      group: {
        status: "LOCKED",
        dormAreaId: "hupan",
        dormRoomId: "quota:2026:hupan:1",
        roomCode: null
      },
      lockReceipt: {
        groupId,
        dormAreaId: "hupan"
      },
      remainingSeats: 0,
      canLock: false
    });
    expect(locked.data.lockReceipt.priorityAt).toBe(locked.data.group.lockedAt);
    expect(new Date(locked.data.lockReceipt.priorityAt).getTime()).toBeGreaterThan(
      firstConfirmedAt.getTime()
    );
    expect(
      locked.data.group.members.find((member) => member.userId === "cloud-user-lin").lockConfirmedAt
    ).toBe(firstConfirmedAt.toISOString());
    expect(mockCloud.collections.get("zhiren_dorm_room_claims").size).toBe(1);
    for (const memberId of ["cloud-user-lin", "cloud-user-chen", "cloud-user-zhou", "cloud-user-xu"]) {
      expect(mockCloud.collections.get("zhiren_roommate_profiles").get(memberId).lockedGroupId).toBe(groupId);
      expect(mockCloud.collections.get("zhiren_roommate_group_memberships").get(memberId)).toMatchObject({
        groupId,
        status: "LOCKED"
      });
    }
    expect(
      mockCloud.collections
        .get("zhiren_roommate_group_memberships")
        .get("cloud-user-lin")
        .lockConfirmedAt.getTime()
    ).toBe(firstConfirmedAt.getTime());

    const chenIdentity = mockCloud.collections
      .get("zhiren_student_identities")
      .get("demo-identity-cloud-user-chen");
    const search = await cloudFunction.main({
      method: "GET",
      path: "/roommate/students/search",
      token: linToken,
      data: { q: chenIdentity.realName }
    });
    expect(search.data).toEqual([expect.objectContaining({ userId: "cloud-user-chen", canInvite: false })]);

    const lockedInvitation = await cloudFunction.main({
      method: "POST",
      path: "/roommate/invitations",
      token: linToken,
      data: { recipientId: "cloud-user-chen", message: "再次邀请" }
    });
    expect(lockedInvitation.error).toMatchObject({ code: "BAD_REQUEST" });

    const adminGroups = await cloudFunction.main({
      method: "GET",
      path: "/admin/roommate-groups",
      token: "dev:cloud-user-admin"
    });
    expect(adminGroups.data[0].group.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: "cloud-user-lin", realName: expect.any(String) })
      ])
    );
    const unlocked = await cloudFunction.main({
      method: "POST",
      path: `/admin/roommate-groups/${groupId}/unlock`,
      token: "dev:cloud-user-admin",
      data: { reason: "测试管理员解除锁定" }
    });
    expect(unlocked.data).toMatchObject({
      group: { status: "FORMING", dormAreaId: null, dormRoomId: null, roomCode: null },
      lockConfirmationCount: 0
    });
    expect(mockCloud.collections.get("zhiren_dorm_room_claims").size).toBe(0);
    for (const memberId of ["cloud-user-lin", "cloud-user-chen", "cloud-user-zhou", "cloud-user-xu"]) {
      expect(mockCloud.collections.get("zhiren_roommate_profiles").get(memberId).lockedGroupId).toBeNull();
      expect(mockCloud.collections.get("zhiren_roommate_group_memberships").get(memberId)).toMatchObject({
        status: "ACTIVE",
        lockConfirmedAt: null
      });
    }
  });

  it("rejects mixed-gender groups before creation", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-mixed-group" });
    configureDormClaims(mockCloud);
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    mockCloud.collections.get("zhiren_student_profiles").get("cloud-user-chen").gender = "FEMALE";
    mockCloud.collections.get("zhiren_roommate_profiles").get("cloud-user-chen").answers.gender = "FEMALE";
    seedAcceptedInvitation(mockCloud, "cloud-user-lin", "cloud-user-chen", "mixed-chen");

    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/groups",
      token: "dev:cloud-user-lin",
      data: { title: "不应创建的混合小组", memberIds: ["cloud-user-chen"] }
    });
    expect(created.error).toMatchObject({
      code: "BAD_REQUEST",
      message: "同一舍友小组只能由同性同学组成"
    });
  });

  it("keeps lock confirmations closed until the administrator opens claiming", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-closed-claim" });
    configureDormClaims(mockCloud, { enabled: false });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    for (const userId of ["cloud-user-chen", "cloud-user-zhou", "cloud-user-xu"])
      seedAcceptedInvitation(mockCloud, "cloud-user-lin", userId, `closed-${userId}`);
    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/groups",
      token: "dev:cloud-user-lin",
      data: {
        title: "等待开放的小组",
        memberIds: ["cloud-user-chen", "cloud-user-zhou", "cloud-user-xu"]
      }
    });
    const confirmation = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${created.data.group.id}/lock`,
      token: "dev:cloud-user-lin"
    });
    expect(confirmation.error).toMatchObject({
      code: "DORM_CLAIM_CLOSED",
      message: "测试时段未开放"
    });
  });

  it("allows a five-person group to lock", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-five-group" });
    configureDormClaims(mockCloud);
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    for (const userId of [
      "cloud-user-lin",
      "cloud-user-chen",
      "cloud-user-wen",
      "cloud-user-zhou",
      "cloud-user-xu"
    ]) {
      const profile = mockCloud.collections.get("zhiren_roommate_profiles").get(userId);
      profile.answers.acceptableAreas = ["hupan", "liyuan"];
    }
    for (const userId of ["cloud-user-chen", "cloud-user-wen", "cloud-user-zhou", "cloud-user-xu"])
      seedAcceptedInvitation(mockCloud, "cloud-user-lin", userId, `five-${userId}`);
    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/groups",
      token: "dev:cloud-user-lin",
      data: {
        title: "五人小组 Demo",
        memberIds: ["cloud-user-chen", "cloud-user-wen", "cloud-user-zhou", "cloud-user-xu"]
      }
    });
    expect(created.data).toMatchObject({ remainingSeats: 0, canLock: true });
    let locked;
    for (const memberId of [
      "cloud-user-lin",
      "cloud-user-chen",
      "cloud-user-wen",
      "cloud-user-zhou",
      "cloud-user-xu"
    ]) {
      locked = await cloudFunction.main({
        method: "POST",
        path: `/roommate/groups/${created.data.group.id}/lock`,
        token: `dev:${memberId}`
      });
    }
    expect(locked.data).toMatchObject({
      group: {
        status: "LOCKED",
        dormAreaId: "liyuan",
        dormRoomId: "quota:2026:liyuan:1",
        roomCode: null
      },
      remainingSeats: 0
    });
  });

  it("allows a three-person male group to pass through four when the lake quota is full", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-five-via-full-lake" });
    configureDormClaims(mockCloud);
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    for (const userId of [
      "cloud-user-lin",
      "cloud-user-chen",
      "cloud-user-wen",
      "cloud-user-zhou",
      "cloud-user-xu"
    ]) {
      const profile = mockCloud.collections.get("zhiren_roommate_profiles").get(userId);
      profile.answers.acceptableAreas = ["hupan", "liyuan"];
    }
    const groups = mockCloud.collections.get("zhiren_roommate_groups") ?? new Map();
    groups.set("locked-lake-group", {
      _id: "locked-lake-group",
      title: "已占用湖畔名额",
      status: "LOCKED",
      memberIds: ["locked-1", "locked-2", "locked-3", "locked-4"],
      dormAreaId: "hupan",
      createdAt: new Date(),
      updatedAt: new Date(),
      lockedAt: new Date()
    });
    mockCloud.collections.set("zhiren_roommate_groups", groups);
    for (const userId of ["cloud-user-chen", "cloud-user-wen", "cloud-user-zhou", "cloud-user-xu"])
      seedAcceptedInvitation(mockCloud, "cloud-user-lin", userId, `full-lake-${userId}`);

    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/groups",
      token: "dev:cloud-user-lin",
      data: {
        title: "目标五人小组",
        memberIds: ["cloud-user-chen", "cloud-user-zhou"]
      }
    });
    expect(created.error).toBeUndefined();
    expect(created.data).toMatchObject({ remainingSeats: 2, canLock: false });

    const fourth = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${created.data.group.id}/members`,
      token: "dev:cloud-user-lin",
      data: { userId: "cloud-user-xu" }
    });
    expect(fourth.error).toBeUndefined();
    expect(fourth.data).toMatchObject({ remainingSeats: 1, canLock: true });

    const fifth = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${created.data.group.id}/members`,
      token: "dev:cloud-user-lin",
      data: { userId: "cloud-user-wen" }
    });
    expect(fifth.error).toBeUndefined();
    expect(fifth.data).toMatchObject({ remainingSeats: 0, canLock: true });
    expect(fifth.data.group.members).toHaveLength(5);

    const firstConfirmation = await cloudFunction.main({
      method: "POST",
      path: `/roommate/groups/${created.data.group.id}/lock`,
      token: "dev:cloud-user-lin"
    });
    expect(firstConfirmation.error).toBeUndefined();
    expect(firstConfirmation.data).toMatchObject({
      group: { status: "FORMING" },
      lockConfirmationCount: 1
    });
  });

  it("lets an allocation administrator control the claim window and exposes live inventory", async () => {
    const mockCloud = createMockCloud({ openid: "openid-admin-claim-control" });
    configureDormClaims(mockCloud, { enabled: false });
    mockCloud.collections.get("zhiren_dorm_areas").set("dorm-area-legacy", {
      _id: "dorm-area-legacy",
      areaId: "legacy-area",
      cohort: "2026",
      capacity: 99,
      enabled: true,
      order: 9
    });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });

    const managedAreas = await cloudFunction.main({
      method: "GET",
      path: "/admin/dorm-areas",
      token: "dev:cloud-user-admin"
    });
    expect(managedAreas.data.map((area) => area.areaId)).toEqual(["hupan", "liyuan"]);

    const closed = await cloudFunction.main({
      method: "GET",
      path: "/admin/dorm-availability",
      token: "dev:cloud-user-admin",
      data: { cohort: "2026" }
    });
    expect(closed.data).toMatchObject({
      enabled: false,
      inventoryConfigured: true,
      areas: [
        { areaId: "hupan", totalRooms: 1, remainingRooms: 1 },
        { areaId: "liyuan", totalRooms: 1, remainingRooms: 1 }
      ]
    });

    const opened = await cloudFunction.main({
      method: "PUT",
      path: "/admin/dorm-claim-control",
      token: "dev:cloud-user-admin",
      data: { enabled: true, closedMessage: "请等待下一轮开放" }
    });
    expect(opened.data).toMatchObject({ enabled: true, closedMessage: "请等待下一轮开放" });

    const resized = await cloudFunction.main({
      method: "PUT",
      path: "/admin/dorm-areas/dorm-area-hupan",
      token: "dev:cloud-user-admin",
      data: { groupLimit: 2, status: "OPEN", reason: "调整四人寝上限" }
    });
    expect(resized.error).toBeUndefined();
    expect(resized.data).toMatchObject({ areaId: "hupan", groupLimit: 2 });

    const publicAvailability = await cloudFunction.main({
      method: "GET",
      path: "/roommate/dorm-availability",
      token: "dev:cloud-user-lin"
    });
    expect(publicAvailability.data).toMatchObject({
      enabled: true,
      inventoryConfigured: true,
      areas: [
        { areaId: "hupan", totalRooms: 2, remainingRooms: 2 },
        { areaId: "liyuan", totalRooms: 1, remainingRooms: 1 }
      ]
    });

    const disabledQuota = await cloudFunction.main({
      method: "PUT",
      path: "/admin/dorm-areas/dorm-area-hupan",
      token: "dev:cloud-user-admin",
      data: { groupLimit: 0, status: "OPEN", reason: "验证零名额保存" }
    });
    expect(disabledQuota.error).toBeUndefined();
    expect(disabledQuota.data).toMatchObject({
      areaId: "hupan",
      groupLimit: 0,
      capacity: 0,
      isDemo: false
    });
    const zeroAvailability = await cloudFunction.main({
      method: "GET",
      path: "/admin/dorm-availability",
      token: "dev:cloud-user-admin",
      data: { cohort: "2026" }
    });
    expect(zeroAvailability.data.areas[0]).toMatchObject({
      areaId: "hupan",
      totalRooms: 0,
      remainingRooms: 0
    });
  });

  it("creates and confirms a type-only dorm quota proposal in the miniapp admin flow", async () => {
    const mockCloud = createMockCloud({ openid: "openid-admin-dorm-recommendation" });
    configureDormClaims(mockCloud);
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    await cloudFunction.main({ path: "/auth/personas" });
    for (const profile of mockCloud.collections.get("zhiren_roommate_profiles").values())
      profile.answers.acceptableAreas = ["hupan", "liyuan"];
    mockCloud.collections.get("zhiren_system_settings").set("dorm-arrangement-2026", {
      _id: "dorm-arrangement-2026",
      key: "dorm.arrangement.2026",
      value: testDormArrangement(),
      updatedAt: new Date()
    });

    const created = await cloudFunction.main({
      method: "POST",
      path: "/admin/allocation-proposals",
      token: "dev:cloud-user-admin",
      data: { cohort: "2026", pinnedPairs: [], forbiddenPairs: [], note: "宿舍推荐测试" }
    });
    expect(created.error).toBeUndefined();
    expect(created.data.dormArrangementId).toBeNull();
    expect(created.data.groups).toHaveLength(1);
    const proposalId = created.data.id;
    const group = created.data.groups[0];
    expect(group.recommendedDorm).toBeNull();

    const adopted = await cloudFunction.main({
      method: "PATCH",
      path: `/admin/allocation-proposals/${proposalId}/groups/${group.id}`,
      token: "dev:cloud-user-admin",
      data: {
        assignedDormArea: "liyuan",
        assignedDormRoomId: null,
        roomCode: "",
        reason: "采用五人寝类型"
      }
    });
    expect(adopted.error).toBeUndefined();
    expect(adopted.data).toMatchObject({
      assignedDormArea: "liyuan",
      assignedDormRoomId: null,
      roomCode: null
    });

    const confirmed = await cloudFunction.main({
      method: "POST",
      path: `/admin/allocation-proposals/${proposalId}/confirm`,
      token: "dev:cloud-user-admin",
      data: { reason: "确认测试分组" }
    });
    expect(confirmed.error).toBeUndefined();
    const confirmedGroup = [...mockCloud.collections.get("zhiren_roommate_groups").values()].find(
      (item) => item.proposalId === proposalId
    );
    expect(confirmedGroup).toMatchObject({
      status: "FORMING",
      dormRoomId: null,
      roomCode: null
    });
    for (const memberId of confirmedGroup.memberIds) {
      const confirmation = await cloudFunction.main({
        method: "POST",
        path: `/roommate/groups/${confirmedGroup._id}/lock`,
        token: `dev:${memberId}`
      });
      expect(confirmation.error).toBeUndefined();
    }
    expect(mockCloud.collections.get("zhiren_roommate_groups").get(confirmedGroup._id)).toMatchObject({
      status: "LOCKED",
      dormRoomId: "quota:2026:liyuan:1",
      roomCode: null
    });
  });

  it("reloads an active group and disbands it when fewer than two members remain", async () => {
    const mockCloud = createMockCloud({ openid: "openid-demo-group-leave" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });
    seedAcceptedInvitation(mockCloud, "cloud-user-lin", "cloud-user-chen", "leave-chen");
    const created = await cloudFunction.main({
      method: "POST",
      path: "/roommate/groups",
      token: "dev:cloud-user-lin",
      data: { memberIds: ["cloud-user-chen"] }
    });
    const groupId = created.data.group.id;

    const groups = await cloudFunction.main({
      method: "GET",
      path: "/roommate/groups",
      token: "dev:cloud-user-chen"
    });
    expect(groups.data[0]).toMatchObject({
      group: { id: groupId },
      remainingSeats: 3
    });

    const left = await cloudFunction.main({
      method: "DELETE",
      path: `/roommate/groups/${groupId}/members/cloud-user-lin`,
      token: "dev:cloud-user-lin"
    });
    expect(left.data).toMatchObject({ ok: true, disbanded: true });
    expect(
      mockCloud.collections.get("zhiren_match_invitations").get("accepted-invitation-leave-chen")
    ).toMatchObject({ status: "ACCEPTED", joinedGroupId: null });
    const after = await cloudFunction.main({
      method: "GET",
      path: "/roommate/groups",
      token: "dev:cloud-user-chen"
    });
    expect(after.data).toEqual([]);
  });

  it("publishes and rolls back versioned runtime configuration", async () => {
    const mockCloud = createMockCloud({ openid: "openid-runtime-admin" });
    const cloudFunction = loadCloudFunction(mockCloud, { demoAuth: true });

    const initial = await cloudFunction.main({ method: "GET", path: "/app/runtime-config" });
    expect(initial.data).toMatchObject({
      revision: 1,
      status: "PUBLISHED",
      matching: { searchEnabled: true, lobbyPageSize: 20 }
    });

    const versions = await cloudFunction.main({
      method: "GET",
      path: "/admin/runtime-configs",
      token: "dev:cloud-user-admin"
    });
    const originalId = versions.data[0]._id;
    const created = await cloudFunction.main({
      method: "POST",
      path: "/admin/runtime-configs",
      token: "dev:cloud-user-admin",
      data: {
        configuration: {
          ...initial.data,
          matching: {
            ...initial.data.matching,
            searchEnabled: false,
            lobbyPageSize: 35
          }
        },
        reason: "测试运行配置发布"
      }
    });
    expect(created.data).toMatchObject({ revision: 2, status: "DRAFT" });

    const published = await cloudFunction.main({
      method: "POST",
      path: `/admin/runtime-configs/${created.data.id}/publish`,
      token: "dev:cloud-user-admin",
      data: { reason: "测试发布" }
    });
    expect(published.data).toMatchObject({ status: "PUBLISHED", revision: 2 });

    const current = await cloudFunction.main({ method: "GET", path: "/app/config" });
    expect(current.data.runtime).toMatchObject({
      revision: 2,
      matching: { searchEnabled: false, lobbyPageSize: 35 }
    });
    const blocked = await cloudFunction.main({
      method: "GET",
      path: "/roommate/students/search",
      token: "dev:cloud-user-lin",
      data: { q: "测试2" }
    });
    expect(blocked.error).toMatchObject({ code: "FEATURE_DISABLED" });

    const rolledBack = await cloudFunction.main({
      method: "POST",
      path: `/admin/runtime-configs/${originalId}/rollback`,
      token: "dev:cloud-user-admin",
      data: { reason: "测试回滚" }
    });
    expect(rolledBack.data).toMatchObject({ status: "PUBLISHED", revision: 1 });
    const restored = await cloudFunction.main({ method: "GET", path: "/app/runtime-config" });
    expect(restored.data.matching.searchEnabled).toBe(true);

    const expiredDraft = await cloudFunction.main({
      method: "POST",
      path: "/admin/runtime-configs",
      token: "dev:cloud-user-admin",
      data: {
        configuration: {
          ...restored.data,
          matching: {
            ...restored.data.matching,
            deadline: new Date(Date.now() - 1000).toISOString(),
            deadlineMessage: "本轮测试已经截止"
          }
        }
      }
    });
    await cloudFunction.main({
      method: "POST",
      path: `/admin/runtime-configs/${expiredDraft.data.id}/publish`,
      token: "dev:cloud-user-admin"
    });
    const expiredLobby = await cloudFunction.main({
      method: "GET",
      path: "/roommate/lobby",
      token: "dev:cloud-user-lin"
    });
    expect(expiredLobby.error).toMatchObject({
      code: "FEATURE_DISABLED",
      message: "本轮测试已经截止"
    });
  });
});
