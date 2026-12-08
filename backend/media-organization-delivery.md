# 媒体、组织与资料实现记录

## 2026-12-08 独立 review 修复（基线 861f5d4）

- B3：仅在引用校验 `requireReady` 内将不存在或格式无效的媒体 ID 转为 422 `VALIDATION_FAILED`，保留事务内锁、ready 状态及实际文件完整性校验。真实 URL 目标缺失仍为 404。HTTP 回归覆盖 content PATCH/publish、series 创建/更新、profile avatar/resume、site icon/share image；逐次比较业务文档、revision、历史、审计及文件 SHA-256，失败零写。
- B5：`MediaService.publicMedia` 统一只返回 `{id,url,mime}`，管理 GET 保留 name/description/size/variants。真实上传带 name/description canary，匿名 series 列表/详情、profile、site 检查白名单和无 canary；实际 content 匿名/解锁回归单独交父区，依赖内容线同步修复 `ContentService.publicMedia`。
- N3：经协调者追加单文件授权修改 `core/ApiErrors.java`，缺少 file part 和截断 multipart 均返回安全 400 `INVALID_REQUEST`，不回显输入，不写业务文档或文件；原有超限 413 的专用 handler 保留。
- B4：新增真实上传→发布→移除引用并再次发布→确认历史强删→GET 历史→恢复→发布失败的完整交互测试，核验 tombstone、文件删除、GET/restore 的 missingMediaIds 及失败零写。本区不改 ContentQueries，绿灯依赖内容线 B4。
- N12 未扩展；N15 未扩展。已核对 upload 的 `Files.move` 先于 ready 更新及审计，若随后数据库异常导致事务回滚，已移动的文件仍可能孤立；未引入补偿删除或 afterCommit 清理，也未做该故障点注入，不能宣称该风险已解决。

新增 `MediaReviewHttpIT` 8 项本区回归与 `MediaContentReviewHttpIT` 2 项跨包回归，均使用真实 TCP HTTP、数据库、磁盘、登录 Cookie 和 CSRF，无权限/内容 stub。原始日志和 XML 保留在 `C:/Users/28795/AppData/Local/Temp/my-blog-api-coordination/media-review-*`：

- `media-review-environment-failure.log`：最初 JVM native allocation 失败，停在 javac；不是业务红灯。隔离库已由脚本清理，崩溃诊断另存同前缀文件。
- `media-review-red.log`：4 项 CoreContractTest 通过；10 项新 IT 全部按预期断言失败（8 项 B3/B5/N3，2 项内容 B4/B5），0 errors、0 skipped。隔离运行 `f33fe07426b84782aeb1dc01aaa30749` 已 cleaned。
- `media-review-green.log`：4 项 CoreContractTest、6 项现有 MediaHttpIT、28 项现有 MediaOrganizationIT、8 项 MediaReviewHttpIT 全绿，合计 46 项，0 failures/errors/skipped，BUILD SUCCESS。隔离运行 `390a7b8fb6a644e1807821c09270b5c9` 已 cleaned。
- `MediaContentReviewHttpIT` 两项在基线上的原始红灯已保存，未放宽断言；本区定向绿灯不包含这两项，不代表整合后全量验收通过。协调者因整机内存约束要求本区跑完定向立即交还 Maven 时段，由父区整合内容线后统一执行完整 `clean verify`，本区未重复全量执行。

两次有效运行均通过 `backend/scripts/local-mysql.ps1` 自动生成隔离库与受控文件目录，未将开发库用于测试或清理。工具：指定 Maven 3.9.11、`JAVA_HOME=C:/Users/28795/.jdks/openjdk-22.0.1`；仅对子进程设置 `JAVA_TOOL_OPTIONS=-Xms16m -Xmx192m -XX:+UseSerialGC -Xss256k -XX:ReservedCodeCacheSize=32m`、`MAVEN_OPTS=-Xms16m -Xmx160m`，未改持久环境配置。

```powershell
./backend/scripts/local-mysql.ps1 -MavenPath 'C:/Users/28795/.m2/wrapper/dists/apache-maven-3.9.11-bin/6mqf5t809d9geo83kj4ttckcbc/apache-maven-3.9.11/bin/mvn.cmd' -MavenArguments 'verify','-Dtest=CoreContractTest','-Dit.test=MediaReviewHttpIT,MediaContentReviewHttpIT'
./backend/scripts/local-mysql.ps1 -MavenPath 'C:/Users/28795/.m2/wrapper/dists/apache-maven-3.9.11-bin/6mqf5t809d9geo83kj4ttckcbc/apache-maven-3.9.11/bin/mvn.cmd' -MavenArguments 'verify','-Dtest=CoreContractTest','-Dit.test=MediaReviewHttpIT,MediaHttpIT,MediaOrganizationIT'
```

