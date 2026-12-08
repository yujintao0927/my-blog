# 后端跨模块 HTTP 验收映射

本文件对应 backend/test-audit-summary.md 的 21 项矩阵与 8 组实验。验收代码仅在 `server/src/test/java/com/myblog/acceptance/`，本工作不修改生产代码或既有 core 测试。下面的用例定位不是运行通过声明；运行结果和 77 项实际请求清单在文件末尾分别记录。

## 环境与执行

使用真实 MySQL、随机 loopback Tomcat、Java HttpClient、独立 CookieManager。账号通过实际 DatabaseAuthService.bootstrap 创建合成夹具，所有请求通过真实 POST /admin/session 取得 Cookie 与 CSRF；没有 MockitoBean、MockMvc、H2、替代权限服务或假媒体策略。`AcceptanceSupport` 强制数据库名称为 `my_blog_test_acceptance_*`，每项场景清空的仅是调用方专门提供的本次测试库。媒体/备份目录由 Files.createTempDirectory 单独创建，和任何业务数据目录无交集；不删除用户数据库或目录。

本次数据库为 my_blog_test_acceptance_a6d3；合成密码、内容、PNG 与 PDF 均明确为验收夹具，不是用户资料。实际恢复只覆盖此库与此临时目录。原始输出不打印密码、Cookie、恢复令牌、数据库密码或完整私有响应；覆盖清单只记方法、路径模板、状态计数与场景。

```powershell
. "$env:TEMP/my-blog-api-coordination/mysql-env.ps1" -Database my_blog_test_acceptance_a6d3
$acceptanceEnvironmentRoot = Join-Path $env:TEMP ('my-blog-acceptance-env-' + [guid]::NewGuid().ToString('N'))
$env:BLOG_DATA_DIR = Join-Path $acceptanceEnvironmentRoot 'runtime'
$env:BLOG_BACKUP_DIR = Join-Path $acceptanceEnvironmentRoot 'backups'
& $env:BLOG_MAVEN -f backend/server/pom.xml verify '-Dit.test=CrossDomainAcceptanceIT'
```

根工作区统一全套运行默认使用本验收专用库前缀：`./backend/scripts/local-mysql.ps1` 自动生成 `my_blog_test_acceptance_<随机标识>`；也可显式传同前缀 TestDatabase。普通 `my_blog_test_<id>` 会被本验收拒绝。最终根集成将验收目录置于脚本拥有的 BLOG_DATA_DIR 下，随本次 runtime 根清理；最初独立工作区运行的额外系统临时根仅作为历史证据记录，不混作根脚本清理结果。

`target/acceptance-coverage.tsv` 由执行期间实际完成的 HTTP 请求生成，`target/acceptance-fixture.txt` 记录拥有的测试库和随机运行/备份根，不含连接密码。路径被请求、收到预期失败和完整业务场景成功是三种不同证据；仅收到 401/404/409 不代表成功路径通过。失败场景标 FAILED，未请求端点标 NOT_REQUESTED。目录、数据库及输出保留供协调者复核，清理由其显式处理。

## 21 项矩阵

下列简称均在 `CrossDomainAcceptanceIT`：L = threeTypesKeepDraftPrivateAndFollowLifecycle（article/note/project 各一次），P = protocolConcurrencyCsrfIdempotencyAndActualAccountRevocation，M = realMultipartAndPerContentCookiesProtectEveryMediaVariant，O = organizationAndPublicProfileRespectVisibilityAndResumeSwitch，R = exportZipAndActualIsolatedRestorePreserveCurrentAdministratorAndRevokeCredentials。

