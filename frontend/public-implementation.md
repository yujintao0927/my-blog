# 公开前端实现与审查交接

日期：2026-12-07。公开子工作区实现完成；只作为集成候选，不代表整站、真实 API 或安全验收完成。未创建 PR、未合并主线、未部署。

最新预审修订代码为 `55df9d8ce1e5aabf23eb4e42e39a025f3b979d07`，检查及逐项回复见第7节；指定reviewer已在消息 `msg_1f2ccc3b33c7` 明确通过本次public子工作区复核，取代先前 `60ac1a3`。最终集成仍须完成同fixture跨端测试并独立复核，不能据此放行整站PR。

中文文案完整性检查及回归脚本随后在 `72ad39229fc9d41acec3c27e3955ddf921a6e3eb` 提交，只增加开发检查和测试，不修改上述产品行为；最新93项检查输出见第9节。

后续组件级北京时间回归为 `1e636d866463c9785137bd24e84b68729b45ad07`，仍只增加测试，不修改产品代码；最新97项检查与构建结果见第10节。

## 1. 基线、提交与差异

- 工作区：`D:/orca/workspaces/my-blog/frontend-public`；分支 `yujintao0927/frontend-public`。
- 主线基线 `7477de3`；派发基础前端 `76c8e05`。
- `87a9e65`：公开路由、桌面与保护阅读实现。
- 按协调者明确授权，合入共享 `1c6eb26b62d4cad185bca5539a4b0be83d2e9f2c`；合并提交 `b2d1eee`，没有冲突。
- 完整待审代码提交：`60ac1a3d604b65549ad95847b26f3a9a4f730988`。本文件为随后追加的交接证据，最终分支 SHA 由 worker_done 和 Git 记录给出。
- 公开代码差异：`git diff 1c6eb26..60ac1a3 -- frontend/app/src/app/\(public\) frontend/app/src/components/public 'frontend/app/src/lib/public*'`；PowerShell 可直接引用完整目录参数 `"frontend/app/src/app/(public)"`。
- 自己编写的文件仅在 `(public)/**`、`components/public/**`、`lib/public*.ts[x]` 和本文件；共享文件变化来自获准合入的基础提交。构建自动改写的 `next-env.d.ts` 已恢复，没有作为公开实现提交。

## 2. 实际实现

- `/`、`/articles`、`/notes`、`/projects`、`/contents`、`/c/[slug]`、`/series`、`/series/[id]`、`/about`；统一公开布局及 loading/error。公开路由强制动态，禁用公共缓存。
- 首页读取 `/site`、`/profile`、精选 `/contents`，以及启用分区指定 ID 的 `/contents/{id}` 公开元信息；不读正文。按分区顺序和显式项目顺序展示，精选首批按 API featuredOrder，超出首批的显式选项仍以真实元信息和服务端分区顺序展示。未配置内容显示空态，失败显示错误与重试。
- 保留原 `desk-scene.png`、prototype.css 的锚点、系统字体、纸色与石墨蓝灰，900px 起桌面、899px 以下纵向。笔记本翻页与最近索引联动；电脑保持“概览 / 设计 / 进展”，预览只用公开摘要、封面及发布日期/更新时间。完整结构化项目内容只在阅读页授权打开后显示。
- 照片入口链接实际选中内容，正文图片查看复用共享 Markdown；没有独立相册、虚构履历或示例正文回退。
- 各公开页服务端先取首屏 seed；列表、专题页面对 useSearchParams 使用 Suspense。hydration 不重复请求同一 seed，也不闪回空态。失败 seed 可重试；客户端查询有 AbortController 和旧响应隔离。
- 分类、标签、年份、类型、关键词及页码保存在 URL；改变筛选重置页码，标签使用重复 tagIds。只向服务端发送 q，不本地扫描摘要/正文。指定类型使用 pinnedOrder，混合归档使用 publishedAtDesc。无标题短记录用中性“查看短记录”入口。
- 稳定地址服务端先 `/links/resolve?slug=`，旧地址 permanentRedirect，404 notFound；其后取公开元信息，只有 locked=false 才取线上正文。SSR HTML 包含可读 Markdown；锁定页不含正文或受保护媒体。分享元信息只选择公开标题、摘要、封面和 canonical，不从正文生成。
- 本地 canonical 目标严格限制为 `/c/单段slug`。外链统一 safeUrl。相对分享图只有显式 `SITE_ORIGIN` 时转成绝对地址；未提供时省略相对 OG 图片和绝对 OG URL，不猜测生产域名。普通公开封面仍可以使用同源地址。
- 解锁 POST 密码，只保留服务端 Cookie 凭证；随后重读元信息与正文。403、读取404、媒体错误、到期均清除已打开正文与媒体；404显示不可用而非密码表单。锁定状态不请求 body/reads。reads 在正文打开后发出，组件内一次；管理员排除与短窗去重由后端完成。
- 已打开内容在获得焦点、恢复可见与可见期间每60秒重新验证；隐藏时清掉正文。已知 unlock expiresAt 精确设到期计时。没有新增推送接口，因此远端改密在前述验证或资源拒绝时发现；不能承诺远端变更瞬间清除已经交付浏览器的字节。
- 阅读页提供实际 Markdown 目录、普通/专题上下篇、相关卡片、专题目录及完整专题入口。专题目录只读公开卡片，不解锁成员。
- About 仅显示共享 PublicProfile 返回的公开字段、顺序经历；下载入口固定 `/api/v1/resume/download` 且只在 resumeDownloadEnabled=true 时出现。最终下载开关必须由服务端校验。
- 共享 `site-profile-contracts.ts` 对齐后端只读文档 `5032cba:backend/api/integration-shapes.md`，没有合入后端变化。`homeSections` 仅读 id/enabled/items；联系人 label/value；经历 type/startDate/endDate/organization/description；没有旧别名兼容。可选资料先经集中投影，畸形可选数组安全忽略，未知字段不成为个人事实。公开卡片/SSR元信息剔除管理字段。

