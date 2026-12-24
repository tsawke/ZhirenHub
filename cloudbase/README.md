# CloudBase 辅助材料

此目录放置 ZhirenHub 微信云开发相关的“可参考配置”。这些文件不是微信开发者工具自动读取的源码，主要用于上线前对照。

- [collections.manifest.json](collections.manifest.json)：集合、索引和权限策略清单。
- [database.permissions.example.json](database.permissions.example.json)：最保守的集合权限示例。

云开发版登录依赖 `zhiren_auth_identities`、`zhiren_users` 和 `zhiren_student_profiles`。如果只创建旧版 Demo 集合，`/auth/cloud-login` 会在真机或开发者工具中报数据库集合不存在或权限错误。

实际操作仍以微信开发者工具和云开发控制台为准，详细步骤见：

- [docs/WECHAT_CLOUDBASE_SETUP.md](../docs/WECHAT_CLOUDBASE_SETUP.md)
- [docs/CLOUDBASE_SECURITY_RULES.md](../docs/CLOUDBASE_SECURITY_RULES.md)
