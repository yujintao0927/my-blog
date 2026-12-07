# 创作与生命周期前端交付记录

日期：2026-12-07；工作区：`D:/orca/workspaces/my-blog/frontend-editor`；分支：`yujintao0927/frontend-editor`。

当前状态（2026-12-08）：frontend reviewer 已明确通过产品代码 `ba14621`；第 10 节补本期功能测试的逐项原始输出，以及历史/回收站/计划页面测试。此次产品代码无变化，测试和记录增量另行提交复核。

## 1. 基线、提交与范围

- 初始前端基线：`76c8e05b280516711c222821e9ac80e65a160040`，主线文档基线：`7477de34150435339804fdffdd141d9970ea7489`。
- 首个实现里程碑：`0756610acb3c4873258d8b27cc0e05a088856815`。
- 按协调者明确授权合入共享基线 `1c6eb26b62d4cad185bca5539a4b0be83d2e9f2c`，合并提交 `3e096eac44841a61025771a523205dca146cc80a`；未自行编辑共享文件。复用共享 Markdown、认证壳、API、恢复前缀和严格媒体公开原因解析器。
- **最终受审代码 SHA：`71a2f4d5649c297845b2136114e8b16123bf0275`**。本记录所在后续提交仅新增本 Markdown，不改变受审代码；记录提交 SHA 由 worker_done 附上。
- 代码差异：`git diff 1c6eb26..71a2f4d`，17 个文件、1093 行新增，仅 `frontend/app/src/app/admin/contents/**`、`admin/schedules/**`、`admin/trash/**`、`features/editor/**`；本记录另属授权范围。
- 不修改业务后端、原型、依赖、配置或共享认证/API/types/全局样式。Next 构建会自动补写 `next-env.d.ts`，已核对并还原该生成改动，不纳入交付。
- 未创建 PR、未合并至协调分支/main、未部署。由协调者集成受审代码和记录。

## 2. 已实现行为与关键决定

- 内容列表：类型、状态、年份、分类、多标签交集、关键词和计划状态筛选，重复 `tagIds` 查询，分页/加载/空态/错误；后台分类和标签使用 `{items, revision}` 集合响应。关键词说明不承诺正文或摘要搜索。
- 三类草稿创建和编辑：无标题短记录；可选封面、分类、标签、人工摘要和公开开关；项目名称、一句话、背景/职责/成果 Markdown、技术栈、时间、源码和演示链接；不使用 JSON 编辑器。
- 所有管理页面为 Client Component，通过共享 AdminShell 认证后挂载；管理数据不在服务端页面提前请求。保存控制器在挂载后建立，SSR 不读取 window/localStorage，同内容 ID rerender 不重建控制器。
- 编辑、预览与桌面对照；手机切换单栏。预览先 flush，再 POST 管理 preview，绑定已保存 revision，使用共享安全 Markdown；对照中的预览标明是上次服务器保存版，后续修改需刷新。没有公开预览或阅读计数请求；原始 HTML 不解释。外部视频沿共享 video 围栏/安全加载行为，不上传视频。
- 保存暂停输入 3 秒触发；串行 PATCH `{workingCopy}`，If-Match 使用当前 revision，保存中输入合并为下一快照；局部/缺失响应字段与请求快照合并，嵌套 project 字段保留。自动保存不生成历史或覆盖 liveVersion。
- 恢复稿仅保存白名单编辑字段、基线 revision 和唯一 snapshotId，键前缀复用 `DRAFT_PREFIX`。成功仅清理本控制器拥有且匹配的快照，另一标签页的新快照即使文字相同也不清；旧响应不覆盖新输入，不在卸载/退出后重新创建恢复稿。恢复由认证后用户显式选择，旧基线恢复后冻结，不自动覆盖远端。
- 断网保留文字；online 或不确定结果重试先 GET 远端 revision；超时已提交则确认保存，不重复写；基线变化进入 409 冻结。提供确认后加载最新版、将当前文字另存新草稿，不做自动合并。另存创建响应未知时保留原恢复稿、停用重复新建并引导列表核对。
- beforeunload 和普通内部链接捕获阶段提示未保存文字/恢复稿/未完成上传；唯一主动 router 离开编辑器的路径为已成功另存草稿后跳转。不保存密码/CSRF/凭据/文件；主动退出由共享壳清所有恢复稿，401 卸载编辑器但保留恢复稿待重登。
- 粘贴图片、拖入和选择文件共用队列；上传和 processing 显示不确定进度条（共享 fetch API 不提供字节进度，因此不伪造百分比）；就绪后才插入 `media:ID`。失败可重试或取消，3 分钟超时变失败，上传使用稳定幂等键，视频在客户端拒绝。文件只驻内存，异常恢复需重选。
- 发布先保存并等待上传/处理就绪，POST revision/可选 publishedAt/showUpdatedAt/confirmPublicMediaIds；显示“修改尚未发布，访客继续看到原版本”。所有状态取服务器返回/重读结果，失败保留编辑稿和旧线上状态；不乐观提升 liveVersion。真实 createdAt 单独显示，更新保留原 publication；北京时间输入显式转换 +08:00。
- 访问设置独立表单；密码只驻内存，不进入自动保存或恢复稿。提供此前公开不可收回提醒；409 仅在共享解析器取得每个媒体的实际公开原因后允许显式确认，确认期间锁定请求快照。裸 mediaIds、空/畸形原因整体拒绝，不自动确认。
- 首次 slug 建议可随编辑保存，已有发布地址只能通过独立 `/links` 修改并显示旧别名。撤下和移入回收站须确认，任何内容删除均不调用媒体删除接口。
- 计划创建/修改/取消/失败重试，显示 pending/needs_confirmation/running/succeeded/failed/cancelled、失败原因、目标版本和尝试次数；202 只显示受理并要求刷新查询，浏览器没有发布计时器。
- 历史列表、分页、查看、手动存版、恢复和 missingMedia 提示；上限 30 由服务器执行。恢复仅创建草稿/修改稿，无 publish 调用。回收站展示服务器 deletedAt/purgeAt，恢复为草稿，永久删除须输入 contentId 再次确认，媒体保留。
- 生命周期请求带幂等键；不确定结果先核对，不盲重发；409 保留稿并要求核对，VERSION_CONFLICT 冻结保存；加载/空态/错误/分页共用 UI，401 由共享认证壳处理。

