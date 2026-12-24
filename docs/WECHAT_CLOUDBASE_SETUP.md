# 微信云开发部署手册

## 本地配置

`touristappid`、`your-cloud-environment` 和 `support@example.org` 是示例值。请在本地副本中配置自己的小程序标识、云开发测试环境和支持邮箱。两个 `project.config.json` 文件分别位于项目根目录与 `apps/miniapp/`。云环境应与 `cloudbaserc.json` 和本地环境文件一致。使用虚构数据完成测试，真实名册和身份资料请保存在项目目录之外。

安装依赖后先运行 `corepack pnpm build:cloudfunction` 生成云函数入口，再打开开发者工具。每次更新云函数源码后重新构建。


适用项目：`ZhirenHub`，AppID `touristappid`，CloudBase 环境 `your-cloud-environment`，版本 `0.10.0`。

## 一、操作入口

| 入口                 | 负责内容                                                       |
| -------------------- | -------------------------------------------------------------- |
| 微信开发者工具       | 导入、编译、真机调试、上传 `0.10.0`、查看云函数日志            |
| 微信云开发控制台     | 集合、索引、权限、函数环境变量、告警和内容安全                 |
| 微信公众平台         | 类目、隐私保护指引、用户协议、审核和发布                       |
| 小程序助手           | 体验版、体验成员、审核进度和发布                               |
| 腾讯云邮件推送控制台 | SES 发信地址、模板和发送记录；用于校园邮箱备用认证及管理员邮箱 |

小程序助手不能完成首次建库、云函数环境变量、邮件推送配置或名单导入。

## 二、本地与项目配置

```powershell
corepack pnpm install
corepack pnpm db:reset
corepack pnpm release:check
```

微信开发者工具导入仓库根目录。`project.config.json` 已指定：

```text
miniprogramRoot = apps/miniapp/dist/weapp/
cloudfunctionRoot = apps/miniapp/cloudfunctions/
```

出现 `app.json is not found` 时执行 `corepack pnpm build:weapp`，确认 `apps/miniapp/dist/weapp/app.json` 存在后重新编译。

## 三、生产配置

复制 `.env.production.example` 为被 Git 忽略的 `.env.production`。至少填写：

```dotenv
NODE_ENV=production
DEV_AUTH_BYPASS=false
TARO_APP_DATA_SOURCE=cloudbase
TARO_APP_CLOUD_ENV_ID=your-cloud-environment
ZHIRENHUB_ENABLE_DEMO_AUTH=false
CURRENT_FRESHMAN_COHORT=2026

CAMPUS_EMAIL_HASH_PEPPER=<校园邮箱 HMAC 专用，至少 24 位>
FRESHMAN_ID_CARD_HASH_PEPPER=<身份证号 HMAC 专用，至少 24 位且与其他密钥不同>
FRESHMAN_PHONE_HASH_PEPPER=<新生手机号专用，至少 24 位且与其他密钥不同>
ADMIN_IDENTITY_HASH_PEPPER=<管理员身份专用，至少 24 位>
OTP_HASH_SECRET=<验证码与资格码专用，至少 24 位>

ZHIRENHUB_ROOT_ADMIN_EMAIL=<最高管理员校园邮箱>
ZHIRENHUB_ROOT_ADMIN_WECHAT=<可选微信号备注>
ZHIRENHUB_TENCENT_SECRET_ID=<仅云函数使用的 CAM SecretId>
ZHIRENHUB_TENCENT_SECRET_KEY=<仅云函数使用的 CAM SecretKey>

TENCENT_SES_REGION=ap-guangzhou
TENCENT_SES_FROM=<已审核的验证码发信地址>
TENCENT_SES_TEMPLATE_ID=<已审核 SES 模板 ID>
TENCENT_SES_SUBJECT=ZhirenHub verification code
```

SES 模板变量为 `code` 和 `minutes`，模板数据形如 `{ "code": "123456", "minutes": 10 }`。CAM 子账号只授予邮件发送所需的最小权限；密钥只放在 `.env.production` 与云函数环境变量中。

姓名与身份证名单认证由用户输入姓名与证件号后在云函数内匹配名单。必须在微信公众平台隐私保护指引中勾选并说明“身份证号码”；云端只保存 HMAC 与后四位。不要将身份证原号写入 CloudBase 控制台、日志、环境变量或导出文件。

