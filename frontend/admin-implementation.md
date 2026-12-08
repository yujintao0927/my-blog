# 管理模块实施与交接

日期：2026-12-07。分支：`yujintao0927/frontend-admin`。初始基线 `76c8e05`（主线 `7477de3`）；按协调者明确授权快进到共享基线 `1c6eb26b62d4cad185bca5539a4b0be83d2e9f2c`，没有冲突。最终代码提交 SHA 由交接消息及 `git log -1` 精确定位。

## 范围与实现

仅新增八个 client 管理路由及 `src/features/admin/**`，不修改共享 API、认证、类型、Markdown、依赖、全局样式、后端或原型。共享基线包含协调者自己的修改，不计为本任务新增。未创建 PR、合并主线或部署。

| 模块 | 已实现行为 |
| --- | --- |
| organization | 分类/标签作为非分页小集合创建、编辑、删除，服务端 IN_USE 原因保留；精选和 article/note/project 置顶分别排序，完整数组与 If-Match 保存 |
| series | 列表分页、创建、详情编辑、封面存在及就绪校验/图片预览/公开确认、展示开关；从服务端内容列表选择混合成员，完整有序关联保存；移除和删除专题不写成员内容 |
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

## 固定形状再核验与确认入口回归（ca17c2f 之后）

当前管理生产代码已经按5032cba固定契约实现，无需再次更改字段或复制共享解析器；本次只增加5项UI回归，验证非空安全字符串原因可提供确认入口，以及裸mediaIds、空原因、畸形对象、多个媒体中部分缺少原因均整体禁止确认并保留输入。没有修改父工作区共享文件。

只读核对 editor 当前 `5a8f2f7` 的 contracts.ts，publicMedia 已调用共享 parseMediaConfirmation，没有裸 mediaIds 回退；只读核对 public 的 About，已按 value 及 type/startDate/endDate 渲染，不使用 url/title/period 别名。管理及公开两端同一fixture的真实消费者测试已交父集成线补充，未得到其提交和原始验证输出前，不在本记录宣称该新增跨端验收项完成。固定形状不等于§10产品决策批准，也不证明真实后端投影/鉴权已实现。

本次变更仅测试与本记录，未重跑生产build；ca17c2f生产构建的原始输出见下节。实际目录 `D:/orca/workspaces/my-blog/frontend-admin/frontend/app`，`npm test` 和 `npm run typecheck` 均exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-admin/frontend/app

 Test Files  8 passed (8)
      Tests  55 passed (55)
   Start at  23:55:43
   Duration  6.12s (environment 56%, tests 21%, import 21%, transform 2%)

> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

## 后续集成

协调者接入公开/编辑分支后执行全量回归和真实 API 联调；reviewer 只审查 frontend 与子工作区。最终验收前不创建实现 PR。当前任务不操作真实生产数据，也没有新增外部服务成本。

## 预审补充修正（299932d 之后，待重新复核）

本轮变更基线 `299932d78135bfb0061189bf9660eb50b353b1df`，只修改 organization.tsx、series.tsx、局部 admin.css、admin.test.tsx 和本记录，未重复修改父工作区 b9e0e3b 的共享修复。提交前已有 next-env.d.ts 构建生成差异，未纳入本次提交。

逐项回应：

1. 分类/标签改为不带任何 page/pageSize 的 GET 小集合，移除其 Pager。curation/profile/site 原本已无分页参数，未新增 links 请求。分页仅保留在契约支持的内容、专题、媒体、审计、备份列表。
2. 仍以共享严格解析器验证 `fields.media`，不接受裸 mediaIds；`useWrite` 已有“公开媒体确认材料不完整，已阻止确认”提示。契约依据为 API §7.4 及只读补充 `5032cba:backend/api/integration-shapes.md`，没有放宽公开确认。
3. 专题封面用管理媒体详情请求校验实际 ID 和 ready 状态；若接口给出 mime，则拒绝非图片。未返回 mime 时不捏造格式，以受鉴权图片预览及后端保存校验为准。未查到/仍处理/已失败时禁止保存；图片加载失败显示错误和重试。新测试覆盖404保留输入以及真实的专题封面409确认重试和预览地址。
4. 纠正预审中的方法名称：草案 §6/§7.5 的恢复是 **POST**，不是 PUT。restore-check 仅发送当前密码；最终 restore 提交 confirmationToken/confirmOverwrite，If-Match 使用 currentDataRevision。24项管理行为测试保留二次确认、过期、冲突、受理后实际失败及不重复覆盖的验证。
5. 备份恢复/导出、账号、媒体、资料、网站设置和审计均已于299932d提交，不是尚未出现的占位页面。各模块实现及未覆盖服务端责任见上表和第10节风险清单；没有导入入口。50项全量测试是前端隔离验证，未被当作真实管理员鉴权证明。
6. 本轮先新增3项回归，实际观察到3项失败（分页参数不符合预期、缺少封面404反馈、缺少预览），再修正生产代码；下列为最新原始成功输出。真实API、浏览器/读屏/全视口、完整恢复演练仍未运行。