## 3. 实际验证命令与原始输出

以下均由本 worker 在 **`D:/orca/workspaces/my-blog/frontend-editor/frontend/app`** 实际执行，未借用其他工作区结果。最后测试与构建对应代码 `71a2f4d`；后续本记录不改变代码。请求替身仅在 `*.test.*` 中，通过 vi 注入；产品没有 mock 服务、假密码或成功兜底。

`npm ci`，exit 0（先前调用的完整输出由运行时分两段返回）：

```text
npm warn deprecated whatwg-encoding@3.1.1: Use @exodus/bytes instead for a more spec-conformant and faster implementation

added 217 packages, and audited 218 packages in 27s

112 packages are looking for funding
  run `npm fund` for details

found 0 vulnerabilities
```

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

`npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  9 passed (9)
      Tests  56 passed (56)
   Start at  23:49:22
   Duration  4.91s (environment 70%, import 23%, tests 5%, transform 2%)
```

其中编辑线两个测试文件新增 **30 项**，覆盖 3 秒时机/合并输入、保存期间新输入快照不清、跨标签页快照不清、局部或缺 workingCopy、409 冻结、离线/重连 revision 核对、超时已提交/未提交两分支、401/卸载、修改稿保留 liveVersion/createdAt、旧基线恢复、SSR/首次挂载/同 ID rerender、集合 envelope、无标题短记录、密码不入暂存、上传失败/视频拒绝/处理就绪/超时、发布先保存和保留原日期、显式媒体确认、管理预览不计数、历史与回收站恢复无发布、离开提醒。

`npm run build`，exit 0：

