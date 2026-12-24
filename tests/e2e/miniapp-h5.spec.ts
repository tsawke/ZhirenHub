import { expect, type Page, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import {
  APP_RELEASES,
  APP_VERSION,
  PRIVACY_POLICY_VERSION,
  USER_SERVICE_AGREEMENT_VERSION
} from "@zhiren-hub/contracts";

const CURRENT_RELEASE = APP_RELEASES.find((release) => release.version === APP_VERSION);
if (!CURRENT_RELEASE) throw new Error(`Missing release manifest entry for ${APP_VERSION}`);

async function resetFreshmanFixture() {
  const prisma = new PrismaClient({ datasourceUrl: "file:./dev.db" });
  try {
    await prisma.$transaction([
      prisma.emailVerificationChallenge.deleteMany({ where: { userId: "user-freshman-verification" } }),
      prisma.freshmanVerificationReview.deleteMany({ where: { userId: "user-freshman-verification" } }),
      prisma.consentRecord.deleteMany({
        where: { userId: "user-freshman-verification", policyKey: "roommate_matching" }
      }),
      prisma.consentRecord.updateMany({
        where: { userId: "user-freshman-verification", policyKey: "user_service_agreement" },
        data: {
          policyVersion: USER_SERVICE_AGREEMENT_VERSION,
          acceptedAt: new Date(),
          revokedAt: null
        }
      }),
      prisma.consentRecord.updateMany({
        where: { userId: "user-freshman-verification", policyKey: "privacy_policy" },
        data: {
          policyVersion: PRIVACY_POLICY_VERSION,
          acceptedAt: new Date(),
          revokedAt: null
        }
      }),
      prisma.matchSnapshot.deleteMany({
        where: {
          OR: [{ ownerId: "user-freshman-verification" }, { candidateId: "user-freshman-verification" }]
        }
      }),
      prisma.roommateProfile.deleteMany({ where: { userId: "user-freshman-verification" } }),
      prisma.studentIdentity.deleteMany({ where: { userId: "user-freshman-verification" } }),
      prisma.freshmanEligibility.update({
        where: { studentNumber: "12610017" },
        data: { boundUserId: null, boundAt: null, active: true }
      }),
      prisma.user.update({
        where: { id: "user-freshman-verification" },
        data: { displayName: "新生认证测试" }
      }),
      prisma.studentProfile.update({
        where: { userId: "user-freshman-verification" },
        data: {
          residentialCollege: "致仁书院",
          intendedMajor: null,
          intro: null,
          verificationStatus: "UNVERIFIED",
          realName: null,
          campusEmailHash: null,
          campusEmailMasked: null,
          phoneLast4: null,
          verificationMethod: null,
          freshmanCohort: null,
          verifiedAt: null,
          contactSettingsJson:
            '{"methods":[],"preferredType":null,"visibility":"VERIFIED_FRESHMEN","consentedAt":null}'
        }
      })
    ]);
  } finally {
    await prisma.$disconnect();
  }
}

async function loginAs(page: Page, displayName: string) {
  await page.goto("/#/pages/login/index");
  const persona = page.locator(".card").filter({ hasText: displayName });
  await expect(persona).toBeVisible();
  await persona.locator(".button").filter({ hasText: "进入" }).click();
  await expect(page.getByText(`你好，${displayName}`)).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    body: document.body.scrollWidth,
    root: document.documentElement.scrollWidth
  }));
  expect(metrics.body, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.viewport + 1);
  expect(metrics.root, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.viewport + 1);
}

async function captureGuideScreenshot(page: Page, filename: string) {
  await expect(page.locator(".skeleton")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: path.resolve("docs/images/user-guide", filename),
    animations: "disabled"
  });
}

