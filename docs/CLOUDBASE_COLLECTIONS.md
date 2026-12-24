# CloudBase 集合

权威清单位于 `cloudbase/collections.manifest.json`。`corepack pnpm wechat:cloud:setup` 会创建缺失集合、统一设为 `ADMINONLY`、创建单字段/复合/唯一索引并同步版本及默认配置。客户端不得直接读写这些集合，所有业务请求都经过云函数。

## 身份与认证

| 集合                                   | 用途                     | 关键字段                                                                                                   |
| -------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `zhiren_users`                         | 用户状态与展示名         | `status`, `platformRole`                                                                                   |
| `zhiren_auth_identities`               | 微信 OpenID 映射         | `provider + providerUserId` 唯一                                                                           |
| `zhiren_student_profiles`              | 私有学生资料与联系方式   | `userId` 唯一、真实姓名、省份、性别、手机号末四位、届别、认证时间                                          |
| `zhiren_student_identities`            | 八位学号身份与账号状态   | 学号、`idCardHash`、可选 `phoneHash`、`userId` 分别唯一                                                    |
| `zhiren_freshman_eligibility`          | 当前届新生资格           | 学号、姓名、`idCardHash` 唯一、`cohort`, `active`, `source`, `boundUserId`；支持 CSV、激活码和人工复核来源 |
| `zhiren_freshman_activation_codes`     | 新生一次性备用激活码     | 资格引用、代码 HMAC、状态、有效期、创建人及使用人                                                          |
| `zhiren_verification_challenges`       | 邮箱验证码挑战           | `purpose`、用户/身份 HMAC、验证码 HMAC、次数、失效/消费时间                                                |
| `zhiren_freshman_verification_reviews` | 人工复核申请与决定       | 用户、学号、名单引用、状态、审核人/说明及审核时间                                                          |
| `zhiren_email_verification_challenges` | 历史兼容集合             | 仅迁移与旧管理员挑战兼容，不承载新生手机认证                                                               |
| `zhiren_consents`                      | 协议、隐私和匹配同意记录 | `userId + policyKey` 唯一、版本、接受/撤回时间                                                             |

## 匹配与联系

| 集合                                | 用途                                                                  |
| ----------------------------------- | --------------------------------------------------------------------- |
| `zhiren_roommate_profiles`          | schema v2 问卷、可见性和发布状态，`userId` 唯一                       |
| `zhiren_match_snapshots`            | 推荐分、解释和使用的配置版本                                          |
| `zhiren_match_invitations`          | 邀请状态、接受时间和已消费的小组；不作为联系方式可见条件              |
| `zhiren_favorites`                  | 收藏，`ownerId + targetId` 唯一                                       |
| `zhiren_blocks`                     | 屏蔽，`ownerId + targetId` 唯一                                       |
| `zhiren_roommate_groups`            | 2–5 人平权小组、配置版本、可选库存房间和锁定状态                      |
| `zhiren_roommate_group_memberships` | 活动小组成员唯一占位与个人锁定确认；`userId` 唯一，事务化防止重复入组 |
| `zhiren_dorm_room_claims`           | 最后一名成员确认时写入的寝室类型名额占位；内部使用配额槽位，不代表具体房号，管理员解锁时释放 |
| `zhiren_reports`                    | 举报、账号删除工单与管理员复核                                        |

## 配置与后台

- `zhiren_questionnaire_configs`、`zhiren_matching_configs`：草稿、发布和历史版本。
- `zhiren_dorm_areas`、`zhiren_allocation_proposals`：届别容量与四/五人分组草案；草案保存安排版本和结构化房间建议，但确认草案不预占房间。
- `zhiren_admin_accounts`、`zhiren_admin_sessions`、`zhiren_admin_roles`、`zhiren_admin_role_bindings`、`zhiren_admin_qualification_codes`。

小程序管理端由云函数使用微信 OpenID 绑定管理员账号；首次最高管理员通过邮箱验证码激活，其他管理员可通过一次性邀请或受限资格码激活。资格码不能创建最高管理员，也不授予管理员管理权限。集合只保存身份/资格码 HMAC 和脱敏显示，并用 `admin.rootAccountId` 保护最高管理员。客户端不能直接读写管理员集合。

- `zhiren_admin_change_snapshots`、`zhiren_export_jobs`：修改前后快照和导出任务。

## 其他业务与运维

- `zhiren_organizations`、`zhiren_organization_memberships`、`zhiren_work_records`。
- `zhiren_files`、`zhiren_notifications`。
- `zhiren_audit_logs`、`zhiren_system_settings`；后者保存 `runtime-config-<revision>` 运行配置，以及 `dorm.arrangement.<cohort>` 的脱敏宿舍基线快照和容量迁移建议。
- `zhiren_app_releases`：由单一版本清单同步，关于页云端查询失败时使用构建内置副本。

## 索引原则

- 身份、白名单、同意、收藏、屏蔽和档案的业务唯一性由唯一索引兜底。
- 学生验证码使用用户、目标身份 HMAC 与创建时间索引支持限流查询；新生激活码使用 `eligibilityId + status` 与 `studentNumber + status + createdAt` 索引；人工复核使用 `status + createdAt`、`userId + status` 和 `studentNumber + status` 索引。
- 状态、时间和 owner/target 字段保留普通索引供列表查询。
- 活动小组按 `dormRoomId`、分组草案按 `dormArrangementId` 建立索引；房间占位按 `roomId` 和 `groupId` 分别唯一，最终锁定与管理员解锁由云函数事务处理。
- 新增字段或查询条件时先更新清单，再运行一键脚本；不要只在控制台手工创建而不回写仓库。

## 数据生命周期

- 已消费或过期验证码应由定时清理任务删除，建议保留不超过 24 小时用于限流审计。
- 新生名单每届重新导入；过期资格设为 `active=false` 或设置 `expiresAt`。导入端上传真实姓名、身份证号 HMAC 与后四位、可选手机号 HMAC 与末四位，不上传完整身份证号或完整手机号。
- 宿舍安排表仅在管理员本机解析；云端只保存房间聚合人数、容量、文件 SHA-256 和待人工选择学生的迁移方向。
- 联系方式跟随账号删除请求清除；普通审计日志不记录问卷全文或联系方式，受限的管理员修改快照单独保存在仅服务端可读集合。
- 导出文件存入私有路径 `admin-exports/<cohort>/<jobId>/`，默认下载有效期为 24 小时；到期后清理文件，任务元数据长期保留用途与文件哈希。
