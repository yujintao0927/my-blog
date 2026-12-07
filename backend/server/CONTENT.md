# 内容模块实现约定

本模块只修改 `com.myblog.content` 与对应测试，基于 core 共享 JDBC 工程；没有增加第二套仓库、认证、幂等框架或 Maven 工程。

## 数据与事务

内容 kind 为 `content`，工作稿与线上快照分离。正文及 project 结构中的媒体引用使用 `media:ID`，封面使用 `coverMediaId`。新草稿默认 public，但保存不发布；三类内容发布校验采用 API §10 建议：文章需标题及正文，短记录需正文/图片/链接，项目需名称及至少一项描述。Markdown 不在服务端渲染，拒绝明显脚本链接/可执行嵌入，浏览器仍须使用安全 Markdown 渲染器。

修改入口使用 Spring 事务，并先锁 content 行、校验同一 revision。发布的 liveVersion、历史、稳定地址占用、媒体实际公开记录与审计在同一事务；失败全部回滚。媒体服务通过 core.ContentMediaPolicy 注入，缺少真实实现时返回 503，绝不伪报保存或发布成功。公共读取实现 core.ContentReader，不依赖媒体控制器。

历史 kind 为 `content-version`，只存正文/展示元信息，最多最近 30 版；自动保存不建历史。恢复历史只生成 workingCopy，不能切换 live、密码、状态或计数，有 pending/running/needs_confirmation 计划时拒绝恢复。稳定地址 kind 为 `content-link`，保存全局唯一 slug 占用；旧地址一直保留至内容彻底删除，所有旧址直接跳到最新地址。回收 30 天，到期或确认彻底删除时清关联和历史，不删媒体文件。

公开卡片、搜索、导航、RSS 和 sitemap 均从 liveVersion 显式投影，绝不直接使用 Responses.resource(content)。项目名称作为公开标题，项目 oneLineIntro 只有 summaryPublic 时才可作人工摘要。搜索仅匹配实际公开标题、类型展示名和标签；公开列表不搜索正文、摘要或隐藏项目字段。RSS 统一只输出公开卡片及明确公开的人工摘要，sitemap 包含密码内容的元信息地址。`/c/{slug}` 输出安全的元信息 HTML（不输出正文），历史地址 308；完整交互阅读页面仍由前端负责。

## 定时与凭证

内部 scheduler 每 15 秒检查任务，不提供公开触发路由；Clock 注入，runDueTasks 可直接测试。只允许 draft/withdrawn 定时，targetRevision 绑定保存计划后的最终内容 revision；修改稿、访问配置、链接或手存版本使待执行计划 needs_confirmation。计划同时保存媒体 revision 绑定，执行时锁媒体重新检查；媒体状态变化时保守拒绝并报 MEDIA_CONFIRMATION_CHANGED，需重新确认，即使仅媒体说明变化也可能要求重设。后台按内容行锁互斥，逾期最多 5 分钟允许执行，超时标 failed / SCHEDULE_MISSED_WINDOW；重试重新校验后设为立即待执行，由内部 scheduler 执行。失败安全错误码持久化，线上快照不变，不无限自动重试。

解锁 kind 为 `content-unlock`，原始随机凭证只进 HttpOnly / SameSite=Strict Cookie，数据库只存 SHA-256 索引、contentId、passwordGeneration、固定 7 天 expiresAt。读请求不续期，跨篇、代次变更或到期均无效。恢复流程清空全部 content-unlock 即撤销所有凭证；本服务另有事务方法 revokeAllCredentials。解锁同源校验，按内容与实际对端地址累计 5 次错误后限制 15 分钟，不信任代理转发头。临时限流 kind 为 content-unlock-attempt，不备份。

阅读记录使用 HttpOnly 匿名浏览器 Cookie，kind 为 `content-read`，仅记录浏览器哈希与篇 ID 的 30 分钟去重及到期时间；未解锁不计、管理员不计、默认不向前台展示总数。累计量仍存内容 readCount，备份范围不变；revision 是编辑/生命周期版本，阅读计数不属于编辑并发边界。reads 在已有内容行锁和共享恢复写屏障的事务内，仅以 JSON_SET 原子更新 payload.readCount，保留 version；SQL 仍校验锁定的 version 及更新行数，失败回滚去重记录。所有编辑操作从锁后最新 data 合并，保留期间累计量；编辑和生命周期修改仍正常推进 revision 并拒绝旧 If-Match。临时去重记录不备份。后台逐行锁定清理到期记录，避免多执行器使用旧 revision 重复删除。

## 测试方法与限制

