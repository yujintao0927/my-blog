# my-blog 本地后端

Java 21字节码、Spring Boot 3.5.16、MySQL、Maven。业务依据为 [需求](../README.md) 和 [77项API](../api/README.md)，补充字段见 [联调形状](../api/integration-shapes.md)。只实现后端；本轮没有服务器部署、前端页面或生产数据操作。

## 验证

```powershell
# 在仓库根运行，使用已有Docker mysql-dev和受控本地连接配置。
# 自动创建my_blog_test_acceptance_<随机>库，并在结束后清理本次库和文件根。
./backend/scripts/local-mysql.ps1
```

需要本机JDK21+与Maven（可通过MavenPath参数指定）；脚本默认从PATH或本机Maven wrapper缓存发现Maven。本机已使用JDK22和Maven3.9.11验证。数据库/网络不可用时测试失败，不跳过。

`mvn verify` 执行单元 *Test 与真实MySQL/随机端口HTTP *IT，其中 `acceptance/CrossDomainAcceptanceIT` 的7个场景独立统计。媒体SQL服务测试已命名MediaOrganizationIT，不能作为纯单元数。生产没有测试路由或替身数据兜底。

## 本地启动与配置

完整说明见 [环境入口与迁移](../../deploy/ENVIRONMENTS.md)。所有启动入口显式选择 local/test/prod，没有默认 local。后端工作目录固定为仓库根；Maven Spring Boot 插件、IDEA 共享配置和 PowerShell 入口保持一致。

首次选择一种方式准备项目私有配置：

```powershell
./backend/scripts/init-local-config.ps1
# 或首次明确选择一次性导入个人 MySQL 配置：
# ./backend/scripts/init-local-config.ps1 -ImportPersonalMySql
```

忽略文件 `backend/.local/development/backend.properties` 使用 Spring 原生 `spring.datasource.url/username/password`。已存在文件绝不覆盖；在个人编辑器核对，勿把真实密码发回或提交。准备 UTF-8 的 `my_blog_dev` 与适用权限，应用/IDEA 不读取个人全局配置。

IDEA 在仓库根导入 Maven server 模块后选择共享 **BlogLocal**，无需先运行脚本。命令行也可在仓库根运行 `mvn -f backend/server/pom.xml spring-boot:run -Dspring-boot.run.profiles=local`。

```powershell
# 已构建 jar 时的可选入口；首次管理员初始化拒绝覆盖已有账号。
./backend/scripts/start-local.ps1 -InitializeAdministrator -InitializeOnly
./backend/scripts/start-local.ps1
```

默认本地后端 http://127.0.0.1:8080；私有配置可覆盖端口/Origin，脚本也可传 `-Port`、`-PublicOrigin`。旧 Next 前端已在静态夜街部署变更中退役，夜街预览不提供 API 代理；生产同源 `/api/v1/` 由入口 Nginx 直接代理。完整 HTTPS/API 联调参见 `deploy/NIGHT-STREET-DEPLOYMENT.md`，不终止其他工作区服务。

运行/备份目录仍是 `backend/.local/development/runtime`、`backups`。脚本使用 jar 副本避免锁住 Maven 产物。管理员文件为同目录 `admin-credentials.json`，受 ACL 保护；改密码后该文件不会自动同步。原 BLOG_DB_* 环境变量不再充当 local 凭据来源，迁移时清理进程内旧配置，保留数据目录。

test 配置只存在测试 classpath，基类及重启子 JVM 显式激活，保留 `my_blog_test_` 命名防护、独立运行目录、基类每场景清理。任务默认关闭，调度专项测试单独开启。注意 `TestIsolationIT` 同时匹配 Surefire 的 Test* 规则，因此当前 `mvn test` 也需要隔离 MySQL；`local-mysql.ps1` 是完整验证入口。

## 文档与边界

- [公共基础与账号](CORE.md)：鉴权、CSRF、版本、持久幂等、迁移、写屏障及实际进程测试。
- [内容生命周期](CONTENT.md)：工作稿隔离、计划、密码、历史回收、稳定链接；访客阅读不推进编辑revision。
- [媒体、组织与资料](../media-organization-delivery.md)：文件保护、公开确认、分类标签专题与资料开关。
- [运维](OPERATIONS.md)：用户确认的恢复密码/账号范围、先备份、文件journal、导出与本地运行。
- [实施决策](../implementation-decisions.md)、[验收映射](../acceptance-mapping.md)：§10选择、21矩阵/8实验、实际请求状态与未覆盖项。

最终待审SHA及原始结果以review材料为准；局部测试、路径覆盖率或服务已启动不代表全部成功路径已验收。通过develop新ZCode reviewer后才创建后端PR交用户审批，不自行合并或发布。
