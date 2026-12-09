# 博客 API 对接记录

由 `deal-api` 工作区统一维护，收录 `ui-admin` 和 `ui-user` 的接口差异、待定事项与联调证据。管理员后台清单移交自 `93a72bdc53b11284396a1d441129f7eb5b529cfc:ui/admin/api-audit.md`。

## 管理员后台 API 对照

核对日期为 2026-12-09。范围为 [后端首版需求](../backend/README.md) 和 [API 契约](../backend/api/README.md) 支持的管理员后台。契约第 4–6 节的 58 个「方法 + 路径」均能在本地 Spring 控制器找到对应路由。没有首版后台功能因缺失必需端点而阻塞。以下记录文档留空及实际接口有差异的部分。

### 真实缺陷

#### 媒体去重联调

- **用户要求**。相同文件只存储一次，媒体列表只显示一条。相同指的是原始字节一致，文件名可不同。
- **已复现**。在独立本地 MySQL 库，经 Vite 同源代理直接发出两次 multipart `POST /api/v1/admin/media`。两份 PDF 的 29 字节原始内容完全一致，文件名和 `Idempotency-Key` 各不相同。两次均返回 `201`，媒体 ID 分别为 `m_fba62dc77f704892ae7b0df4410e4077` 和 `m_ad1c27257e06460bbabf19e7c6e5b932`。随后查询联调环境得到两条媒体记录，测试文件已清理。
- **现有实现与前端兜底**。`MediaService.upload` 每次分配新 ID，并为该 ID 写入独立文件。管理媒体接口没有可比对的内容指纹。通用幂等机制对应同一请求的重试，当前上传路由未接入该机制。`c92764a:ui/admin/src/media-upload.js` 读取分页媒体列表、下载候选原文件并比对 SHA-256，通过客户端锁串行检查和复用。跨浏览器和直接调用 API 的并发上传仍需服务端保证原子去重。参见 [MediaController](../backend/server/src/main/java/com/myblog/media/MediaController.java) 和 [MediaService](../backend/server/src/main/java/com/myblog/media/MediaService.java)。
- **授权和公开边界**。原始字节比对和复用走现有管理员授权。文件读取仍按媒体 ID、当前公开引用或有权读取且确实引用它的内容判断。复用前须考虑目标媒体现有公开状态，新增公开引用沿用现有公开确认流程。相同字节不授予额外的下载权限，也不得自动把受保护引用改指到公开媒体。内容指纹或匹配结果不得向无权读取者暴露。历史重复记录可能各自被当前内容、历史版本或站点资料引用，经确认前保留原记录及引用。参见 [媒体授权实现](../backend/server/src/main/java/com/myblog/media/MediaVisibilityService.java) 和 [公开确认字段约定](../backend/api/integration-shapes.md#公开媒体确认错误)。

- **修复交接**。后端交付时说明新建和复用各自的 HTTP 状态、返回的媒体 ID 与元数据、复用的权限和公开状态。用独立客户端并发上传原始字节相同、文件名和幂等键不同的文件，核对返回结果、媒体列表及存储中只有一份文件。通知 `ui-admin` 后，前端依据响应语义移除为去重而下载原文件和比对的逻辑，并复测上传与复用。

#### 回收站残留关联阻塞精选和置顶保存

- **已复现**。`ui-admin` 联调时在隔离本地库把测试短记录 A 加入置顶，调用 `DELETE /api/v1/admin/contents/{id}` 将 A 移入回收站。`GET /api/v1/admin/curation` 仍返回 A。保留置顶配置，只把另一个测试内容 B 加入首页精选，`PUT /api/v1/admin/curation` 返回 HTTP `422`、错误码 `VALIDATION_FAILED`，消息为 `Invalid content member or type`。原配置已恢复，测试数据已清理。
- **现有实现与前端兜底**。移入回收站时内容状态变为 `trashed`，精选和置顶读取仍返回原配置，写入要求整组成员通过校验并拒绝已回收成员。`c92764a:ui/admin/src/curation.js` 将查不到的成员标为「需移除」，管理员手动移除后才能保存。参见 [ContentService](../backend/server/src/main/java/com/myblog/content/ContentService.java) 和 [OrganizationService](../backend/server/src/main/java/com/myblog/organization/OrganizationService.java)。
- **修复交接**。后端须明确移入回收站及从回收站恢复时对精选和各类置顶关联的处理。用同一组 A、B 的流程回归，验证回收后仍可保存无关变更，并按确认的语义验证恢复后的成员、顺序和 revision。验证后通知 `ui-admin` 调整「需移除」的兜底并联调。

### 可优化

两处列表已可用，当前逐条读取详情补齐展示字段。后端交付列表投影后，通知 `ui-admin` 移除对应的逐条详情请求，并回归缺省字段的展示。

| 项目 | 现有行为 |
| --- | --- |
| 内容列表投影 | `GET /admin/contents` 的每行有类型、标题、发布状态、修订版本、阅读量和可选计划。访问方式、分类、标签、封面和更新时间由 `c92764a:ui/admin/src/contents.js` 逐条调用 `GET /admin/contents/{id}` 补读 `accessMode`、`workingCopy`、`savedAt` 和 `createdAt`，并复用分类、标签字典。 |
| 发布计划列表投影 | `GET /admin/schedules` 只有 `contentId` 和任务字段。`c92764a:ui/admin/src/management.js` 逐条读取内容详情取得标题，无标题内容显示「无标题」。 |

### 契约记录或未确认范围

以下是当前兼容的契约差异和待定范围。后端调整已兼容的字段或行为时，走同一[修复通知与前端回归](#修复通知与前端回归)流程。

| 项目 | 实际行为和前端处理 |
| --- | --- |
| 媒体上传限制 | `GET /admin/media` 将 `uploadPolicy` 放在与 `data`、`page` 同级的位置。具体字段为 `allowedTypes`、`maxImageBytes`、`maxPdfBytes`、`maxPixels`、`displayMaxDimension`、`thumbnailMaxDimension`、`animatedDisplay`、`originalPreserved`。当前本机图片上限 10 MiB、PDF 上限 20 MiB，格式取服务端返回。 |
| 原图与缩略图 | 管理媒体响应提供 `variants[]`，元素形状为 `{name,mime,size,url}`。文档列出了文件流和 `variant` 查询参数，未展开管理响应中该数组的元素字段。媒体库以 `thumbnail` 显示，以 `original` 打开文件。 |
| 媒体删除 | 契约把引用后的确认规则列为待定。现实现对当前草稿、线上内容、站点或资料等引用直接拒绝删除。仅有历史引用时，提交 `confirmReferenced:true` 且确认 ID 匹配后可删除。公开状态发生变化时，媒体 `revision` 也可能推进，操作前要使用最新媒体详情。 |
| 操作记录 | `GET /admin/audit-logs` 的 `action` 是可选的单值参数，按动作代码精确匹配。契约未提供枚举，`ui-admin` 依据当前 Java 实现维护下拉选项。详见[审计筛选代码](#审计筛选代码)。 |
| 导出版本与结果字段 | 本机导出的是当前编辑稿，`contentIds` 与 `types` 必须二选一，媒体随包导出。`GET /admin/operations/{id}` 可能返回文档表格未列出的 `missingMediaIds`，前端在结果中展示。 |
| 备份状态和恢复后登录 | `policy` 实际为 `dailyDays`、`weeklyWeeks`、`timeZone`；`retentionClass` 可能为 `daily`、`weekly` 或 `daily+weekly`。恢复会撤销旧会话。后台把本次 `operationId` 留在当前浏览器标签页的会话存储，重新登录后继续查询。 |
| 首页与资料子字段 | 主 API 文档未展开 `homeSections` 和资料数组。补充文档 [联调字段约定](../backend/api/integration-shapes.md) 给出 `articles`、`notes`、`projects`、`featured`、`{id,enabled,contentIds}`、联系方式与经历字段。精选成员从 `/admin/curation` 维护，个人简介由资料接口维护。 |
| 精选与置顶 | `GET /admin/curation` 读取有序 `featuredIds`、按 `article`、`note`、`project` 分组的有序 `pinnedByType` 和 `revision`。`PUT /admin/curation` 带 `If-Match` 提交两组完整配置。`ui-admin` 联调交接确认拆分后的常规编辑已在真实后端验证，提交时保留另一组配置。回收站例外见[残留关联缺陷](#回收站残留关联阻塞精选和置顶保存)。 |

#### 审计筛选代码

省略 `action` 时不按动作筛选。提供时按原值匹配，区分大小写。以下代码用于下拉对接，契约仍未定义枚举。参见 [OperationsController](../backend/server/src/main/java/com/myblog/operations/OperationsController.java)。

- 原联调实测覆盖 `content.create`、`content.publish`、`content.schedule`、`content.schedule.cancel`、`content.access`、`content.links`、`content.version` 和 `content.version.restore`。
- 源码中的其余内容动作包括 `content.withdraw`、`content.trash`、`content.restore`、`content.purge`、`content.schedule.retry`、`content.schedule.publish` 和 `content.schedule.failed`。参见 [ContentService](../backend/server/src/main/java/com/myblog/content/ContentService.java)。
- 源码中的媒体和账号动作包括 `media.upload`、`media.update`、`media.delete`、`media.cleanup`、`admin.initialized`、`admin.password_changed` 和 `admin.password_reset`。参见 [MediaService](../backend/server/src/main/java/com/myblog/media/MediaService.java) 和 [DatabaseAuthService](../backend/server/src/main/java/com/myblog/security/DatabaseAuthService.java)。
- 源码中的分类、标签、专题和精选置顶动作包括 `organization.category.create`、`organization.category.update`、`organization.category.delete`、`organization.tag.create`、`organization.tag.update`、`organization.tag.delete`、`series.create`、`series.update`、`series.members`、`series.delete` 和 `curation.update`。参见 [OrganizationService](../backend/server/src/main/java/com/myblog/organization/OrganizationService.java)。
- 源码中的站点、资料和备份恢复动作包括 `site.update`、`profile.update` 和 `restore`。参见 [ProfileService](../backend/server/src/main/java/com/myblog/profile/ProfileService.java) 和 [RestoreService](../backend/server/src/main/java/com/myblog/operations/RestoreService.java)。

#### 文档里没有独立接口的操作

以下扩展仍待范围确认。

- 手动触发备份。文档定义后台自动备份和管理列表、校验、恢复，没有手动触发路由。
- 查以前发起的全部导出或恢复任务。契约只提供按 `operationId` 查询和按 ID 下载，当前标签页可接续最近一次提交。
- 批量更换或移除分类、标签。契约只有逐篇修改接口，分类和标签仍被引用时须先解除引用。
- 选择导出线上发布版。现有端点导出当前编辑稿，文档将选择导出版本列为待定。
- 独立首页简介分区。现有接口没有独立的首页简介分区 ID。

以下操作已有其他处理路径。

- 忘记管理员密码、离线暂存、Markdown 渲染和文件上传进度。这些已约定由服务器命令或浏览器处理。

### 修复通知与前端回归

前端当前基线为 `c92764a`。媒体原子去重和回收站残留关联均待后端交付验证。

1. 后端修复、列表投影优化或已兼容的契约变更在可联调版本上验证后，由 `deal-api` 在本记录补齐后端分支和提交、接口或字段变化、可复现的验证步骤与结果，以及是否有兼容窗口及其适用版本。
2. `deal-api` 在同一节点向原 `ui-admin` 会话 `orca_session_id:948b7f41-3d98-4827-a5cb-952d65b22b50` 发送 Orca 消息，附上记录位置、可联调版本和需要接手的前端改动。
3. `ui-admin` 收到后接手前端改动，按通知的后端版本联调，向 `deal-api` 回报前端提交、验证结果及剩余问题。`deal-api` 将回报写回本记录。

### 验证

- 浏览器直连本地服务，验证登录、短记录新建与保存、预览、建立和取消计划、发布、历史、回收站和媒体上传限制。
- 同源代理 HTTP 联调另外验证分类与标签、媒体上传和读取、公开媒体确认、密码保护、链接、专题、精选、资料、设置、备份列表、导出 ZIP 和操作记录。
- 在另一份临时 MySQL 库运行后端 `OperationsHttpIT`，3 项通过，覆盖真实 HTTP 的备份恢复、恢复后重新登录、导出下载鉴权和列表。常驻的联调库当时尚无自动备份，未在该库执行覆盖恢复。
