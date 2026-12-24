# Database

本地开发使用 Prisma + SQLite：

```bash
corepack pnpm db:generate
corepack pnpm db:reset
```

`pnpm db:reset` 会重建 `prisma/dev.db` 并写入全部为虚构内容的 Demo 数据。真实上线迁移必须使用受控迁移，不应重置生产数据库。

## v0.9.0 数据模型

- 身份：`User`、`AuthIdentity`、`StudentIdentity`、`StudentProfile`、`ConsentRecord`。
- 新生认证：`FreshmanEligibility`、`EmailVerificationChallenge`、`FreshmanVerificationReview`、`FreshmanActivationCode`。
- 匹配：`RoommateProfile`、`MatchSnapshot`、`MatchInvitation`、`RoommateGroup`、`RoommateGroupMember`、`UserFavorite`、`UserBlock`、`UserReport`。
- 组织：`Organization`、`OrganizationDepartment`、`OrganizationMembership`、`OrganizationJoinRequest`、`WorkRecord`。
- 文件与运维：`FileAsset`、`FileFolder`、`FilePermission`、`Notification`、`AuditLog`、`SystemSetting`。
- 配置与分寝：`QuestionnaireConfigVersion`、`MatchingConfigVersion`、`DormArea`、`AllocationProposal`、`AllocationProposalGroup`。
- 后台安全：`AdminAccount`、`AdminSession`、`AdminRole`、`AdminRoleBinding`、`AdminQualificationCode`、`AdminChangeSnapshot`、`ExportJob`。

`StudentIdentity` 是按八位学号管理的私有身份表，保存真实姓名、身份证号 HMAC 与后四位、可选手机号 HMAC 与末四位、届别、验证方式、认证时间和账号状态。`StudentProfile` 保存省份、性别和可选组织资料；匹配端的书院固定为致仁书院。联系方式保存于 `contactSettingsJson`，包含公开范围和确认时间，不写入问卷答案。

`FreshmanEligibility` 按学号保存真实姓名、规范化姓名、身份证号 HMAC 与后四位、可选手机号/校园邮箱 HMAC、手机号末四位、届别、固定书院、有效状态、绑定微信用户和可选过期时间，不保存完整身份证号或完整手机号。仅由受控测试种入命令创建的记录可带 `isTest`、风格标签和初始匹配答案；代码激活后答案复制为当前微信用户的草稿，不会自动发布。历史模型名 `EmailVerificationChallenge` 为迁移兼容保留，当前以 `purpose` 区分新生校园邮箱和管理员邮箱等挑战，保存验证码 HMAC、失效时间、尝试次数和消费时间。

`FreshmanVerificationReview` 保存用户提交的学号、姓名、申请原因、名单命中引用、处理状态、管理员说明和审核时间。批准前管理员必须确认已核验申请信息；有效名单不存在、停用或过期时，系统以 `FreshmanEligibility.source = ADMIN_REVIEW` 补录或纠正该学号资格，再绑定微信并写入通知和审计。已有其他微信绑定或学号身份冲突时禁止覆盖。申请原因不得包含身份证号、家庭住址或医疗信息。

`FreshmanActivationCode` 保存与单个新生资格绑定的代码 HMAC、姓名、学号、届别、有效期、状态和使用者。明文只在管理员生成成功时返回一次；数据库、日志和审计均不保存明文。同一资格新生成代码会撤销旧的未使用代码，成功认证后代码与资格均通过条件更新占用。

`AdminQualificationCode` 仅保存资格码 HMAC、固定管理员角色、使用次数、有效期和绑定用户。角色可为最高管理员、业务管理员或严格只读管理员；最高管理员资格码不会创建受保护根账号。明文资格码只存在管理员本机 Git 忽略文件；单次使用通过条件更新保证并发安全。

`RoommateProfile.schemaVersion` 默认为 2。时间使用 `{ startMinute, endMinute }`，标签使用 `{ optionIds, customTags }`，MBTI 使用稳定的 16 型字符串 ID；跨午夜睡觉和熄灯区间可使用大于 1440 的扩展分钟值。用户问卷不保存可编辑房间人数；匹配配置用 `roomSizes` 同时支持四人间与五人间，`roomSize` 仅作为旧配置兼容字段。

`MatchInvitation.joinedGroupId` 标记已被小组消费的接受记录。`RoommateGroupMember.userId` 在活动成员表中全局唯一，所有成员角色均为 `MEMBER`；`lockConfirmedAt` 记录每人的锁定确认。成员增减时服务端清空全组确认。CloudBase 在最后一名成员确认时使用 `zhiren_dorm_room_claims` 写入内部配额槽位，确保四人寝或五人寝名额不会被并发超占；该槽位不是具体房号。

`MatchSnapshot`、`RoommateGroup` 和 `AllocationProposal` 均保存推荐配置版本。配置采用草稿、发布、归档状态；正式分组只从管理员确认的四人或五人草案生成。