## 3. 本工作区实际检查与原始输出

运行目录均为 `D:/orca/workspaces/my-blog/frontend-public/frontend/app`，除明确写出的 Git/浏览器命令。测试只使用 Vitest 中隔离的 fetch stub 和 Next 请求上下文 stub；生产中没有 mock API 或假密码。

`npm ci`：

```text
added 217 packages, and audited 218 packages in 26s
112 packages are looking for funding
found 0 vulnerabilities
```

最终行为测试 `npm test`：

```text
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-public/frontend/app

 Test Files  12 passed (12)
      Tests  68 passed (68)
   Start at  23:47:39
   Duration  6.31s (environment 75%, import 19%, tests 4%, transform 1%, worker 1%)
```

其中公开新增42项、基础共享26项。公开测试覆盖锁定SSR无正文/媒体、已保存正文SSR、首页/关于/列表/专题SSR、旧址永久跳转与404、503、公开元信息投影、危险URL、UTC到上海日期、筛选编码及重复标签、URL页码重置、旧请求取消、seed无重复fetch、无标题记录、坏图占位、成功解锁、错误密码/429、到期/改密/正文403/图片错误清除、reads404/重读404不可用。没有以这些 stub 证明服务端权限。

`npm run typecheck`，exit 0：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

最终 `npm run build`，exit 0：

```text
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 50ms
  Creating an optimized production build ...
✓ Compiled successfully in 483ms
  Running TypeScript ...
  Finished TypeScript in 2.4s ...
  Collecting page data using 17 workers ...
  Generating static pages using 17 workers (0/4) ...
  Generating static pages using 17 workers (1/4)
  Generating static pages using 17 workers (2/4)
  Generating static pages using 17 workers (3/4)
✓ Generating static pages using 17 workers (4/4) in 238ms
  Finalizing page optimization ...

Route (app)
┌ ƒ /
├ ○ /_not-found
├ ƒ /about
├ ○ /admin
├ ○ /admin/login
├ ƒ /api/v1/[...path]
├ ƒ /articles
├ ƒ /c/[slug]
├ ƒ /contents
├ ƒ /notes
├ ƒ /projects
├ ƒ /rss.xml
├ ƒ /series
├ ƒ /series/[id]
└ ƒ /sitemap.xml

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

`git diff --check` 通过。中途一次从仓库根目录误运行 npm，返回 ENOENT，已改到正确 app 目录；两处竞态夹具曾因使用旧的 `{title}` 响应而失败，改为契约的 `{items:PublicCard[]}` 后全量通过，没有放宽断言。Orca 默认终端是 cmd，最初 PowerShell Set-Location 启动命令失败，随后改为 `npm --prefix .../frontend/app run start -- --port 4318` 并成功启动。

## 4. 真实运行与浏览器证据

无 API_ORIGIN 的生产构建启动在 `http://127.0.0.1:4318`，Orca browser page ID `f5ef3c82-aaac-4735-a39b-57b24b4ee73b`。没有往生产页面注入样例业务数据。

