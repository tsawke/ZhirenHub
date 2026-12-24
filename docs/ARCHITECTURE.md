# Architecture

## Monorepo

- `apps/miniapp`：Taro 小程序与 H5 预览，非 Tab 页面通过分包加载。
- `apps/admin`：Vite React 管理后台。
- `apps/api`：Fastify + Prisma 本地开发 API 与 Provider。
- `packages/contracts`：共享 DTO、Zod、问卷迁移、RBAC、隐私投影和版本清单。
- `packages/matching`：确定性七维匹配算法。
- `packages/design-tokens`：共享视觉变量。

## 双数据源

H5 和管理端默认使用 Fastify；微信构建使用 `wx.cloud.callFunction({ name: "zhirenHubApi" })`。两个入口共享 schema v2、隐私过滤和匹配实现，API 权限语义保持一致。

## 云端运行配置

小程序在进入首页和匹配页时读取已发布的 `AppRuntimeConfiguration`。配置采用固定 schema、版本号和草稿/发布/归档状态，CloudBase 与 Fastify 均执行同一校验和安全默认值。服务端对认证入口、匹配写入、大厅、搜索、邀请、收藏、组队和截止时间再次校验，因此前端隐藏不是安全边界。运行配置不承载脚本、模板或任意表达式；需要新增界面、权限、个人信息类型或微信 API 时仍走正常代码发布与审核。

`zhirenHubApi` 先校验用户协议和隐私保护指引版本，再从 `cloud.getWXContext().OPENID` 建立 `WECHAT_OPENID` 身份映射，不接收客户端自报 OpenID。旧客户端只能识别已有账号，不能触发服务端代同意。当前新生认证以姓名与身份证名单核验为主，激活码、校园邮箱验证码和人工复核为备用；身份证原号不落库。所有入口最终都必须占用同一份 2026 级致仁书院资格并绑定当前微信，才能写入档案、获取推荐、搜索、邀请和组队。

## 匹配边界

问卷只以作息、生活、环境、宿舍区、兴趣、学业和性格七维计分，未填写字段从评分覆盖度中排除。MBTI 是可选的低权重性格自我描述，按四个字母维度的相近程度计分；省份只提供低权重共同背景信号。性别只作为硬约束，同一小组不得混合。联系方式保存在私有学生资料中；Fastify 与 CloudBase 都按查看者同届认证、目标公开确认及屏蔽关系执行服务端投影。舍友小组所有成员地位相同，达到 4 人或 5 人并由全员确认后锁定；成员变化会撤销全部确认。

宿舍推荐读取 `dorm.arrangement.<cohort>` 脱敏房间库存，先处理人数更多和区域约束更紧的小组，再按共同首选/可接受区域、容量吻合、首选比例和安排表基线人数确定唯一楼栋房号。同一轮推荐不复用房间，已登记房间会被排除。推荐是管理员决策辅助，不会自动形成学校分寝结果；采用推荐和确认草案时，服务端仍会重新检查库存、容量与重复占用。

## Provider

- `AuthProvider`：本地 Demo 与微信 OpenID。
- `OtpMailProvider`：本地测试 Provider 与腾讯云 SES Provider。
- `StorageProvider`：本地实现、NAS 网关 Stub、云存储 Stub。
- `NotificationProvider`：站内通知与微信订阅消息 Stub。

客户端从不绕过服务端授权。RBAC、当前届资格、同意记录、功能开关、资源归属、联系人投影和用户文本安全检查均在 API/云函数执行；日志对请求体、token、验证码与联系人做屏蔽。
