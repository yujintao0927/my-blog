# Core 后端实现与本地验证

工程为 Spring Boot 3.5.16、Jackson 2、Java 21 字节码、Spring JDBC 与真实 MySQL。仅从 BLOG_DB_URL、BLOG_DB_USERNAME、BLOG_DB_PASSWORD 读取连接配置。所有管理接口由 filter 统一鉴权，未知管理路径也先鉴权；默认绑定 127.0.0.1，所有响应默认 Cache-Control: no-store。

## 共享接口与使用

计划中的 Document、DocumentStore、Requests、Responses、Jsons、ApiException 与 AuthService/Passwords 签名保持兼容。ApiException 提供 getStatus()/getCode()/getFields()/fields()；AuthService 是 Spring 注入接口，由 DatabaseAuthService 实现。Passwords 是可注入 BCrypt 组件，hash 接受 1–72 UTF-8 字节，管理员新密码另调用 Passwords.validate 要求 12–72 字节，内容业务自行决定其密码规则。

DocumentStore.lock 必须在调用方真实 Spring 事务中执行，通过 SELECT FOR UPDATE 持有行锁。create/update/delete 自身有事务，多资源变更必须由业务入口持有同一事务。update/delete 用数据库版本 CAS；缺失 revision 为 428，非法格式为 400，合法旧版为 409，不存在为 404。Requests.revision 去除 If-Match 引号并验证 r 加正整数。find/list 每次反序列化为独立对象，调用方修改对象不会自动写库。

DocumentStore.sharedBarrier() 要求活动事务，锁 blog_write_barrier/main FOR SHARE；所有写和 lock 在数据行前取此锁。恢复方必须先在同一事务取该行 FOR UPDATE，再操作业务记录并撤销凭证，以保持全局顺序。kinds() 仅供诊断；备份必须按协调者业务白名单导出，禁止遍历后整包输出。

新增纯端口 ContentMediaPolicy、ContentReader 供内容/媒体包实现，通过 ObjectProvider 解耦。AuditSink.record 与资源共用调用方事务，DatabaseAuditSink 仅接受状态/类型/访问枚举、计数、撤销布尔值和特定 ID 字段，其他 safeDetails 字段丢弃；不记录正文、密码或凭证。

IdempotencyService.execute 保留 200 ObjectNode 适配。executeResponse 使用 HttpResult(int status,ObjectNode body,Map<String,String> headers)，完整保存 2xx 状态、body 和安全头；允许 Location（本地无查询路径）、ETag、Content-Type、Retry-After，禁止 Set-Cookie 和其他凭证头。服务重放前重新验证登录、CSRF、同源，并与管理员行锁串行，以免撤销与重放竞争。身份、方法、路径、查询串和键共同隔离；载荷递归按对象键排序后摘要，数组顺序保持。

幂等记录独立存 blog_idempotency，INSERT IGNORE + SELECT FOR UPDATE 和 action 在同一 TransactionTemplate 事务中完成，失败全部回滚。包括 PUBLIC_MEDIA_CONFIRMATION_REQUIRED 的失败不保留键，失败后同键可增加确认 ID；成功/受理后同键改变任何载荷返回 409。缺键仍在事务执行，24 小时到期后可重用，每小时清理到期记录。响应状态/头存于 response_payload 的结构化 JSON 中，没有额外的凭证字段。

## 账号、初始化与重置

四个端点为 POST/GET/DELETE /api/v1/admin/session、PUT /api/v1/admin/password，请求与响应沿用 API 文档。账号 kind=admin/id=main，字段 username/passwordHash/generation；会话 kind=admin-session，ID 为随机 Cookie 的 SHA-256，字段 username/csrfToken/expiresAt/generation；登录限流 kind=admin-login-limit，ID 为真实 TCP 对端地址摘要，字段 failures/until。这些种类和 blog_idempotency 不在备份业务白名单内。

会话固定 7 天，不因读取续期；改密/CLI reset/AuthService.revokeAll 在数据库事务中轮换 generation 并清理会话，其他进程也立即拒绝旧凭证。Cookie 为 HttpOnly、SameSite=Strict、Path=/api/v1。CSRF token 按契约仅在管理员登录/状态 JSON 返回，Cookie 凭证不进入 JSON、URL 或日志。

管理员命令只从受控进程环境 BLOG_ADMIN_PASSWORD 取密码，BLOG_ADMIN_USERNAME 默认 admin，reset 保留现有用户名。配置数据库环境后运行：

```powershell
# 先通过受控方式设置 BLOG_ADMIN_PASSWORD；不要把值写在命令、历史或文档里。
java -jar backend/server/target/server-0.1.0-SNAPSHOT.jar --blog.admin-command=init
java -jar backend/server/target/server-0.1.0-SNAPSHOT.jar --blog.admin-command=reset
Remove-Item Env:BLOG_ADMIN_PASSWORD
```

命令以非 HTTP 模式启动并退出；init 拒绝覆盖已有账号，reset 撤销全部会话。没有注册、找回密码 HTTP 接口。

## 配置与 §10 工程假设

以下是本地工程参数，非用户逐项批准的生产部署策略：