实际命令：`orca viewport --page <id> --width <宽度> --height 1058 --json`，随后 `orca eval --page <id> --expression 'JSON.stringify({width:innerWidth,scroll:document.documentElement.scrollWidth})' --json`。原始结果（均为服务不可用首页）：

```text
{"width":320,"scroll":320}
{"width":390,"scroll":375}
{"width":768,"scroll":753}
{"width":899,"scroll":899}
{"width":900,"scroll":900}
{"width":1037,"scroll":1037}
{"width":1487,"scroll":1472}
```

这些视口未出现横向溢出。曾实际查看1487px桌面和390px手机截图，确认原底图、物件锚点、纵向纸页、可用导航与错误提示；截图为Orca临时文件，未提交。最终代码的浏览器再次加载确认服务失败显示错误、不混淆为成功空内容。

实际打开 `/articles?q=hello&tagIds=one&page=2`，标题“长文章 · 我的桌面”，关键词输入值 hello，筛选/重试与导航仍可用。服务不可用时分类/标签/年份各自显示请求错误。

`curl.exe -s -I http://127.0.0.1:4318/` 及 `/articles` 均返回：

```text
HTTP/1.1 200 OK
Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate
Content-Type: text/html; charset=utf-8
```

首页图像预加载仅 `</assets/desk-scene.png>; rel=preload; as="image"; fetchpriority="high"`。`curl.exe -s -I http://127.0.0.1:4318/api/v1/site`：

```text
HTTP/1.1 503 Service Unavailable
cache-control: no-store
content-type: application/json
```

## 5. 第10节假设、未覆盖与下一步

- API仍为草案，没有真实服务。q匹配、标签交集、置顶/精选排序、总数、400/403/404/429、CSRF、Cookie七天与改密失效、媒体原图/派生图/HEAD/Range、公开复用、下载开关、管理员reads排除、去重和撤下全渠道失效均待真实后端验证。
- `SITE_ORIGIN` 是可选、显式部署配置，未设置不会猜测域名。生产API_ORIGIN/真实SITE_ORIGIN尚未提供。
- 列表默认pageSize20、q最大100字符、pinnedOrder类型排序沿API建议；不是擅自确认产品细则。精选首页首批pageSize100，显式配置的额外项目/条目独立取元信息。专题页有分页；阅读页专题目录先取100条并提供完整专题分页入口。
- 项目正文及background/responsibility/result分段均按返回字段显示；后端如何避免重复编辑仍需遵循草案第10节。不虚构项目技术栈、设计过程或进度。
- 外部视频点击加载与图片portal由共享Markdown负责；平台白名单、保护边界和真实长内容需集成验证。
- 未做有真实内容的全视口截图对比、读屏、200%缩放、长文/超长标题/大量标签/低网速/真实图片比例的浏览器验收。已有无服务布局检查不能替代这些验收。
- 前端观察到失效后会清DOM和媒体，已交付用户设备的字节无法撤回；远端变更没有推送能力，最长到下一次60秒验证或焦点/媒体错误时发现。服务端每次文件授权与禁缓存是实际保护前提。
- 集成方合入本分支后应重跑 typecheck/test/build，并向指定reviewer提供最终集成SHA。公开线不自行创建PR。

## 6. 指定审查者结论（原样边界）

指定UI reviewer `3de70218-21f6-4664-a658-62d7a51361e5` 于消息 `msg_e451fe0ced20` 明确接受 `60ac1a3`，无公开子工作区阻断项；这是代码审查的集成候选通过。其要求必须原样带入最终材料的边界：

> 本通过仅限 public 子工作区代码；admin 模块尚未合入此分支，整站集成未完成。
>
> 未联真实 API，未做浏览器/读屏/全视口视觉验收；服务端筛选、缓存、真实媒体权限仍由后端/联调验证。
>
> 集成时不得把 Home/About 回退到 type/kind/projectIds/url/title/period 等旧猜测字段，不得移除 404/reads/SSR/竞态测试。