| 编号 | 当前实际测试入口 | 边界与未覆盖部分 |
| --- | --- | --- |
| 01 三类状态 | L | 三类型从 HTTP 新建、发布、修改、密码、撤下、回收、恢复与彻删；非法状态全集仍依 content 单元 |
| 02 工作稿隔离 | L | LIVE_A/DRAFT_B 扫列表、元信息、正文、导航、RSS、sitemap、HTML；发布失败回滚另见 content/ContentLifecycleIT.postPublicationMediaFailureRollsBackSnapshotRevisionHistoryAndAudit |
| 03 自动保存冲突 | P、L | HTTP 同 revision 并发一成功一409、428/400、保存不建历史；3秒编辑器/断网/本地暂存未作浏览器验收 |
| 04 单篇权限 | L、M | 独立 Cookie jars、跨篇拒绝、改密撤销；确定性7天边界定位 content/ContentLifecycleIT.unlockExpiresExactlySevenDaysAndRateLimitPersistsFailures，不以短运行冒充7天 |
| 05 管理员 | P、R；core/AccountFlowIT、core/ProcessPersistenceIT | 真登录、退出、双会话改密撤销；固定7天和CLI在已存在的实际测试，不重新写实现镜像测试 |
| 06 CSRF | P、L/M解锁 | 同源/跨 Origin、缺CSRF零写；Java CookieManager不执行浏览器SameSite策略，第二网页origin/真实HTTPS浏览器实验未执行 |
| 07 媒体越权 | M | 原图/display/thumbnail，A/B/共享引用、伪context、HEAD/Range、改密撤销；条件请求和反代静态源未完全覆盖 |
| 08 公开媒体复用 | O | 简历公开确认409无写、确认后下载、关闭后阻断原地址；封面/专题/头像全部公开原因组合待媒体线测试补充 |
| 09 上传 | M、O、R | 真 multipart PNG/PDF、原字节核对；大小、伪MIME、坏图、断流及失败注入定位 media/MediaOrganizationTest，HTTP断流未执行 |
| 10 幂等 | P、R；core/IdempotencyIT、core/ProcessPersistenceIT | 真实内容新建并发201同ID，异载荷409；后台导出202；核心跨JVM重放独立测试定位，不冒充本跨模块重启 |
| 11 定时 | P；content/ContentBackgroundIT、content/ContentLifecycleIT | HTTP创建/列表/取消和非failed重试拒绝；实际调度、双执行器、失败重试、时间边界在既有内容测试；本用例不伪造失败状态以凑202 |
| 12 历史 | L；content/ContentLifecycleIT.historyRetainsThirtyAndRestoreOnlyChangesWorkingCopy | HTTP手存、读取、恢复仅工作稿；31版/100自动保存完整组合和容量边界未由本HTTP用例执行 |
| 13 回收 | L；content/ContentLifecycleIT.trashExpiresAtThirtyDaysWithoutDeletingSharedFiles | HTTP下线、恢复draft、彻删；30天确定时钟与清理竞态另定位既有内容测试 |
| 14 组织 | O、L | 分类标签CRUD、精选置顶、专题成员/隐藏、导航；所有筛选交叉积与混合三类型同专题未完全覆盖 |
| 15 资料地址 | O、L | 逐项隐藏资料canary、简历开关、首页草稿过滤、slug解析与真实308；Markdown浏览器渲染安全不由HTTP源代码扫描代替 |
| 16 阅读审计 | M、R | 解锁后计数/刷新去重/管理员不推进编辑版、日志无密码/正文canary；30分钟时间边界定位 content/ContentLifecycleIT.readsAreDeduplicatedForThirtyMinutesAndProtectedBodyRequiresUnlock |
| 17 备份轮换 | R；operations/OperationsPolicyIT.retainsSevenDailyDatesAndFourWeeklyRepresentativesWithAccurateClasses | 调用真实内部backupNow（无新增测试HTTP端点），HTTP列表核对真实完成；后者为已有独立确定性测试定位，本次七场景不因一份备份而宣称日/周轮换通过 |
| 18 恢复 | R；core/DocumentStoreIT.restoreBarrierBlocksWritersUntilExclusiveTransactionCompletes；operations/OperationsRestoreIT.failedPreRestoreBackupLeavesCurrentBusinessDataAndFilesUnchanged、operations/RestoreRecoveryIT | 隔离真实库/文件恢复，当前管理员保留、旧会话/单篇凭证撤销、旧revision不复活、令牌一次性、过时数据版拒绝；后两者为已有故障/崩溃状态重建定位，七场景未在每个边界杀进程或另机演练 |
| 19 导出 | R；operations/ExportServiceIT、operations/OperationsPolicyIT.expiredExportsAreNotDownloadableAndTheirFileIsRemoved | 真实202→实际终态→受鉴权ZIP，Markdown+媒体字节、workingCopy元信息、安全路径与无秘密；缺文件/过期分支定位既有运维测试，七场景未执行全部失败分支 |
| 20 传播缓存 | L、O、M | 管理员/解锁与匿名独立jars，秘密canary扫公开JSON/XML/HTML、关闭简历和改密后复测；没有浏览器缓存/CDN/水合/OG部署测试 |
| 21 协议非目标 | P、L | envelope、safe error requestId、分页边界、If-Match、404；77路由清单单列，未做导入/付费等排除功能实现 |

