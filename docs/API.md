# API

本地 Fastify API 使用 `/api/v1` 前缀；微信端通过 `wx.cloud.callFunction` 调用同路径语义的 `zhirenHubApi`。成功响应为 `{ "data": ..., "meta": ... }`，失败响应为 `{ "error": { "code", "message", "details" } }`。

## 认证与版本

- `GET /app/releases`：版本清单；CloudBase 数据不可用时返回构建内置清单。
- `GET /app/config`：当前版本、届别、模块功能开关和已发布运行配置。
- `GET /app/runtime-config`：仅返回已发布的结构化运行配置；查询失败时使用构建内置的安全默认值。
- `GET /app/questionnaire`：当前已发布的版本化问卷定义。
- `GET /auth/personas`、`POST /auth/dev-login`：仅 `DEV_AUTH_BYPASS=true` 的本地演示环境开放。
- `POST /auth/cloud-login`：当前客户端必须提交已明确同意的现行服务协议与隐私保护指引版本；CloudBase 随后从 `getWXContext().OPENID` 建立微信身份，不接受客户端提交的 OpenID。已有账号使用旧客户端时仍可识别微信身份，但服务端不会代替用户补记同意，认证和匹配操作会保持关闭，直至用户在当前版本明确同意。
- `GET /me`、`PATCH /me/profile`、`GET/POST /me/consents`。
- `GET /me/freshman-verification`：查询当前届新生资格状态。
- `POST /me/freshman-verification/id-card`：提交真实姓名和中国大陆居民身份证号，与管理员导入的当前届名单匹配后绑定当前微信。身份证原号只在请求处理期间短暂使用，数据库仅保存独立密钥生成的 HMAC 与后四位。
- `POST /me/freshman-verification/email/request-code`：提交真实姓名和 `1261xxxx` 学号，将六位验证码发送到对应校园邮箱。
- `POST /me/freshman-verification/email/confirm`：校验校园邮箱验证码并绑定名单资格。
- `POST /me/freshman-verification/activation-code`：使用管理员签发、与姓名和学号绑定的一次性新生激活码完成认证；成功后绑定当前微信，代码不能重复使用。受控测试资格可附带初始匹配答案，认证后仅生成档案草稿，不会自动公开。
- `POST /me/freshman-verification/manual-review`：自助认证失败时提交人工复核；提交本身不会授予新生权限。
- `POST /me/account-deletion-request`：申请删除自己的账户数据；重复提交复用待处理工单，并写入管理员报告队列和审计记录。

验证码 10 分钟有效、最多尝试 5 次、同一用户或目标邮箱 60 秒内不可重发。邮箱请求响应不泄露姓名或学号是否在名单中；数据库保存真实姓名、身份证号/手机号/校园邮箱的独立 HMAC、身份证号/手机号末四位和验证码 HMAC，不保存完整身份证号、完整名单手机号或明文验证码。

## 舍友匹配

- `GET/PUT /roommate/profile`：读取或保存 `schemaVersion: 2` 档案。
- `POST /roommate/profile/publish|pause`、`DELETE /roommate/profile`。
- `GET /roommate/lobby?cursor=0&limit=20`（兼容 `/roommate/recommendations`）：按全局匹配度倒序分页返回大厅推荐与首选联系方式，直到遍历全部可匹配档案。
- `GET /roommate/lobby/:userId`（兼容 `/roommate/recommendations/:userId`）：候选详情与全部已填写联系方式。
- `GET /roommate/students/search?q=`：按完整真实姓名或完整 11 位手机号精确搜索已认证且已发布档案的同届学生；可打开其档案详情。异性、已锁定小组或存在屏蔽关系的结果返回 `canInvite: false`。
- `GET /roommate/favorites`、`POST/DELETE /roommate/favorites/:userId`。
- `GET /roommate/dorm-availability`：返回锁定开关、湖畔四人寝/荔园2栋五人寝的小组数上限、已锁定和实时剩余名额。
- `POST/GET /roommate/invitations`：任一方已进入锁定小组时拒绝新邀请；接受邀请只产生一次可消费的入组凭证。
- `POST /roommate/invitations/:id/accept|reject|withdraw`。
- `GET /roommate/blocks`、`POST/DELETE /roommate/blocks/:userId`、`POST /roommate/reports`。
- `POST /roommate/groups`、`GET /roommate/groups`（我的活动小组）、`GET /roommate/groups/:id`。所有成员权限相同，创建小组只能加入已明确接受当前用户邀请且性别相同的同学。
- `POST /roommate/groups/:id/members`、`DELETE /roommate/groups/:id/members/:userId`。成员只能主动退出自己；加人或退出都会撤销全组已有锁定确认。CloudBase 成员占位与小组写入在同一事务内完成，避免重复入组。
- `POST /roommate/groups/:id/lock`：四人或五人小组的每位成员分别确认；最后一人确认后在事务内占用一个寝室类型名额。四人固定湖畔，五人固定荔园2栋且必须全为男生；同性、区域接受情况、实时名额和开关在最终写入前再次校验，不分配具体房号。响应保留各成员的 `lockConfirmedAt`，锁定成功时额外返回 `lockReceipt { groupId, dormAreaId, priorityAt }`；`priorityAt` 与小组 `lockedAt` 相同，是用于名额结果核查的 ISO 8601 云端时间。

