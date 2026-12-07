# frontend 最终集成待审材料

## fac66ca 后复核增量

reviewer 在 fac66ca 发现首页仍逐条请求全部 section item，而 Home 已直接消费 items。新增实际服务端 Page 回归，250张卡片时先复现253次请求，修复后严格为 `/site`、`/profile`、独立 featuredOrder 集合3次，没有任何逐条详情或正文请求。删除 page 的 selection 拉取/传参、Home selection 入参以及已无调用者的 usePublicSelection，并清理实际跨端/日期/Home fixture 的旧字段。定向20项及typecheck通过，最终全量输出以最新待审消息为准。数据来源和DOM/视觉未变，既有截图仍适用。

用户关于 content-length 的实际 Next dev 复测更正已记录于 feedback-regressions.md：不再判为当前运行时必然截断/P0，而为防御性清理。保留实际 HTTP 压缩回归，并新增真实 Next production runtime 的 gzip/Brotli完整正文/HEAD/Origin回归，运行方法与结果见该记录和 app README。该脚本是隔离测试，不实现业务 API。

分支：`yujintao0927/frontend`。需求/UI/API 主线基线：`7477de34150435339804fdffdd141d9970ea7489`。待审 SHA 以随本记录发送的精确提交及最终原始检查输出为准；本文件不自行宣布验收通过。整体差异：`git diff 7477de3..<待审SHA>`，均为 `frontend/`，没有修改业务后端或原型。

## 收敛版本与差异范围

| 线 | 已复核子区版本 | 集成后的重点 |
| --- | --- | --- |
| admin | `20e7e26` | 组织/专题/媒体/资料/设置/账号/记录/维护；父区另修 settings 三类型内容选择、确认重放保留原 key |
| public | `1e636d8` + `469926f` | 后者为用户直接批准的 Home 重排具体修复，仅 home.tsx/public.css/home.test.tsx；父区保留重复 footer 隐藏、Reader reads/标题修复 |
| editor | `b56f229`，产品 `ba14621` | 三类创作、自动保存、生命周期与完整冻结请求重放 |

Home/设置的具体差异：`git diff b64ca64..HEAD -- frontend/app/src/components/public/home.tsx 'frontend/app/src/app/(public)/public.css' frontend/app/src/components/public/home.test.tsx` 为 Home 修复；settings 在 `1aafdd9`，可查看 `git show 1aafdd9 -- frontend/app/src/features/admin/settings.tsx`。集成新增/补强文件位于 `src/integration/`，共享 Markdown 修正在 components/markdown.tsx、lib/markdown-headings.ts、globals.css；后续如有新缺陷，以最终 SHA 的实际 diff 为准。

## 用户反馈闭环

- 同一 `contract-fixture.ts` 被实际 SettingsPage 保存请求、sitePayload、公开 siteProjection 和 Home 使用；另一份同模块 AdminProfile fixture 经实际 ProfileForm/profilePayload、文档约定的隔离投影桥及 About 消费。没有两侧各自手写互不相关响应。桥明确只用于测试，不是后端实现。
- site 测试涵盖管理控件实际移动/启用四类模块、项目 p2/p1 顺序和实际切换、关闭项目整个容器消失；公开分区仅 id/enabled/items，无 contentIds/projectIds/type/kind 别名，卡片的业务 type 字段仍保留。草稿/撤下/回收站项经桥过滤，关闭分区 items 为空。精选单独从 featuredOrder 获取，不用网站设置建立第二份排序源。
- profile 测试涵盖实际保存字段、经历顺序/日期/社交 href、整体分组 visibility 与条目 visible、头像媒体投影、简历开关；无 url/title/period 别名。
- StrictMode 下 SSR/hydration 标题 ID 与唯一 reads POST 已修复；多块标题自动隔离、显式 body/project 前缀、块内 hash 链接同步，包含数字后缀碰撞测试。图片 portal、关闭焦点及 console 检查保留。
- 实际 api + AdminShell + ContentEditor 的 401 测试证明文本在三秒保存之前已同步暂存，401 卸载后保留，新的成功会话校验后提示显式恢复；并非只测 clearLocalDrafts。主动退出按需求清理，过期保留。
- README 现有能力链接到真实代码与测试，真实 API/跨设备/Cookie/媒体权限/SEO 抓取为 planned。阅读样式涵盖标题、列表、引用、代码、表格、hr、链接及图片，宽内容在自身滚动。