## 8 组实验

| 实验 | 本次入口与执行边界 |
| --- | --- |
| 1 LIVE_A/DRAFT_B | L：三类均走实际HTTP，扫描并在显式更新发布后核对正文切换 |
| 2 两类7天凭证 | L/M/P有真实jars与改密失效；7天前/到点/后分别定位 core/AccountFlowIT.sessionIsHttpOnlyFixedSevenDaysAndNeverEchoedInJson 与 content/ContentLifecycleIT.unlockExpiresExactlySevenDaysAndRateLimitPersistsFailures；本任务不推进主机时钟 |
| 3 A/B/共享图 | M：真实图片上传、三变体、跨篇、伪造context、HEAD/Range；静态源/全部条件缓存组合未覆盖 |
| 4 并发/断响应 | P：revision并发、同key并发与CSRF零写；发布/密码/计划全竞争矩阵和真实断响应未覆盖，核心重启重放见 core/ProcessPersistenceIT |
| 5 到点调度 | 本HTTP只建/撤计划与错误重试；实际后台和双执行器定位 content/ContentBackgroundIT.schedulerActuallyPublishesWithoutAnyBrowserOrManualRunDueCall、ContentLifecycleIT.doubleScheduleExecutorsCreateOneLiveVersion；不算本用例执行 |
| 6 容量/回收时间 | L覆盖HTTP历史与回收流程；30版/30天定位既有内容测试，100次autosave穿插/恢复清理竞争未全覆盖 |
| 7 真实恢复 | R为本次专用库/根真实恢复，核对正文、PDF字节、密码范围、旧凭证/旧revision；恢复中故障/重启多阶段未覆盖 |
| 8 暖访问后扫描 | L/M/O/R分别扫描传播、改密、关简历和ZIP秘密字段；HTTP与Cookie检查不代替浏览器/CDN缓存验收 |

## 集成基线、原始输出与结果

已集成 content 原始提交 fa9741506d0cc09c0237ae98499a1f9a7b6c0ba4（本工作区 c077a87）及 reads 修复6a0edb984b6a310e339010e29d1191d4ed913b2a（本地a75dacc）；媒体原始链7bc8272、074e9f4、39842b024b6fdf974d68adbcb47b0022ab6e00cc（本地3c64406、47dc2d2、629a683）；operations原始提交5448f1c59e6bf9048f9046ef205ad3d2e820a5c2（本地0bc0131），原 core 基线3272917。业务提交仅为运行依赖，不是本验收任务产出；最终只交付本acceptance包与本映射。

验收测试已 test-compile 成功，原始输出 `$env:TEMP/my-blog-api-coordination/acceptance-compile.log`。仅有内容依赖的初始红为 `acceptance-incomplete-red.log`（7失败：缺实际媒体策略503/路由404），不作业务缺陷结论。内容+媒体阶段输出 `acceptance-content-media.log`：38项既有测试通过，7项跨模块验收中6项通过、1项因缺operationsService而报错，0断言失败，Maven退出1；实际请求70/77方法路径。该六项通过来自实际内容+媒体+账号/权限服务，不是媒体策略替身。

