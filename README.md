[English](README.en.md)

# ZhirenHub / 致仁Hub

## 本地配置

`touristappid`、`your-cloud-environment` 和 `support@example.org` 是示例值。请在本地副本中配置自己的小程序标识、云开发测试环境和支持邮箱。两个 `project.config.json` 文件分别位于项目根目录与 `apps/miniapp/`。云环境应与 `cloudbaserc.json` 和本地环境文件一致。使用虚构数据完成测试，真实名册和身份资料请保存在项目目录之外。

安装依赖后先运行 `corepack pnpm build:cloudfunction` 生成云函数入口，再打开开发者工具。每次更新云函数源码后重新构建。


致仁Hub 是一个宿舍匹配微信小程序原型，当前版本 `0.10.4`。核心流程为：阅读并同意协议 → 微信登录 → 姓名与身份证名单认证（激活码、校园邮箱和人工审核兜底）→ 同意匹配规则 → 七步档案 → 发布推荐 → 搜索并邀请 → 对方接受后逐步组队 → 四/五人全员确认并先到先得锁定对应寝室类型名额。

> 本项目由南方科技大学致仁书院学生个人发起与维护，非学校官方信息系统。

## 技术结构

- `apps/miniapp`：Taro + React 微信小程序与 H5 预览。
- `apps/admin`：保留的 Vite + React 可选 Web 管理端；主要管理能力已迁入小程序。
- `apps/api`：Fastify + Prisma 管理 API、本地开发 API及安全导出。
- `apps/miniapp/cloudfunctions/zhirenHubApi`：微信 CloudBase 主业务云函数。
- `packages/contracts`：DTO、Zod、隐私投影、问卷兼容和版本清单。
- `packages/matching`：确定性七维舍友匹配算法。
- `prisma`：SQLite schema、迁移和虚构 Demo seed。
- `cloudbase`：云数据库集合与索引清单。

## 本地运行

要求 Node.js 20+、pnpm 9+。Windows 没有全局 `pnpm` 时，直接使用 `corepack pnpm`。

```bash
corepack pnpm install
cp .env.example .env
corepack pnpm db:reset
corepack pnpm dev
```

- API：`http://localhost:4000/health`
- 管理后台：`http://localhost:5173`
- 小程序 H5：`http://localhost:10086/#/pages/login/index`

管理后台登录页提供超级管理员、匹配管理员、学生管理员、数据分析员和审计员五种本地演示权限，选择后可直接登录。演示入口只在 `DEV_AUTH_BYPASS=true` 且非生产环境时开放。

本地 API 与 H5 默认只监听 `127.0.0.1`。本地 H5 的 Demo 身份只在
`DEV_AUTH_BYPASS=true` 时开放。微信构建通过 `wx.cloud.callFunction` 调用
`zhirenHubApi`，云函数从微信上下文读取 OpenID，不信任客户端提交的用户 ID。

仅在受信任局域网做多设备 H5 测试时，显式设置
`API_HOST=0.0.0.0` 与 `TARO_H5_DEV_HOST=0.0.0.0`；测试结束后恢复本机监听。

最高管理员继续使用部署配置中的校园邮箱验证码绑定微信。普通管理员改用一次性资格码绑定当前微信，资格码只能授予匹配、学生、分析或审计角色，不能新增、修改或提升管理员。绑定成功后，“我的”页面才显示“管理与统计”。

`admin:bootstrap:production`、账号密码和 TOTP Web 后台继续保留给需要独立 Web 管理端的部署，但只发布小程序时无需使用。

## 校验与发布

```bash
corepack pnpm release:check
corepack pnpm release:e2e
corepack pnpm security:scan
corepack pnpm security:audit
```

版本由 [VERSION](VERSION)、所有 `package.json`、云函数版本、[更新清单](packages/contracts/src/release-manifest.json) 和 [CHANGELOG.md](CHANGELOG.md) 共同校验：

```bash
corepack pnpm release:bump patch
corepack pnpm release:bump minor
corepack pnpm version:check
```

正式上线前版本保持 `0.x`。小更新递增补丁号，大更新递增次版本并将补丁清零。

## CloudBase 一键部署

当前项目配置使用 AppID `touristappid` 和环境 `your-cloud-environment`。

Prototype：

```powershell
corepack pnpm wechat:cloud:setup
```