```text
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 52ms

  Creating an optimized production build ...
✓ Compiled successfully in 568ms
  Running TypeScript ...
  Finished TypeScript in 2.6s ...
  Collecting page data using 15 workers ...
  Generating static pages using 15 workers (0/8) ...
  Generating static pages using 15 workers (2/8)
  Generating static pages using 15 workers (4/8)
  Generating static pages using 15 workers (6/8)
✓ Generating static pages using 15 workers (8/8) in 323ms
  Finalizing page optimization ...

Route (app)
┌ ○ /_not-found
├ ○ /admin
├ ○ /admin/contents
├ ƒ /admin/contents/[id]/edit
├ ƒ /admin/contents/[id]/history
├ ƒ /admin/contents/[id]/preview
├ ○ /admin/contents/new
├ ○ /admin/login
├ ○ /admin/schedules
├ ○ /admin/trash
├ ƒ /api/v1/[...path]
├ ƒ /rss.xml
└ ƒ /sitemap.xml


○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

`git diff --check 1c6eb26..71a2f4d`（仓库根目录），exit 0，stdout/stderr 均为空。

调试期间曾发现并修复 JSX 闭合和测试类型错误；一项 disabled 测试由检查元素自身属性改为检查实际继承自 fieldset 的 `:disabled` 状态；一项测试请求桩缺少 links envelope 已补正确形状并消除 unhandled error。没有跳过、放宽有效检查或隐藏未处理错误；以上最后运行全部通过。

## 4. API 第 10 节假设与未验证边界

API PR 已合并但仍为技术草案，**不代表真实服务存在或可用**。只读核对了后端补充 `5032cba:backend/api/integration-shapes.md` 的媒体确认形状，没有合入后端提交。

- 发布必填项、默认访问、字段长度和 URL 校验由服务器权威决定；短记录不加标题/封面必填，不强迫项目可选字段填满。项目的卡片名称映射与介绍公开投影仍由服务端实现，不把结构字段直接当公开数据。
- 当前按草案建议提供未发布/已撤下内容的计划入口，已发布定时更新未自行扩展；改稿 needs_confirmation、计划互斥、重试执行时间、访问设置改变后的重新校验仍需最终契约和真实服务验证，不声称用户批准了全部待定事项。
- PATCH 防御局部响应不代表改写契约；revision/CSRF/幂等窗口、媒体处理与访问权限、发布原子性、缓存移除、30 版淘汰、30 天清理、恢复 slug 冲突均需后端/联调证据。前端替身不能证明这些成立。
- 发布日期现有共享类型为可选 string，未擅自加入 null 清空语义；输入留空省略字段，保留服务器原值，首次发布日期由服务器确定。已发布正文更新带旧 publication 作为后备，不修改真实 createdAt。
- 本地恢复同步写入白名单文本快照以优先保障关闭前输入；未做大篇幅文章的真实性能基准，浏览器存储额度失败会明确提示。没有持久化二进制文件，也不承诺浏览器清理后的恢复。
- 离开提醒覆盖 beforeunload 与普通内部 anchor。浏览器/宿主可能限制关闭提示；浏览器 SPA 后退和第三方程序强制导航未做全面拦截或浏览器验证，不承诺百分百阻止关闭。
- 上传进度为诚实的不确定进度状态，没有字节百分比；真实上传策略、优化变体、服务端超时与幂等上传支持须联调。未做真实网络断开、超时或文件上传实验。
- 本分支仅编辑线加共享基础，公开根页面及维护后台由其他线负责；本分支构建通过不表示整站集成已完成。未运行真实 API/端到端、全视口浏览器截图/键盘/读屏、媒体保护绕过或生产验收。

## 5. 指定 reviewer 结论与集成条件

指定 reviewer `orca_session_id:3de70218-21f6-4664-a658-62d7a51361e5` 在消息 `msg_45ec5e246707` 明确验收 **frontend-editor `71a2f4d`（基于共享 `1c6eb26`）通过子工作区代码审查，可作为集成候选**。其在本工作区独立复核 typecheck/test/build 均通过，未发现阻断项；这些独立复核不替代上方 worker 自己的运行记录。

以下为 reviewer 要求原样保留的通过边界：

> - 本通过仅限 editor 子工作区代码；public/admin 模块尚未合入此分支，整站集成未完成。
> - 未联真实 API，未做浏览器/读屏/全视口视觉验收；服务端 revision/CSRF/幂等/发布原子性/媒体权限仍由后端/联调验证。
> - 集成时不得把 categories/tags 回退成数组、不得接受裸 mediaIds、不得移除 SaveController 的冲突/超时/恢复测试。

集成条件原文：

> - editor 线无需自行提 PR；由 frontend 协调者把 `71a2f4d` 合入 frontend 集成分支。
> - 最终集成 SHA 上我仍会跑全量 typecheck/test/build，并抽查编辑保存/409/401/断网恢复、发布前媒体未就绪、删除/撤下、历史恢复等关键状态；若集成修改 editor 代码或契约，需重新提交我复核。

下一步：协调者集成代码 SHA 与本记录；在最终集成 SHA 完成指定 reviewer 的整体验证，通过后再创建实现 PR。真实 API、浏览器视觉与服务端保护验收保持单列，不借子工作区通过改写为已联调。

## 6. develop ZCode reviewer 预审逐项复核与测试补充

本节对应后续六项预审意见。产品实现仍为 `71a2f4d`，已有记录提交为 `5a8f2f7cbc4f280a5eed1fcf9f792c759fe81d53`；本轮仅补两个编辑线测试文件和本记录，不改产品代码、父工作区或父工作区共享修复 `b9e0e3b`。最新补充提交 SHA 以本记录所在提交及本轮邮件为准。

1. `use-editor.ts` effect 已依赖 `[initial.id]`，通过 ref 读取初始数据；现有“同 ID 新对象 rerender”测试验证控制器不重建且输入保留。不是依赖整个 initial 对象。
2. `content-editor.tsx` textarea 的 `onPaste` 处理粘贴图片，`onDragOver/onDrop` 将拖放文件送入同一上传队列；新增组件测试实际触发 paste/drop，验证 multipart 请求和 `media:ID` 插入。不确定进度条表示真实上传/处理状态，无字节百分比；这一限制继续保留。
3. 窄屏只隐藏 split 按钮及 split 下的预览，不隐藏独立“编辑/预览”按钮；`mode=preview` 时不使用 split class，因此手机可切至单栏预览。组件测试已验证取得管理预览后切回编辑保留输入；CSS 已复核，真实窄屏视觉/触摸仍未验收。
4. 保存控制器测试注入 vi transport、jsdom 隔离 Storage 和 vi 假时钟，覆盖 3 秒防抖、连续输入、失败/断网、不同恢复基线冲突、401、dispose 后不写。新增“冲突后显式加载最新，再用新 revision 保存”和“冲突恢复稿只带 type/workingCopy 另存新草稿后再导航”行为测试；发布先 flush 的组件测试保持有效。
5. 内容编辑/预览/计划/历史/回收站页面当前均已存在。发布、计划、预览入口等待 flush/上传 ready；其他生命周期写入同样拒绝未完成队列。202 重试仅显示受理，409/422 有错误和保留稿处理，401 由认证壳卸载并保留恢复稿。计划范围/重试/历史恢复边界仍按第 4 节列为草案假设，没有改成用户已确认决策。
6. 原始输出和差异范围列在本节与第 1/3/4 节。真实 API/服务端授权、整站集成和浏览器验收均未执行，不以隔离请求替身证明服务端安全；未创建或合并 PR。

本轮修改范围：`features/editor/editor.test.tsx`、`features/editor/save-controller.test.ts`、本记录；新增 3 项测试，并加强现有预览切回编辑断言。以下输出均来自本 worker 当前 `D:/orca/workspaces/my-blog/frontend-editor/frontend/app` 实际运行：

`npm test -- src/features/editor`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run src/features/editor


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  2 passed (2)
      Tests  33 passed (33)
   Start at  23:55:48
   Duration  5.69s (environment 59%, import 27%, tests 9%, transform 5%)
```

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

`npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  9 passed (9)
      Tests  59 passed (59)
   Start at  23:56:15
   Duration  3.85s (environment 72%, import 21%, tests 6%, transform 1%)
```

本轮产品代码无变，未重复构建；产品构建原始证据仍为第 3 节对 `71a2f4d` 的成功运行。后续最终集成构建仍必须在集成 SHA 重跑。

指定 frontend reviewer 又在 `msg_f854218b8cc6` 确认代码 `71a2f4d` 子工作区验收通过，并接受仅文档 `5a8f2f7`；不扩大至本轮新增测试或整站。他要求协调者集成后补同一 fixture 的 admin sitePayload → public Home 跨消费者测试，提交最终 SHA 与原始输出，再独立复跑后方可创建 frontend PR；该共享集成测试属于父会话范围，本线不修改其文件。

## 7. 字段阻断项修复（2026-12-08，重新待审）

本轮基线 `b52d13b18f47e2dd5f288d0cf2726edc5d5df4a3`，工作区和分支不变；待审 SHA 为本节所在提交，完整 SHA 随验收邮件提供。差异仅限 `features/editor/fields.tsx`、`content-editor.tsx`、`editor.test.tsx`、新增 `fields.test.tsx` 和本记录，不修改父工作区或共享文件。

阻断项逐条结论：

1. 当前分类/标签早已使用 `{items, revision}` 和 `.data?.items`，不是数组。此次补分类 loading、分类/标签空集提示；加载中、请求失败或无响应时，禁用对应分类/标签控件，保留已有 categoryId/tagIds，分类缺选项时显示当前 ID，不把缺失列表当作“无分类”。
2. 已复现 `beijingDate` 非法输入异常从 onChange 冒泡。修复为局部日期输入和字段错误状态，转换与原生 badInput 均在事件边界处理，失败时不提交日期变更；错误有 role=alert、aria-invalid、aria-describedby。日期错误通知父编辑器，阻止发布/计划等生命周期动作并纳入离开提醒；有效正文仍可手动/自动保存，未完成日期不会被当作有效日期发布。
3. 已复现 techStack 的 blur 把最后一次 change 覆盖为旧 props 值。移除 blur 回写，输入时生成过滤空项的数组；原始输入单独保留，允许连续输入逗号和后续技术项。外部 workingCopy 改变时同步字段，不以陈旧闭包覆盖最新输入。
4. 组织列表失败采用“禁用关联编辑 + 明确提示”策略：原有关联保持，可保存其他内容，重试成功后再改分类/标签。回归验证其他字段保存仍带原始 categoryId/tagIds，没有清空或用未加载数据重建选择。服务端继续校验引用和 revision；不把保留已有 ID 解释为服务端确认其有效。