test("未认证新生可通过姓名与身份证完成认证、七步档案并发布推荐", async ({ page }) => {
  test.setTimeout(90_000);
  await resetFreshmanFixture();
  await loginAs(page, "新生认证测试");
  await page.goto("/#/pages/matching/index");

  await expect(page.getByText("当届新生认证", { exact: true })).toBeVisible();
  await page.locator('input[placeholder="请输入名单中的姓名"]').fill("新生认证测试");
  await page.locator('input[placeholder="18 位居民身份证号"]').fill("99000020080117017X");
  await page.locator(".button").filter({ hasText: "核验并绑定当前微信" }).click();

  await expect(page.getByText("匹配规则确认")).toBeVisible();
  await page.locator(".button").filter({ hasText: "同意并继续" }).click();
  await page.locator(".button").filter({ hasText: "创建" }).click();

  await expect(page.getByText("第 1 步，共 7 步 · 基本信息")).toBeVisible();
  await expect(page.getByText("已验证年级")).toBeVisible();
  await expect(page.getByText("学院", { exact: true })).toHaveCount(0);
  await expect(page.getByText("当前专业", { exact: true })).toHaveCount(0);
  await page.getByText("请选择", { exact: true }).click();
  await page.getByText("确定", { exact: true }).click();
  await page.locator(".choice-chip").filter({ hasText: "男" }).click();
  await page.locator('input[placeholder="尚未确定可留空"]').fill("计算机科学");
  await page.locator('textarea[placeholder="介绍你的宿舍生活期待"]').fill("希望保持安静整洁");
  await page.locator(".button").filter({ hasText: "下一步" }).click();

  await expect(
    page.getByText("四人小组锁定湖畔，五人全男生小组锁定荔园2栋；寝室名额先到先得。")
  ).toBeVisible();
  await page.locator(".button").filter({ hasText: "下一步" }).click();
  await expect(page.getByText("第 3 步，共 7 步 · 作息")).toBeVisible();
  await expect(page.locator(".range-field .button").filter({ hasText: "填写" })).toHaveCount(5);
  await expect(page.locator(".range-area")).toHaveCount(0);
  await expect(page.getByText("午睡习惯（可多选）")).toBeVisible();
  await expect(page.getByText("闹钟数量", { exact: true })).toHaveCount(0);
  await page.locator(".button").filter({ hasText: "下一步" }).click();

  await expect(page.getByText("第 4 步，共 7 步 · 生活习惯")).toBeVisible();
  await expect(page.getByText("空调期望温度")).toBeVisible();
  await expect(page.getByText("宿舍声音习惯")).toBeVisible();
  await expect(page.getByText("气味敏感", { exact: true })).toHaveCount(0);
  await page.locator(".button").filter({ hasText: "下一步" }).click();

  await expect(page.getByText("第 5 步，共 7 步 · 社交兴趣")).toBeVisible();
  await expect(page.getByText("运动频率（可多选）")).toBeVisible();
  await expect(page.locator('input[placeholder="添加自定义标签"]:visible')).toBeVisible();
  await page.locator(".button").filter({ hasText: "下一步" }).click();

  await expect(page.getByText("第 6 步，共 7 步 · 学业性格")).toBeVisible();
  await expect(page.getByText("学业与性格")).toBeVisible();
  await expect(page.locator('input[placeholder="添加自定义标签"]:visible')).toHaveCount(4);
  await expect(
    page.locator(".choice-chip").filter({
      hasText: /^(INTJ|INTP|ENTJ|ENTP|INFJ|INFP|ENFJ|ENFP|ISTJ|ISFJ|ESTJ|ESFJ|ISTP|ISFP|ESTP|ESFP)$/u
    })
  ).toHaveCount(16);
  await page.getByLabel("查看 MBTI 含义").click();
  await expect(page.getByText("MBTI 仅作自我描述和沟通参考，不代表能力、价值或固定人格。")).toBeVisible();
  await expect(page.getByText("独立，重视长期规划和逻辑结构。")).toBeVisible();
  await expect(page.getByText("16 Personalities", { exact: true })).toHaveCount(0);
  await page.locator(".button").filter({ hasText: "下一步" }).click();

  await expect(page.getByText("第 7 步，共 7 步 · 备注联系")).toBeVisible();
  await expect(page.getByText("备注", { exact: true })).toBeVisible();
  await expect(page.locator('textarea[placeholder*="请勿填写身份证号"]:visible')).toBeVisible();
  await page.locator('input[placeholder="微信号"]:visible').fill("zhiren_e2e");
  await page.locator('input[placeholder="QQ 号"]:visible').fill("20260017");
  await expect(page.locator(".choice-chip").filter({ hasText: /^微信$/u })).toHaveClass(/selected/u);
  await page.locator(".choice-chip").filter({ hasText: "向已认证同届新生公开" }).click();
  await expect(page.locator(".choice-chip").filter({ hasText: "向已认证同届新生公开" })).toHaveClass(
    /selected/u
  );
  await page.locator(".button").filter({ hasText: "保存档案" }).click();

  await expect(page.locator(".section-heading").filter({ hasText: "新生认证测试" })).toBeVisible();
  await page.locator(".button").filter({ hasText: "发布推荐" }).click();
  await expect(page.getByText(/状态：已发布/u)).toBeVisible();
  await page.locator(".segment").filter({ hasText: "推荐" }).click();
  const firstRecommendation = page.locator(".card").filter({ hasText: "查看详情" }).first();
  await expect(firstRecommendation).toBeVisible();
  await firstRecommendation.locator(".button").filter({ hasText: "收藏" }).click();
  await page.locator(".segment").filter({ hasText: "收藏与管理" }).click();
  await expect(page.getByText("我的收藏")).toBeVisible();
  await expect(page.locator(".button").filter({ hasText: "取消收藏" })).toBeVisible();
  await page.locator(".button").filter({ hasText: "取消收藏" }).click();
  await expect(page.getByText("暂无收藏的匹配档案。")).toBeVisible();

  await page.goto("/#/pages/me/index");
  await expect(page.getByText("隐私保护指引", { exact: true })).toBeVisible();
  await page.locator(".button").filter({ hasText: "资料与联系方式" }).click();
  const basicProfile = page.locator(".form-section").filter({ hasText: "基础资料" });
  await expect(basicProfile.getByText("以下内容与舍友匹配档案保持同步。")).toBeVisible();
  await expect(page.getByText("组织资料专业", { exact: false })).toHaveCount(0);
  await expect(basicProfile.locator("input")).toHaveValue("计算机科学");
  await expect(basicProfile.locator("textarea")).toHaveValue("希望保持安静整洁");
  await basicProfile.locator("textarea").fill("从个人资料同步回匹配档案");
  const [profileSaveResponse] = await Promise.all([
    page.waitForResponse(
      (response) => response.url().endsWith("/api/v1/me/profile") && response.request().method() === "PATCH"
    ),
    page.locator(".button").filter({ hasText: "保存资料" }).click()
  ]);
  expect(profileSaveResponse.ok()).toBe(true);

  await page.goto("/#/subpackages/matching/edit/index");
  await expect(page.locator(".readonly-field").filter({ hasText: /^新生认证测试$/u })).toBeVisible();
  await expect(page.locator('textarea[placeholder="介绍你的宿舍生活期待"]')).toHaveValue(
    "从个人资料同步回匹配档案"
  );

  await page.goto("/#/pages/matching/index");
  await page.locator(".segment").filter({ hasText: "档案" }).click();
  await page.locator(".button").filter({ hasText: "删除档案" }).click();
  await page.getByText("确认删除", { exact: true }).click();
  await expect(page.getByText(/状态：未创建/u)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("首页仅开放宿舍匹配，其他模块统一显示敬请期待", async ({ page }) => {
  await loginAs(page, "测试1");
  await expect(page.getByText("当前开放")).toBeVisible();
  await expect(page.getByText("更多校园协作")).toBeVisible();
  await expect(page.getByText("敬请期待")).toBeVisible();
  await expect(page.getByText("逐步组队", { exact: true })).toBeVisible();
  await expect(page.getByText("满四/五人后可锁定", { exact: true })).toBeVisible();
  await expect(page.locator(".button").filter({ hasText: "进入匹配大厅" })).toBeEnabled();

  await page.goto("/#/pages/me/index");
  await expect(page.getByText("管理与统计", { exact: true })).toHaveCount(0);

  const disabledRoutes = [
    "/#/subpackages/tools/organizations/index",
    "/#/subpackages/tools/work-records/index",
    "/#/subpackages/tools/files/index",
    "/#/subpackages/tools/notifications/index"
  ];
  for (const route of disabledRoutes) {
    await page.goto(route);
    await expect(
      page.locator(".section-heading:visible").filter({ hasText: /^敬请期待$/u })
    ).toBeVisible();
  }
});

test("仅管理员可从我的页面进入小程序管理中心", async ({ page }) => {
  await loginAs(page, "Demo Admin");
  await page.goto("/#/pages/me/index");
  const adminEntry = page.locator(".button").filter({ hasText: /^管理与统计$/u });
  await expect(adminEntry).toBeVisible();
  await adminEntry.click();

  await expect(page.locator(".page-title").filter({ hasText: /^管理与统计$/u })).toBeVisible();
  await expect(page.getByText("学生管理", { exact: true })).toBeVisible();
  await expect(page.getByText("管理员权限", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const adminModules = [
    ["analytics", "统计分析"],
    ["students", "学生管理"],
    ["verification-reviews", "新生认证复核"],
    ["configuration", "问卷与算法"],
    ["allocation", "分组与宿舍"],
    ["access", "管理员权限"],
    ["operations", "导出与审计"]
  ] as const;
  for (const [route, title] of adminModules) {
    await page.goto(`/#/subpackages/admin/${route}/index`);
    await expect(page.locator(".page-title").filter({ hasText: title })).toBeVisible();
    await expect(page.locator(".state-panel.error")).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  }

  await page.goto("/#/subpackages/admin/access/index");
  await expect(page.getByText("L6 · 最高管理员", { exact: true })).toBeVisible();
  await expect(page.getByText("L5 · 匹配管理员", { exact: true })).toBeVisible();
  await expect(page.getByText("L4 · 学生管理员", { exact: true })).toBeVisible();
  await expect(page.getByText("L3 · 数据分析员", { exact: true })).toBeVisible();
  await expect(page.getByText("L2 · 只读管理员", { exact: true })).toBeVisible();
  await expect(page.getByText("L1 · 审计员", { exact: true })).toBeVisible();

  await page.goto("/#/subpackages/admin/students/index");
  await expect(page.locator(".readonly-field").filter({ hasText: /^全部认证状态$/u })).toBeVisible();
  await expect(page.locator(".readonly-field").filter({ hasText: /^全部档案状态$/u })).toBeVisible();
  await page
    .locator(".admin-record")
    .filter({ has: page.getByText("测试1", { exact: true }) })
    .click();
  await expect(page.getByText("完整问卷维护", { exact: true })).toBeVisible();
  await expect(page.getByText("向当届认证新生公开", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.goto("/#/subpackages/admin/operations/index");
  await page.getByText("举报处理", { exact: true }).click();
  await expect(page.getByText("处置动作", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("处理说明", { exact: true }).first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("关于页和关键页面适配目标视口", async ({ page }, testInfo) => {
  await loginAs(page, "测试1");
  await page.getByText("匹配", { exact: true }).click();
  await expect(page.locator(".page-title").filter({ hasText: /^宿舍匹配$/u })).toBeVisible();
  await expect(page.getByText(/状态：已发布 · 4–5 人宿舍/u)).toBeVisible();
  await expect(page.locator(".skeleton")).toHaveCount(0);
  const matchingTop = await page
    .locator(".page-title")
    .filter({ hasText: /^宿舍匹配$/u })
    .evaluate((element) => element.getBoundingClientRect().top);
  expect(matchingTop).toBeGreaterThanOrEqual(0);
  expect(matchingTop).toBeLessThan(300);

  const viewports = [
    { width: 375, height: 812, name: "375" },
    { width: 390, height: 844, name: "390" },
    { width: 430, height: 932, name: "430" },
    { width: 1024, height: 900, name: "desktop" }
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    const screenshotPath = testInfo.outputPath(`matching-${viewport.name}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    await testInfo.attach(`matching-${viewport.name}`, {
      path: screenshotPath,
      contentType: "image/png"
    });
  }

  await page.goto("/#/subpackages/tools/about/index");
  await expect(page.getByText(`致仁Hub v${APP_VERSION}`, { exact: true })).toBeVisible();
  await expect(page.getByText("当前版本", { exact: true })).toBeVisible();
  await expect(page.getByText(CURRENT_RELEASE.title, { exact: true })).toBeVisible();
  await expect(page.getByText(CURRENT_RELEASE.changes[0], { exact: true })).toBeVisible();
  await page.locator(".button").filter({ hasText: "查看全部" }).click();
  await expect(page.getByText("v0.0.1", { exact: true })).toBeVisible();
  await expect(page.getByText("可运行原型", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  const aboutScreenshotPath = testInfo.outputPath("about-390.png");
  await page.screenshot({ path: aboutScreenshotPath, fullPage: true });
  await testInfo.attach("about-390", {
    path: aboutScreenshotPath,
    contentType: "image/png"
  });
});

test("生成小程序使用教程截图", async ({ page }) => {
  test.skip(process.env.CAPTURE_USER_GUIDE !== "1", "仅在更新使用教程截图时执行");
  test.setTimeout(90_000);

  await mkdir(path.resolve("docs/images/user-guide"), { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/#/pages/login/index");
  await expect(page.getByText("本地预览入口", { exact: true })).toBeVisible();
  await expect(page.locator(".card").filter({ hasText: "测试1" })).toBeVisible();
  await captureGuideScreenshot(page, "01-login.png");

  await loginAs(page, "测试1");
  await expect(page.getByText("当前开放", { exact: true })).toBeVisible();
  await captureGuideScreenshot(page, "02-home.png");

  await page.goto("/#/pages/matching/index");
  await expect(page.locator(".page-title").filter({ hasText: /^宿舍匹配$/u })).toBeVisible();
  await captureGuideScreenshot(page, "03-profile.png");

  await page.locator(".segment:visible").filter({ hasText: /^推荐$/u }).click();
  const firstRecommendation = page.locator(".card:visible").filter({ hasText: "查看详情" }).first();
  await expect(firstRecommendation).toBeVisible();
  await captureGuideScreenshot(page, "05-recommendations.png");

  await page.locator(".segment:visible").filter({ hasText: /^邀请$/u }).click();
  await expect(page.getByText("查找同学并邀请组队", { exact: true })).toBeVisible();
  await captureGuideScreenshot(page, "07-invitations.png");

  await page.locator(".segment:visible").filter({ hasText: /^小组$/u }).click();
  await expect(page.locator(".section-heading:visible").filter({ hasText: /^逐步组队$/u })).toBeVisible();
  await captureGuideScreenshot(page, "08-groups.png");

  await page.getByText("我的", { exact: true }).last().click();
  await expect(page.getByText("身份状态", { exact: true })).toBeVisible();
  await captureGuideScreenshot(page, "09-me.png");

  await page.getByText("匹配", { exact: true }).last().click();
  await page.locator(".segment:visible").filter({ hasText: /^推荐$/u }).click();
  const detailRecommendation = page.locator(".card:visible").filter({ hasText: "查看详情" }).first();
  await expect(detailRecommendation).toBeVisible();
  await detailRecommendation.locator(".button").filter({ hasText: "查看详情" }).click();
  await page.reload();
  await expect(page.locator(".section-heading").filter({ hasText: /^分维度解释$/u })).toBeVisible();
  await captureGuideScreenshot(page, "06-match-detail.png");

  await page.goto("/#/subpackages/matching/edit/index");
  await expect(page.getByText("第 1 步，共 7 步 · 基本信息", { exact: true })).toBeVisible();
  await captureGuideScreenshot(page, "04-profile-editor.png");
});