以下为基线开发阶段的历史记录，不能替代本轮证据。

本轮只在本地实现 `media`、`organization`、`profile` 三个包；不修改 frontend/ui、不推送、不创建 PR、不合并或部署。公共基础由 core 工作线提供，内容实际投影/凭证校验委托 `core.ContentReader`。本记录不代表用户逐项批准 API §10 产品建议。

## 实现边界

- 媒体 6 个端点：管理列表/上传/详情/说明更新/删除，以及 GET/HEAD 受控 file。Range、original/display/thumbnail 共用存在性与权限校验。公开响应不包含路径、引用原因、revision。
- 组织 16 个管理端点：分类和标签各 4 个、curation 2 个、series 6 个。另提供公开 categories/tags、series 列表/详情；archives 由 content 拥有。
- 资料/站点/简历 7 个端点：公开与管理 profile/site、两个 PATCH、简历 GET/HEAD 下载。profile 按整体 visibility 和逐项 visible 双重过滤；首页只返回已发布 PublicCard。
- `MediaVisibilityService` 唯一计算当前公开原因和实际线上引用授权。roles 为 content_cover/content_body/series_cover/profile_avatar/site_icon/site_share/resume；仅内容原因含真实 contentId。内容仅扫描 liveVersion 的 coverMediaId、bodyMarkdown、project；不因标题/摘要字符串、草稿、workingCopy 或历史授权。
- `MediaService` 实现 core.ContentMediaPolicy。validateReferences/preflightContent/preflight 不写持久化数据；recordPublicExposure 必须参与调用者现有事务，且校验实际当前公开原因与 ready 状态，失败回滚。
- 文件目录为 `BLOG_DATA_DIR/uploads/{m_ID}/{original|display|thumbnail}`。variants 元数据仅包含 name/mime/size/url/width?/height?，无物理路径。完整文件先写同磁盘 `.upload-staging`，再 ATOMIC_MOVE 入 uploads。处理失败保留 failed/lastError；删除保留 tombstone 与历史引用，清理失败保留 delete_failed/lastError。

## API §10 的本轮工程选择

- 新上传默认 private，资料字段 visibility、经历整体开关和简历下载默认关闭；专题默认隐藏。公开使用媒体须带本次真实原因及 confirmPublicMediaIds；已稳定生效的相同来源不反复要求确认，密码内容复用当前公开文件仍要求确认。新建展示专题、隐藏改展示或更换封面，以该专题自身前后曝光差计算，不能借其他专题相同 role 绕过确认。everPublic 永久保留传播事实，移除当前公开原因后不再授权新请求。
- PNG/JPEG/GIF 通过 ImageIO 实际解码和尺寸校验；WebP 仅同时存在读写支持时出现在策略中。PDF 验证文件头签名，以 attachment 方式提供，未加入完整 PDF 解析/消毒依赖。禁止 SVG、脚本和视频。图片最多 10 MiB，PDF 最多 20 MiB；最多 4000 万像素，display/thumbnail 最大边长 1920/320，不放大，保留原图。GIF 派生图为首帧，策略明确说明。
- 文件响应统一 private, no-store、nosniff；单区间 Range，非法/多区间返回 416。文件不存在或已不可用为 404，存在但未授权为 403；公共投影需要内容 reader 而 provider 缺失时返回 503，不伪造卡片或解锁。
- 任何非历史引用都会阻止删除，包括草稿、回收站内容、隐藏专题及未公开资料/站点引用；管理员须先移除这些引用，不能确认强删。仅历史引用可用匹配 mediaId 的二次确认删除，历史记录保留并能报告缺文件。
- 分类/标签只公开已发布版本使用项，后台计数涵盖工作稿与线上。名称去首尾空白、大小写不敏感去重；默认 slug 使用生成的稳定 ID，显式 slug 仅小写字母数字与连字符。
- categories/tags/series 集合各有独立 collection 文档；资源写入校验资源 revision，同事务锁集合并推进集合版。curation 是唯一精选排序来源。featured 首页分区的 contentIds 必须为空，公开 items 从 curation.featuredIds 生成；其他分区使用契约中的 id/enabled/contentIds。
- 导航使用 label/url；允许 HTTP(S) 或安全本站绝对路径。社交链接仅 HTTP(S)，拒绝脚本协议、控制字符、反斜线及带 userinfo 的 URL。经历日期允许真实有效的 YYYY-MM 或 YYYY-MM-DD，结束日期不得早于开始日期；经历类型仅 education/internship/work。
- 文件和数据库不是同一种事务资源：原子落盘和数据库提交之间的磁盘/数据库灾难性故障仍可能产生孤立文件或缺文件；不会公开未 ready 文件，读取缺文件返回明确错误。本轮不宣称跨资源两阶段提交或崩溃恢复已实现。