先增加 `fields.test.tsx` 并实际观察红灯：6 项失败，且非法日期产生 1 个 unhandled error；技术栈最后一次调用为旧 `['old']` 而非新输入。原始红灯输出摘录（非完整日志，DOM 诊断输出较长）：

```text
 Test Files  1 failed (1)
      Tests  6 failed (6)
     Errors  1 error
   Start at  23:59:31
   Duration  2.07s (environment 61%, import 21%, tests 15%, transform 4%)

Error: 请填写有效的北京时间。
 ❯ beijingDate src/features/editor/contracts.ts:30:126
 ❯ onChange src/features/editor/fields.tsx:33:161
```

修复后新增 7 项行为回归（字段 6 项、编辑器联动 1 项），编辑线合计 40 项。最终原始输出如下，均由本 worker 在 `D:/orca/workspaces/my-blog/frontend-editor/frontend/app` 实际执行。

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

`npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  10 passed (10)
      Tests  66 passed (66)
   Start at  00:01:27
   Duration  5.00s (environment 71%, import 21%, tests 6%, transform 2%)
```

`npm run build`，exit 0：

```text
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 108ms

  Creating an optimized production build ...
✓ Compiled successfully in 690ms
  Running TypeScript ...
  Finished TypeScript in 2.4s ...
  Collecting page data using 15 workers ...
  Generating static pages using 15 workers (0/8) ...
  Generating static pages using 15 workers (2/8)
  Generating static pages using 15 workers (4/8)
  Generating static pages using 15 workers (6/8)
✓ Generating static pages using 15 workers (8/8) in 211ms
  Finalizing page optimization ...

Route (app)
┌ ○ /_not-found
├ ○ /admin
├ ○ /admin/contents
├ ƒ /admin/contents/[id]/edit
├ ƒ /admin/contents/[id]/history
├ ƒ /admin/contents/[id]/preview
├ ○ /admin/contents/new
├ ○ /admin/login
├ ○ /admin/schedules
├ ○ /admin/trash
├ ƒ /api/v1/[...path]
├ ƒ /rss.xml
└ ƒ /sitemap.xml


○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

未覆盖项和风险继续沿第 4 节：真实 API、原生日期组件的跨浏览器/输入法交互、移动视觉/读屏和整站集成尚未验收；输入非法日期只在当前组件保留，不写成不合法的服务器字段或恢复稿。此次没有改变 API 第 10 节草案假设，服务器仍负责正式发布校验和权限。Next 生成的 next-env.d.ts 改动已单独核对并还原，不提交。

develop 后端 reviewer 在 `msg_5dd3b2a74245` 明确其不验收 frontend；此后只向既有 frontend reviewer（终端 `term_67d8d6e9-7ae7-4d6a-8998-758daa609cbe`）和 frontend 协调者提交本轮材料。等待新产品差异明确验收通过前，不创建或合并 PR，不将旧验收扩大为本轮验收。

## 8. 内容列表集合响应回归（2026-12-08）

用户再次指出内容列表页也需验证集合形状。已核对 `app/admin/contents/page.tsx` 与 `features/editor/fields.tsx`，两处均已是 `useResource<{items: NamedItem[]; revision?: string}>`，分类和标签均读取 `.data?.items`。本轮不重复修改已正确的产品实现。

新增 `app/admin/contents/page.test.tsx`：通过真实共享 api/useResource 的 fetch 请求边界注入 `/admin/categories` 和 `/admin/tags` 的 `{data:{items:[...],revision}}` envelope，断言分类选项和标签复选框正常渲染；实际选择后验证 contents 请求带 categoryId 与重复 tagIds 查询参数，并正常显示列表空态。若任一处回退数组假设，页面无法通过此测试。

本轮基线 `f7f4d7aa58896e0c1d79457556ab251b887d1e62`；差异仅新增上述测试文件和更新本记录。产品代码仍为 f7f4d7a，构建证据沿第 7 节，测试/类型检查在当前工作区重跑。原始输出（运行目录仍为本工作区 frontend/app）：

`npm test -- src/app/admin/contents/page.test.tsx`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run src/app/admin/contents/page.test.tsx


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  00:03:46
   Duration  2.15s (environment 68%, import 20%, tests 8%, transform 4%)
```

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

`npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  11 passed (11)
      Tests  67 passed (67)
   Start at  00:03:50
   Duration  6.76s (environment 63%, import 28%, tests 9%, transform 1%)
```