完整依赖最终运行：`acceptance-full-1.log`，2026-12-08 00:48:43 +08:00，Maven退出0、BUILD SUCCESS。Surefire阶段46项既有检查通过（其中含28项真实SQL媒体服务检查，不能称为46项纯单元）；Failsafe阶段本任务7项跨模块真实HTTP验收通过，0失败、0错误、0跳过。JUnit通过不等于矩阵所有组合已完成，未覆盖边界仍按上表保留。

请求记录为77/77方法路径，76项见到2xx成功响应；`POST /admin/contents/{id}/schedule/retry`只有409拒绝，未请求到202成功受理。恢复期间 `GET /admin/operations/{operationId}` 曾观察到503及旧会话401，重新真实登录后观察到实际succeeded；轮询次数随执行时序变化，精确计数以相应运行生成的TSV为准，根工作区已保存版本见 verification/2026-12-08-acceptance-coverage.tsv。这是预期写闸门过渡，不以202当完成。R确实在备份后改变正文、媒体原文件字节、内容密码和管理员密码，恢复后核对原文件/旧内容密码返回且新管理员密码保留，旧凭证/旧revision不复活。未发现本七场景的生产缺陷。

拥有记录：本轮数据根为 `$env:TEMP/my-blog-acceptance-fixture-2289498118521819000/runtime`，备份根为同随机父目录的 `backups`；附属既有测试的环境根为 `$env:TEMP/my-blog-acceptance-env-a6d3/runtime` 与其同父 `backups`。媒体既有服务测试使用 `$env:TEMP/my-blog-media-tests/my_blog_test_acceptance_a6d3`。`target/acceptance-fixture.txt` 仅含拥有库/目录；raw日志与生成TSV不提交，只在本表提交不含秘密的状态摘要。

协调者提供的91ffc871d7670422ee2e65581718c61f9a098e83为后续测试隔离/运行脚本增量，本验收最终七场景运行未基于该增量；依协调者要求不重复跑全suite，由其集成后统一验证。根工作区还将把28项媒体SQL检查从MediaOrganizationTest改名MediaOrganizationIT，历史原始统计不改写。浏览器HTTPS/SameSite、代理静态源/CDN/真实缓存、31版穿插100次自动保存、所有调度/恢复故障和服务器恢复演练尚未由本任务全面执行，不能宣称整体上线验收完成。

## 77 项方法与路径实际请求

以下表由 API 契约列出；执行后依据覆盖TSV填写实际状态，任何仅有失败请求的端点单独注明。