reviewer自身未做浏览器验收；本worker的有限无服务浏览器检查见上节。跨端reviewer和最终集成验收仍由协调者管理。本次使用 orchestration / orca-cli 技能进行收发与浏览器检查，技能入口为 `C:/Users/28795/.agents/skills/orchestration/SKILL.md` 和 `C:/Users/28795/.agents/skills/orca-cli/SKILL.md`。

## 7. 后续预审逐项核验与修订

本轮用户转来的预审以 `76c8e05` 为基线，其中一些描述来自较早的未完成阶段。当前代码已经过 `60ac1a3` 的公开子工作区审查；本轮核验当前实现后，只补实际剩余缺口，没有重复修改父工作区或共享文件。

### 工作区、提交及差异

- 工作区/分支仍为 `D:/orca/workspaces/my-blog/frontend-public` / `yujintao0927/frontend-public`。
- 功能主线基线 `7477de3`，派发基线 `76c8e05`，已获准合入共享基线 `1c6eb26`。
- 最新待审代码：`55df9d8ce1e5aabf23eb4e42e39a025f3b979d07`。
- 本轮代码 diff：`git diff ef5a709..55df9d8`，7文件、62行新增/9行删除，范围只有 public.ts/public-server.ts 及其测试、public/cards.tsx、public/reader.tsx、public/public.test.tsx。
- 全部公开实现 diff 仍可从 `git diff 1c6eb26..55df9d8` 审查。随后交接文档提交只改本文件，最终文档SHA在回报消息中提供。

### 七项预审处理

1. **SSR / Suspense**：已在此前 `60ac1a3` 实现，未倒退。首页、About、ContentList、SeriesList都有 async Server Page 先读公开首屏seed，交互组件虽是Client Component，仍使用seed在SSR输出内容。含useSearchParams的列表与专题页面有Suspense，公开layout强制dynamic；当前构建再次通过。阅读页单独服务端解析地址/元信息/正文，locked=true不取正文。现有SSR测试与失败seed/无重复hydrate请求/竞态测试保留。
2. **canonical绝对同源地址**：API原文只列canonicalUrl，没有冻结相对或绝对形式，不能声称已确认“只返回相对地址”。本次兼容相对`/c/...`及显式`SITE_ORIGIN`同源的绝对http/https地址，统一归一化为本地`/c/...`路径；拒绝异源、携带用户名密码、query/hash或非法路径的目标。没有SITE_ORIGIN时不能推断绝对地址同源，仍拒绝；不把独立API_ORIGIN当站点域名。新增纯函数和server resolve回归，验证跨源不发生跳转。
3. **专题完整目录**：此前已有阅读页前100条公开卡片及完整专题页入口。本次补阅读页内目录分页，可在正文仍锁定时直接翻阅全部公开成员；分页首尾禁用，成员仍保持逐篇密码，不请求任何成员正文。专题内上下篇继续走`navigation?seriesId=`。新增101条成员分页边界场景，确认切至第二页、下一页禁用且无body请求。
4. **首页形状/顺序**：已在此前合入共享`site-profile-contracts.ts`，对应后端技术对齐文档`5032cba:backend/api/integration-shapes.md`；只读`id/enabled/items`，没有type/kind/contentIds别名。公开投影在public.ts集中处理。启用分区与显式项目顺序来自服务端site；精选取`contents?featured=true&sort=featuredOrder`，不在客户端另外存维护一份精选集合/顺序；超出首批100项的显式配置按服务端公开分区顺序补足。该超大集合的最终选取/排序协作仍属§10真实联调项。
5. **无标题、alt、tags**：“查看短记录”只是无标题记录的中性阅读入口/可访问标题，不写回内容、不从正文取标题，不补虚构封面/摘要；原测试保留。封面有公开字段生成的替代文本及坏图占位；正文图alt由共享Markdown读取作者Markdown。本轮Card另外对缺省/非数组tags按空标签显示，覆盖未经过公开投影的navigation/series卡片，新增组件回归。
6. **测试及搜索边界**：保留锁定→解锁→正文403回锁、改密/到期、公开404、非法条件、分页、SSR元信息及构建测试；本次另补SSR元信息可读但正文403时的回锁测试。前端只编码/发送q，显示“仅搜索标题、类型名称和标签”，不实现本地摘要/正文扫描；**服务端是否只匹配这三类字段尚未用真实API验证**，不能用fetch stub冒充真实搜索/权限验收。
7. **门禁与未联调**：新代码SHA需重新提交指定reviewer，先前60ac1a3的子工作区通过不代表55df9d8已获接受。未创建/合并PR，未自行合并回frontend；向develop ZCode reviewer及父会话回报后等待明确验收。