生产模式需要先配置 `.env.production` 和被 Git 忽略的 `private/freshman-eligibility.csv`：

```powershell
corepack pnpm wechat:freshmen:import -- --file private/freshman-eligibility.csv --env-file .env.production --dry-run
corepack pnpm wechat:dorms:import -- --file "新生宿舍安排表26.7.17.xlsx" --env-file .env.production --dry-run
corepack pnpm wechat:cloud:setup:production
corepack pnpm admin:codes:generate -- --count 4 --env-file .env.production
corepack pnpm wechat:dorms:import -- --file "新生宿舍安排表26.7.17.xlsx" --env-file .env.production
```

名单导入上传学号、真实姓名、手机号 HMAC 和末四位，不上传或记录完整手机号。以后只需更新 CSV 并再次执行导入命令，无需重新构建、上传或审核小程序。宿舍安排导入只上传房间、聚合人数、容量、文件哈希和待审核迁移槽位，不上传姓名。

一键脚本会构建小程序和云函数，创建集合并设置仅云函数读写权限，建立索引，种入问卷/算法/角色/功能开关/运行配置，哈希导入名单，部署 `zhirenHubApi` 并执行 smoke。真实邮箱不会上传为明文；生产模式关闭 Demo Auth 和测试验证码。只发布小程序时使用 `-SkipAdminHosting`，无需公网 Fastify API。

`0.10.4` 上传后，具有匹配配置权限的管理员可在“小程序 → 我的 → 管理与统计 → 运行、问卷与算法 → 运行配置”创建草稿并发布。首页公告、维护状态、认证入口、匹配子功能、分页数量和截止时间会立即由云函数执行，无需再次上传代码。管理员也可在“分组与宿舍 → 寝室名额”动态调整湖畔四人寝和荔园2栋五人寝的小组数上限。新增页面、改变采集信息、调用新的微信接口、修改权限模型或下发可执行代码仍必须正常更新并提交审核。

`apps/admin` 与 Fastify 管理 API 是可选的本地参考实现，不会随小程序自动生成或自动发布。生产日常管理不依赖 Web：学生、新生复核、问卷、算法、宿舍、分组、权限、统计、导出、举报和审计均可在“我的 → 管理与统计”完成。

完整步骤见 [小程序图文使用教程](docs/USER_GUIDE.md)、[微信云开发部署手册](docs/WECHAT_CLOUDBASE_SETUP.md) 和 [微信公众平台与小程序助手操作](docs/WECHAT_CONSOLE_OPERATIONS.md)。

## 隐私边界

- 联系方式不混入问卷。本人明确确认公开后，仅有效的已认证同届新生可见；大厅只返回首选方式，详情返回全部方式。
- 备注、联系方式、姓名、手机号、学院、当前专业和敏感住宿信息不参与评分。
- 完整手机号只在验证码发送时短暂处理；数据库保存手机号 HMAC 和末四位。名单 CSV、Secret、OpenID 和真实联系信息不得提交。
- 原始宿舍安排 XLSX 和姓名不得提交；线上宿舍基线只保存聚合房间数据。
- `PRIVATE` 与 `MATCH_ONLY` 答案不进入推荐卡或普通管理员表格。
- 用户自填档案、邀请、小组名和举报理由在服务端通过微信内容安全接口后才可入库。
- 前端按钮状态不是权限边界，Fastify API 和 CloudBase 均执行身份、资格、同意及资源归属检查。

## 文档

- [小程序图文使用教程](docs/USER_GUIDE.md)
- [API](docs/API.md)
- [数据库](docs/DATABASE.md)
- [CloudBase 集合](docs/CLOUDBASE_COLLECTIONS.md)
- [隐私设计](docs/PRIVACY_DESIGN.md)
- [发布流程](docs/RELEASE_PROCESS.md)
- [上线清单](docs/LAUNCH_CHECKLIST.md)
- [CloudBase 真机验收](docs/CLOUDBASE_SMOKE_TESTS.md)
- [微信隐私声明草稿](docs/WECHAT_PRIVACY_SUBMISSION_DRAFT.md)

组织、文件和工作记录代码继续保留，但当前用户端由功能开关统一显示“敬请期待”。对象存储/NAS 网关和微信订阅消息仍是后续集成点。