之前指定 reviewer 对299932d的审查结论只覆盖旧 SHA；本轮新 SHA 仍待复核，未据旧通过执行集成或创建PR。其要求原样保留的边界为：

> 本通过仅限 admin 子工作区代码，不等于整站或最终 frontend PR 通过。
>
> 未联真实 API，未做浏览器/读屏/全视口视觉验收；媒体上传策略子字段、备份/恢复/导出版本、恢复密码范围等仍是未定项；未执行真实恢复。不得在最终 PR 中宣称这些已验证。
>
> 集成时不得把 `projectIds/type/kind` 重新引入，不得放宽裸 `mediaIds` 确认，不得移除这些回归测试。

运行目录仍为 `D:/orca/workspaces/my-blog/frontend-admin/frontend/app`。

`npm test -- src/features/admin/admin.test.tsx`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run src/features/admin/admin.test.tsx

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-admin/frontend/app

 Test Files  1 passed (1)
      Tests  24 passed (24)
   Start at  23:50:57
   Duration  4.90s (tests 73%, environment 19%, import 5%, transform 2%)
```

`npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-admin/frontend/app

 Test Files  8 passed (8)
      Tests  50 passed (50)
   Start at  23:51:17
   Duration  5.97s (environment 61%, tests 21%, import 17%, transform 1%)
```

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

`npm run build`，exit 0：

```text
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 44ms

  Creating an optimized production build ...
✓ Compiled successfully in 361ms
  Running TypeScript ...
  Finished TypeScript in 1860ms ...
  Collecting page data using 16 workers ...
  Generating static pages using 16 workers (0/12) ...
  Generating static pages using 16 workers (3/12)
  Generating static pages using 16 workers (6/12)
  Generating static pages using 16 workers (9/12)
✓ Generating static pages using 16 workers (12/12) in 308ms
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

## 功能测试证据增补（8bf883b 之后）

本轮基线8bf883b，新增缺少revision禁止传输的回归，并加强公开确认的CSRF/幂等键、资料完整字段、restore-check当前密码/无If-Match及restore使用POST的断言。变更仅限管理测试、profile可选输入与本记录，没有改父区共享文件或其他子分支。

资料回归使用一条无日期教育经历和一条有日期工作经历排序，实际复现两条React受控/非受控输入警告。先加不允许console.error的断言，观察到测试失败（error called 2 times），再将可选经历输入统一使用空字符串显示；既不改PATCH可选字段语义，也不吞掉警告，最终verbose输出无stderr。

本期30项功能测试位于 `src/features/admin/admin.test.tsx`，不是父级26项基础测试。覆盖：useWrite版本/CSRF/幂等/409冻结/不完整媒体禁止确认，分类标签非分页，站点contentIds，资料字段与经历排序，媒体限制及引用删除，restore-check密码/短期令牌/到期/二次确认/当前数据版本/202实际失败，导出显式范围及鉴权失败，安全日志过滤及账号清理。

仍未覆盖的管理风险测试：上传队列成功/网络失败/处理轮询的完整UI链路（已有策略校验与失败媒体禁止复用测试）；Taxonomy创建/改名/IN_USE删除的完整组件链路；恢复实际成功及轮询网络中断重试；下载成功二进制与服务端安全文件名；所有表单的真实API鉴权/CSRF/限流及全视口/读屏。共享site/profile同fixture到实际Home/About消费者验证由父区拥有，当前未收到完成SHA，继续明确列为未完成。未使用前端请求桩证明后端权限或真实恢复正确。

只读核查editor当前b52d13b已有 save-controller.test.ts 和 editor.test.tsx，本记录不冒领其运行结果；editor作者须提供自己的逐项原始输出。public当前reader/home/cards均调用publicDate，但跨三个实际消费者的同一时区日期断言仍须其作者/父区提供证据。本工作区未修改它们。

实际目录 `D:/orca/workspaces/my-blog/frontend-admin/frontend/app`，以下命令均exit 0。

`npm test -- src/features/admin/admin.test.tsx --reporter=verbose`：