调用方先 dot-source 协调脚本，为本次新建 `my_blog_test_content_<随机>` 库设置环境，再执行 `mvn -f backend/server/pom.xml verify`。不得输出凭据或清理现有数据库。ContentServiceTest 验证安全投影和窄端口失败；ContentLifecycleIT 使用真实 MySQL/随机 HTTP 端口验证生命周期、锁、回滚、凭证和公开投影；ContentHttpIT 使用实际 HTTP 登录、CSRF、revision 与幂等回放。媒体文件行为由媒体线验证；内容测试只在媒体端口边界注入测试策略，不能据此宣称实际媒体处理通过。

## 本地交付验证（2026-12-08）

依赖协调者给出的 core 提交 `b486006`、`0ef90e3`、`3272917`，在本工作区依次 cherry-pick 为 `0bdc426`、`a57ef44`、`e626f3b`。未合入其他业务线。内容控制器共 33 个方法/路径组合：22 个管理生命周期/计划/历史/回收/链接接口，11 个公开读取/导航/归档/解锁/reads/链接及 XML 接口；分类/标签/专题公开列表、profile/site 与文件接口由媒体线负责。

实际命令：

```powershell
. C:/Users/28795/AppData/Local/Temp/my-blog-api-coordination/mysql-env.ps1 -Database my_blog_test_content_final_rc42
& $env:BLOG_MAVEN -f backend/server/pom.xml clean verify
```

最终退出码 0，原始日志 `C:/Users/28795/AppData/Local/Temp/my-blog-api-coordination/content-final-rc.log`，末尾原文摘录：

```text
[INFO] Tests run: 10, Failures: 0, Errors: 0, Skipped: 0
[INFO] Tests run: 53, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  01:20 min
```

其中内容模块为 6 单测、17 生命周期 IT、6 管理 HTTP IT、1 实际后台 scheduler IT；其余为一起运行的 core 验证。管理 HTTP IT 使用真实 DatabaseAuthService 登录/CSRF、实际 IdempotencyService 与实际 AuditSink，没有认证替身；生命周期测试也已切换真实 AuditSink。仅媒体窄端口使用测试策略，未借此声称实际上传/物理文件/媒体授权链路已验证。

红灯证据也保留在同一临时目录：`content-red.log` 为最初缺少 ContentService 的编译失败；`content-search-red.log` 为隐藏项目标题误命中（1 failure）；`content-verify-4.log` 为双 scheduler 同时清理旧凭证的 CAS 冲突（1 error，已改为行锁后重检）；`content-confirm-red.log` 为媒体状态改变仍执行旧计划确认（1 failure）；`content-patch-red2.log` 为嵌套 null 清空被拒绝（1 failure）。这些修复均在最终完整验证中通过。`content-http-red.log` 的 5 次登录 404 来自尚未集成完整 core 的阶段，完整 core 集成后真实 HTTP 测试全部通过；`content-full-1.log` 记录 core 当时移除 Mockito 导致的测试编译失败，已在内容测试内消除依赖，未擅改公共 pom。

已知边界：计划绑定媒体 revision 较保守，媒体说明变动也会要求重新确认；稳定地址只提供安全元信息 HTML，交互阅读界面属于现有前端。实际媒体业务整合、备份恢复全链和独立 reviewer 验收仍由协调者完成；此处没有部署或 PR 放行声明。

## 阅读计数与编辑版本回归修复（2026-12-08）

原实现将每次计数当作正文编辑推进 version，实际导致正在编辑的管理员遇到无关的 409。新增真实 HTTP 回归：发布、读取 admin revision、匿名 POST reads 后，原 If-Match PATCH 必须成功并保留 readCount；同浏览器重复去重和管理员不计保持，真正编辑后再用旧 If-Match 仍返回 409。另加 8 个匿名读者与一次编辑同时提交的 MySQL 回归，要求累计 8 次、编辑稿保留、线上正文不变且仅编辑推进一次 revision。

先运行这两个回归，`content-reads-red.log` 原始结果为 2 failures / 0 errors：HTTP PATCH 预期 200 实际 409，并发场景预期 r3 实际 r11。随后只在 content 业务包使用现有 JdbcTemplate 更新 readCount，不更改 core、表结构、备份白名单或版本校验；所有内容写入口已检查使用锁后最新 data。

修复后在新隔离库 `my_blog_test_content_reads_green72` 执行完整 `mvn -f backend/server/pom.xml clean verify`，退出码 0；原始日志均位于 `C:/Users/28795/AppData/Local/Temp/my-blog-api-coordination/`：

```text
[INFO] Tests run: 10, Failures: 0, Errors: 0, Skipped: 0
[INFO] Tests run: 55, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  01:22 min
```

绿灯完整输出为 `content-reads-green.log`，其中内容为 6 单测、18 生命周期 IT、7 真实管理 HTTP IT 和 1 后台 scheduler IT，其余为同轮完整 core suite。没有放宽有效检查，也没有改变阅读临时去重记录不备份的约定。