## 验证记录

前期隔离 MySQL 数据库 `my_blog_test_media_7401`，最终整体验证使用 `my_blog_test_media_a87d`，均来自受控 mysql-env.ps1；媒体测试文件使用与隔离库同名的独立临时根，使 Surefire/Failsafe 进程复用同一测试数据库时也使用同一组文件，不读写产品上传目录，不操作既有业务库或容器。

- 已观察到断言红灯并修复：公开当前引用被确认强删、密码内容复用公开文件漏确认、事务外 everPublic 写入、content-version 历史引用遗漏、null 确认 NPE、标题/摘要误判真实引用、缺 revision 返回 409、ready 元数据对应文件缺失仍通过预检、成员 ID 无效返回 404、创建请求重放返回重复资源 409、新专题及隐藏转展示复用其他专题封面漏确认。
- 已验证原图逐字节保留、1920/320 缩放、线上/工作稿隔离、resume 关闭撤权、逐项资料过滤、集合版与资源版区别、审计失败时资料及 everPublic 原子回滚、审计失败前不删字节、上传/删除文件失败状态保留、并发发布/删除不会留下公开的已删媒体引用、分类与标签并发同名（含 trim/大小写）仅一个成功。
- 最终 MySQL 服务测试使用真实 AuthService 和 DatabaseAuditSink；只有 ControlledAudit 对指定操作注入故障以验证事务回滚，其余审计实际落库。MediaHttpIT 使用真实 TCP HTTP、真实登录 Cookie、CSRF、MySQL 和磁盘文件，无 MockMvc、Mockito 或身份替身。创建分类/标签/专题接入 core HttpResult+executeResponse，真实 HTTP 验证 201/响应体/ID 重放、同键异请求 409、只写一次业务与审计。
- 一次交叉运行 Maven 造成共享 test-classes 正被重编译时子 JVM 找不到 IdempotencyIT 内部类；失败日志保存为临时协作目录 media-interleaved-verify.log。随后改为单次串行 clean verify，不放宽或跳过任何检查。

最终执行 `mvn -f backend/server/pom.xml clean verify`（本机由 mysql-env.ps1 设置的 BLOG_MAVEN 调用），完整原始输出在 `C:/Users/28795/AppData/Local/Temp/my-blog-api-coordination/media-final-verify.log`：

```text
CoreContractTest:       Tests run: 4, Failures: 0, Errors: 0, Skipped: 0
MediaOrganizationTest:  Tests run: 28, Failures: 0, Errors: 0, Skipped: 0
Surefire total:        Tests run: 32, Failures: 0, Errors: 0, Skipped: 0
MediaHttpIT:            Tests run: 6, Failures: 0, Errors: 0, Skipped: 0
Failsafe total:        Tests run: 35, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

其中 28 项为真实 MySQL 服务行为测试，并非纯单元；35 项集成包含 6 组本包真实登录 HTTP 与 29 项共享基础 MySQL/HTTP/子 JVM 测试。随后只补强 HTTP 中 `/profile` 管理字段隔离和 `/site` homeSections 的实际字段、草稿过滤、禁用分区与 ID 不泄露断言；对应定向 `-Dtest=CoreContractTest -Dit.test=MediaHttpIT verify` 仍全部通过，日志 `media-http-shapes-final.log`，未修改生产代码或削弱任何检查。

后续整合必须以实际 content reader 验证：公开/密码混合专题卡片、工作稿不覆盖线上首页、真实单篇解锁凭证访问媒体、改密/撤下/删除立即撤权。本工作线未引入 content 包或复制其权限实现；有真实已发布卡片/受保护引用需要读取而 reader 不存在时返回 503，空目录/被过滤的草稿可正常返回空结果。分类/标签集合唯一性要求外层幂等事务采用 READ_COMMITTED；已接 core 3272917（Hikari 与 TransactionTemplate 显式统一，集合行锁串行化）。