各组 pepper/secret 一旦投入使用不要随意更换。更换 `FRESHMAN_ID_CARD_HASH_PEPPER` 或 `FRESHMAN_PHONE_HASH_PEPPER` 后必须使用相同新密钥重新导入整届名单；更换 `OTP_HASH_SECRET` 会使未使用验证码和管理员资格码立即失效。

## 四、新生名单格式

创建被 Git 忽略的 `private/freshman-eligibility.csv`：

```csv
studentNumber,realName,idCardNumber,phone,cohort,residentialCollege,active,expiresAt,source
12610001,示例同学甲,990000200801010010,13800000001,2026,致仁书院,true,2027-08-31T15:59:59.000Z,ADMISSIONS_EXPORT
```

约束：

- `studentNumber`：八位学号；2026 级必须匹配 `1261xxxx`。
- `realName`：名单真实姓名，登录时精确匹配并优先展示。
- `idCardNumber`：校验位有效的 18 位中国大陆居民身份证号，必填；导入程序只上传 HMAC 与后四位。
- `phone`：中国大陆 11 位手机号，可留空；填写后仅上传 HMAC 与末四位，用于精确搜索。
- `residentialCollege`：固定为 `致仁书院`。
- `active`：`true` 才能认证；停用只需改为 `false` 后重新导入。
- `expiresAt`：可留空；填写 ISO 时间时，过期后自动失去当届资格。

先只读预检，再正式导入：

```powershell
corepack pnpm wechat:freshmen:import -- --file private/freshman-eligibility.csv --env-file .env.production --dry-run
corepack pnpm wechat:freshmen:import -- --file private/freshman-eligibility.csv --env-file .env.production
```

导入按学号幂等更新。以后新增、修正或停用名单，只需修改 CSV 并重新运行第二条命令，不需要重新上传小程序代码或更新版本。

## 五、管理员身份

最高管理员继续按 `.env.production` 中的校园邮箱验证码绑定微信，且受“最后一名最高管理员不可删除”等保护。

一次性管理员资格码在 CloudBase 集合创建后生成：

```powershell
corepack pnpm admin:codes:generate -- --count 4 --env-file .env.production
corepack pnpm admin:codes:generate -- --count 10 --roles SUPER_ADMIN --env-file .env.production
corepack pnpm admin:codes:generate -- --count 50 --roles READ_ONLY_ADMIN --env-file .env.production
```

第一条命令默认轮换生成匹配管理员、学生管理员、分析员和审计员资格码；后两条分别生成最高管理员和严格只读管理员资格码。数据库只保存 HMAC；明文码只写入 Git 忽略的 `private/admin-qualification-codes-*.csv`。资格码单次使用、默认 180 天失效。最高管理员可以管理其他管理员，但不会成为不可停用的受保护根账号；只读管理员不能修改、导出或提升权限。

小程序入口：候选人先以姓名和测试身份证完成新生认证，再打开“我的 → 管理员资格”，输入资格码并绑定当前微信；绑定后“我的”显示“管理与统计”。受保护根账号首次激活仍从“关于”页连续点击当前版本标题五次进入。

生产日常管理全部在小程序内完成，不要求部署 Web：管理中心覆盖统计、学生与问卷明细、新生复核、算法配置、宿舍基线与分组草案、角色权限、导出、举报处置和审计。模块入口按云端权限显示，服务端仍会对每个请求再次鉴权；`apps/admin` 仅作为可选的本地参考界面。

学生备用激活码也完全在小程序管理：具有“修改学生”权限的管理员进入“我的 → 管理与统计 → 新生激活码”，填写真实姓名、`1261xxxx` 学号、有效天数和原因后生成。明文只显示一次，数据库集合 `zhiren_freshman_activation_codes` 仅保存 HMAC、资格引用、有效期和状态；同一学号重新生成会自动撤销旧的未使用代码。学生在匹配页选择“激活码”，输入姓名与代码即可绑定当前微信。新增或撤销代码只改数据库，不需要重新上传小程序版本。

需要进行多微信联调时，可运行 `corepack pnpm wechat:test-freshmen:seed -- --env-file .env.production --dry-run` 预检，再移除 `--dry-run` 创建“测试1”至“测试10”的一次性资格码。脚本只使用保留测试学号段 `12619001–12619010`，发现真实记录或已绑定资格会立即停止；同时清理 `isDemo=true` 的旧学生档案。每个测试资格包含不同的匹配档案预设，激活后只生成草稿，仍需测试用户确认联系方式并主动发布。明文代码不会写入数据库或日志，只显示在命令结果并保存到 Git 忽略的 `private` 目录；正式名单不得使用此命令。