### 本轮实际原始输出

运行目录：`D:/orca/workspaces/my-blog/frontend-public/frontend/app`。

先增加三项回归后运行 `npm test -- src/lib/public.test.ts src/components/public/public.test.tsx`，修复前实际失败：

```text
Test Files  2 failed (2)
     Tests  3 failed | 31 passed (34)
normalizes an absolute same-origin canonical without trusting another host:
  expected undefined to be '/c/hello'
renders a public card when the API omits optional tags:
  TypeError: Cannot read properties of undefined (reading 'map')
paginates the full series directory inside the locked reader without opening members:
  Unable to find an accessible element with the role "button" and name "下一页"
```

补实现后，同一命令实际通过34项；再补server resolve/SSR正文403两项并跑全量。中途新测试用getMockImplementation的联合类型导致TS2349，明确回调类型后重跑，没有改断言或关闭类型检查。

最终 `npm test`，exit 0：

```text
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-public/frontend/app

 Test Files  12 passed (12)
      Tests  73 passed (73)
   Start at  23:55:48
   Duration  6.31s (environment 75%, import 20%, tests 4%, transform 1%)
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
✓ Running next.config.ts took 47ms
  Creating an optimized production build ...
✓ Compiled successfully in 310ms
  Running TypeScript ...
  Finished TypeScript in 1852ms ...
  Collecting page data using 17 workers ...
  Generating static pages using 17 workers (0/4) ...
  Generating static pages using 17 workers (1/4)
  Generating static pages using 17 workers (2/4)
  Generating static pages using 17 workers (3/4)
✓ Generating static pages using 17 workers (4/4) in 194ms
  Finalizing page optimization ...

Route (app)
┌ ƒ /
├ ○ /_not-found
├ ƒ /about
├ ○ /admin
├ ○ /admin/login
├ ƒ /api/v1/[...path]
├ ƒ /articles
├ ƒ /c/[slug]
├ ƒ /contents
├ ƒ /notes
├ ƒ /projects
├ ƒ /rss.xml
├ ƒ /series
├ ƒ /series/[id]
└ ƒ /sitemap.xml

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

### 仍未覆盖及风险

第5节真实API、安全与视觉限制全部保留。本轮没有新跑真实HTTP/浏览器验收，也没有实现真实API。测试只验证前端请求/渲染/清除/分页行为，真实Cookie7天、服务端三字段搜索、媒体鉴权、缓存失效、排序与未发布404统一性仍待联调。SITE_ORIGIN必须由部署者提供真实站点源，未配置时绝对canonical保持失败关闭。父工作区最终集成测试及同一fixture的管理/公开配置闭环继续由父会话负责，本轮没有修改其共享文件。

## 8. 资料/首页公开投影确认（2026-12-08）

用户再次提出跨工作区形状风险后，已对照当前public About、父区admin `profilePayload` / `sitePayload`、共享`site-profile-contracts.ts`，以及后端固定记录 `5032cba:backend/api/integration-shapes.md`。这是已有明确技术约定，并非“可能后端会转换”的假设；它仍不等于已实现/联调的业务API。

| 管理输入 | 后端公开投影职责 | 当前公开消费者 |
| --- | --- | --- |
| `fields.contacts`、`fields.socialLinks`: `{label,value,visible}[]`，另有分组`visibility` | 分组关闭时省略整个公开字段；分组开启时过滤不可见项，保留原顺序，移除visible，只输出`{label,value}[]` | About直接读label/value；只有safeUrl(value)接受时生成链接，否则按纯文本显示；不读url别名 |
| `experiences`: `{type,startDate,endDate,organization,description,visible}[]` | 过滤不可见项，保持原字段及顺序，移除visible | About从type显示教育/实习/工作名称，并显示实际startDate/endDate；不读title或period别名 |
| `fields.avatar`: 媒体ID | 根据公开用途解析为公共Media，不能暴露内部存储字段 | About读取公开Media.url并校验协议 |
| 其他`fields`标量及`visibility` | 只把允许公开的标量放到公开profile顶层，整体隐藏字段直接省略 | About仅渲染公开顶层昵称/简介/所在地，不把管理fields当公开对象 |
| `homeSections`: `{id,enabled,contentIds}[]` | 从当前已发布版本生成`{id,enabled,items:PublicCard[]}[]`，过滤草稿/撤下/回收站，保持公开项目相对顺序；禁用模块不能带内容数据 | Home使用id/enabled/items；不读type/kind/projectIds，也不把管理contentIds当公开响应 |

模块标识统一为 `articles/notes/projects/featured`，管理与公开类型分开命名而共用同一份契约文件。联系人/经历业务字段没有改名，真正的转换是可见性过滤、去除管理标志与头像/内容ID的公共资源投影。

核验时父区settings已使用共享AdminSite和contentIds，Taxonomy直接读取非分页`/admin/categories`、`/admin/tags`。public区About自60ac1a3起已经按上述共享字段消费；本次没有再写一套兼容别名或修改父区文件。

父会话已收到消息 `msg_596b14e18843`（真实sitePayload→Home消费者的同fixture集成门禁）与 `msg_a8f2ccbed514`（同fixture追加profilePayload→About：公开/隐藏字段、联系人/社交链接、经历、顺序与安全href）。该集成测试必须使用管理保存输出驱动隔离的投影响应，再交真实公开组件断言；不能把独立手写的另一份公开对象或ID数组断言当成两端闭环。本public分支没有admin实现，不跨目录改其测试。父区是否已完成测试和最终SHA，由父会话交付原始输出并由指定reviewer验收。

本节仅做源码/契约复核与交接，没有重复运行未变动的行为测试。代码仍为已复核的55df9d8；工作区中reviewer构建产生的next-env.d.ts自动变化恢复后不提交。最近一次推送被远端`remote rejected (failed)`拒绝，55df9d8及后继文档提交保留本地；不得把旧远端ef5a709当成本轮最新代码。

## 9. 中文文案阻断核验与防回归检查（2026-12-08）

用户指出的问号损坏确实发生在早期未完成编辑阶段，现行待审产品代码已经恢复。此次逐一用UTF-8读取layout/error、全部公开页面metadata与ContentList标题、About头像alt、Series封面alt，当前均为中文；没有把已正确的文案重写为另一套，也没有做无关全文件重排。

- 导航：站点导航、桌面、文章、短记录、项目、归档、专题、关于。
- 页面：桌面、长文章、短记录、项目作品、搜索与归档、系列专题、关于；详情元信息失败回退“内容”。
- 错误页：“内容暂时无法加载”“内容服务暂不可用，请稍后重试。”。
- About alt：昵称或“作者”加“的头像”；Series alt：实际名称或“专题”加“的封面”。

新增检查提交 `72ad39229fc9d41acec3c27e3955ddf921a6e3eb`，仅两个文件：

- `frontend/app/src/lib/public-copy-check.ts`：独立可执行、开发专用脚本，不被产品路由引用。严格UTF-8解码整个`app/(public)`、`components/public`及`lib/public*.ts[x]`的非测试源码，并拒绝替换字符。用TypeScript AST检查字符串、JSX文本及模板片段中仅由半角/全角问号组成的损坏文字，不将`??`、`?.`操作符误判；单个URL查询前缀模板`?`按查询代码识别，不作为用户文案。
- `frontend/app/src/lib/public-copy.test.ts`：20项检查，包括故意构造损坏字符串/JSX/模板时必须报错、合法查询与操作符不误报、全公开源码扫描，以及13个已确认文件中的关键中文文案。损坏夹具在运行时构造，源码中不留下可能被误认为产品文字的问号占位。自动包含在现有npm test，不改共享package或新增依赖。

运行目录：`D:/orca/workspaces/my-blog/frontend-public/frontend/app`。提交前实际执行：

```text
> node --experimental-strip-types src/lib/public-copy-check.ts
Public copy check passed: 23 UTF-8 source files; no question-mark-only literals or replacement characters.