frontend reviewer 在 `msg_e2ed77084562` 明确复核通过 f7f4d7a，并在本工作区独立运行 66 项测试、typecheck、build；仍仅 editor 子工作区，不是整站/最终 PR 通过。其要求协调者集成该产品代码与 public/admin、共享 fixture 消费者测试后提交最终 SHA。此次仅新增的列表回归继续单独提交 reviewer 和协调者；所有真实 API/浏览器/读屏/服务端安全未覆盖项及 API 第 10 节假设维持不变。

## 9. 媒体公开确认绑定完整请求（2026-12-08，重新待审）

本轮基线 `0d810602e4d8ab88328602e1d1ad3e51daf29646`（frontend reviewer 已在 `msg_d3f3a8fc2303` 通过）；待审 SHA 为本节所在新提交，完整 SHA 随邮件提供。修改仅 `features/editor/content-editor.tsx`、新增 `features/editor/media-confirmation.test.tsx` 和本记录。

已核对：pending 在旧代码已纳入 blocked，textarea 与上传控件确实禁用；仍有实质问题是确认回放重新 flush/读取 controller，使用新的 revision、日期和幂等键。先补发布、计划、访问设置三条行为测试，409 后通过合成事件刻意绕过禁用控件，修改本地正文/日期及计划时间或访问密码；三条均实际失败，确认请求的 revision 从原 r1 变成 r2：

```text
AssertionError: expected 'r2' to be 'r1' // Object.is equality

Expected: "r1"
Received: "r2"

 Test Files  1 failed (1)
      Tests  3 failed (3)
   Start at  00:06:57
   Duration  2.66s (environment 44%, import 38%, tests 14%, transform 4%)
```

修复为完整 JSON 请求快照：path、method、body、revision/If-Match、idempotencyKey、回读路径及动作保存在 pending；用户确认时只给原 body 追加 confirmPublicMediaIds，不 flush，不重新读取正文、日期、访问配置或当前 revision，不产生新幂等键。确认期间继续锁定编辑与上传，并明确提示想改稿须先取消确认。访问密码仅在该组件内存请求快照中，不写本地恢复、日志或持久化存储。

同时防止确认后的服务器响应清掉更新的本地快照：若内部路径仍产生了较新的 dirty 编辑，响应不替换本地文字，进入冲突处理，允许显式加载最新或另存草稿。三条回归验证原 method、revision、body 和幂等键重放、无额外 PATCH、禁用上传/编辑、较新本地正文仍保留。

最终本工作区 frontend/app 实际执行：

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

`npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  12 passed (12)
      Tests  70 passed (70)
   Start at  00:08:49
   Duration  7.61s (environment 69%, import 24%, tests 5%, transform 2%)
```

`npm run build`，exit 0：