### 小程序运行配置

完成 `0.10.0` 上传后，具有 `admin:matching:write` 权限的管理员进入“我的 → 管理与统计 → 运行、问卷与算法 → 运行配置”：

1. 选择当前已发布版本，点击“复制为新草稿”。
2. 修改维护公告、认证入口、匹配子功能、每页人数或截止时间。
3. 保存草稿并确认“发布生效”；异常时选择历史版本并“回滚到此版”。

发布后新请求立即使用该配置，不需要重新上传或审核。云函数仍按权限、当届资格和字段 schema 校验全部操作。运行配置不能新增页面、个人信息类型、微信接口或权限，也不能下发代码；这些变化必须升级小程序并重新提交审核。

## 六、寝室类型名额

当前锁定流程不分配具体房号，只区分湖畔四人寝和荔园2栋五人寝。默认参考原安排表设置为：

```text
湖畔：最多 52 个四人小组
荔园2栋：最多 9 个五人小组
```

具有 `admin:allocation:write` 权限的管理员可在小程序“我的 → 管理与统计 → 分组与宿舍 → 宿舍资源”修改两类寝室的小组数上限。修改直接写入 CloudBase，随后所有余量查询、组队预检和最终锁定立即使用新值，不需要重新上传小程序。系统拒绝把上限调低到当前已锁定小组数以下；再次执行一键部署只会为缺失配置补默认值，不会覆盖管理员已经设置的上限。

原安排表导入仅作为历史容量分析工具，不再是组队和锁定的前置条件。需要更新分析快照时仍可执行：

对 `新生宿舍安排表26.7.17.xlsx` 的只读预检结果应为：

```text
232 人，61 间房，总容量 253，空余 21，超容量 0，最少迁移 0
湖畔：52 间四人房，容量 208
荔园2栋：9 间五人房，容量 45
```

执行：

```powershell
corepack pnpm wechat:dorms:import -- --file "新生宿舍安排表26.7.17.xlsx" --env-file .env.production --extra-hupan-rooms 2 --extra-liyuan-rooms 1 --dry-run
corepack pnpm wechat:dorms:import -- --file "新生宿舍安排表26.7.17.xlsx" --env-file .env.production --extra-hupan-rooms 2 --extra-liyuan-rooms 1
```

线上只上传楼栋房号、聚合人数、容量、文件 SHA-256 与待审核迁移槽位，不上传表内姓名。正式宿舍安排仍以学校通知为准。

导入会同步 `groupLimit` 的参考值，但管理员之后仍可在小程序单独调整。旧草案中的具体房号字段仅为历史兼容数据，`0.10.0` 不读取、不展示，也不用于锁定。

需要清理旧分组并创建 50 条未绑定微信的测试资格时：

```powershell
corepack pnpm wechat:roommate-groups:reset -- --env-file .env.production --dry-run
corepack pnpm wechat:roommate-groups:reset -- --env-file .env.production --confirm-env your-cloud-environment
corepack pnpm wechat:dorm-test-students:seed -- --env-file .env.production --dry-run
corepack pnpm wechat:dorm-test-students:seed -- --env-file .env.production
```

清理命令只删除小组、成员占位、名额占位和旧分组草案，并清空档案的锁定引用；不会删除学生、认证资格或档案。资格包括“男生测试1–20”“女生测试1–20”和“管理员测试1–10”，姓名与模拟身份证号写入 Git 忽略的 `private` CSV，且全部保持 `boundUserId=null`。管理员开放锁定后，开关、上限和余量立即由数据库与云函数生效，无需重新上传小程序。

## 七、部署顺序

首次生产部署：

```powershell
corepack pnpm production:check
corepack pnpm wechat:freshmen:import -- --file private/freshman-eligibility.csv --env-file .env.production --dry-run
corepack pnpm wechat:dorms:import -- --file "新生宿舍安排表26.7.17.xlsx" --env-file .env.production --extra-hupan-rooms 2 --extra-liyuan-rooms 1 --dry-run
corepack pnpm wechat:cloud:setup:production
corepack pnpm wechat:roommate-groups:reset -- --env-file .env.production --confirm-env your-cloud-environment
corepack pnpm admin:codes:generate -- --count 4 --env-file .env.production
corepack pnpm wechat:dorms:import -- --file "新生宿舍安排表26.7.17.xlsx" --env-file .env.production --extra-hupan-rooms 2 --extra-liyuan-rooms 1
```