> npm test
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-public/frontend/app

 Test Files  13 passed (13)
      Tests  93 passed (93)
   Start at  00:04:25
   Duration  5.65s (environment 69%, import 25%, tests 4%, transform 2%)

> npm run typecheck
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit

> npm run build
> my-blog-frontend@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 82ms
  Creating an optimized production build ...
✓ Compiled successfully in 554ms
  Running TypeScript ...
  Finished TypeScript in 2.2s ...
  Collecting page data using 17 workers ...
  Generating static pages using 17 workers (0/4) ...
  Generating static pages using 17 workers (1/4)
  Generating static pages using 17 workers (2/4)
  Generating static pages using 17 workers (3/4)
✓ Generating static pages using 17 workers (4/4) in 327ms
  Finalizing page optimization ...
```

构建的公开/管理基础路由表与第7节相同，exit 0；typecheck/test/独立脚本均exit 0。仓库根目录执行 `git grep -n -F '???' -- 'frontend/app/src/app/(public)' frontend/app/src/components/public frontend/app/src/lib` 没有命中；`git diff --check` 通过。检查开发期间修正了单个查询`?`的误报及测试文件路径的Vite URL转换问题，未关闭任何有效检查，也未改产品文案以迎合检查。

本次没有新增真实API或浏览器验收，既有联调/安全/全视口限制及同fixture最终集成门禁不变。新增检查和文档仍需交给指定reviewer及父会话纳入最终集成验证；不自行创建PR、合并或部署。

## 10. 北京时间跨组件一致性回归（2026-12-08）

用户反馈Reader/Home仍截取原始ISO字符串后，实际核验本分支当前源码：Reader的publishedAt/updatedAt、Home笔记本publishedAt及项目publishedAt/updatedAt均已经调用publicDate；recent-index是`publicDate(card.publishedAt).slice(5)`，先按Asia/Shanghai换日再取月日。`cards.slice(0,3)`只是取最近索引的条目数量，不是日期处理。此次没有对已正确的产品代码重复改写。

新增测试提交 `1e636d866463c9785137bd24e84b68729b45ad07` 只有 `components/public/dates.test.tsx` 一个文件。用同一份UTC时间fixture实际渲染真实组件，检查：

1. Card：`2026-12-07T20:00:00Z`的可见日期为`2026-12-08`；time.datetime保留原始机器可读RFC3339值。
2. Reader SSR：发布日期为`2026-12-08`，`2026-12-08T20:00:00Z`更新时间为`2026-12-09`。
3. Home SSR：笔记本发布日期为`2026-12-08`，最近索引月日为`12-08`。
4. Home真实交互：点击“进展”后，项目发布时间/更新时间显示`2026-12-08`/`2026-12-09`；已有server seed，不发生API请求。

若回退为原始ISO的slice，这些断言将显示12-07/12-08而失败；测试覆盖真实组件，而非仅重测publicDate函数。只用隔离测试数据，没有往生产内容添加样例。

实际运行目录 `D:/orca/workspaces/my-blog/frontend-public/frontend/app`：

```text
> node --experimental-strip-types src/lib/public-copy-check.ts
Public copy check passed: 23 UTF-8 source files; no question-mark-only literals or replacement characters.

