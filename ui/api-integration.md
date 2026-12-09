# 博客 API 对接记录

由 `deal-api` 工作区统一维护，收录 `ui-admin` 和 `ui-user` 的接口差异、待定事项与联调证据。管理员后台清单移交自 `93a72bdc53b11284396a1d441129f7eb5b529cfc:ui/admin/api-audit.md`。

## 管理员后台 API 对照

核对日期为 2026-12-09。范围为 [后端首版需求](../backend/README.md) 和 [API 契约](../backend/api/README.md) 支持的管理员后台。契约第 4–6 节的 58 个「方法 + 路径」均能在本地 Spring 控制器找到对应路由。没有首版后台功能因缺失必需端点而阻塞。以下记录文档留空及实际接口有差异的部分。

### 契约未明确或与返回不一致

| 项目 | 实际行为和前端处理 |
| --- | --- |
| 内容列表展示字段 | `GET /admin/contents` 的每行有类型、标题、发布状态、修订版本、阅读量和可选计划。它没有访问方式、分类、标签、封面或更新时间。列表用同页的 `GET /admin/contents/{id}` 补读 `accessMode`、`workingCopy`、`savedAt` 和 `createdAt`，并复用分类、标签字典。若需要将每页请求收敛到一次，需在后台列表中明确纳入这些字段。 |
| 发布计划显示标题 | `GET /admin/schedules` 只有 `contentId` 和任务字段。前端用已有内容详情取标题，无标题内容显示「无标题」。 |
| 媒体上传限制 | `GET /admin/media` 将 `uploadPolicy` 放在与 `data`、`page` 同级的位置。具体字段为 `allowedTypes`、`maxImageBytes`、`maxPdfBytes`、`maxPixels`、`displayMaxDimension`、`thumbnailMaxDimension`、`animatedDisplay`、`originalPreserved`。当前本机图片上限 10 MiB、PDF 上限 20 MiB，格式取服务端返回。 |
| 原图与缩略图 | 管理媒体响应提供 `variants[]`，元素形状为 `{name,mime,size,url}`。文档列出了文件流和 `variant` 查询参数，未展开管理响应中该数组的元素字段。媒体库以 `thumbnail` 显示，以 `original` 打开文件。 |
| 媒体删除 | 契约把引用后的确认规则列为待定。现实现对当前草稿、线上内容、站点或资料等引用直接拒绝删除。仅有历史引用时，提交 `confirmReferenced:true` 且确认 ID 匹配后可删除。公开状态发生变化时，媒体 `revision` 也可能推进，操作前要使用最新媒体详情。 |
| 操作记录 | `action` 是精确匹配的动作代码，文档未枚举这些值。实测包括 `content.create`、`content.publish`、`content.schedule`、`content.schedule.cancel`、`content.access`、`content.links`、`content.version`、`content.version.restore`。账号改密在实现中使用 `admin.password_changed`。当前后台展示常用动作中文名，筛选仍可输入实际代码。 |
| 导出版本与结果字段 | 本机导出的是当前编辑稿，`contentIds` 与 `types` 必须二选一，媒体随包导出。`GET /admin/operations/{id}` 可能返回文档表格未列出的 `missingMediaIds`，前端在结果中展示。 |
| 备份状态和恢复后登录 | `policy` 实际为 `dailyDays`、`weeklyWeeks`、`timeZone`；`retentionClass` 可能为 `daily`、`weekly` 或 `daily+weekly`。恢复会撤销旧会话。后台把本次 `operationId` 留在当前浏览器标签页的会话存储，重新登录后继续查询。 |
| 首页与资料子字段 | 主 API 文档未展开 `homeSections` 和资料数组。补充文档 [联调字段约定](../backend/api/integration-shapes.md) 给出 `articles`、`notes`、`projects`、`featured`、`{id,enabled,contentIds}`、联系方式与经历字段。精选成员从 `/admin/curation` 维护。个人简介由资料接口维护，接口没有独立的首页简介分区 ID。 |

### 文档里没有独立接口的操作

- 手动触发备份。文档定义后台自动备份和管理列表、校验、恢复，没有手动触发路由。
- 查以前发起的全部导出或恢复任务。契约只提供按 `operationId` 查询和按 ID 下载，当前标签页可接续最近一次提交。
- 批量更换或移除分类、标签。契约只有逐篇修改接口，分类和标签仍被引用时须先解除引用。
- 选择导出线上发布版。现有端点导出当前编辑稿，文档将选择导出版本列为待定。
- 忘记管理员密码、离线暂存、Markdown 渲染和文件上传进度。这些已约定由服务器命令或浏览器处理。

### 验证

- 浏览器直连本地服务，验证登录、短记录新建与保存、预览、建立和取消计划、发布、历史、回收站和媒体上传限制。
- 同源代理 HTTP 联调另外验证分类与标签、媒体上传和读取、公开媒体确认、密码保护、链接、专题、精选、资料、设置、备份列表、导出 ZIP 和操作记录。
- 在另一份临时 MySQL 库运行后端 `OperationsHttpIT`，3 项通过，覆盖真实 HTTP 的备份恢复、恢复后重新登录、导出下载鉴权和列表。常驻的联调库当时尚无自动备份，未在该库执行覆盖恢复。
