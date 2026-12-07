# 公开前端实现与审查交接

日期：2026-12-07。公开子工作区实现完成；只作为集成候选，不代表整站、真实 API 或安全验收完成。未创建 PR、未合并主线、未部署。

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
