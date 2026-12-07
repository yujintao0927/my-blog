# 管理模块实施与交接

日期：2026-12-07。分支：`yujintao0927/frontend-admin`。初始基线 `76c8e05`（主线 `7477de3`）；按协调者明确授权快进到共享基线 `1c6eb26b62d4cad185bca5539a4b0be83d2e9f2c`，没有冲突。最终代码提交 SHA 由交接消息及 `git log -1` 精确定位。

## 范围与实现

仅新增八个 client 管理路由及 `src/features/admin/**`，不修改共享 API、认证、类型、Markdown、依赖、全局样式、后端或原型。共享基线包含协调者自己的修改，不计为本任务新增。未创建 PR、合并主线或部署。

| 模块 | 已实现行为 |
| --- | --- |
| organization | 分类/标签创建、编辑、删除，服务端 IN_USE 原因保留；支持返回的分页；精选和 article/note/project 置顶分别排序，完整数组与 If-Match 保存 |
| series | 列表分页、创建、详情编辑、封面公开确认、展示开关；从服务端内容列表选择混合成员，完整有序关联保存；移除和删除专题不写成员内容 |
| media | 策略驱动 MIME/大小校验、拒绝视频、选择/拖放、串行上传队列；处理状态轮询、失败提示和重新查询；说明、引用/公开原因、就绪后的 media:ID 复制；删除要求精确 ID，有引用还需显式勾选 |
| profile | 空白可选资料、字段及联系条目独立可见性、教育/实习/工作经历增删排序、PDF 媒体 ID 与下载开关、直接保存；不内置个人经历 |
| settings | 名称、简介、图标/分享媒体、导航增删排序及安全地址校验、服务器模块启用/顺序、projects 内容选择顺序；缺省 showReadCount=false；不编辑精选成员顺序 |
| account | 当前/新密码及重复输入、错误提示；仅 sessionsRevoked=true 后清编辑暂存、清 CSRF、触发 session-expired 并返回登录；无注册/邮件找回 |
| audit | 服务端 action/contentId/from/to 分页筛选，北京时间；只显示审核过的 safeDetails 元数据键，不展示密码、凭据、正文和未知字段 |
| maintenance | 最近备份成功/失败、服务器策略及日7天/周4周要求、分页；当前密码 restore-check、实际范围/警告、令牌到期、勾选二次确认、If-Match 最终恢复、202 后真实状态轮询；显式类型或内容导出、includeMedia、鉴权下载、过期/失败/缺媒体提示；无导入 |

各读取有 loading/empty/error/retry，分页仅使用服务端 page。请求通过共享 api，401 遵循共享会话处理。写入不自动重发覆盖，相关 POST 带随机幂等键。恢复提交后锁住当前页面切换备份；结果不明时阻止再次覆盖并要求核对服务端。没有执行真实恢复。

UI 沿用石墨、纸色、灰绿和系统字体，仅增加局部样式；表单有可读标签、fieldset/legend、可见错误和原生按钮。所有排序都有上移/下移，不依赖拖拽。内容选择搜索防抖 300ms，并通过共享 useResource 的路径绑定和 AbortController 隔离旧响应。

## 契约与初审处理

- 复用共享 `AdminSite/AdminProfile/AdminContact/AdminExperience`，已只读核对后端 `5032cba:backend/api/integration-shapes.md`，未合入后端修改。首页写 `{id,enabled,contentIds}`，公开形状为 `{id,enabled,items}`；使用 articles/notes/projects/featured，不发 projectIds/type/kind。站点提交显式白名单字段，不发 timeZone/revision。公开跨端投影仅有类型/字段断言，真实服务过滤仍须后端验证。
- 公开媒体确认复用 `parseMediaConfirmation`，同时要求 409 及具体 code；必须每个 ID 都有实际 publicReasons，缺原因、重复/畸形或裸 mediaIds 均拒绝确认，并提示协议不完整。原因按文本渲染。确认入口显示全部实际 ID/用途，重试只提交这些 ID 和冻结的原请求体/版本。
- 公开确认只适用于普通 JSON 对象；FormData 上传不进入 clone/spread 确认重试路径。上传由独立队列处理。请求异常捕获不包含 UI done 回调。ResourceState 只用于 GET 资源；204 变更由写入回调处理，不当作读取空态。
- 修改已有资源缺少 revision 时拒绝请求；409 冲突保留输入及服务器错误，不显示成功。

## API 第 10 节假设及未覆盖边界

