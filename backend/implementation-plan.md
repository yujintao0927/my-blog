# Java 后端实施计划

用户已明确授权 Java + Spring Boot + MySQL，按 API 文档开发；数据库名称由协调者选择，本轮只考虑本地。采用 Spring Boot 3.5.16、Java 21 字节码（本机 JDK 22）、Maven、Spring JDBC、MySQL，单应用内按业务包分工，不引入外部队列或缓存。

需求见 README.md，77 项 API 见 api/README.md，局部字段形状见 api/integration-shapes.md。本计划与共享接口为工程选择，不把 API §10 所有建议冒充用户逐项批准。常规细节沿用契约建议并记录；危险恢复仅隔离环境实际验证，尚无部署承诺。

## 工作范围与验收

工程位置 backend/server，包 com.myblog。独立工作区开发公共基础与账号、内容生命周期、媒体组织资料；协调者整合并补齐备份导出和整体验收。只改 backend 及必要根忽略文件，不写 frontend 或 ui。

develop 旧 ZCode 已按用户要求关闭；独立 reviewer 仅验收 develop 及其子工作区，不巡视 frontend。当前通过受跟踪任务 ctx_5b2c7d24c7a5 复核，原 term_08fa8b46 已退出且没有放行结论；后续通信及审查记录见 development-status.md。通过其明确验收后才提后端实现 PR 交用户审批，不自行合并或部署。

## 共享接口（各工作线按此开发）

公共基础由 core 工作线提供，使用 com.fasterxml.jackson.databind 的 ObjectNode。

- `com.myblog.BlogApplication`：Spring Boot 入口，提供 Clock Bean。
- `core.Document`：record `(String id, long version, ObjectNode data)`；`revision()` 返回 `r` 加 version。data 不隐式包含 id/revision。
- `core.DocumentStore`：`Optional<Document> find(String kind,String id)`；`List<Document> list(String kind)`；`Document create(String kind,String id,ObjectNode data)`；`Document update(String kind,String id,String expectedRevision,ObjectNode data)`；`void delete(String kind,String id,String expectedRevision)`；`Document lock(String kind,String id)`。lock 在调用者事务中 SELECT FOR UPDATE，不存在报 404；update/delete 缺版本 428、旧版本 409，原子比较版本。find/list 返回独立副本。数据存 MySQL，不用内存替代持久化。
- `core.Jsons`：静态 `ObjectNode object()`、`ObjectNode copy(ObjectNode)`、`String id(String prefix)`；Jackson 实例由 Spring 注入或工具内部安全固定。
- `core.ApiException`：构造 `(int status,String code,String message)` 和 `(int status,String code,String message,ObjectNode fields)`，由统一异常处理输出安全 error envelope。
- `core.Responses`：静态 `ObjectNode data(ObjectNode)`；`ObjectNode page(List<ObjectNode> items,int page,int pageSize,int total)` 输出 data.items 与顶层 page；`ObjectNode resource(Document)` 合并 data 与 id/revision。公共投影不得直接使用 resource。
- `core.Requests`：静态 `String revision(HttpServletRequest)`，读取并去掉 If-Match 双引号，缺失抛 428；`int page(String)`、`int pageSize(String)`，默认 1/20，size 上限 100，非法 400。
- `security.AdminSession`：record `(String id,String username,String csrfToken,Instant expiresAt)`。
- `security.AuthService`：`AdminSession requireAdmin(HttpServletRequest)`；`AdminSession requireWrite(HttpServletRequest)`，后者验证登录、CSRF 和同源；`boolean isAdmin(HttpServletRequest)`；`void revokeAll()`。管理 filter 在除 POST /admin/session 外全部 /api/v1/admin 请求验证登录，非安全方法验证 requireWrite。
- `security.Passwords`：`String hash(String)`、`boolean matches(String raw,String hash)`，BCrypt；不记录原文。
- `core.ContentReader`：计划中的 publicCard/canRead/publishedContent/references 四方法，由 content 唯一实现，其他包依赖该端口而非业务类。
- `core.ContentMediaPolicy`：`validateReferences(ObjectNode)`、`preflightContent(String,ObjectNode,String,Set<String>)`、`recordPublicExposure(Set<String>)`，media 唯一实现；前两者零写，最后者随实际公开事务提交。
- `core.IdempotencyService.execute(HttpServletRequest,ObjectNode,Supplier<ObjectNode>)`：事务内 claim、副作用和结果重放；`core.AuditSink.record(String,String,String,ObjectNode)` 统一安全审计，生命周期同事务调用。详细冻结规则见 implementation-decisions.md。
- `core.HttpResult`：record `(int status,ObjectNode body,Map<String,String> headers)`；`IdempotencyService.executeResponse(HttpServletRequest,ObjectNode,Supplier<HttpResult>)` 原子保存并重放状态、body与安全响应头，禁止缓存Set-Cookie。旧execute只作200适配；201/202端点使用完整结果接口。