档案写入、发布、推荐、搜索、邀请、建组、加人和锁组均在服务端同时检查账号状态、独立学生身份、认证档案、当前届别以及匹配规则同意记录。档案自定义文本、邀请留言、小组名称和举报理由还必须通过微信内容安全检查。任一检查缺失时默认拒绝；过届用户仍可暂停或删除历史档案。

`PUT /roommate/profile` 的核心结构为：

```json
{
  "schemaVersion": 2,
  "answers": {
    "province": "广东省",
    "gender": "MALE",
    "mbtiType": "INTJ",
    "weekdayWakeRange": { "startMinute": 420, "endMinute": 480 },
    "interests": { "optionIds": ["reading", "coding"], "customTags": ["羽毛球"] }
  },
  "visibility": {},
  "contactSettings": {
    "methods": [{ "type": "WECHAT", "value": "example" }],
    "preferredType": "WECHAT",
    "visibility": "VERIFIED_FRESHMEN",
    "consentedAt": "2026-07-23T10:00:00.000Z"
  }
}
```

联系方式独立存入私有学生资料，不进入问卷答案或匹配评分。服务端仅在查看者与目标均为有效同届认证新生、目标档案已发布、目标已明确确认公开且双方不存在屏蔽关系时返回：大厅只返回首选方式，详情返回全部方式。

## 管理接口