```text
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 137ms

  Creating an optimized production build ...
✓ Compiled successfully in 901ms
  Running TypeScript ...
  Finished TypeScript in 3.7s ...
  Collecting page data using 15 workers ...
  Generating static pages using 15 workers (0/8) ...
  Generating static pages using 15 workers (2/8)
  Generating static pages using 15 workers (4/8)
  Generating static pages using 15 workers (6/8)
✓ Generating static pages using 15 workers (8/8) in 276ms
  Finalizing page optimization ...

Route (app)
┌ ○ /_not-found
├ ○ /admin
├ ○ /admin/contents
├ ƒ /admin/contents/[id]/edit
├ ƒ /admin/contents/[id]/history
├ ƒ /admin/contents/[id]/preview
├ ○ /admin/contents/new
├ ○ /admin/login
├ ○ /admin/schedules
├ ○ /admin/trash
├ ƒ /api/v1/[...path]
├ ƒ /rss.xml
└ ƒ /sitemap.xml


○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

契约接缝：本次用户明确要求确认时保留完整原请求（含 Idempotency-Key）仅追加媒体确认字段，前端按此实现；API 草案通用规则“同键不同 body 返回 409”与这种确认扩展须由协调者/后端明确对齐，例如媒体确认 409 不固化失败键，或对同一目标稿允许显式确认扩展。已向协调者提出该接缝，未修改后端、未声称真实 API 已支持此语义。其余 API 第 10 节假设、未联真实 API/浏览器/服务端授权等风险保持第 4 节边界。

新的产品差异已单独提交 frontend reviewer 和协调者，不将 0d81060 的验收扩大为本轮；未创建、合并 PR 或部署。

## 10. 本期功能测试清单与生命周期页面补证（2026-12-08）

本轮基线 `ba146214b4e00bb1a36b503a5e127f148a92c574`，其产品代码已由 frontend reviewer 在 `msg_195d176ef9fe` 明确通过。该基线不是只有父级基础测试：保存控制器、字段、上传/发布、冻结确认和内容列表的测试均已存在于编辑线自有路径。本轮新增 `features/editor/lifecycle.test.tsx` 的 4 项页面级行为测试，不修改任何产品代码、共享文件或其他工作区；另仅更新本记录。

当前本期功能测试为 **6 个文件、48 项**，独立于共享基础的 26 项；本分支全量合计 13 文件、74 项：

| 请求的验证点 | 本期测试入口与实际行为 |
| --- | --- |
| 3 秒保存、连续输入、离线/恢复、409、401、dispose、旧响应/恢复稿 | `features/editor/save-controller.test.ts`，15 项；构造器注入 vi transport、隔离 jsdom Storage 和 online 函数，vi 假时钟控制防抖；验证本地输入、快照、副作用及请求顺序 |
| fields `{items}`、错误/空态、日期、技术栈 | `features/editor/fields.test.tsx` 6 项及 `editor.test.tsx` 的集合渲染测试；内容列表另有 `admin/contents/page.test.tsx` 1 项 |
| 上传 ready/failed/video、粘贴拖放、flush 后发布、SSR、恢复另存等 | `features/editor/editor.test.tsx`，19 项；真实组件/控制器通过隔离请求替身，验证表单、媒体引用、保存/发布顺序和失败保留 |
| 409 确认冻结 revision/body/key | `features/editor/media-confirmation.test.tsx`，3 项，发布/计划/访问设置各一路；刻意绕过 disabled 后确认仍重放原请求，保留较新本地正文 |
| 历史/回收站恢复及二次确认、计划仅受理 | 新增 `features/editor/lifecycle.test.tsx`，4 项：历史恢复缺媒体与确认、回收站恢复草稿与确认、永久删除 ID 匹配与原生二次确认且不删媒体、计划重试 pending 而非浏览器发布 |

新的生命周期测试实际渲染 HistoryPage/TrashPage/SchedulesPage，点击列表、恢复、永久删除和重试按钮；确认取消时无写请求，成功仅调用对应管理端点，检查 revision、幂等键和永久删除 confirmation.contentId。不是仅验证 helper 定义存在。

以下是本 worker 在 `D:/orca/workspaces/my-blog/frontend-editor/frontend/app` 运行本期测试的 **verbose 完整原始输出**，逐条列出测试名称和结果；实际命令为 `npm test -- src/features/editor src/app/admin/contents/page.test.tsx --reporter=verbose`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run src/features/editor src/app/admin/contents/page.test.tsx --reporter=verbose


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app

 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > waits 3 seconds after the last input and sends the latest snapshot with revision 8ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > does not overwrite newer typing or remove its snapshot when the first save resolves 2ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > coalesces input during an in-flight write without concurrent saves 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > preserves title, optional fields and nested project values on partial or missing workingCopy responses 2ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > freezes on 409 and never overwrites remote even when text changes again 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > keeps an offline snapshot and checks remote revision before reconnect writes 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > does not retry reconnect when the remote revision advanced 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > reconciles a timed-out save that committed without repeating the write 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > reconciles timeout before retrying an uncommitted write 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > published editing only saves the working copy and preserves live version and true createdAt 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > offers recovery without automatically saving; an old baseline freezes on restore 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > 401 and unmount preserve recovery but do not recreate drafts after logout 1ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > clears matching recovery on successful lifecycle accept and on copy 0ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > never clears a newer recovery snapshot written by another tab, even with identical text 0ms
 ✓ src/features/editor/save-controller.test.ts > serial autosave and recovery > loads the latest working copy after an explicit conflict resolution and clears only the replaced recovery 1ms
 ✓ src/features/editor/fields.test.tsx > keeps the last typed technology stack on blur and filters empty entries before saving 60ms
 ✓ src/features/editor/fields.test.tsx > allows typing a separator without removing it from the technology input 22ms
 ✓ src/features/editor/fields.test.tsx > reports partially entered Beijing dates locally and does not emit an invalid working copy 49ms
 ✓ src/features/editor/fields.test.tsx > catches invalid date conversion and allows a corrected value without an unhandled event error 15ms
 ✓ src/features/editor/fields.test.tsx > disables unavailable organization controls and preserves selected IDs when saving other text after request failures 47ms
 ✓ src/features/editor/fields.test.tsx > shows loading and empty organization states without treating collection envelopes as arrays 39ms
 ✓ src/app/admin/contents/page.test.tsx > renders category and tag collection envelopes and sends the selected filters to the contents endpoint 211ms
 ✓ src/features/editor/editor.test.tsx > SSR renders a loading placeholder without window or browser storage 12ms
 ✓ src/features/editor/editor.test.tsx > mounts the editor after the first client render and keeps controller/input on same-ID rerender 70ms
 ✓ src/features/editor/lifecycle.test.tsx > restores trash only after confirmation and reports draft without publishing 131ms
 ✓ src/features/editor/lifecycle.test.tsx > requires the exact content ID and a second confirmation before permanent deletion, never deleting media 55ms
 ✓ src/features/editor/lifecycle.test.tsx > shows historical missing media and restores a published item only into its working copy after confirmation 78ms
 ✓ src/features/editor/lifecycle.test.tsx > shows schedule retry acceptance as pending and never publishes from the browser 48ms
 ✓ src/features/editor/editor.test.tsx > renders management category/tag collection envelopes and permits an untitled note 126ms
 ✓ src/features/editor/editor.test.tsx > sends save through the shared API with only workingCopy and revision 1ms
 ✓ src/features/editor/editor.test.tsx > rejects incomplete public-media evidence including bare IDs, empty reasons and mixed invalid lists 1ms
 ✓ src/features/editor/editor.test.tsx > normalizes Beijing minutes and seconds with an explicit +08:00 offset 1ms
 ✓ src/features/editor/media-confirmation.test.tsx > publish confirms the exact rejected request despite later local typing 220ms
 ✓ src/features/editor/editor.test.tsx > blocks publication when a selected upload fails, without ever uploading video 113ms
 ✓ src/features/editor/editor.test.tsx > waits for server processing readiness before inserting a stable media reference 8ms
 ✓ src/features/editor/editor.test.tsx > turns endlessly processing uploads into a recoverable failure after 3 minutes 5ms
 ✓ src/features/editor/editor.test.tsx > preserves editor text when upload network requests fail 54ms
 ✓ src/features/editor/editor.test.tsx > history and trash restore call only restore endpoints and never publish 1ms
 ✓ src/features/editor/editor.test.tsx > warns on beforeunload and cancels an internal anchor navigation with unsaved work 3ms
 ✓ src/features/editor/media-confirmation.test.tsx > schedule confirms the exact rejected request despite later local typing 172ms
 ✓ src/features/editor/media-confirmation.test.tsx > access confirms the exact rejected request despite later local typing 142ms
 ✓ src/features/editor/editor.test.tsx > saves published edits first, then explicitly publishes the saved revision while preserving the old publication date 87ms
 ✓ src/features/editor/editor.test.tsx > requires an explicit public-media confirmation and locks the request snapshot until confirmed or cancelled 98ms
 ✓ src/features/editor/editor.test.tsx > never stores an access password in the browser recovery snapshot 34ms
 ✓ src/features/editor/editor.test.tsx > preview waits for the saved revision and uses only the admin preview endpoint without public reads 86ms
 ✓ src/features/editor/editor.test.tsx > pasted images and dropped attachments enter the same upload queue and insert stable references 72ms
 ✓ src/features/editor/editor.test.tsx > copies recovered conflicting text into a new draft before navigating, without publishing or copying lifecycle state 51ms
 ✓ src/features/editor/editor.test.tsx > blocks publication for an invalid date while still allowing valid body text to be saved 61ms

 Test Files  6 passed (6)
      Tests  48 passed (48)
   Start at  00:14:51
   Duration  5.17s (environment 59%, import 29%, tests 10%, transform 1%)
```

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

