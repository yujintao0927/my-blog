# 本地备份、恢复与导出

本模块只实现本地首版，不代表服务器部署已完成。7 个审计/备份/恢复/导出端点沿 API 契约，全部管理员鉴权，修改还需 Origin、CSRF；导出与最终恢复使用共享持久化幂等，受理202与实际结果分开。

## 数据与文件边界

备份仅白名单 content/media/profile/site/category/tag/series/curation/audit/content-version/content-link/collection；上传根为 BLOG_DATA_DIR/uploads。备份目录独立，ZIP 含业务 records.json、uploads 和逐项 SHA-256 manifest。账号、session、解锁/限流/阅读去重、幂等记录和确认令牌不入包；内容密码摘要保留，这是用户明确确认的范围。校验和验证完整性，不声称提供本机文件篡改对手下的加密认证。

备份每天北京时间03:00执行，轮换最近7个自然日及最近4周各一个成功档。retentionClass 为 daily / weekly / daily+weekly。额外保留最新成功档：即使连续失败超过4周也不删除最后的成功归档，其既有分类保留；待有更新的成功档后才按窗口淘汰旧档，失败记录不能替代成功档。失败保留安全状态供管理列表观察，不伪报成功；图片与上传由媒体服务先在 uploads 外 staging 处理，成功后移入，避免采集半文件。

## 恢复

目标必须先独立初始化管理员。restore-check 校验当前管理员密码、备份格式/文件完整性，返回绑定备份/管理员/业务数据版的5分钟一次性令牌，并明确旧内容密码会重新生效。最终 restore 需 If-Match currentDataRevision、令牌与 confirmOverwrite=true。

执行前完整校验文件到新 staging，先成功备份当前数据；失败不覆盖。恢复事务独占数据库 write barrier，保留当前管理员账号，业务版本提升为 max(当前,备份)+1，避免旧If-Match复活；恢复的未完成计划置 needs_confirmation。撤销所有管理员会话及 content-unlock，原内容密码仍可重新输入解锁。操作状态成功与数据库恢复同事务提交。

HTTP 读写闸门等待已有响应结束，在文件切换期间返回可重试503，避免旧授权读取新文件。文件切换有本地持久化 recovery journal；启动时依据数据库 operation 是否同事务提交，决定保留新文件或恢复旧文件。无法确认提交结果或补偿失败时保留两套文件和日志、阻止HTTP继续提供混合状态，要求本地恢复，不宣称无证据的通用自动回滚。恢复启动时重建与当前引用有关的可见性由现有实时投影负责。

## 导出

显式选择 contentIds 或 types 之一，不默认为全部；导出当前 workingCopy 的 Markdown、白名单元信息和原始引用媒体，状态写入元信息。项目结构化Markdown单独编入文件，技术栈/时间/链接随安全元信息导出。缺媒体明确写 export-manifest.json / operation.missingMediaIds，不能静默忽略；不导出密码摘要、会话、内部路径或服务器密钥。包24小时失效，每5分钟清理过期文件；创建/查询/每次下载均鉴权，不生成公开地址。

## 运行与验证

```powershell
# 默认全套单元和真实 MySQL/HTTP 验证；自动随机测试库，退出清理本次库/运行目录。
./backend/scripts/local-mysql.ps1
# 仅准备时保留 ownership.json，按输出的 run ID 清理，不删除已有或他人库。
./backend/scripts/local-mysql.ps1 -PrepareOnly
./backend/scripts/local-mysql.ps1 -CleanupRun <输出的runID>
# 持久化本地开发目录与测试根分离。首次仅初始化，拒绝覆盖已有账号。
./backend/scripts/start-local.ps1 -InitializeAdministrator -InitializeOnly
./backend/scripts/start-local.ps1 -PublicOrigin http://127.0.0.1:3173
```

密码来自受控个人配置，仅进程环境传递；开发管理员生成凭据只保存于忽略目录 backend/.local/development/admin-credentials.json，不写命令、源码或日志。测试服务使用随机loopback端口；默认开发端口8080，Origin必须与浏览器3173完全一致，不将localhost与127.0.0.1互换。

初步已运行的独立证据位于 backend/.local/evidence：归档红灯、校验和/路径/不可覆盖6单元绿；恢复、导出、实际HTTP与崩溃状态重建 integration 绿；轮换retentionClass红1失败后修复为3绿。精确最终SHA、全模块命令与原始输出将在集成验收记录补齐，不能将先前阶段结果算为最终整线通过。崩溃恢复测试为确定性崩溃状态重建，没有声称在每个磁盘/数据库失败边界杀死真实进程；服务器环境未覆盖。