```text
> my-blog-frontend@0.1.0 test
> vitest run src/features/admin/admin.test.tsx --reporter=verbose

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-admin/frontend/app

 ✓ src/features/admin/admin.test.tsx > admin mutations > requires a specific 409 code and actual reasons for every media ID 2ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > shows actual IDs and reasons and retries only on explicit confirmation with frozen form and If-Match 84ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > refuses writes without a revision before contacting the transport 15ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > does not offer a public media retry for multipart data 15ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > preserves conflict errors and input, never reports success or retries 15ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > offers confirmation for a safe string reason from the agreed fields.media shape 16ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > blocks the entire confirmation UI for incomplete media evidence 0 15ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > blocks the entire confirmation UI for incomplete media evidence 1 15ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > blocks the entire confirmation UI for incomplete media evidence 2 15ms
 ✓ src/features/admin/admin.test.tsx > admin mutations > blocks the entire confirmation UI for incomplete media evidence 3 15ms
 ✓ src/features/admin/admin.test.tsx > media restrictions and referenced delete > requires policy, rejects video, size and unsupported MIME 2ms
 ✓ src/features/admin/admin.test.tsx > media restrictions and referenced delete > requires reference acknowledgement and exact ID for delete 28ms
 ✓ src/features/admin/admin.test.tsx > media restrictions and referenced delete > shows failed processing and prevents copying unready media 31ms
 ✓ src/features/admin/admin.test.tsx > profile and site payloads > saves independent visibility and complete reordered optional experiences 59ms
 ✓ src/features/admin/admin.test.tsx > profile and site payloads > site uses contentIds and ordered contract fields, excludes timeZone, defaults read counts off 25ms
 ✓ src/features/admin/admin.test.tsx > maintenance boundaries > export requires an explicit scope and sends only documented scope and media fields 20ms
 ✓ src/features/admin/admin.test.tsx > maintenance boundaries > expired export is not downloadable and reports authenticated download failures 18ms
 ✓ src/features/admin/admin.test.tsx > maintenance boundaries > rejects expired tokens before any restore request 1ms
 ✓ src/features/admin/admin.test.tsx > maintenance boundaries > requires password check then scope acknowledgement and final confirmation; submits If-Match and polls failed 202 28ms
 ✓ src/features/admin/admin.test.tsx > maintenance boundaries > disables second confirmation when server token expires 1017ms
 ✓ src/features/admin/admin.test.tsx > maintenance boundaries > never retries an ambiguous dangerous write 30ms
 ✓ src/features/admin/admin.test.tsx > maintenance boundaries > pending export is not successful or downloadable; shows failed poll and missing media 2021ms
 ✓ src/features/admin/admin.test.tsx > organization and mixed series > loads category and tag collections without pagination query parameters 11ms
 ✓ src/features/admin/admin.test.tsx > organization and mixed series > blocks a nonexistent series cover and keeps form input after a failed lookup 20ms
 ✓ src/features/admin/admin.test.tsx > organization and mixed series > previews a ready image cover and requires explicit public reuse confirmation before saving series 33ms
 ✓ src/features/admin/admin.test.tsx > organization and mixed series > preserves distinct complete featured and per-type pinned orders with revision 22ms
 ✓ src/features/admin/admin.test.tsx > organization and mixed series > series reordering and removal save associations without mutating member content 47ms
 ✓ src/features/admin/admin.test.tsx > account and audit > cleans drafts, clears CSRF and dispatches session expiration only after server revocation 1ms
 ✓ src/features/admin/admin.test.tsx > account and audit > failed password change retains drafts and session 1ms
 ✓ src/features/admin/admin.test.tsx > account and audit > does not render credential, body, or arbitrary safeDetails values 0ms

 Test Files  1 passed (1)
      Tests  30 passed (30)
   Start at  23:58:36
   Duration  6.32s (tests 65%, environment 25%, import 7%, transform 3%)
```

`npm test` 与 `npm run typecheck`：

```text
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-admin/frontend/app

 Test Files  8 passed (8)
      Tests  56 passed (56)
   Start at  23:58:55
   Duration  6.47s (environment 63%, tests 19%, import 17%, transform 1%)

> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

`npm run build`：

```text
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 114ms

  Creating an optimized production build ...
✓ Compiled successfully in 469ms
  Running TypeScript ...
  Finished TypeScript in 2.2s ...
  Collecting page data using 16 workers ...
  Generating static pages using 16 workers (0/12) ...
  Generating static pages using 16 workers (3/12)
  Generating static pages using 16 workers (6/12)
  Generating static pages using 16 workers (9/12)
✓ Generating static pages using 16 workers (12/12) in 308ms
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