1. 全部业务端点仍是草案且未实现，生产代码无 mock 兜底。测试中的 fetch 桩仅存在测试文件，不能证明服务端会话、CSRF、权限、公开投影、文件保护或缓存正确。
2. 分页默认请求20项、使用服务端总数；名称/slug 唯一性、日期精度、密码规则和最终业务校验交后端，不固化未确认的产品限制。专题新建请求不发尚未在 POST 契约列出的 slug，创建后通过 PATCH 编辑 slug。
3. 媒体策略暂按 `allowedMimeTypes`（或 allowedTypes）与 maxBytes 读取，这些策略子字段原草案未固定，真实联调须统一；没有完整策略就拒绝上传。shared api 基于 fetch 不提供字节进度，UI 使用不定 progress，绝不造百分比；处理完成才允许复制复用。原图保留/优化由服务器完成。
4. 简历 PDF 类型、就绪和公开复用由服务器二次校验；本表单说明限制并拒绝无 mediaId 的下载开关。独立简历文件建议和公开传播不可收回仍适用。关闭开关后的文件访问保护尚未验证。
5. 备份策略的实际字段、时区、周界、隔离存储、加密、失败补偿和费用尚未定稿；页面显示服务器可读策略与失败，不声称自动备份已运行。
6. 恢复密码/账号范围、恢复后登录策略、全局暂停写入、前置备份与回滚是后端/部署责任；令牌有效期使用服务端 expiresAt，不硬编码5分钟。页面内锁不替代后端跨设备锁；刷新/离页后的执行状态须通过服务端记录核对。未做任何开发/生产真实恢复，上线前仍须隔离环境完整演练。
7. 导出 POST 不发草案没有的 version 字段。线上版/当前编辑版选择仍待确定，UI 明说未定，不假装支持选择。missingMediaIds 若返回则显示；lastError、不可下载、404/过期和401有明确反馈。文件名使用本地安全生成的 zip 名称，下载每次经同源鉴权，不提供公开存储直链。
8. 真实 API 联调、浏览器/读屏/全部视口视觉验收未运行。当前分支没有公开首页 `/`（另一条线所有），build 通过仅证明当前路由工程可构建，不代表整站集成通过。指定 reviewer 尚须最终验收；本记录不宣布其通过。

## 实际命令与原始输出

运行目录：`D:/orca/workspaces/my-blog/frontend-admin/frontend/app`。依赖严格使用已有 lockfile；无 package/lock 修改。

`npm ci`，exit 0：

```text
npm warn deprecated whatwg-encoding@3.1.1: Use @exodus/bytes instead for a more spec-conformant and faster implementation

added 217 packages, and audited 218 packages in 26s

112 packages are looking for funding
  run `npm fund` for details

found 0 vulnerabilities
```

`npm test -- src/features/admin/admin.test.tsx`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run src/features/admin/admin.test.tsx

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-admin/frontend/app

 Test Files  1 passed (1)
      Tests  21 passed (21)
   Start at  23:44:14
   Duration  6.20s (tests 58%, environment 30%, import 8%, transform 4%)
```

最终 `npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-admin/frontend/app

 Test Files  8 passed (8)
      Tests  47 passed (47)
   Start at  23:45:58
   Duration  7.44s (environment 64%, import 19%, tests 15%, transform 2%)
```

最终 `npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

最终 `npm run build`，exit 0：

```text
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 109ms

  Creating an optimized production build ...
✓ Compiled successfully in 443ms
  Running TypeScript ...
  Finished TypeScript in 2.4s ...
  Collecting page data using 16 workers ...
  Generating static pages using 16 workers (0/12) ...
  Generating static pages using 16 workers (3/12)
  Generating static pages using 16 workers (6/12)
  Generating static pages using 16 workers (9/12)
✓ Generating static pages using 16 workers (12/12) in 331ms
  Finalizing page optimization ...

Route (app)
┌ ○ /_not-found
├ ○ /admin
├ ○ /admin/account
├ ○ /admin/audit
├ ○ /admin/login
├ ○ /admin/maintenance
├ ○ /admin/media
├ ○ /admin/organization
├ ○ /admin/profile
├ ○ /admin/series
├ ○ /admin/settings
├ ƒ /api/v1/[...path]
├ ƒ /rss.xml
└ ƒ /sitemap.xml

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

首次管理测试17项中3项失败：一项发现公开确认缺 HTTP409 限制，已修复并回归；两项测试在真实 effect timer 建立后才切换 fake timers，未驱动已有计时器，改用真实 effect 等待及 Date.now 时钟隔离，未放宽业务断言。随后扩展为21项，最终全量47项通过。构建生成的 next-env.d.ts 路由声明恢复为基线，不提交生成改动；git diff --check 在提交前执行。

## 后续集成

协调者接入公开/编辑分支后执行全量回归和真实 API 联调；reviewer 只审查 frontend 与子工作区。最终验收前不创建实现 PR。当前任务不操作真实生产数据，也没有新增外部服务成本。
