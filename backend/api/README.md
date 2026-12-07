# 首版 API 清单（契约草案）

更新日期：2026-12-07。

- 唯一功能基线：[需求 PR #1](https://github.com/yujintao0927/my-blog/pull/1)，合并提交 `819c05f7f5592dacea874bdaa42ad42e4e52658b`；逐章要求见 [后端首版功能需求](../README.md)，UI 背景见 [UI 记录](../../ui/README.md)。
- 本文供前后端评审与联调规划参考，**所有方法、路径、字段、状态码和技术细节都是契约建议，不代表接口已经实现或技术方案已经批准**。需求已确认的行为仍以基线为准；实现前应确认第 10 节待定项。
- 范围为单作者个人主页、长文章、短记录、项目作品及混合专题；只设一个管理员。本文不选择语言、框架、数据库、任务系统、缓存或存储供应商，不包含应用代码或部署命令实现。
- 不提供访客账号、评论、点赞、留言、邮件、付费会员、多作者、独立私密空间、全文检索、内容导入、视频上传或独立相册接口。

## 1. 共用约定与数据边界

### 1.1 路径、身份与错误

建议 JSON API 前缀 `/api/v1`，以下表格路径均省略此前缀；`/rss.xml`、`/sitemap.xml` 和 `/c/{slug}` 是站点根路径例外。ID 是不透明字符串，不要求数据库使用特定主键。`{id}` 为内容 ID，其他占位符就近说明。

| 身份 | 含义与建议传递方式 |
| --- | --- |
| 访客 | 无账号；仅能访问已发布且允许公开的数据 |
| 单篇解锁 | 同一浏览器针对一篇内容的服务端可校验凭证，固定有效 7 天，不因读取续期；建议 HttpOnly、Secure Cookie，不放 URL 或浏览器可读存储；跨设备不共享 |
| 管理员 | 唯一管理员的 7 天登录会话，建议 HttpOnly、Secure Cookie；所有 `/admin/*` 都验证身份，修改请求另做 CSRF 防护；跨域策略随部署确定 |

公共规则适用于下文每个接口：成功读写默认 `200`，创建 `201`，删除/退出可 `204`，后台操作受理 `202`；成功 JSON 返回 `{ "data": ... }`，分页另含顶层 `page`（表中列出 page 时含义相同）。文件、跳转、RSS 和 sitemap 不套 JSON。密码、Cookie 值、密码摘要、备份密钥不写入 JSON 响应、日志或 URL；会话凭证只通过受控 Set-Cookie 响应头设置。

错误建议：`{ "error": { "code": "VERSION_CONFLICT", "message": "内容已在其他页面更新", "fields": {}, "requestId": "req_1" } }`。`fields` 仅用于安全的字段提示，不能回显密码。以下共用失败在每行隐含，不重复列举：

| HTTP / code | 条件与前端处理 |
| --- | --- |
| 400 `INVALID_REQUEST` | 参数格式或排序枚举非法；指出字段 |
| 401 `ADMIN_REQUIRED` / `SESSION_EXPIRED` | 管理员未登录或会话失效，保留当前编辑内容，重新登录 |
| 403 `CSRF_FAILED` / `CONTENT_LOCKED` | 管理修改请求校验失败，或需先解锁单篇内容 |
| 404 `NOT_FOUND` | 不存在；公开端对未发布、撤下、回收站资源同样返回 404，不透露状态 |
| 409 `VERSION_CONFLICT` / `STATE_CONFLICT` | 版本过期或状态不允许，禁止覆盖；媒体公开确认等另用具体 code |
| 413 `FILE_TOO_LARGE`；415 `UNSUPPORTED_MEDIA_TYPE` | 上传超过限制或不支持格式 |
| 422 `VALIDATION_FAILED` | 发布必填项、密码设置、失效引用或业务校验失败 |
| 429 `RATE_LIMITED` | 登录或内容密码连续错误；返回 `Retry-After`，不暴露密码信息 |
| 503 `TEMPORARILY_UNAVAILABLE` | 存储、任务等暂不可用；返回可读原因，不伪报保存成功 |

### 1.2 分页、时间、版本与幂等

- 建议分页 `page=1&pageSize=20`，上限 100；响应 `page:{number,size,total}`，空列表为 `items:[]`。适用内容、专题、媒体、历史、回收站、操作记录、备份、任务列表；超上限返回 400。非分页小集合（分类、标签、经历、导航）明确返回数组。
- 时间采用 RFC 3339 带时区字符串，如 `2026-12-09T10:00:00+08:00`；存储方式不在此选定。后台输入/展示默认 `Asia/Shanghai`，服务器判定当前时间；`createdAt` 不因补录发布日期改变，`publishedAt` 可手填过去时间，`updatedAt` 仅按正文发布更新，是否公开由 `showUpdatedAt` 控制。
- 建议所有可修改资源返回单调变化的不透明 `revision`，更新时带 `If-Match: "r12"`，缺失返回 428 `REVISION_REQUIRED`，过期返回 409 `VERSION_CONFLICT`。内容生命周期与定时执行共用同一并发边界；不能只校验编辑器正文而覆盖发布/密码/计划状态。操作成功返回新 revision；删除不需返回资源。
- 建议发布、手动存版、重试、恢复、导出等 POST 支持 `Idempotency-Key`，同身份同请求重试返回同结果，键复用且内容不同返回 409。保留窗口建议 24 小时，细节待确认；自动保存通过 revision 和重新读取确认结果，不盲目重发覆盖。
- 管理保存使用 PATCH 语义：未传不变，`null` 表示清空可空字段；类型字段创建后建议不可变。重排 PUT 是完整有序 ID 列表，重复/越界 ID 返回 422，过期 revision 返回 409。
- 新建资源、登录/退出、改管理员密码、上传、解锁/计数、创建导出不要求不存在的资源 revision；其余操作按表中 If-Match 执行，包括需要锁定编辑版的预览。分类/标签新建若需校验集合版本可另行约定，本文默认无需。管理员修改请求统一带 `X-CSRF-Token`，POST 登录/公开解锁另做同源与限流校验；备份 restore-check 通过当前密码验证，最终 restore 使用 currentDataRevision。

### 1.3 内容模型与线上版本

三类内容共用 `/contents`，`type` 建议为 `article`（长文章）、`note`（短记录）、`project`（项目作品），三者各有前台入口并使用 type 筛选。类型名称关键词匹配使用展示名称“长文章 / 短记录 / 项目作品”，不靠前端过滤整库。

| 对象 | 主要字段与边界 |
| --- | --- |
| `PublicCard` | `id,type,typeName,slug,url,title?,cover?,category?,tags[],publishedAt,accessMode,locked`；只有 `summaryPublic=true` 才含人工填写 `summary`；`showUpdatedAt=true` 才含 `updatedAt`；阅读量开关开启才含 `readCount`。`cover` 及其派生图始终公开 |
| `ReadableContent` | PublicCard 加 `bodyMarkdown,media[],project?`；只在已发布且公开/本篇凭证有效时返回。`project` 建议含 `name,oneLineIntro,backgroundMarkdown,responsibilityMarkdown,resultMarkdown,techStack[],projectPeriod,sourceUrl,demoUrl`；除允许公开的卡片字段外，项目结构化详情也随正文保护 |
| `EditableContent` | 管理员对象：`id,type,revision,status,workingCopy,liveVersion?,hasUnpublishedChanges,accessMode,hasPassword,schedule?,createdAt,readCount`；`workingCopy` 含标题、封面媒体 ID、分类 ID（最多一个）、标签 ID 数组、人工摘要及公开开关、Markdown、项目结构、slug 建议值、发布日期及更新时间公开开关。不返回密码或密码摘要 |
| `status` | 建议 `draft,published,withdrawn,trashed`；计划另用 `schedule.status`（pending/failed 等），避免把“密码访问”混成发布状态。待定时的初次发布内容仍非公开；回收站另含 `deletedAt,purgeAt` |
| `liveVersion` | 访客读取的已发布快照；自动保存只更新 workingCopy，发布/更新发布才原子切换 liveVersion。已发布内容改稿期间访客继续读旧版 |

密码设置是独立安全配置，不经普通正文 PATCH，不返回历史密码。建议修改、取消密码立即作用于当前线上访问并提升凭证代次；未发布内容仍受管理员保护。历史恢复只恢复编辑数据，不恢复密码、旧凭证、发布状态、计划或计数；这一边界是待确认建议。

公开列表/搜索只投影 PublicCard，不能带正文片段、非公开摘要、项目私密字段、内部 revision、草稿状态、原文件路径或受保护媒体 URL。专题目录、上一篇下一篇、推荐、分享预览、RSS、sitemap 使用相同公开投影。任何正文、派生图、原图、附件下载均需服务端逐次校验；客户端 `locked` 只用于展示。

## 2. 公开读取接口

本组无管理员身份要求，除明确的正文及下载条件。公开详情的元信息与正文分开，前端先取元信息再按需请求正文。

| 方法与建议路径 | 用途、主要请求参数 | 主要响应字段 | 关键失败/边界 |
| --- | --- | --- | --- |
| GET `/contents` | 三类公开列表、归档、筛选、搜索；`type?,year?,categoryId?,tagIds?,q?,featured?,pinned?,sort?,page,pageSize`；建议多 tag 按全部匹配，sort 为 publishedAtDesc/featuredOrder/pinnedOrder | `items:PublicCard[],page`；年份按 publishedAt 的北京时间计算 | 400 非法筛选；仅已发布，q 只匹配标题、类型名称、标签，绝不匹配摘要或正文；置顶限对应类型列表，未置顶项随后按发布日期排序 |
| GET `/contents/{id}` | 读取公开详情元信息 | `PublicCard,series[]`（公开专题简要信息） | 404 未公开；锁定时仍只返回公开字段，不内嵌正文 |
| GET `/contents/{id}/body` | 阅读正文；公开或本篇解锁凭证，管理员可直读已发布正文 | `ReadableContent` | 403 CONTENT_LOCKED；404 未公开；已解锁也不读 workingCopy；管理预览另走 admin 路径 |
| GET `/contents/{id}/navigation` | 普通阅读页上下篇、相关文章；`seriesId?` 指定专题上下文 | `previous?,next?,related[]` 均 PublicCard，含 `seriesId?` | 404 当前内容/专题不公开或不属于专题；专题内按成员顺序，普通建议按同类型发布日期；不包含不可见成员 |
| GET `/archives` | 年份筛选选项；`type?` | `items:[{year,count}]` | 只计已发布内容，锁定内容可计入 |
| GET `/categories` | 公开分类选项 | `items:[{id,name,slug}]` | 不返回未公开内容数或引用 |
| GET `/tags` | 公开标签选项 | `items:[{id,name,slug}]` | 同上；分类/标签即使为空是否展示待确认，建议仅返回已发布内容使用项 |
| GET `/series` | 公开专题列表；分页 | `items:[{id,name,slug,cover,intro}],page` | 仅显示设置为展示的专题；封面和简介公开 |
| GET `/series/{seriesId}` | 专题介绍及混合目录；分页 | `id,name,slug,cover,intro,items:PublicCard[],page` | 404 隐藏专题；成员仅已发布，密码成员仅卡片，不因专题解锁 |
| GET `/profile` | 公开个人资料与经历 | 仅允许公开的 `avatar,nickname,bio,location,contacts,socialLinks,experiences[]`；`resumeDownloadEnabled`，开启时提供本站下载端点 | 隐藏字段直接省略；经历可为空，按管理员顺序返回 |
| GET `/resume/download` | 公开 PDF 简历下载 | PDF 字节，安全文件名与 Content-Disposition | 404 未设置/关闭；不能通过媒体原地址绕过开关；若同文件另已公开需明确提示 |
| GET `/site` | 网站名称、简介、图标、默认分享图、导航外链、首页配置及阅读次数展示开关 | `name,description,icon,shareImage,navigation[],homeSections[],showReadCount`；首页引用内容用 PublicCard | 不能借首页配置暴露草稿 ID/数据；外链协议校验 |
| GET `/links/resolve` | 前端解析稳定地址；`slug` | `contentId,canonicalUrl,redirected`，仅已发布 | 404 不可见或不存在；slug 为内容地址而非密码/凭证 |
| GET `/c/{slug}`（根路径） | 人类可读稳定地址，地址变化后旧地址跳转到当前地址 | 当前页面或永久跳转（建议 308），目标仍遵循正文鉴权 | 不对草稿/撤下/删除泄露页面；避免循环，历史别名不可分配给其他内容 |
| GET `/rss.xml`（根路径） | 阅读器订阅，无需账号 | RSS XML；公开内容按配置输出，密码内容只允许公开元信息与链接 | 密码内容不输出正文、非公开摘要/媒体；撤下/删除移除，无邮件通知 |
| GET `/sitemap.xml`（根路径） | 站点地图 | XML URL 集合，公开页面与稳定地址 | 不含后台、预览或下载密钥；建议收录锁定内容元信息页，最终策略待定 |
| POST `/contents/{id}/reads` | 打开正文后记录一次累计阅读；建议无 body，以浏览器匿名标记做短窗去重 | `counted:boolean`，开启前台展示才返回 `readCount` | 404 未公开；403 未解锁；管理员读取/预览不计，服务端验证正文可读；标记不作访客账号、不用于画像 |

建议 `q` 去首尾空白、忽略拉丁字母大小写、子串匹配，不做拼音/分词/模糊纠错；空 q 等于未传。多筛选条件取交集，类型名称包含匹配可命中该类型所有符合其他条件的内容。默认排序、并列稳定 ID 排序与长度限制在第 10 节确认。

建议混合列表默认按发布日期倒序；指定 type 的独立入口默认先按该类型置顶顺序，再列其余内容。`pinnedOrder` 要求指定 type，`featuredOrder` 要求 featured=true，避免把三种置顶序列混成一个顺序；不合法组合返回 400。

## 3. 单篇解锁及受保护资源

| 方法与建议路径 | 用途、身份与请求 | 主要响应 | 关键失败/边界 |
| --- | --- | --- | --- |
| POST `/contents/{id}/unlock` | 访客提交 JSON `{password}`；仅已发布密码内容 | `contentId,unlocked:true,expiresAt`，通过响应 Cookie 设置本篇 7 天凭证 | 403 `INVALID_CONTENT_PASSWORD`；429 限制尝试；404 未公开；无须返回密码摘要或把凭证交给 JS |
| GET `/media/{mediaId}/file` | 图片/附件原文件；`contentId?` 作为引用上下文，`variant?` 为 original/display/thumbnail | 字节流及 Content-Type；附件下载文件名 | 公开文件无需身份；非公开文件必须验证管理员或“该内容已发布、本篇已解锁、当前线上版本确实引用此文件”，单传 contentId 不构成授权；403/404 不得泄露其他引用关系 |

解锁状态由 `/contents/{id}` 的 `locked` 反映；凭证过期或代次失效时返回锁定并要求重新输入，管理员不需解锁。无需为首版增加访客账户、密码提示、支付或密码自动发放。建议解锁接口只对当前密码配置校验，改密后所有旧凭证立刻无效。

服务端安全保存内容密码与管理员密码，建议仅持久化适当算法生成的不可逆带盐摘要，具体算法随实现确认；任何 API 均不返回摘要。公开内容不需 unlock，对其调用建议返回 409 STATE_CONFLICT，不制造无意义凭证。

所有受保护文件的原图、缩略图、优化图、Range/HEAD 响应都使用同一权限规则，不提供可长期绕过校验的静态路径。建议保护响应 `Cache-Control: private, no-store`，不进入公共 CDN/服务工作线程缓存；签名链接若采用需可撤销或每次回源鉴权，方式待实现确认。公开卡片缓存也需在撤下、删除、密码/摘要开关变化时失效；从公开改密码无法收回访客已保存的副本，后台必须提醒。

封面始终公开。同文件被任何公开正文/封面/开放简历复用时，文件字节已公开，放进密码内容不能使其重新保密；后台接口必须返回公开原因、引用位置并要求显式确认。建议需要保护时上传独立副本，原图和全部派生图均检查。外部视频 URL 由外部平台控制，本站只能保护包含它的本站正文，不能宣称外部视频具备同等保护。

## 4. 管理员：账号、编辑与生命周期

除登录外本节全部要求管理员会话；所有写操作遵守共用 revision/CSRF 规则（账号动作使用当前密码而非资源 revision）。

### 4.1 账号

| 方法与建议路径 | 用途与主要请求 | 主要响应 | 关键失败 |
| --- | --- | --- | --- |
| POST `/admin/session` | 登录 `{username,password}`，无现有登录要求 | `administrator:{username},expiresAt,csrfToken`，设置默认 7 天会话 Cookie | 401 `INVALID_CREDENTIALS`；429；错误不区分用户名是否存在 |
| GET `/admin/session` | 获取登录状态 | `administrator,expiresAt,csrfToken` | 401 过期；不续期建议待确认 |
| DELETE `/admin/session` | 退出并服务端撤销当前会话 | 204 | 重复退出可 204；前端同时清除本地编辑暂存 |
| PUT `/admin/password` | 修改管理员密码 `{currentPassword,newPassword}` | `sessionsRevoked:true`，清 Cookie | 403 `REAUTH_FAILED`；422 密码规则；成功后包含当前会话在内的既有登录全部失效，需要重新登录 |

管理员初始化、忘记密码重置只通过部署/服务器管理命令；不提供注册或邮件找回 HTTP 端点。重置建议同步使全部管理员会话失效，命令权限与具体名称在部署阶段确定。

### 4.2 草稿、修改稿、预览和发布

| 方法与建议路径 | 用途、主要请求参数 | 主要响应字段 | 关键失败/状态边界 |
| --- | --- | --- | --- |
| GET `/admin/contents` | 所有非回收站内容；`status?,type?,q?,year?,categoryId?,tagIds?,scheduleStatus?,page,pageSize` | `items` 含 id/type/title/status/revision/hasUnpublishedChanges/schedule/readCount，page | 关键词仍仅标题、类型名称、标签；不搜索任何状态的摘要/正文 |
| POST `/admin/contents` | 新草稿 `{type,workingCopy?}`；冲突另存也用此接口，只提交当前页面编辑数据 | `EditableContent`，status=draft | 草稿允许不完整；422 type 非法或媒体 ID 无效；草稿引用不提前公开媒体，不得携带 liveVersion 或已发布状态 |
| GET `/admin/contents/{id}` | 加载完整编辑数据及线上快照摘要 | `EditableContent` | 404；回收站用独立列表，不允许直接编辑 |
| PATCH `/admin/contents/{id}` | 保存 workingCopy 字段与发布元信息建议值，`If-Match`；约 3 秒自动保存和手动保存共用 | 新 revision、完整 workingCopy、savedAt、hasUnpublishedChanges | 409 停止保存；422 引用非法；不切换线上正文、不生成历史版本、不接受密码字段 |
| POST `/admin/contents/{id}/preview` | 已保存编辑版预览 `{revision}`，同时 If-Match | `bodyMarkdown,project?,media[],renderContext:{preview:true},validation` | 409 版本过期；422 引用不安全；仅管理员访问，不生成匿名可分享链接；不计阅读 |
| POST `/admin/contents/{id}/publish` | 首次发布或更新发布 `{revision,publishedAt?,showUpdatedAt?,confirmPublicMediaIds?}`，If-Match | `status,publishedVersionId,revision,publishedAt,updatedAt,historyVersionId,url` | 409 未保存/计划冲突或公开媒体未确认；422 必填缺失、上传未完成/媒体丢失；原子发布，失败不覆盖线上版 |
| POST `/admin/contents/{id}/withdraw` | 撤下，If-Match | `status:withdrawn,revision,schedule:null` | 409 状态不符；立即移出公开列表、搜索、专题、RSS；建议同时取消计划并撤销本篇解锁凭证 |
| PUT `/admin/contents/{id}/access` | 设置/修改/取消内容密码 `{mode:"public"\|"password",password?,confirmPreviouslyPublic?,confirmPublicMediaIds?}`，If-Match | `accessMode,hasPassword,revision,credentialsRevoked` | 密码模式设置/改密必须带新 password；409 `PUBLIC_MEDIA_CONFIRMATION_REQUIRED`，响应仅管理员可见引用；422 缺提醒确认；取消密码不自动发布草稿 |
| DELETE `/admin/contents/{id}` | 进入回收站，If-Match；前端确认删除 | `id,status:trashed,revision,deletedAt,purgeAt` | 404；立即下线并取消计划，媒体保留，建议撤销单篇凭证 |

浏览器停止输入约 3 秒后调 PATCH；上传仍进行时可保存文字但不能发布。保存中/已保存/失败状态由真实响应决定。网络异常时本地暂存未保存文本，重连先取最新版 revision；若与暂存基线不同则暂停保存，让管理员加载最新或 POST 另存草稿，不自动合并。成功保存清理对应暂存，退出后台清理全部本地编辑暂存；离开时有未保存内容给提醒。这些为浏览器行为，不新增“本地保存 API”。

预览用已保存 revision，Markdown 渲染可由前端完成，安全过滤责任须实现时明确，链接和外部嵌入禁止执行任意脚本。发布前前端等待保存与上传，服务器再次校验同一 revision 和媒体状态。第一次发布自动生成 slug；更新正文默认保留原 publishedAt，首次可补录过去时间，管理员显式改发布日期需校验。密码设置不刷新正文 updatedAt。

### 4.3 定时发布计划

| 方法与建议路径 | 用途与主要请求 | 主要响应 | 关键失败/执行边界 |
| --- | --- | --- | --- |
| GET `/admin/schedules` | `status?,page,pageSize` 查看 pending/needs_confirmation/running/succeeded/failed/cancelled 计划 | `items:[{id,contentId,publishAt,timeZone,targetRevision,status,lastError?,attempts}],page` | 仅管理员；失败信息不含内部密钥 |
| PUT `/admin/contents/{id}/schedule` | 创建/修改一篇的计划 `{publishAt,revision,confirmPublicMediaIds?}`，If-Match | `schedule,revision`（targetRevision 为本次计划绑定的最终编辑版标识） | 422 非未来时间/发布校验未过；409 已执行/执行中、版本冲突或公开媒体未确认；一篇最多一个待执行计划 |
| DELETE `/admin/contents/{id}/schedule` | 取消尚未执行的计划，If-Match | `schedule:null,revision` | 409 已执行/执行中；不撤下当前线上版 |
| POST `/admin/contents/{id}/schedule/retry` | 失败后手动重试 `{revision,confirmPublicMediaIds?}`，If-Match | 202 `schedule,revision`，随后列表查看结果 | 409 非 failed 或已更改目标；重新执行发布校验，失败保留编辑稿与 lastError |

后台任务负责到时原子发布、记历史、改公开投影与缓存、记操作记录，不由浏览器倒计时触发。建议首版定时仅用于未发布草稿/已撤下内容，暂不扩展为线上版定时替换；绑定已保存快照，存在 pending 计划时允许改稿但暂停执行并标记 `needs_confirmation`，不能静默发布未确认版本。编辑保存响应应同时返回这一计划状态；管理员用 PUT schedule 重新绑定最新保存版及未来时间，或取消计划。计划修改和取消与执行互斥，返回新内容 revision；调度内部运行态不允许旧 If-Match 操作成功。到时失败应可见并可手动重试，不能丢内容。

上述计划目标、改稿处理、已发布内容是否允许计划更新、执行时密码代次的边界均待确认；建议执行时使用当前访问设置重新检查文件可见性，绝不把密码明文放进任务载荷。

计划保存时的公开媒体确认绑定目标稿和当时访问配置，不提前公开文件；执行时如目标、访问方式或引用公开性变化使原确认不足，应标记失败并说明需重新确认，不能自动替管理员确认。修改密码/访问方式导致计划的内容 revision 过期时，同样应重新确认计划。

### 4.4 历史版本与回收站

| 方法与建议路径 | 用途与主要请求 | 主要响应 | 关键失败/边界 |
| --- | --- | --- | --- |
| GET `/admin/contents/{id}/versions` | 分页查看最近最多 30 版 | `items:[{id,reason:publish\|manual,createdAt,title}],page` | 404；自动保存不在其中 |
| POST `/admin/contents/{id}/versions` | 手动存版 `{revision,label?}`，If-Match | `versionId,createdAt,revision` | 409 基线已变；只存已保存稿；超过 30 版清理最旧，建议不计入活跃 workingCopy/线上快照 |
| GET `/admin/contents/{id}/versions/{versionId}` | 管理查看历史正文与元信息 | `id,createdAt,reason,snapshot,missingMediaIds[]` | 404 历史已淘汰；不返回密码/摘要哈希；媒体可能被单独删除 |
| POST `/admin/contents/{id}/versions/{versionId}/restore` | 将版本拷贝为草稿或线上内容的修改稿，If-Match | `EditableContent,missingMediaIds[]` | 409 未确认冲突/有计划；422 类型不兼容；不自动上线、不还原旧密码/凭证，缺失媒体发布前需修复 |
| GET `/admin/trash` | `type?,page,pageSize` | `items:[{id,type,title,revision,deletedAt,purgeAt}],page` | 到期清理后的项不再存在 |
| POST `/admin/trash/{id}/restore` | 30 天内恢复，If-Match | `EditableContent`，status=draft、无 liveVersion/计划 | 404 已清理；409 `SLUG_CONFLICT`；不恢复公开状态，不恢复已失效凭证 |
| DELETE `/admin/trash/{id}` | 彻底删除 `{confirmation:{contentId}}`，If-Match | 204 | 422 二次确认不匹配；409 已被恢复；仅删内容与关联，不删媒体，记录操作 |

过期清理为后台任务：删除 30 天到期回收站内容、维护历史最近 30 版；不级联媒体。建议历史快照保存内容与展示元信息，但不包含账号密码/单篇密码。恢复历史前若 pending 计划存在，建议返回 409 要求先取消/重设；回收站恢复后的历史是否继续保留、slug 占用与恢复排序见待定项。

## 5. 管理员：组织、媒体和展示资料

### 5.1 分类、标签、精选置顶与混合专题

以下均需管理员。分类和标签的 `name` 必需；slug 自动生成或显式提交，对已有资源的写入带资源/集合 revision，新建返回新 revision。

| 方法与建议路径 | 用途与主要请求 | 主要响应 | 关键失败/边界 |
| --- | --- | --- | --- |
| GET `/admin/categories` | 维护列表 | `items:[{id,name,slug,revision,referenceCount}],revision` | 管理计数可含草稿 |
| POST `/admin/categories` | `{name,slug?}` 创建 | 分类对象、集合 revision | 409 名称/slug 重复 |
| PATCH `/admin/categories/{categoryId}` | `{name?,slug?}`，If-Match | 更新对象、revision | 409 重复/并发；公开关键词应随名称变更更新 |
| DELETE `/admin/categories/{categoryId}` | If-Match | 204 | 建议仍被内容引用则 409 `IN_USE`，先批量/逐篇改分类；不删除内容 |
| GET `/admin/tags` | 维护列表 | `items:[{id,name,slug,revision,referenceCount}],revision` | 不限制为公开内容的标签 |
| POST `/admin/tags` | `{name,slug?}` | 标签对象、集合 revision | 409 名称/slug 重复 |
| PATCH `/admin/tags/{tagId}` | `{name?,slug?}`，If-Match | 更新对象、revision | 409 重复/并发 |
| DELETE `/admin/tags/{tagId}` | If-Match | 204 | 建议 IN_USE 时拒绝，先移除关联；不删内容 |
| GET `/admin/curation` | 精选和各类型置顶配置 | `revision,featuredIds[],pinnedByType:{article:[],note:[],project:[]}` | 前台仅投影已发布项，后台可提示不可见项 |
| PUT `/admin/curation` | 完整有序 featuredIds 与 pinnedByType，If-Match | 新配置与 revision | 422 ID 不存在/重复/置顶类型错；首页具体项目顺序见 site，避免两处互相覆盖 |
| GET `/admin/series` | 所有专题，分页 | `items:[{id,name,visible,revision}],page` | 包含隐藏专题 |
| POST `/admin/series` | `{name,coverMediaId?,intro?,visible?,confirmPublicMediaIds?}` | 专题详情、revision | 422 名称缺失；409 封面公开确认缺失 |
| GET `/admin/series/{seriesId}` | 编辑专题及完整目录 | `id,name,slug,cover,intro,visible,revision,members:[{contentId,type,status}]` | 成员可含草稿，绝不通过公开接口返回 |
| PATCH `/admin/series/{seriesId}` | `{name?,slug?,coverMediaId?,intro?,visible?,confirmPublicMediaIds?}`，If-Match | 专题详情与 revision | 409 slug 重复/公开媒体未确认；不支持专题密码 |
| PUT `/admin/series/{seriesId}/members` | `{contentIds:[]}` 完整有序混合成员，If-Match | `members,revision` | 422 重复/无效/回收站 ID；加入不解锁内容，多专题可复用 |
| DELETE `/admin/series/{seriesId}` | If-Match | 204 | 只删除专题与关联，不删成员 |

### 5.2 媒体库、引用和公开复用

| 方法与建议路径 | 用途与主要请求 | 主要响应 | 关键失败/边界 |
| --- | --- | --- | --- |
| GET `/admin/media` | `kind?,q?,page,pageSize`；文件名/说明筛选（不属于内容搜索） | `items:[{id,name,mime,size,status,visibility,publicReasons,revision}],page,uploadPolicy` | uploadPolicy 给允许类型/最大字节等实现限制；不接受视频上传 |
| POST `/admin/media` | multipart `file,description?`，粘贴/拖拽/选择共用 | `id,status:processing\|ready,variants[],revision,visibility,publicReasons` | 413/415/422；图片保留原图并优化展示尺寸；未完成禁止发布引用 |
| GET `/admin/media/{mediaId}` | 上传处理状态、引用详情 | `id,status,lastError?,description,revision,variants[],references:[{contentId,versionKind,role}],publicReasons[],visibility` | 引用含草稿/线上/历史及封面、简历等用途；仅管理员可见 |
| PATCH `/admin/media/{mediaId}` | `{description?}`，If-Match | 媒体信息与新 revision | 422 非法说明；不经此接口随意改公开标记 |
| DELETE `/admin/media/{mediaId}` | If-Match，`{confirmReferenced?,confirmation:{mediaId}}` | 204 | 有引用默认 409 `MEDIA_IN_USE` 并列引用；再次明确确认后允许删除的建议待定；不可静默破坏引用，删除内容不调用此接口 |

上传插入 Markdown 使用稳定媒体 ID 引用（具体语法待定），读取时解析成受控下载端点。建议上传默认仅管理员可读，保存引用后仍不因草稿变公开；发布阶段根据访问方式、封面、公开复用计算文件可见性，失败时返回 `PUBLIC_MEDIA_CONFIRMATION_REQUIRED` 及待确认媒体 ID/原因。管理员明确确认后重试同一 revision 的发布/访问设置请求；对应专题封面、头像、图标、简历设置等公开用途写请求同样可带 `confirmPublicMediaIds`。单独上传与保存草稿均不等于公开授权。

保护媒体的多个引用上下文中，解锁任意实际已发布引用且允许读正文的内容即可读该文件；解锁一篇不能读取它未引用的文件。撤下/删引用/改密码后重新计算可见性并失效缓存；文件曾经公开过的事实须持续提示，不能承诺重新保密。媒体删除若损坏历史引用应提示缺失文件，不假称历史可完整恢复。外部视频嵌入仅保存链接，允许平台、协议及渲染过滤细则待实现确认。

### 5.3 个人资料、经历、简历、网站设置及稳定链接

| 方法与建议路径 | 用途与主要请求 | 主要响应 | 关键失败/边界 |
| --- | --- | --- | --- |
| GET `/admin/profile` | 完整个人资料、逐项公开开关与经历 | `revision,fields:{avatar,nickname,bio,location,contacts,socialLinks},visibility,experiences[],resume:{mediaId?,downloadEnabled}` | 非公开字段只在管理端返回 |
| PATCH `/admin/profile` | `fields?,visibility?,experiences?,resume?,confirmPublicMediaIds?`，If-Match；experiences 完整有序数组，含 education/internship/work、时间、单位与说明，建议逐项 visibility | 新 profile、revision | 422 简历非 PDF/链接非法；409 公开复用未确认；保存即生效，不走内容发布；可全部逐步补充 |
| GET `/admin/site` | 网站及首页/导航设置 | `revision,name,description,iconMediaId,shareImageMediaId,navigation[],homeSections[],showReadCount,timeZone` | 只管理站点展示设置，不在这里配置服务器密钥 |
| PATCH `/admin/site` | 上述可编辑字段与 `confirmPublicMediaIds?`，If-Match；navigation/homeSections 数组顺序即展示顺序，可引用有序项目 ID | 新 site、revision | 422 非法外链/资源/重复顺序；409 公开复用未确认；前台过滤未发布引用；时区首版默认北京时间，响应 timeZone 供显示 |
| GET `/admin/contents/{id}/links` | 当前稳定链接与旧地址 | `revision,canonicalSlug,aliases[]` | 404 内容不存在 |
| PUT `/admin/contents/{id}/links` | `{slug}`，If-Match | `canonicalSlug,url,aliases[],revision` | 409 `SLUG_CONFLICT`；422 非法/保留路径；变更保留旧别名并直跳最新地址，密码不进 URL |

建议首页 `homeSections` 用模块顺序、显示开关、显式项目 ID 表达，精选集合由 curation 唯一维护；不要分别存两份精选顺序。文章目录在浏览器按当前可读 Markdown 标题生成；普通上下篇/相关文章可按简单规则由 navigation 返回，无需增加独立“目录生成”或推荐算法管理接口。

workingCopy 中的 slug 建议值只用于首次发布；已有稳定地址的变更统一用 links 接口立即生效并保留别名，不由正文自动保存或历史恢复覆盖。专题、分类、标签的 slug 路由策略另行确认，不应挤占内容历史别名。

## 6. 管理员：操作记录、备份恢复与导出

本节接口全部要求管理员，记录及下载不得通过公开存储 URL 绕过身份。备份/导出为异步时使用同一操作状态结构，不要求额外任务平台。

| 方法与建议路径 | 用途与主要请求 | 主要响应 | 关键失败/边界 |
| --- | --- | --- | --- |
| GET `/admin/audit-logs` | `action?,contentId?,from?,to?,page,pageSize` | `items:[{id,action,targetId,occurredAt,result,safeDetails}],page` | 覆盖发布、撤下、删除、恢复、内容/管理员改密等；不含密码、凭证、正文或密钥 |
| GET `/admin/backups` | 查看自动备份、失败提示与轮换状态，分页 | `items:[{id,createdAt,status,scope,size?,lastError?,retentionClass}],page,lastSuccessAt,lastFailure?,policy` | 无备份时明确返回空与失败/未执行状态，不伪造成功 |
| POST `/admin/backups/{backupId}/restore-check` | 恢复前校验 `{currentPassword}`，核验备份可用性和覆盖范围 | `backupId,scope,warnings[],confirmationToken,expiresAt,currentDataRevision` | 403 `REAUTH_FAILED`；422 备份损坏/不兼容；确认令牌绑定管理员、备份、范围及当前数据版，不记录密码 |
| POST `/admin/backups/{backupId}/restore` | `{confirmationToken,confirmOverwrite:true}`，`If-Match` 对应 currentDataRevision | 202 `operationId,status:pending,scope` | 409 备份/数据变化、恢复中；422 确认过期/不匹配；恢复前先备份当前数据，前置备份失败必须停止，不覆盖 |
| POST `/admin/exports` | `{contentIds?:[],types?:[],includeMedia:true}`，默认范围建议要求显式选择，导出 Markdown+元信息+关联媒体 | 202 `operationId,status` | 422 范围无效/文件缺失处理待定；保护内容仅管理员可导出，不含密码摘要、会话或服务器密钥；不提供导入接口 |
| GET `/admin/operations/{operationId}` | 查看备份恢复/导出执行结果 | `id,kind,status:pending\|running\|succeeded\|failed,progress?,lastError?,downloadAvailable?,expiresAt?` | 404；成功判定必须来自实际完成，失败保留可读原因 |
| GET `/admin/exports/{operationId}/download` | 管理员下载已完成导出 | 压缩文件字节及安全文件名 | 409 未完成；404 已过期；始终验管理员，不用公开可持久链接 |

备份恢复是危险操作：管理 UI 先展示将覆盖的内容、设置和上传文件范围，管理员输入当前密码校验后再明确确认覆盖；服务端验证确认令牌和当前状态。恢复执行期间建议暂停写操作，完成后重建公开投影、引用和缓存，撤销所有管理会话/单篇凭证，防止恢复旧安全状态；账号及内容密码是否包含在备份、恢复后的密码如何处理必须在实现前确认，不能意外复活旧凭证。失败应保留前置备份和状态供人工处理，具体回滚与故障恢复由部署方案定义，不承诺未实现的事务恢复能力。本文仅描述契约，不执行恢复。

后台每天备份内容、站点设置、上传文件；运行数据与备份分开存放。保留最近 7 天及最近 4 周，建议每天一个日档、每周一个周档、同一备份可复用保留标记，不要求两份物理复制；周界、时区、失败补偿、删除策略与存储费用待部署确认。上线前必须实际完成一次完整恢复验证，非本次文档任务的测试项。计划执行、备份、到期清理为后台任务，不增加公开触发端点。

## 7. 典型请求与响应

示例 ID、revision、URL 均为占位示意，响应省略无关可选字段；Cookie 值和密码从不出现在 URL。以下不会证明接口已实现。

### 7.1 关键词列表、单篇解锁与媒体

`GET /api/v1/contents?type=project&q=作品&page=1&pageSize=20`

```json
{
  "data": {
    "items": [{
      "id": "c_1", "type": "project", "typeName": "项目作品",
      "slug": "my-site", "url": "/c/my-site", "title": "个人网站",
      "cover": {"id": "m_cover", "url": "/api/v1/media/m_cover/file"},
      "category": {"id": "cat_1", "name": "技术"}, "tags": [{"id": "t_1", "name": "作品"}],
      "publishedAt": "2026-12-07T10:00:00+08:00", "accessMode": "password", "locked": true
    }]
  },
  "page": {"number": 1, "size": 20, "total": 1}
}
```

`summaryPublic=false` 时不输出 summary，也没有正文或项目详情。未解锁请求 `/contents/c_1/body` 返回 403 CONTENT_LOCKED。然后 `POST /api/v1/contents/c_1/unlock`：

```json
{"password": "示例输入，不记录日志"}
```

```json
{"data":{"contentId":"c_1","unlocked":true,"expiresAt":"2026-12-14T10:00:00+08:00"}}
```

服务端另设置 HttpOnly 凭证 Cookie；浏览器携 Cookie 再请求正文：

```json
{
  "data": {
    "id": "c_1", "type": "project", "title": "个人网站", "locked": false,
    "bodyMarkdown": "## 成果\n项目说明与附件。",
    "project": {"name":"个人网站","techStack":["示例技术"],"resultMarkdown":"实现个人展示。"},
    "media": [{"id":"m_pdf","url":"/api/v1/media/m_pdf/file?contentId=c_1","mime":"application/pdf"}]
  }
}
```

下载 m_pdf 时仍校验引用和本篇凭证；改密后同一 URL 返回 403，正文再次锁定。成功打开正文才 POST reads；示例去重响应 `{ "data": { "counted": false } }`，不默认展示计数。

### 7.2 自动保存、多端冲突与另存

`POST /api/v1/admin/contents` 请求：

```json
{"type":"note","workingCopy":{"bodyMarkdown":"今天的记录","tagIds":[]}}
```

返回 `201`，含 `id=c_2,revision=r1,status=draft`；短记录不强制标题/封面。停止输入约 3 秒后：

```http
PATCH /api/v1/admin/contents/c_2
If-Match: "r1"
Content-Type: application/json
X-CSRF-Token: <会话令牌>

{"workingCopy":{"bodyMarkdown":"今天的记录，补充一段。"}}
```

```json
{"data":{"id":"c_2","revision":"r2","savedAt":"2026-12-07T11:00:03+08:00","workingCopy":{"bodyMarkdown":"今天的记录，补充一段。"},"hasUnpublishedChanges":true}}
```

若另一设备先保存，返回：

```json
{"error":{"code":"VERSION_CONFLICT","message":"内容已在其他页面更新，请加载最新版本或另存为草稿","fields":{},"requestId":"req_2"}}
```

前端保留本地文本，停止自动重试覆盖；GET 最新版供选择，或 POST contents 将当前 workingCopy 另存新草稿。已发布内容保存同样不会切换 liveVersion。

### 7.3 发布、计划与失败重试

保存与上传均完成后，`POST /api/v1/admin/contents/c_2/publish`，带 `If-Match: "r2"`、CSRF、Idempotency-Key：

```json
{"revision":"r2","publishedAt":"2026-11-01T09:00:00+08:00","showUpdatedAt":false}
```

```json
{"data":{"status":"published","publishedVersionId":"live_1","revision":"r3","publishedAt":"2026-11-01T09:00:00+08:00","updatedAt":"2026-12-07T11:05:00+08:00","historyVersionId":"v_1","url":"/c/note-c2"}}
```

这是补录过去的发布日期，createdAt 仍是真实创建时间。定时示例使用另一篇未发布且校验通过的草稿：`PUT /api/v1/admin/contents/c_3/schedule`、If-Match r8：

```json
{"publishAt":"2026-12-09T10:00:00+08:00","revision":"r8"}
```

```json
{"data":{"revision":"r9","schedule":{"id":"s_1","contentId":"c_3","status":"pending","publishAt":"2026-12-09T10:00:00+08:00","timeZone":"Asia/Shanghai","targetRevision":"r9","attempts":0}}}
```

执行失败后 schedules 返回 failed 和安全的 lastError，例如 `MEDIA_UNAVAILABLE`；用最新内容 revision POST schedule/retry，202 只表示受理，随后查看实际结果。改稿后建议取消或重新确认计划，避免发布过期/未确认稿。

### 7.4 受保护媒体被公开复用

发布或保存公开封面前，若 m_2 会由非公开变为公开，或密码正文引用已公开文件，返回 409：

```json
{"error":{"code":"PUBLIC_MEDIA_CONFIRMATION_REQUIRED","message":"此文件将公开或已经公开，无法提供逐篇保护","fields":{"media":[{"id":"m_2","publicReasons":[{"role":"cover","contentId":"c_4"}]}]},"requestId":"req_3"}}
```

只对管理员返回引用详情；UI 解释边界，管理员明确确认后带 `confirmPublicMediaIds:["m_2"]` 重试。建议失败请求不改变公开状态/资源 revision，重试时仍重新检查引用变化。

### 7.5 历史恢复与危险备份恢复

`POST /admin/contents/c_2/versions/v_1/restore`、If-Match 最新版：返回新的 workingCopy 与 revision；已发布时 status 仍 published、hasUnpublishedChanges=true，线上版保持原样。之后预览、确认发布才对外生效；从回收站 restore 则返回 draft。

备份恢复先调用 restore-check，管理员当前密码只在 HTTPS 请求体提交，返回：

```json
{"data":{"backupId":"b_1","scope":["contents","siteSettings","uploads"],"warnings":["将覆盖当前数据，执行前先备份当前状态"],"confirmationToken":"一次性短期确认令牌","expiresAt":"2026-12-07T12:05:00+08:00","currentDataRevision":"db_r5"}}
```

UI 展示范围并要求再次确认；POST restore 带 If-Match db_r5 及 `{ "confirmationToken":"一次性短期确认令牌", "confirmOverwrite":true }`。受理响应 `{ "data": { "operationId":"op_1", "status":"pending", "scope":["contents","siteSettings","uploads"] } }`；不能把 202 当作恢复成功。

## 8. HTTP 之外的责任

| 行为 | 承担方 | 与契约的连接 |
| --- | --- | --- |
| 编辑/预览切换、桌面左右对照、目录、语法高亮、移动端交互 | 浏览器前端 | 使用可读 Markdown/管理预览结果，渲染和嵌入安全过滤共同约定 |
| 停止输入约 3 秒、保存提示、上传进度、发布前等待、离开提醒 | 浏览器前端 | PATCH、上传状态、发布校验；不能只按按钮状态判断成功 |
| 断网暂存、重连重试、成功保存/退出清理、多端冲突选择 | 浏览器本地暂存与前端 | 不新增服务端“本地暂存”接口；按 revision 判断冲突，不自动合并 |
| 定时发布、失败记录、原子版本切换及缓存刷新 | 服务器后台任务 | schedule 管理端点只配置/观察，不由访客触发 |
| 每日备份、7 天/4 周轮换、回收站到期、历史数量清理 | 服务器后台任务 | 管理列表可观察；不提供公开调度端点 |
| 唯一管理员初始化、忘记密码重置、部署存储和密钥配置 | 部署/服务器命令 | 不做 HTTP 注册/找回；执行命令须有服务器权限，具体命令待实现 |
| 图片优化、原图保留、媒体保护与缓存失效 | 服务端文件处理及访问层 | 上传状态和受控 file 端点；非公开原文件不可被静态源绕过 |
| 真正的完整备份恢复演练 | 部署验收 | 上线前执行并记录证据；本次不执行、不声明通过 |

## 9. 需求逐章覆盖与后续验收入口

映射章节均指 [需求文档](../README.md) 的编号；这是覆盖检查，不是功能测试结果。

| 需求章 | 本文落点 | 实现后重点核验 |
| --- | --- | --- |
| 1 产品目标与范围 | 1.3、2、4 | 单作者，三类内容共用模型与独立列表；无私密空间/访客账号 |
| 2 Markdown 创作与保存 | 4.2、5.2、7.2、8 | 约 3 秒保存、失败保留、断网暂存、冲突暂停、预览与上传；本地行为不造接口 |
| 3 发布与定时发布 | 1.3、4.2–4.3、7.3 | 改稿不覆盖线上、补录日期、北京时间计划、失败可重试、撤下全渠道移除 |
| 4 历史与回收站 | 4.4、8 | 最近 30 版、自动保存不算历史、恢复不自动上线、回收站 30 天、媒体不连删 |
| 5 单篇密码访问 | 1.1/1.3、2–3、4.2、5.2、7.1/7.4 | 三类逐篇，7 天、改密失效；元信息/摘要边界；文件与缓存防绕过，外部视频边界 |
| 6 内容组织与筛选 | 2、4.2、5.1 | 分类最多一个、多标签、精选/置顶顺序、年份；前后台都只搜标题/类型名称/标签 |
| 7 系列专题 | 2、5.1 | 混合成员、多专题、手工排序、上下篇、隐藏与非发布过滤，删专题不删内容 |
| 8 图片视频附件 | 3、5.2、8 | 媒体库引用、原图与优化图、上传失败/限制、删除引用提醒、禁止视频上传/独立相册 |
| 9 资料与项目 | 1.3、2、5.3 | 逐项公开、经历排序、PDF 开关、项目字段和通用生命周期、首页项目顺序 |
| 10 设置与传播 | 2、5.3、8 | 导航/首页、目录、上下篇/相关、稳定地址及旧址跳转、RSS/sitemap 不泄露 |
| 11 管理员与记录 | 1.1、4.1、6、8 | 7 天登录、改密全失效、限制尝试、命令初始化/重置、管理预览/导出鉴权 |
| 12 基础阅读统计 | 2、5.3、10 | 仅累计、默认前台隐藏、管理员不计、解锁正文后计、短窗简单去重 |
| 13 备份恢复导出 | 6、7.5、8 | 每日/7 天/4 周、隔离存储、失败可见、恢复前备份与验证确认、媒体随 Markdown 导出 |
| 14 不包含与后续 | 开篇、1、3–6 | 不为排除功能设计端点，不把付费方向当首版 |
| 15 后续实现待定 | 10 | 技术栈/部署/业务细则保持待定，建议须经评审 |
| 16 验收重点 | 本表、7–8 | 实现后按需求验证行为、泄露边界、任务与恢复；本次仅文档核对 |

## 10. 契约待定项与小范围建议

这些不是用户已批准的实现选择；当前均可继续评审文档，无需凭空决定高成本架构。实现前由前后端与协调者确认相应边界，并回写契约。

| 待定项 | 建议及影响 |
| --- | --- |
| 必填字段与默认访问 | 草稿只要求 type；建议长文章发布要求标题和非空正文，短记录要求文字/图片/链接至少一种且无强制标题封面，项目要求名称与至少一项描述；封面/分类/标签/经历不强制。建议新稿默认 public 但必须显式发布，密码模式发布前必须已设密码；最终由产品确认 |
| 项目字段与摘要 | 建议项目 oneLineIntro 作为人工摘要来源，受 summaryPublic 开关控制，不单独绕过密码公开；name 映射卡片 title。结构化背景/职责/成果与正文如何组合渲染需统一，避免重复编辑；字段长度、URL 限制待定 |
| 分页、排序及错误码 | 建议 pageSize 默认 20 上限 100、关键词最大 100 字符；置顶/精选排序稳定；普通上一篇下一篇按同类型发布日期，相关按共同标签简单取少量，无热门算法。确认所有 code/HTTP、空值及分页总数形式后才能做固定类型定义 |
| 版本与重试 | 建议资源 revision+If-Match、409 冲突、428 缺失版本；发布和计划使用同一内容并发边界，自动保存不建历史。幂等窗口建议 24 小时；请求超时应读取最新数据确认成功与否，不能静默重复发布 |
| 计划与访问配置 | 建议初版仅未发布/撤下内容定时，绑定已保存版；pending 改稿暂停并要求重设，执行时用当前密码配置且重新校验媒体。是否支持已发布版的定时更新、计划保存时还是执行时确定 publishedAt、重试是否立即执行待确认（建议执行成功时作为首次发布日期，重试立即执行） |
| 历史恢复边界 | 建议存内容/元信息，不存密码；恢复只改 workingCopy，不更改当前访问模式、slug 别名、计数、计划或登录。计划存在先取消；回收站保留历史，恢复后仍受最近 30 版限制，缺媒体明确提示。是否保存访问模式展示快照可讨论，但不得复活旧密码/凭证 |
| slug 与组织删除 | 建议历史地址永久保留到内容彻底删除，删除后是否继续占用 slug 待确认；分类/标签 IN_USE 时先解除引用再删，避免静默改线上内容。专题成员草稿仅管理端可见 |
| 媒体与缓存 | 允许格式/大小/优化尺寸、引用语法、历史引用是否阻止删除、确认删除后的占位待定。建议默认非公开、发布时计算公开性；保护响应不公共缓存，公开转密码/撤下/删稿及时清缓存。已公开传播不可撤回；是否使用对象存储/签名链接/CDN 均不在本文选定 |
| 备份轮换与危险恢复 | 建议北京时间每日、每周固定周界，日档 7 天与周档 4 周逻辑标记；具体位置/费用/完整性校验与加密、保留失败重试待部署决定。确认令牌建议一次性 5 分钟；恢复暂停写并先备份，账号/单篇密码备份范围及恢复后登录策略须专门确定，所有既有凭证应失效 |
| 导出范围与缺文件 | 建议显式选择内容或类型，导出线上/当前编辑版应明确选择，默认建议当前编辑版并标注状态；受保护数据只管理员可取。缺媒体建议给清单而非静默忽略；包有效期/格式/下载错误码待定，不增加导入 |
| 匹配与阅读去重 | 建议 q 简单子串且大小写不敏感，仅三类公开字段匹配；不做分词引擎。建议匿名浏览器+内容 ID 30 分钟去重，管理员会话不计，不保留轨迹/画像，不承诺 UV 精确度；匿名标记存储与防滥用方式待定 |
| sitemap/RSS/分享 | 建议 sitemap 可含密码内容的元信息页，RSS 密码项只公开卡片字段；公开内容 RSS 输出全文还是摘要待定。预渲染、分享抓取、缓存与导出均需同样保护，不能意外嵌入工作稿 JSON |
| 管理安全与文件复用 | 会话 Cookie/CSRF/限流阈值、账号密码规则依部署确定；管理员登录 7 天不变。简历关闭仍须阻断下载端点，同文件已公开时提示无法收回；建议简历使用独立文件，公开资料保存需显式媒体公开确认 |

文档评审时先确认模型、权限、生命周期和上述边界；不应把路径示例当作已存在服务调用，也不应以本文代替未来实现的功能、安全及恢复验收。
