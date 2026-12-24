# Deployment

## 本地开发

```bash
corepack pnpm install
cp .env.example .env
corepack pnpm db:reset
corepack pnpm dev
```

- API：`http://localhost:4000/health`
- Admin：`http://localhost:5173`
- H5：`http://localhost:10086/#/pages/login/index`

`db:reset` 只适用于虚构 Demo SQLite。生产数据必须走受控迁移和备份。

## 发布校验

```bash
corepack pnpm release:check
corepack pnpm security:scan
```

`release:check` 包含版本一致性、数据库重建、lint、typecheck、单元测试、API/Admin/H5、CloudBase 云函数、WeApp 和微信预检。H5 首屏已通过分包与子路径导入降低体积，构建仍可能给出非阻塞的 webpack 体积建议。

启动本地服务后执行：

```bash
corepack pnpm release:e2e
```

E2E 覆盖协议同意、姓名与身份证名单认证、七步档案、发布与分页推荐、搜索邀请、首页模块独立失败、版本记录、375/390/430px 和桌面布局；校园邮箱、激活码和人工复核另由 CloudBase mock 覆盖。

## 微信与 CloudBase

Prototype：

```powershell
corepack pnpm wechat:cloud:setup
```

生产：

```powershell
corepack pnpm production:check
corepack pnpm wechat:cloud:setup:production
```

一键脚本负责集合、ADMINONLY 权限、索引、默认配置、版本同步、身份证号/手机号 HMAC 名单导入、云函数、可选后台静态托管和 smoke。只发布小程序时传入 `-SkipAdminHosting`，不需要 Web 管理端或公网 Fastify API。微信开发者工具导入仓库根目录；根 `project.config.json` 指向 `apps/miniapp/dist/weapp` 与云函数目录。

操作细节见：

- [WECHAT_CLOUDBASE_SETUP.md](WECHAT_CLOUDBASE_SETUP.md)
- [WECHAT_CONSOLE_OPERATIONS.md](WECHAT_CONSOLE_OPERATIONS.md)
- [CLOUDBASE_COLLECTIONS.md](CLOUDBASE_COLLECTIONS.md)
- [CLOUDBASE_SECURITY_RULES.md](CLOUDBASE_SECURITY_RULES.md)
- [CLOUDBASE_SMOKE_TESTS.md](CLOUDBASE_SMOKE_TESTS.md)