| 方法 | 路径 | 实际请求状态 | 结果界限 |
| --- | --- | --- | --- |
| GET | `/contents` | {200=12, 400=1} | 观察到成功请求；所属场景PASSED |
| GET | `/contents/{id}` | {200=6, 404=9} | 观察到成功请求；所属场景PASSED |
| GET | `/contents/{id}/body` | {200=14, 403=8} | 观察到成功请求；所属场景PASSED |
| GET | `/contents/{id}/navigation` | {200=4} | 观察到成功请求；所属场景PASSED |
| GET | `/archives` | {200=3} | 观察到成功请求；所属场景PASSED |
| GET | `/categories` | {200=1} | 观察到成功请求；所属场景PASSED |
| GET | `/tags` | {200=1} | 观察到成功请求；所属场景PASSED |
| GET | `/series` | {200=1} | 观察到成功请求；所属场景PASSED |
| GET | `/series/{seriesId}` | {200=1, 404=1} | 观察到成功请求；所属场景PASSED |
| GET | `/profile` | {200=1} | 观察到成功请求；所属场景PASSED |
| GET | `/resume/download` | {200=1, 404=2} | 观察到成功请求；所属场景PASSED |
| GET | `/site` | {200=3} | 观察到成功请求；所属场景PASSED |
| GET | `/links/resolve` | {200=3} | 观察到成功请求；所属场景PASSED |
| GET | `/c/{slug}` | {200=6, 308=3} | 观察到成功请求；所属场景PASSED |
| GET | `/rss.xml` | {200=6} | 观察到成功请求；所属场景PASSED |
| GET | `/sitemap.xml` | {200=6} | 观察到成功请求；所属场景PASSED |
| POST | `/contents/{id}/reads` | {200=3, 403=1} | 观察到成功请求；所属场景PASSED |
| POST | `/contents/{id}/unlock` | {200=7, 403=1} | 观察到成功请求；所属场景PASSED |
| GET | `/media/{mediaId}/file` | {200=6, 206=3, 403=11} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/session` | {200=12, 401=1, 403=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/session` | {200=1, 401=3} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/session` | {204=1} | 观察到成功请求；所属场景PASSED |
| PUT | `/admin/password` | {200=2} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/contents` | {200=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/contents` | {201=13, 409=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/contents/{id}` | {200=20, 404=3} | 观察到成功请求；所属场景PASSED |
| PATCH | `/admin/contents/{id}` | {200=7, 400=1, 403=2, 409=2, 428=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/contents/{id}/preview` | {200=3, 401=3} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/contents/{id}/publish` | {200=15} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/contents/{id}/withdraw` | {200=3} | 观察到成功请求；所属场景PASSED |
| PUT | `/admin/contents/{id}/access` | {200=11} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/contents/{id}` | {200=6} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/schedules` | {200=1} | 观察到成功请求；所属场景PASSED |
| PUT | `/admin/contents/{id}/schedule` | {200=1} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/contents/{id}/schedule` | {200=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/contents/{id}/schedule/retry` | {409=1} | 仅409拒绝边界通过；202成功受理未覆盖 |
| GET | `/admin/contents/{id}/versions` | {200=6} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/contents/{id}/versions` | {200=3} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/contents/{id}/versions/{versionId}` | {200=3} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/contents/{id}/versions/{versionId}/restore` | {200=3} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/trash` | {200=3} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/trash/{id}/restore` | {200=3} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/trash/{id}` | {204=3} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/categories` | {200=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/categories` | {201=1} | 观察到成功请求；所属场景PASSED |
| PATCH | `/admin/categories/{categoryId}` | {200=1} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/categories/{categoryId}` | {204=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/tags` | {200=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/tags` | {201=1} | 观察到成功请求；所属场景PASSED |
| PATCH | `/admin/tags/{tagId}` | {200=1} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/tags/{tagId}` | {204=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/curation` | {200=1} | 观察到成功请求；所属场景PASSED |
| PUT | `/admin/curation` | {200=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/series` | {200=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/series` | {201=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/series/{seriesId}` | {200=1} | 观察到成功请求；所属场景PASSED |
| PATCH | `/admin/series/{seriesId}` | {200=1} | 观察到成功请求；所属场景PASSED |
| PUT | `/admin/series/{seriesId}/members` | {200=1} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/series/{seriesId}` | {204=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/media` | {200=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/media` | {201=6} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/media/{mediaId}` | {200=2} | 观察到成功请求；所属场景PASSED |
| PATCH | `/admin/media/{mediaId}` | {200=1} | 观察到成功请求；所属场景PASSED |
| DELETE | `/admin/media/{mediaId}` | {204=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/profile` | {200=2} | 观察到成功请求；所属场景PASSED |
| PATCH | `/admin/profile` | {200=3, 409=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/site` | {200=3} | 观察到成功请求；所属场景PASSED |
| PATCH | `/admin/site` | {200=3} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/contents/{id}/links` | {200=3} | 观察到成功请求；所属场景PASSED |
| PUT | `/admin/contents/{id}/links` | {200=3} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/audit-logs` | {200=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/backups` | {200=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/backups/{backupId}/restore-check` | {200=2, 403=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/backups/{backupId}/restore` | {202=1, 409=1, 422=1} | 观察到成功请求；所属场景PASSED |
| POST | `/admin/exports` | {202=1} | 观察到成功请求；所属场景PASSED |
| GET | `/admin/operations/{operationId}` | 以相应运行TSV为准（轮询次数随时序变化） | 实际终态成功；503闸门/401旧会话后重新登录 |
| GET | `/admin/exports/{operationId}/download` | {200=1, 401=1} | 观察到成功请求；所属场景PASSED |