- `GET /admin/access`：返回当前微信绑定的管理员账号、角色和权限；普通用户返回 `isAdmin=false`。
- `/admin/bootstrap/request-code|confirm`：以部署时配置的最高管理员邮箱验证码绑定当前微信。
- `POST /admin/activate`：使用受邀身份与一次性激活码绑定当前微信。
- `POST /admin/qualification/activate`：已认证新生使用一次性资格码绑定当前微信；支持固定的最高管理员、业务管理员和严格只读管理员角色。
- `GET/POST /admin/accounts`、`PUT /admin/accounts/:id/roles`、`PATCH /admin/accounts/:id/status`：仅最高管理员可邀请、授权或停用管理员。
- `/admin/students`、`/admin/students/:id`：按学号/姓名、届别、认证、档案和分组状态分页查询，并带原因修改身份、状态、完整问卷和联系方式。
- `GET /admin/freshman-verification-reviews`、`POST /admin/freshman-verification-reviews/:id`：查看人工复核队列并批准或拒绝；批准前必须确认已核验申请人的姓名、学号和本人身份。未命中、停用或过期的名单资格可由学生管理员人工补录后批准，但已有其他微信绑定、学号身份冲突、越权和并发处理仍会被服务端拒绝。
- `GET|POST /admin/freshman-activation-codes`、`POST /admin/freshman-activation-codes/:id/revoke`：查询、生成和撤销学生一次性激活码。生成操作可同时补建姓名、学号对应的新生资格；响应只在创建时返回一次明文码。
- `/admin/roles`、`/admin/accounts/:id/roles`：固定权限码、自定义角色与账号绑定。
- `/admin/questionnaires`：问卷草稿保存、发布和历史版本。
- `/admin/matching-configs`：推荐配置草稿、历史预演、发布与回滚。
- `/admin/runtime-configs`：小程序运行配置的查询、创建草稿、保存、发布与历史回滚；复用匹配配置权限并记录审计。
- `/admin/analytics`、`/admin/dorm-areas`：转化、选项分布、宿舍需求，以及四人寝/五人寝小组数上限；上限修改后由数据库和云函数立即生效。
- `GET /admin/roommate-groups`、`POST /admin/roommate-groups/:id/unlock`：查看小组成员姓名、学号、性别、省份、MBTI、意向专业、宿舍区偏好、档案和锁定确认状态；系统按成员数返回对应寝室类型及实时剩余名额。具备分组写权限的管理员填写原因后可解除锁定。
- `GET /admin/dorm-arrangement`：读取管理员专用的脱敏基线安排、房间容量异常和待审核迁移建议；响应不包含姓名。
- `GET /admin/dorm-availability`、`GET/PUT /admin/dorm-claim-control`：查看两类寝室的实时小组名额并即时开放或关闭锁定；关闭提示语由数据库配置。
- `/admin/allocation-proposals`：按已发布配置生成、调整和确认四人或五人分组草案；每组响应提供成员真实姓名、学号、档案摘要和宿舍偏好汇总。管理员确认只建立 `FORMING` 小组，不预占名额；仍需全部成员在小程序分别确认后才实际锁定。
- `/admin/reports`：使用独立查看/处置权限复核举报，支持待处理、核查中、已处理、不成立状态，以及提醒、隐藏简介、暂停档案、恢复账号等动作。
- `GET/POST /admin/exports`：查询当前管理员自己的任务，或排队创建 XLSX、CSV、CSV ZIP 导出。
- `POST /admin/exports/:id/process`：显式处理已排队或失败的本人任务；敏感导出要求独立权限和再次确认。
- `GET /admin/exports/:id/download`：仅为任务创建者签发短时下载地址，并校验敏感权限、有效期和 SHA-256 文件哈希。

小程序管理接口以 OpenID 绑定账户并在云端逐接口校验固定权限码；身份原文、验证码、激活码和资格码均不写入日志。最高管理员资格码可授予 `SUPER_ADMIN`，但不会创建不可停用的受保护根账号；严格只读管理员没有写入或导出权限。受保护的最高管理员不能被停用或移除角色。学生修改、权限变更、配置发布/回滚、草案确认及导出均写入审计。

运行配置仅接受 `AppRuntimeConfiguration` 白名单字段，可调整维护与公告文案、认证入口、匹配子功能、推荐分页数和截止时间。云函数对关闭项和截止时间强制校验，旧客户端不能绕过；暂停/删除档案、撤回/拒绝邀请、退出小组和解除屏蔽等收回性操作保持可用。接口不接收 JavaScript、WXML、HTML 或任意公式。

上述管理接口均已接入小程序“我的 → 管理与统计”；备用 Web 管理端仍保留 `/admin/auth/login|me|reauth|logout`、密码和 TOTP 会话，但它不是只发布小程序时的必需组件。

问卷选项 ID 在同一分组内唯一。已被学生答案引用的 ID 不得删除，只能改名、排序、停用或设置 `retiredAt`；发布时服务端会再次检查，避免草稿期间新增答案造成历史数据失真。

## 其他模块

- 组织：`/organizations`、`/organizations/:id/members|departments|stats|audit-logs`。
- 工作记录：`/work-records` 与 `/work-records/export.csv`。
- 文件：`/files`、`/files/upload`、`/files/:id/download-token`、`/storage/health`。
- 通知：`/notifications`、`/notifications/:id/read`、`/notifications/read-all`。
- 当前关闭的组织、工作记录、文件和通知路由返回 `FEATURE_DISABLED`，不能通过旧路径绕过页面“敬请期待”。

DTO 与 Zod 校验位于 `packages/contracts/src/schemas.ts`，隐私投影位于 `packages/contracts/src/privacy.ts`。
