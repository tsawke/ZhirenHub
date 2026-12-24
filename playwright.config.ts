import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  webServer: [
    {
      command: "corepack pnpm dev:api",
      url: "http://127.0.0.1:4000/health",
      reuseExistingServer: true,
      timeout: 120_000
    },
    {
      command: "corepack pnpm dev:admin",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 120_000
    },
    {
      command: "corepack pnpm dev:miniapp:h5",
      url: "http://127.0.0.1:10086",
      reuseExistingServer: true,
      timeout: 180_000
    }
  ],
  use: {
    trace: "on-first-retry",
    screenshot: "only-on-failure"
  },
  projects: [
    {
      name: "miniapp-h5-mobile",
      testMatch: /miniapp-h5\.spec\.ts/,
      use: { ...devices["Pixel 5"], baseURL: "http://localhost:10086" }
    },
    {
      name: "admin-desktop",
      testMatch: /admin\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:5173" }
    }
  ]
});
