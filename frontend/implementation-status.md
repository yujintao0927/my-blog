# 前端实施记录

## 当前授权与基线

- 2026-12-07 用户直接要求同步 origin/main，按 UI、功能及 API 文档开始前端开发，并允许拆分子工作区。此授权覆盖此前开发文档 `8d1b805` 的实现阶段，不将文档 PR 合并本身解释为批准。
- 已快进同步主线 `7477de3`。API PR #3 已合并，但文档仍标明契约草案；未决产品边界不冒充用户已确认。
- 工程采用开发方案推荐的 React + TypeScript + Next.js，位于 `frontend/app/`；复用已批准底图与 CSS，不修改原型工作区。API 独立开发，运行时由显式 API_ORIGIN 提供，不猜测实际连接地址。
- 独立 reviewer：`orca_session_id:3de70218-21f6-4664-a658-62d7a51361e5`。必须收到其明确验收通过后才创建实现 PR，当前禁止创建、合并或部署。

## 拆分与责任

1. 当前 frontend 会话：工程基础、同源 API 转发、认证壳、共用渲染与组件、集成及验证。
2. 公开浏览子工作区：已批准桌面接数据、三类列表与稳定阅读、密码解锁、专题、资料、公开元信息。
3. 创作发布子工作区：三类编辑、3秒保存／断网／冲突、预览／发布／计划、历史与回收站。
4. 后台维护子工作区：组织／专题／媒体／资料／网站／账号／记录／备份恢复与导出。

独立子工作区均由 `76c8e05` 建立，当前协调Run为 `run_ca44b72798a9`：

| 工作区／分支 | 会话ID | Dispatch | 交付物 |
| --- | --- | --- | --- |
| frontend-public / yujintao0927/frontend-public | d87f0ba5-42da-4c6f-a802-7ec8f3bce67d | ctx_1a1b7b4c3f6e | 公开路由、桌面、列表、阅读解锁、专题、资料与测试 |
| frontend-editor / yujintao0927/frontend-editor | 429c74e8-531b-4cc8-8eca-fed12079b418 | ctx_e7690bf5d354 | 内容编辑、保存与冲突、发布计划、历史回收站与测试 |
| frontend-admin / yujintao0927/frontend-admin | ae9dfba4-6f92-4079-a6a7-6c4aafa382fe | ctx_ebde67816792 | 组织媒体资料设置、账号、操作记录、备份恢复导出与测试 |

主会话保留前端公共API适配、认证壳、Markdown及集成所有权，子会话仅编辑各自路径并提交，不自行提PR。用户再次明确：`3de70218`只验收frontend及其子工作区代码；`d685f98b`验收develop及其子工作区，不依据模块名称扩大范围。此前有关全局／双门禁的中间转述撤回，实际跨端协作各自核对自己工作区，任何一方不代另一方验收。

## 已与后端会话对齐的技术协议

- `tagIds` 使用重复查询参数；Markdown 稳定媒体引用为 `media:ID`，展示解析为 `/api/v1/media/ID/file?contentId=ID`。服务端根据实际线上引用验证权限，调用方传 contentId 不构成授权。
- 同源 Cookie、CSRF、If-Match、分页 envelope 沿 API 草案。RSS/sitemap 原始 XML 由后端输出，前端同源转发；稳定地址页面由前端读取 links/resolve 并执行 HTTP 旧址跳转。
- API第10节没有逐项用户确认；前端按可配置接口边界展示，最终发布校验／鉴权／调度／清理／备份由后端负责。初始前端实现不冒充真实联调与安全验收。
- 2026-12-07已与后端协调确认三个技术形状，固定参考为其分支提交`5032cbacb93ae01a2472fde58ba8096bd2eac801:backend/api/integration-shapes.md`，只读引用而不合入后端分支：管理homeSections为id/enabled/contentIds，公开为id/enabled/items；资料管理媒体ID与逐项visible、公开Media及去visible业务字段分开；公开媒体确认只接受fields.media中的真实非空原因，裸mediaIds禁止确认。前端共享类型位于`app/src/lib/site-profile-contracts.ts`，统一原因解析位于`app/src/lib/media-confirmation.ts`，不把技术形状当产品默认规则已获批。

## 审查交付要求

每条线提供基线、提交 SHA、diff 范围、实际测试命令与原始输出、未覆盖项、API第10节假设及风险。当前会话集成后补充全量类型检查、行为测试、构建、浏览器与真实API可用性证据；无法执行的检查必须如实列出。不得以mock通过证明服务端授权正确。