- 分页默认 1/20、上限 100；revision 为 r 加单调正整数。
- BCrypt cost 12；管理员新密码 12–72 UTF-8 字节，拒绝截断。
- 同一实际 TCP 对端连续 5 次错误登录后限制到首次失败后 15 分钟；成功清除计数，不信任转发 IP 头。账号行锁在首次一致性读取前获得，防止并发请求使用旧快照而漏计。
- BLOG_PUBLIC_ORIGIN 默认 http://127.0.0.1:8080。登录和全部管理修改均必须有精确匹配的 Origin，管理修改另有 X-CSRF-Token；跨站 Fetch Metadata 拒绝，不开放 CORS。
- 本地 HTTP Cookie 默认 Secure=false；HTTPS 环境应显式 BLOG_COOKIE_SECURE=true。没有承诺生产环境策略或上线。
- BLOG_DATA_DIR 默认 .data，BLOG_BACKUP_DIR 默认 .backups，启动时按真实路径检查独立且互不嵌套，core 不创建业务文件。
- MySQL 使用 InnoDB 和 FOR SHARE/FOR UPDATE。SchemaMigrations 用数据库命名锁互斥，按 V1 文档表、V2 幂等表、V3 写屏障执行可重试的增量脚本并记录 SHA-256 校验和；旧未版本化同名表按幂等 CREATE 接纳并保留数据，已执行脚本不得更改，后续结构变化增加新版本。DDL 由 MySQL 隐式提交，脚本不能承诺事务性 DDL 回滚。
- Hikari 默认事务隔离与共享 txTemplate 均为 READ_COMMITTED。集合唯一性在集合行锁内重新 list，能看见拿锁前其他事务提交的成员；资源一致性依靠显式资源/集合行锁、CAS 与恢复屏障，不能依赖 RR 旧快照。

## 验证与证据

所有 *Test 由 surefire 执行；*IT 由 failsafe 执行，是真实随机端口 HTTP 和任务隔离 MySQL，无 H2、MockMvc 或替代持久化。MySqlIntegrationSupport 可供其他包继承，要求 BLOG_TEST_DB_URL 指向 my_blog_test_ 命名空间，否则拒绝启动。测试中 MockHttpServletRequest 只用于 Requests 纯参数解析；端点验收都走 java.net.http.HttpClient。

本次拥有库 my_blog_test_core_f81c。安全引导脚本位于本机临时 my-blog-api-coordination/mysql-env.ps1，只读取受控配置并设置进程环境，不打印密码。执行：

```powershell
. "$env:TEMP/my-blog-api-coordination/mysql-env.ps1" -Database my_blog_test_core_f81c
& $env:BLOG_MAVEN -f backend/server/pom.xml test
& $env:BLOG_MAVEN -f backend/server/pom.xml verify
```

原始输出保留在该临时目录：core-red.log（单元初始红）、core-http-red.log（HTTP/schema 初始红）、core-account-red.log、core-idempotency-red.log、core-barrier-red.log、core-migration-red.log、core-login-race-red.log 与对应 green/final 文件。初始单元红为缺 Requests；HTTP 红为预期 401/403 得 404；schema 红为预期表存在得 0；幂等红为缺实现的测试路由 501；并发登录回归红为 1 个 401 和 7 个 409，修复后恰好 5 个 401、3 个 429。

测试涵盖分页和非法 If-Match、BCrypt、独立目录、MySQL JSON 往返、CAS 竞争/失败不变、双连接行锁、事务回滚、恢复写屏障、审计字段白名单、固定 7 天/改密全失效、CSRF/同源、持久限流、8 并发幂等、201/202/Location 重放、方法/路径隔离、失败键回滚和确认重试、到期清理，以及实际关闭/重启两个子 JVM 后的会话/幂等重放。实际 CLI 子进程测试覆盖初始化拒绝覆盖、重置密码/撤销会话、命令输出不含密码或哈希。

内容、媒体、备份恢复业务集成及协调者指定 reviewer 的整体验收由其他工作线完成；本模块通过不能代表 77 端点或生产恢复已验收。

共享鉴权端口可被业务测试替换：filter 只依赖 AuthService，账号 controller 按调用时获取实际账号服务，OriginPolicy 独立验证同源。默认 Spring 测试依赖保留 Mockito 以兼容业务线单元测试；本模块端点安全测试始终使用真实鉴权、HTTP 和 MySQL。JDK 22 在测试框架自动附加 Mockito agent 时可能给出非失败的动态 agent 警告。

隔离级别与注入兼容性红绿证据为 core-isolation-wiring-red.log/green.log：旧 RR 下拿集合锁后 list 漏掉新提交成员；替换 AuthService 时旧 controller 构造依赖具体类导致上下文失败。修复后两项均通过，完整复验输出仍分别保存在 core-final-unit.log 与 core-final-http-mysql.log。

最终本地结果：clean test 为 4 个单元测试，verify 为 29 个集成测试，全部通过、无跳过；另在全新拥有库 my_blog_test_core_migration_f81c 执行 DocumentStoreIT 的 11 项 MySQL 测试全部通过，原始输出 core-fresh-schema.log。javap 确认 BlogApplication 的 class major version 为 65（Java 21）。两处任务测试库均保留供协调者复查，本轮未推送任何提交。