> npm test -- src/components/public/dates.test.tsx
> vitest run src/components/public/dates.test.tsx
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  00:07:05
   Duration  1.97s (environment 48%, import 42%, tests 6%, transform 4%)

> npm run typecheck
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit

> npm test
> my-blog-frontend@0.1.0 test
> vitest run
 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend-public/frontend/app
 Test Files  14 passed (14)
      Tests  97 passed (97)
   Start at  00:07:20
   Duration  5.35s (environment 74%, import 21%, tests 4%, transform 1%)

> npm run build
> my-blog-frontend@0.1.0 build
> next build
▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 38ms
  Creating an optimized production build ...
✓ Compiled successfully in 435ms
  Running TypeScript ...
  Finished TypeScript in 1821ms ...
  Collecting page data using 17 workers ...
  Generating static pages using 17 workers (0/4) ...
  Generating static pages using 17 workers (1/4)
  Generating static pages using 17 workers (2/4)
  Generating static pages using 17 workers (3/4)
✓ Generating static pages using 17 workers (4/4) in 173ms
  Finalizing page optimization ...
```

以上命令均exit 0，构建路由与第7节相同。连续三个问号的git grep仍无命中，UTF-8/中文检查20项已包含在97项中；指定reviewer已在 `msg_b0665651f912` 明确复核通过72ad392的检查增量，不能继续把早期问号文件当成当前分支状态。此新增日期测试需与最终集成一起交指定reviewer；真实API/完整浏览器和同fixture跨端门禁没有因此结案。