## 浏览器证据与可复现条件

本地隔离 fixture：`BLOG_FRONTEND_TEST_FIXTURE=1`，127.0.0.1:3031；Next 测试进程 `API_ORIGIN=http://127.0.0.1:3031`、`SITE_ORIGIN=http://127.0.0.1:3173`，浏览器确实访问后者。测试服务从不作为产品兜底、没有真实账号/个人内容。截图是实际 Orca 浏览器输出，未生成或修改画面，带 Next 开发徽标；不是生产截图。

- [重排桌面 1440×1000](screenshots/home-reordered-desktop.png)：DOM projects/featured/notes/articles；实测 x/y 为 (52,423)/(728,423)/(52,1047)/(728,1047)，按行阅读顺序一致，scrollWidth=1425 ≤ innerWidth=1440。
- [重排手机 390×844](screenshots/home-reordered-mobile.png)：四分区 x=20，y=313/879/1487/1748，同顺序单列，scrollWidth=390。实际点击“进展”显示正确公开日期；键盘 focus+Enter “阅读项目”到 `/c/fixture-project`，fixture 请求记录没有该项目 body 请求。
- [关闭分区桌面](screenshots/home-disabled-desktop.png)、[关闭分区手机](screenshots/home-disabled-mobile.png)：fixture `/__test/home?order=articles,notes,featured,projects&disabled=projects,featured` 后仅 articles/notes，笔记本/电脑和其控件整体移除，手机无横向溢出。
- [阅读桌面](screenshots/reader-desktop.png)、[阅读手机](screenshots/reader-mobile.png)：实际重复格式化标题、目录、h4、嵌套/有序列表、引用、语法高亮、hr、六列表格、既有图片及长代码。手机 scrollWidth=390，table clientWidth=306/scrollWidth=541，长 pre clientWidth=306/scrollWidth=2863，均 overflow-x=auto。浏览器 console 无 hydration/非法嵌套错误；const 与 string 分别为 rgb(115,77,131) 与 rgb(51,108,76)。图片已有桌面资产仅作为明确测试插图。

以上是两种视口和部分真实键盘/点击冒烟，不是全视口、全浏览器或读屏验收。锁定测试项目始终拒绝正文，不能证明真实七天 Cookie、改密失效或服务端媒体鉴权。

## 需求十六章映射

| 需求章 | 前端位置/验证边界 |
| --- | --- |
| 1 目标范围 | 公开路由 + /admin 认证壳，三类内容；无游客账号 |
| 2 Markdown/保存 | Markdown、SaveController、恢复与401/409/断网行为测试；真实断网/存储额度性能另验 |
| 3 发布/定时 | editor 发布/撤下/计划页，202仅受理；任务原子性与失败重试由真实服务验证 |
| 4 历史/回收站 | history/trash，恢复不发布、永久删除确认；30版/30天由后端执行 |
| 5 密码 | SSR锁定元信息、Reader按需解锁/403/404/过期清正文；真实媒体/Cookie未联调 |
| 6 组织筛选 | 非分页分类标签、公开列表/归档/搜索、重复tagIds；搜索服务端字段范围待联调 |
| 7 专题 | 管理混合成员排序/封面确认、公开专题/分页目录不取成员正文 |
| 8 媒体 | 稳定media引用、处理队列/超时/失败、图片放大、受限外部视频；无视频上传 |
| 9 资料/作品 | 共享schema、可选经历/字段、实际About/Home同fixture；不造个人经历 |
| 10 设置传播 | 四模块重排/开关、导航、元信息、旧址跳转、RSS/sitemap；真实爬取另验 |
| 11 账号记录 | 登录/改密/退出、只读安全审计字段；真实账号/CSRF/限流另验 |
| 12 阅读统计 | 正文打开后一次POST、严格模式不取消；真实去重/防刷由后端 |
| 13 备份恢复导出 | 服务端状态、当前密码预检、过期令牌/二次确认/202轮询/鉴权下载；未真实恢复 |
| 14 排除项 | 无独立相册/评论/付费/游客账号/视频上传/正文搜索 |
| 15 后续待定 | API §10与各子报告假设保留，技术形状不冒充产品决策 |
| 16 验收 | 最终SHA typecheck/test/build，浏览器上述有限冒烟；真实API/安全/全视口/读屏未覆盖 |