默认配置：MySQL URL/用户名/密码仅环境变量；数据目录 `BLOG_DATA_DIR`、备份目录 `BLOG_BACKUP_DIR` 必须独立；开发 HTTP 只 loopback，`BLOG_PUBLIC_ORIGIN` 明确同源。管理员密码通过 CLI 环境变量初始化，不放 YAML、文档或提交。

内容持久化 kind=`content`，ID 前缀 c_；data 字段 `type,status,workingCopy,liveVersion?,hasUnpublishedChanges,accessMode,passwordHash?,passwordGeneration,createdAt,readCount,slug?,aliases[],schedule?`。时间统一带时区字符串。workingCopy/liveVersion 是分离的 ObjectNode。公共只读 liveVersion，保护字段不出投影；公共卡片允许锁定元信息。安全字段只存内部，resource 不能直接输出 content。

媒体 kind=`media`，ID m_；data 含 `name,mime,size,status,description,variants,createdAt,everPublic`，物理文件名使用内部 ID，不接收用户路径。公共原因由当前已发布内容、展示专题、公开资料与站点真实引用计算，不能仅相信 contentId。正文引用语法 `media:ID`，封面字段 `coverMediaId`。

资料 kind=`profile`/id=`main`；站点 kind=`site`/id=`main`；分类 category、标签 tag、专题 series；curation/main；audit、operation、backup 依独立 ID。禁止直接输出密码/会话/内部路径。

## 交付单元

### 1 公共基础与账号（worker core）

- [ ] 创建 Maven 工程、MySQL schema、统一异常/envelope/版本/分页、可注入时钟、持久化仓库。
- [ ] 先写并运行失败测试，再实现 4 账号端点、7 天会话/改密全部失效、CSRF/同源/限流、CLI 初始化与重置。
- [ ] 单元及随机端口真实 HTTP 测试；不用 H2/MockMvc 冒充 MySQL/网络。
- [ ] 提交精确文件，回报 SHA、红绿结果和接口使用示例，不创建 PR。

### 2 内容完整生命周期（worker content）

- [ ] 测试驱动实现 22 项内容/计划/历史/回收/链接管理、公开读取/解锁/导航/reads/RSS/sitemap；统一拥有内容状态与授权。
- [ ] 公开投影、凭证和共享媒体检查通过窄服务接口供其他包使用；不复制权限规则。
- [ ] 验证 workingCopy 隔离、revision 竞争、7 天/改密、30 版/30 天、后台任务与失败状态；真实 HTTP 补齐在集成阶段执行。

### 3 媒体与组织资料（worker media）

- [ ] 实现上传/优化/原图/受控下载、组织/精选专题、profile/site/简历端点及字段补充契约。
- [ ] 文件授权依当前线上真实引用，所有变体/HEAD/Range 同鉴权，公开确认不完整不能绕过。
- [ ] 先写行为与越权失败测试，保留独立上传/备份/测试根，不写产品假数据。

### 4 运维与整体验收（协调者）

- [ ] 实现 7 项审计/备份/恢复/导出及实际任务、7 天/4 周轮换、前置备份失败零覆盖。
- [ ] 依次集成 worker 提交，不覆盖其他工作；验证各业务已调用共享幂等与原子事务（不将幂等延后实现）；检查 77 端点实际覆盖。
- [ ] 把 test-audit-summary 的 21 项矩阵与 8 实验关联真实测试文件和命令；单元、真实 MySQL/HTTP、隔离恢复分别报告原始输出。
- [ ] 全套验证与独立 reviewer 反馈循环直到明确验收通过，再创建后端 PR 供用户审批。

## 本地测试约定

开发库 my_blog_dev；测试库 my_blog_test_<随机标识>，仅操作本次创建的库。受控密码从个人 local-services.toml 读到进程环境，不输出，不传命令行。MySQL 已由本机 Docker 的 mysql-dev 提供；不修改或重建已有容器。

预期执行 `mvn -f backend/server/pom.xml test`（单元）与 `mvn -f backend/server/pom.xml verify`（含真实 HTTP/MySQL 集成）；具体可复现脚本及原始结果由基础和集成工作补齐。此处命令是计划，不是已运行证明。

主要风险测试归属：工作稿/保护信息泄漏由 content；媒体旁路由 media；共享 revision/幂等、会话/CSRF 由 core 与集成；任务竞争由 content；恢复损坏由协调者。依赖失败不能吞掉、不能把异步受理当成功，不能放宽检查。