只部署小程序，无需静态 Web 托管：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-wechat-cloudbase.ps1 -Mode production -EnvFile .env.production -SkipAdminHosting
```

脚本会构建云函数和小程序，创建集合与索引，将集合设为仅云函数读写，部署 `zhirenHubApi`，写入问卷、算法、运行配置、宿舍区、角色、版本和功能开关，并执行 smoke。云函数 `config.json` 仅申请 `security.msgSecCheck` 云调用权限；首次部署后在开发者工具或云开发控制台确认已授权。

CloudBase CLI 子请求默认 45 秒超时并自动重试，避免腾讯云接口无响应时永久挂起。网络较慢时可在当前终端设置 `$env:CLOUDBASE_CLI_TIMEOUT_MS="180000"` 后重跑；集合与配置写入均为幂等操作。

若该环境曾运行 Prototype，生产部署不会自动删除 Demo 数据。先在控制台核对 `isDemo=true` 和 `cloud-user-*`，确认后清理。

## 八、开发者工具与真机验收

1. 选择稳定基础库，不使用 Canary；清除全部缓存后重新编译。
2. 确认云开发环境和函数均为 `your-cloud-environment`。
3. 用名单内审核账号走通：协议同意、微信登录、激活码或校园邮箱认证、档案、发布、推荐分页、姓名/完整手机号搜索和邀请；确认手机号入口保持关闭。
4. 用另一条测试名单走通校园邮箱验证码；再由学生管理员生成一条新生激活码并完成一次认证，确认重复使用失败；最后分别提交名单内和名单外人工复核申请，在“管理与统计 → 新生复核”批准，并确认已有其他微信绑定时仍会拒绝覆盖。
5. 用第二个已认证微信检查联系人可见性、邀请接收、收藏、屏蔽及 4/5 人锁组。
6. 检查湖畔只显示四人寝、荔园2栋只显示五人寝；管理员调整组数上限后用户端余量立即更新，用户不能修改书院。
7. 提交含明显违规测试词的档案，确认服务端拒绝且数据库没有写入。
8. 普通用户不显示管理入口；资格码管理员显示与角色相符的菜单，不能进入管理员权限页。
9. 在 375、390、430px 和真机检查双端滑块、输入法、安全区、长姓名及无重叠。
10. 关于页显示 `0.10.0`，采用“短标题 + 主要修改分条”；管理员发布一条测试公告并回滚，确认无需重新编译即可生效。
11. 保留一份 `0.5.3` 体验版执行微信登录，确认云函数不会因客户端版本较旧或缺少新版协议载荷而拒绝登录。

## 九、上传与常见故障

```powershell
corepack pnpm release:check
```

开发者工具“上传”填写：

- 版本号：`0.10.0`
- 备注：`寝室类型名额管理`

| 提示                          | 处理                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `Download Base Lib ... TLS`   | 切换稳定网络，选择已下载的稳定基础库                                                    |
| `Cloud API isn't enabled`     | 检查环境 ID，重新部署云函数并清缓存                                                     |
| `FUNCTION_NOT_FOUND`          | 将 `zhirenHubApi` 部署到当前环境                                                        |
| `41001 / ITicketService`      | 退出开发者工具账号并重新扫码登录                                                        |
| `Simulator does not response` | 关闭热重载，清缓存并重启工具                                                            |
| CloudBase CLI 长时间无输出    | 设置 `$env:CLOUDBASE_CLI_TIMEOUT_MS="180000"` 后重跑；脚本会从已有数据安全续写        |
| `身份证名单认证服务尚未配置`  | 配置 `FRESHMAN_ID_CARD_HASH_PEPPER`，以相同密钥重新导入新生名单并重新部署云函数环境变量 |
| `校园邮箱认证服务尚未配置`    | 核对 SES 发信地址、模板、CAM 最小权限及邮箱/验证码 HMAC 密钥                            |
| `内容安全服务尚未配置`        | 重新部署函数及 `config.json`，确认云调用权限                                            |

上传后按 [微信公众平台与小程序助手操作](WECHAT_CONSOLE_OPERATIONS.md) 设置体验版并提交审核。