## API 协作与风险

契约为 main 的 `backend/api/README.md` 草案，技术形状固定参考 `5032cba:backend/api/integration-shapes.md`，只读核对未合入 develop。单个受保护正文/媒体始终需后端验证实际引用；前端 contentId、开关、CSRF头或 fixture 不能构成权限。

后端协调者确认 PUBLIC_MEDIA_CONFIRMATION_REQUIRED 为零写前置校验失败，不固化失败幂等 claim；因此原 path/method/body/revision/key 保持，确认时仅追加 confirmPublicMediaIds。任何已受理 202 或成功 key 仍绑定完整载荷，不能异 body 重用。**同一 idempotencyKey + confirmPublicMediaIds 的 body 扩展仍需后端实际支持与真实联调证明**，目前只取得协作约定，不能声称服务已验证。

API §10：默认访问/发布校验、定时范围/互斥/改稿确认、七天凭证、上传策略子字段、导出版本与恢复账号密码范围、备份时区/隔离/回滚仍按子报告明确假设，不增加未经确认的产品限制。媒体当前进度为不定进度，不造字节百分比。真实后台发布原子性、权限、CSRF、幂等窗口、缓存、30版/30天、限流和恢复演练均待后端与联调。后端拟提供8080时前端实际origin固定为 `http://127.0.0.1:3173`，当前尚未切换真实服务。

## 子工作区原样边界

admin：

> 本通过仅限 admin 子工作区代码，不等于整站或最终 frontend PR 通过。
>
> 未联真实 API，未做浏览器/读屏/全视口视觉验收；媒体上传策略子字段、备份/恢复/导出版本、恢复密码范围等仍是未定项；未执行真实恢复。不得在最终 PR 中宣称这些已验证。
>
> 集成时不得把 `projectIds/type/kind` 重新引入，不得放宽裸 `mediaIds` 确认，不得移除这些回归测试。

public：

> 本通过仅限 public 子工作区代码；admin 模块尚未合入此分支，整站集成未完成。
>
> 未联真实 API，未做浏览器/读屏/全视口视觉验收；服务端筛选、缓存、真实媒体权限仍由后端/联调验证。
>
> 集成时不得把 Home/About 回退到 type/kind/projectIds/url/title/period 等旧猜测字段，不得移除 404/reads/SSR/竞态测试。

editor：

> 本通过仅限 editor 子工作区代码；public/admin 模块尚未合入此分支，整站集成未完成。
>
> 未联真实 API，未做浏览器/读屏/全视口视觉验收；服务端 revision/CSRF/幂等/发布原子性/媒体权限仍由后端/联调验证。
>
> 集成时不得把 categories/tags 回退成数组、不得接受裸 mediaIds、不得移除 SaveController 的冲突/超时/恢复测试。

上述为当时子工作区结论，父区的两视口有限浏览器证据单独列出，不改写子区历史。最终 frontend reviewer 只审 frontend 及其子工作区；本分支完成其明确“验收通过”前不得创建实现 PR、合并或部署。

## 最终检查提交方式

在唯一待审 SHA 上顺序执行 `npm run typecheck`、`npm test -- --reporter=verbose`、`npm run build`、`git diff --check 7477de3..HEAD`，完整原始输出与 SHA 发送到指定 reviewer 终端；本记录不以先前分支结果替代最终检查。不因无关检查重复安装依赖，当前 lockfile 没变。
