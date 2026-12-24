# CloudBase 权限与索引

## 安全模型

```text
小程序端不直接读写数据库
所有请求经过 zhirenHubApi
云函数检查 OpenID、资格、同意、功能开关、资源归属、RBAC 和联系人可见范围
```

`cloudbase/collections.manifest.json` 是集合和索引的权威清单。`corepack pnpm wechat:cloud:setup` 会创建缺失集合、设置 `ADMINONLY` 并应用普通、复合、唯一索引；不要只在控制台手工修改而不回写清单。

## 权限

所有 `zhiren_*` 集合均为“仅云函数可读写”，包括：

- 身份与认证：用户、OpenID 映射、私有学生资料、新生资格、验证码挑战、同意记录。
- 匹配：档案、推荐快照、邀请、收藏、屏蔽、四/五人小组、唯一成员占位、问卷/算法配置和分寝草案。
- 后台：管理员账号、会话、角色绑定、修改快照和导出任务。
- 业务：组织、成员、工作记录、文件、通知。
- 运维：审计、系统设置、版本清单。

禁止使用“所有用户可读写”“所有用户可读”或“未登录可读”。公开组织字段也应由云函数裁剪后返回。

## 关键唯一性

- `provider + providerUserId`：一个微信身份只映射一个用户。
- `StudentProfile.userId`、`RoommateProfile.userId`：每人一份资料/档案。
- `StudentIdentity.studentNumber/idCardHash/phoneHash/userId`：学号、身份证号 HMAC、可选手机号 HMAC 与用户一一对应。
- `FreshmanEligibility.studentNumber/idCardHash/phoneHash`：每个学号、身份证号 HMAC 和非空手机号 HMAC 最多一条资格。
- `userId + policyKey`：每类同意记录一条当前状态。
- `ownerId + targetId`：收藏和屏蔽不重复。

学生邮箱验证码按 `userId + emailHash + createdAt` 查询，用于 60 秒重发和一小时限流；最高管理员邮箱挑战使用独立身份 HMAC。索引创建失败时一键脚本会停止，不会继续部署半成品函数。

## 生产环境

- `ZHIRENHUB_ENABLE_DEMO_AUTH=false`。
- `FRESHMAN_ID_CARD_HASH_PEPPER`、`FRESHMAN_PHONE_HASH_PEPPER`、`CAMPUS_EMAIL_HASH_PEPPER` 和 `OTP_HASH_SECRET` 使用互不相同的至少 24 位随机值。
- SES Secret 只存在于被 Git 忽略的生产配置和云函数环境变量中。
- 新生名单上传学号、真实姓名、身份证号 HMAC 与后四位、可选手机号 HMAC 与末四位，不上传完整身份证号或完整手机号。
- 当前环境若曾运行 Prototype，发布前清除 `isDemo=true`、`cloud-user-*` 和相关 Demo 业务数据。
- 日志不得输出请求体、token、身份证号及其 HMAC、验证码、邮箱/HMAC、联系方式或完整问卷。

## 验证

- [ ] 客户端直接读集合被拒绝，云函数授权请求正常。
- [ ] 未认证用户不能写档案、获取推荐、邀请或组队。
- [ ] 未明确接受邀请的用户不能被加入小组；并发建组、加人和锁组不能产生重复成员或半锁定状态。
- [ ] 未认证、跨届、停用、未确认公开或存在屏蔽时无联系方式。
- [ ] 有效同届认证查看者在大厅只见首选方式，详情可见全部已填写方式。
- [ ] 被屏蔽用户不出现在推荐中。
- [ ] 异性不能互邀或同组；2–3 人组不能锁定，4 人或 5 人组必须全员确认，成员变化撤销确认，超过 5 人被拒绝。
- [ ] 停用账号不能通过旧 token 或同一 OpenID 恢复访问。
- [ ] `/app/releases` 可读且云集合不可用时仍有内置清单。

误将权限放宽时，立即改回仅云函数读写、暂停体验版、检查云函数与审计日志，并按 [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md) 记录处置。