本分支 `npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run


 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-editor/frontend/app


 Test Files  13 passed (13)
      Tests  74 passed (74)
   Start at  00:15:00
   Duration  6.50s (environment 66%, import 26%, tests 6%, transform 1%)
```

本轮只有测试与记录，未重复构建；不变产品的成功构建原始输出在第 9 节。没有将 typecheck/build 当作功能证据，上方 48 项行为测试另列证明其有限边界。

明确未覆盖项：真实 API 的 revision/CSRF/幂等/媒体权限/发布原子性；真实文件上传与断网；浏览器、输入法、读屏及全视口视觉；服务器历史第 31 版淘汰和回收站第 30 天清理；历史/回收站所有 401/404/409/422/超时组合的逐项页面测试；真实服务器计划到时执行及恢复原子性。本次页面替身不能证明这些服务端行为；同键追加 confirmPublicMediaIds 的技术接缝仍待协调者/后端核对，不能因 reviewer 通过前端就宣称已支持。第 4/9 节其余 API 第 10 节假设不变。

admin/public 所有权：只读可见 admin 分支已有 `features/admin/admin.test.tsx`，包括 useWrite、taxonomy、媒体删除、资料/网站字段、恢复令牌/过期/二次确认和 audit 字段过滤；public 分支已有 `components/public/dates.test.tsx`。这里只确认测试文件存在，不借用其运行结果、不替其验收；已把用户本次证据清单交父会话，要求对应所有者提供本分支原始输出并在最终集成 SHA 验证 publicDate 的 reader/home/card 一致性。本编辑线不修改其他工作区。