`AllocationProposal` 保留历史安排版本字段以兼容旧数据；当前草案只保存成员、匹配结果、固定寝室类型和人工备注。管理员确认草案只创建 `FORMING` 小组，不写入 `lockedGroupId` 或预占名额；最后一名成员确认时才按四人湖畔、五人荔园2栋规则占用一个类型名额。

`UserReport.category = ACCOUNT_DELETION` 用作账号删除工单。相同用户已有待处理工单时不会重复创建；管理员处理后再删除或匿名化账号、联系方式和档案，普通审计仅保留必要的操作元数据。

`AdminSession.reauthenticatedAt` 记录最近一次密码与 TOTP 复核时间。服务端只在五分钟窗口内允许身份、权限、配置发布、正式分寝确认和敏感导出等高风险操作；它不是前端提示字段的替代品。

Web 管理端的管理员校园邮箱与微信号复用 `AuthIdentity`。CloudBase 小程序管理端使用 `zhiren_admin_accounts` 与微信用户 ID 绑定，仅保存校园邮箱或微信号 HMAC、脱敏显示和角色绑定。`admin.rootAccountId` 指向唯一受保护的最高管理员；普通管理员不能修改其角色或替换该绑定。

当前届宿舍安排以 `SystemSetting.key = dorm.arrangement.<cohort>` 保存脱敏快照。快照只包含来源文件哈希、楼栋房号、固定容量、聚合入住人数和迁移槽位，不保存安排表姓名。原始姓名仅在管理员本机导入时用于去重；没有学号时不得自动绑定学生账号或决定具体迁移对象。

寝室锁定开关使用 `SystemSetting.key = dorm.claim.control.<cohort>`，保存 `enabled`、关闭提示和更新人。`DormArea.capacity` 在 Prisma 本地适配器中保存小组数上限；CloudBase 使用 `groupLimit`，并兼容按旧床位容量除以 4/5 自动折算。开关关闭时禁止新增锁定确认但不删除已有分组；管理员解锁会清空成员确认并释放类型名额。

本地运行配置使用 `SystemSetting.key = runtime.config.<revision>` 保存完整的版本化 JSON；CloudBase 对应使用 `zhiren_system_settings.key = runtime-config-<revision>`。状态只允许 `DRAFT`、`PUBLISHED`、`ARCHIVED`，同届运行时只读取一个已发布版本。没有有效记录时服务端写入或返回内置安全默认配置。

迁移文件：

- `prisma/migrations/20260717010000_roommate_v2/migration.sql`
- `prisma/migrations/20260723010000_v020_admin_matching/migration.sql`
- `prisma/migrations/20260726010000_v022_consistency/migration.sql`
- `prisma/migrations/20260801010000_v040_phone_roster_privacy/migration.sql`
- `prisma/migrations/20260801020000_v050_multichannel_freshman_verification/migration.sql`
- `prisma/migrations/20260802010000_v052_freshman_activation_codes/migration.sql`
- `prisma/migrations/20260803010000_v068_group_integrity/migration.sql`
- `prisma/migrations/20260803020000_v070_identity_gender_group_consensus/migration.sql`
- `prisma/migrations/20260804010000_v081_dorm_recommendations/migration.sql`
- `prisma/migrations/20260804020000_v090_dorm_claims/migration.sql`

旧问卷通过 `normalizeRoommateAnswers` 按需迁移：单点时间转为零宽区间、旧兴趣文本并入自定义标签、旧 `personalityType` 转为 `mbtiType`、旧邮箱转为“其他”联系方式；废弃字段不会继续保存或计分。`0.2.0` 以前没有公开确认时间的联系方式默认不展示，必须由学生重新确认。

正式新生名单不是小程序包内静态数据。`scripts/import-freshman-eligibility.mjs` 在管理员本机校验姓名、学号和身份证校验位后，只将用途隔离的 HMAC、证件后四位及必要资格字段幂等写入 `zhiren_freshman_eligibility`。只要 CSV 列结构不变，上线后新增、修正、停用或续期名单均只需重新运行导入命令，不需要更新小程序版本或再次提交代码审核。

## 数据边界

- 身份证号、手机号、校园邮箱和验证码使用用途隔离的 secret/pepper 保存 HMAC；身份证号和手机号仅额外保留后四位用于核对。
- 备注、联系方式、学院、当前专业、医疗和无障碍信息永不参与匹配评分。
- 推荐卡和管理员列表使用隐私投影，不能直接返回完整答案 JSON。
- 普通导出不包含联系方式和备注；敏感导出要求独立权限并记录用途、文件哈希和过期时间。
- 日志不得记录 token、身份证号及其 HMAC、联系方式、原始邮箱或完整问卷。
- 原始宿舍安排表不得提交；CloudBase 和普通管理员接口只保存或返回聚合房间数据，不保存姓名。
