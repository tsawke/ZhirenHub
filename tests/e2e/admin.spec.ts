import { expect, test } from "@playwright/test";

test("admin matching operations smoke", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "admin-desktop");
  await page.goto(`${baseURL}/login`);
  await expect(page.getByRole("option", { name: /数据分析员/u })).toBeAttached();
  await expect(page.getByRole("option", { name: /审计员/u })).toBeAttached();
  await page.screenshot({ path: testInfo.outputPath("admin-login.png"), fullPage: true });
  await page.getByRole("button", { name: "开发环境 Demo 登录" }).click();
  await expect(page.getByRole("heading", { name: "仪表盘" })).toBeVisible();
  await expect(page.getByText("当届已认证")).toBeVisible();

  await page.getByRole("link", { name: "学生管理" }).click();
  await expect(page.getByRole("heading", { name: "学生管理" })).toBeVisible();
  await expect(page.getByText("学号", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "推荐配置" }).click();
  await expect(page.getByRole("heading", { name: "推荐配置" })).toBeVisible();
  await expect(page.getByText("维度权重")).toBeVisible();
  await expect(page.getByText("作息", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "账号权限" }).click();
  await expect(page.getByRole("heading", { name: "账号权限" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "添加管理员" })).toBeVisible();
  await expect(page.getByText(/最高管理员/u).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("admin-roles.png"), fullPage: true });

  await page.getByRole("link", { name: "宿舍资源" }).click();
  await expect(page.getByRole("heading", { name: "宿舍资源" })).toBeVisible();
  await expect(page.getByText("宿舍区配置")).toBeVisible();
  await expect(page.getByRole("option", { name: "开放" }).first()).toBeAttached();
  await page.screenshot({ path: testInfo.outputPath("admin-dorm-resources.png"), fullPage: true });

  await page.getByRole("link", { name: "分寝草案" }).click();
  await expect(page.getByRole("heading", { name: "分寝草案" })).toBeVisible();
  await page.getByRole("button", { name: "生成新草案" }).click();
  await expect(page.getByText("新的四或五人分组草案已生成")).toBeVisible();
  await expect(page.getByText(/宿舍安排/).first()).toBeVisible();
  await expect(page.getByText(/第 1 组/).first()).toBeVisible();
  await expect(
    page.getByText(/推荐宿舍：|当前草案没有可用的具体房间推荐。/).first()
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("admin-allocation.png"), fullPage: true });

  await page.getByRole("link", { name: "举报处置" }).click();
  await expect(page.getByRole("heading", { name: "举报处置" })).toBeVisible();
  await expect(page.getByText("匹配档案", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("调查中", { exact: true }).first()).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await page.screenshot({ path: testInfo.outputPath("admin-matching.png"), fullPage: true });
});

test("admin demo accounts expose only their assigned navigation", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "admin-desktop");
  await page.goto(`${baseURL}/login`);
  const demoSelect = page.getByLabel("开发演示权限");
  await demoSelect.selectOption("demo-analyst");
  await page.getByRole("button", { name: "开发环境 Demo 登录" }).click();
  await expect(page.getByRole("heading", { name: "仪表盘" })).toBeVisible();
  await expect(page.getByRole("link", { name: "数据导出" })).toBeVisible();
  await expect(page.getByRole("link", { name: "功能开关" })).toBeVisible();
  await expect(page.getByRole("link", { name: "账号权限" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "问卷配置" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "举报处置" })).toHaveCount(0);
});
