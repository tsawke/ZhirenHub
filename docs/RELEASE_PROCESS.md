# 版本维护与发布流程

## 版本号规则

正式上线前使用 `0.MINOR.PATCH`：

```text
MAJOR.MINOR.PATCH
```

- 小更新：`corepack pnpm release:bump patch`，例如 `0.2.0 → 0.2.1`。
- 大更新：`corepack pnpm release:bump minor`，例如 `0.2.1 → 0.3.0`。
- 正式上线前工具拒绝生成 `1.x`；何时进入 `1.0.0` 需另行评审。

原始可运行原型认定为 `0.0.1`，认证和问卷重构为 `0.1.0`，宿舍大厅、版本化推荐和管理后台重构为 `0.2.0`。

当前版本见根目录 [VERSION](../VERSION)。

## 每次发布必须更新

- [CHANGELOG.md](../CHANGELOG.md)
- [VERSION](../VERSION)
- `package.json` 里的 `version`
- `packages/contracts/src/release-manifest.json` 和云函数 `package.json`
- 微信开发者工具上传时填写的版本号
- 若涉及数据库，更新 [docs/DATABASE.md](DATABASE.md)
- 若涉及 API，更新 [docs/API.md](API.md)
- 若涉及隐私，更新 [docs/PRIVACY_DESIGN.md](PRIVACY_DESIGN.md)
- 若涉及 CloudBase 集合，更新 [docs/CLOUDBASE_COLLECTIONS.md](CLOUDBASE_COLLECTIONS.md)
- 若涉及审核隐私说明，更新 [docs/WECHAT_PRIVACY_SUBMISSION_DRAFT.md](WECHAT_PRIVACY_SUBMISSION_DRAFT.md)

## 分支建议

- `main`: 可发布或可演示版本。
- `feature/*`: 功能开发。
- `fix/*`: Bug 修复。
- `release/x.y.z`: 发布准备。

## 发布步骤

1. 确认工作树没有无关改动。
2. 运行 `corepack pnpm release:bump patch|minor`，补充生成的 CHANGELOG 占位与版本清单内容。
3. 运行：

   ```bash
   corepack pnpm install
   corepack pnpm release:check
   corepack pnpm security:scan
   corepack pnpm security:audit
   ```

   `pnpm release:check` 会检查全部版本文件、重建本地数据库、执行 lint/typecheck/tests、构建 API/Admin/H5/云函数/WeApp，并运行微信预检。

4. 启动：

   ```bash
   corepack pnpm dev
   ```

5. 手工验证：

   - H5 Demo 登录。
   - 微信开发者工具 CloudBase 构建的“微信身份进入”。
   - 按 [CLOUDBASE_SMOKE_TESTS.md](CLOUDBASE_SMOKE_TESTS.md) 完成真机验收。
   - 手机号入口关闭状态、校园邮箱/激活码认证、人工复核和七步档案。
   - 大厅首选联系方式、详情全部联系方式、关闭公开和屏蔽。
   - 组织、文件和工作记录显示敬请期待且旧 API 被服务端拦截。
   - 管理后台 TOTP、学生修改、问卷与推荐配置发布/回滚。
   - 四/五人分寝草案、宿舍容量、小程序管理员权限、审计和 XLSX/CSV 导出。

6. 运行 E2E：

   ```bash
   corepack pnpm release:e2e
   ```

7. 若准备正式发布，准备 `.env.production` 与私密新生名单，再执行：

   ```bash
   corepack pnpm production:check
   corepack pnpm wechat:cloud:setup:production
   ```

8. 微信开发者工具上传 `VERSION` 中的版本。
9. 小程序助手设置体验版并邀请测试成员。
10. 体验版验证通过后提交审核。

生产发布时确认 `DEV_AUTH_BYPASS=false`、`ZHIRENHUB_ENABLE_DEMO_AUTH=false`，且关于页、云函数版本和上传版本一致。

## 回滚策略

- 小程序端：在微信公众平台版本管理中回退到上一稳定线上版本。
- 云函数：保留上一版函数代码压缩包或 Git tag，必要时重新上传部署。
- 数据库：涉及破坏性迁移前先导出集合或 SQLite/PostgreSQL 备份。
- 配置：保留上一版 `.env` 配置快照，但不要提交密钥。

## 发布说明模板

```text
版本：v0.3.0
类型：体验版 / 审核版 / 正式版
主要变化：
- ...
隐私变化：
- ...
数据库变化：
- ...
回滚方式：
- ...
验证结果：
- pnpm lint: pass
- pnpm typecheck: pass
- pnpm test: pass
- pnpm build: pass
- pnpm build:weapp: pass
- pnpm security:scan: pass
- pnpm security:audit: pass
- pnpm production:check: pass / not applicable
- pnpm release:e2e: pass
```

## GitHub 模板

- PR 模板：`.github/PULL_REQUEST_TEMPLATE.md`
- Bug 模板：`.github/ISSUE_TEMPLATE/bug_report.md`
- Release 模板：`.github/ISSUE_TEMPLATE/release_check.md`
