# my-blog 本地后端

Java 21字节码、Spring Boot 3.5.16、MySQL、Maven。业务依据为 [需求](../README.md) 和 [77项API](../api/README.md)，补充字段见 [联调形状](../api/integration-shapes.md)。只实现后端；本轮没有服务器部署、前端页面或生产数据操作。

## 验证

```powershell
# 在仓库根运行，使用已有Docker mysql-dev和受控本地连接配置。
# 自动创建my_blog_test_acceptance_<随机>库，并在结束后清理本次库和文件根。
./backend/scripts/local-mysql.ps1
```

需要本机JDK21+与Maven（可通过MavenPath参数指定）；脚本默认从PATH或本机Maven wrapper缓存发现Maven。本机已使用JDK22和Maven3.9.11验证。数据库/网络不可用时测试失败，不跳过。

`mvn test` 执行纯单元 *Test；`mvn verify` 另执行真实MySQL/随机端口HTTP *IT，其中 `acceptance/CrossDomainAcceptanceIT` 的7个场景独立统计。媒体SQL服务测试已命名MediaOrganizationIT，不能作为纯单元数。生产没有测试路由或替身数据兜底。

## 本地启动

```powershell
# 首次初始化，拒绝覆盖已有管理员。密码只写受控忽略文件，不回显。
./backend/scripts/start-local.ps1 -InitializeAdministrator -InitializeOnly
# 持久运行根与临时测试根分离，运行独立jar副本，不阻塞后续Maven clean。
./backend/scripts/start-local.ps1 -PublicOrigin http://127.0.0.1:3173
```

后端默认http://127.0.0.1:8080，前端API_ORIGIN指向它；BLOG_PUBLIC_ORIGIN必须等于实际浏览器Origin。启动脚本仅用my_blog_dev。凭据来源为个人受控local-services.toml，不提交数据库密码；开发管理员文件位于backend/.local/development/admin-credentials.json且只允许当前用户读取。

## 文档与边界

- [公共基础与账号](CORE.md)：鉴权、CSRF、版本、持久幂等、迁移、写屏障及实际进程测试。
- [内容生命周期](CONTENT.md)：工作稿隔离、计划、密码、历史回收、稳定链接；访客阅读不推进编辑revision。
- [媒体、组织与资料](../media-organization-delivery.md)：文件保护、公开确认、分类标签专题与资料开关。
- [运维](OPERATIONS.md)：用户确认的恢复密码/账号范围、先备份、文件journal、导出与本地运行。
- [实施决策](../implementation-decisions.md)、[验收映射](../acceptance-mapping.md)：§10选择、21矩阵/8实验、实际请求状态与未覆盖项。

最终待审SHA及原始结果以review材料为准；局部测试、路径覆盖率或服务已启动不代表全部成功路径已验收。通过develop新ZCode reviewer后才创建后端PR交用户审批，不自行合并或发布。
