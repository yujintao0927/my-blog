# my-blog 后端契约只读核对报告

本文是基线7477de3的审计快照；后续实现、用户对Java/MySQL及恢复范围的确认与工程选择见 implementation-plan.md、implementation-decisions.md 和 development-status.md。下面的“未实现/待定”描述首次审计状态，不能据此推断当前没有代码，也不能据本文宣称测试通过。

> 文件交付说明：按后续派发任务 task_9bd92d5b8cb1 授权，将此前报告完整保存为本文件，并应用 M4=31 项计数勘误。原报告中“不写入文件”等说明描述首次分析阶段；本轮仅创建本报告，未修改产品代码或 API 原文，未安装依赖、提交、推送或创建 PR。

基线与证据：当前分支 yujintao0927/api-audit，HEAD=7477de34150435339804fdffdd141d9970ea7489，与派发基线 7477de3 一致；开始时工作区干净，无上游分支配置。全文阅读 backend/README.md 1–181 行及 backend/api/README.md 1–421 行；未发现适用于 backend 的额外项目 AGENTS.md。文档记载功能基线为需求 PR #1 的合并提交 819c05f7f5592dacea874bdaa42ad42e4e52658b，此处仅提取当前基线内文档，未查远程 PR。没有写入文件、产品实现、技术栈选择、API 原文修改、提交、推送或 PR。
覆盖计数：API 表格 77 个“方法+路径”组合，56 个去重路径模板；GET 38、POST 18、PUT 6、PATCH 7、DELETE 8。API 第2节17、第3节2、第4.1节4、第4.2节9、第4.3节4、第4.4节7、第5.1节16、第5.2节5、第5.3节6、第6节7，合计77；正文示例都是这些路径的实例，没有新增正式端点。Range/HEAD 为媒体权限行为要求，未列独立 HEAD 端点，不计入77。
契约性质：backend/README.md 已确认产品行为，但其5–7、158–168行仍将技术/API细节列为待定；API 6行明确全部方法、路径、字段、状态码和技术细节都是契约建议。因此下列接口清单用于评审和未来实现核对，不能称为已经获批或已经实现的接口。第10节之外出现的“建议”也不能自动升级为确定契约。

## 一、已确认需求行为核对（backend/README.md §§1–16）

下列状态只说明需求已从原文记录，不是本轮新增业务确认。文档覆盖：已记录；本工作区后端实现：不存在；功能测试：未执行。排除项同样只是记录范围约束，尚未通过实际系统验证。

- 文档已记录；未实现、未验证：单作者唯一管理员；三类内容为长文章/短记录/项目，各有列表，均支持逐篇密码；无访客账号、独立私密空间或仅自己可见发布类型，未发布内容只管理员可访问。
- 文档已记录；未实现、未验证：浏览器 Markdown 创作/预览、标题层级/引用/列表/链接/代码高亮/图片/外部视频；图片粘贴拖拽选择上传。停止输入约3秒自动保存，失败留文本；断网本地暂存、成功及退出清理、离开提醒；多端冲突暂停，加载最新或另存，不自动合并；发布等待保存与上传完成。
- 文档已记录；未实现、未验证：草稿/预览/发布/更新发布/撤下/删除；已发布内容改稿不覆盖线上。定时使用北京时间，可改/取消，失败可见且可手动重试。允许补录过去发布日期，真实创建时间不变；更新正文保留原发布日期，更新时间可隐藏，改密码不算正文更新；撤下/删除从列表/搜索/专题/订阅源移除。
- 文档已记录；未实现、未验证：发布/更新发布和手动存版建立历史，最多最近30版；自动保存不建历史；恢复先生成编辑稿，确认发布才上线。回收站30天，可恢复且恢复为草稿，永久删除二次确认，删内容不删媒体。
- 文档已记录；未实现、未验证：标题/封面/分类/标签/发布日期允许公开，短记录无强制标题封面；摘要人工填写并决定公开，不能从保护正文截取。单浏览器单篇解锁7天，改密旧凭证失效，取消密码转公开，管理员直管直预览；密码安全存储、错误尝试限流。
- 文档已记录；未实现、未验证：正文/非公开媒体服务端鉴权；封面始终公开；公开复用提示；保护涵盖搜索/RSS/分享/推荐/导出/缓存；外部视频不承诺本站同等保护，既已传播的公开文件不可收回。
- 文档已记录；未实现、未验证：每篇最多一个分类、多标签；类型/分类/标签/年份筛选；精选首页和各类型置顶支持排序；前后台关键词都只搜标题/类型名称/标签，不搜摘要/正文，前台仅已发布。
- 文档已记录；未实现、未验证：专题混合三类、可多专题、手排、目录及上下篇、展示/隐藏；仅已发布成员对外可见，成员密码不因入专题失效；删专题仅解关联。
- 文档已记录；未实现、未验证：媒体库上传/复用/说明/引用位置、图片优化且留原图、PDF等附件、删引用文件提醒；无视频直传/独立相册。
- 文档已记录；未实现、未验证：资料逐项公开、教育/实习/工作经历排序且选填、PDF简历单独开关；项目结构化背景/职责/成果及技术栈/时间/源码/演示链接，沿用内容生命周期；首页项目及顺序可配。
- 文档已记录；未实现、未验证：网站名称/简介/图标/分享图、导航/外链/首页排序、目录/上下篇/相关、稳定地址/旧址跳转、RSS/sitemap防泄露；RSS无需账号且无邮件。
- 文档已记录；未实现、未验证：管理登录默认7天，退出，管理员改密全会话失效，失败限流；初始化/忘记密码服务器命令；管理接口/草稿/修改稿/预览/导出均鉴权；关键操作审计不记明文密码。
- 文档已记录；未实现、未验证：阅读仅累计，前台默认隐藏可开，管理员不计，密码正文解锁并打开后才计，浏览器短窗简单去重，无画像/轨迹/趋势/来源/热门。
- 文档已记录；未实现、未验证：每日备份内容/网站设置/上传文件，日7天/周4周，与运行数据分开；恢复前备份当前数据并告知覆盖范围，失败后台可见，上线前真实完整恢复验证；Markdown+元信息+媒体导出，无导入/迁移。
- 文档已记录；未实现、未验证：排除访客互动/评论/点赞/留言/关注、邮件、多作者/角色/投稿、付费/会员/订单、密码提示/发放、富文本/自动合并/全文AI搜索、视频上传/独立相册、复杂统计，不新增相应端点。

## 二、共用接口基础核对（API 12–61、98–104行）

以下统一适用全部清单，避免遗漏隐含权限/错误：
1. 路径默认加 /api/v1，只有 /c/{slug}、/rss.xml、/sitemap.xml 在站点根；ID不透明。JSON成功 {data:...}；分页为顶层 page:{number,size,total}，空items:[]；文件/跳转/XML不包装。建议读写200、创建201、删除/退出可204、异步受理202，202不得解释为任务成功。
2. 访客仅已发布公开数据；未发布/撤下/回收站在公开端一律404。解锁凭证单浏览器单篇固定7天不因读取续期，建议HttpOnly/Secure Cookie；管理员默认7天会话，除登录外全部 /admin/* 验身份，写请求 X-CSRF-Token。POST登录/公开解锁另同源限流。凭证只由受控Set-Cookie设置，不在URL/日志/JSON暴露密码、摘要、Cookie或备份密钥。
3. 下列标“V”的写/预览需要 If-Match 对应资源或集合 revision；缺失428 REVISION_REQUIRED、旧版409 VERSION_CONFLICT。成功新revision，删除可不返回。内容编辑/发布/访问/链接/计划/调度必须同一内容并发边界。新建、上传、会话动作、管理员改密、解锁/计数、创建导出不要求不存在的资源revision；restore-check用当前密码，restore用currentDataRevision。POST预览也锁已保存revision；正文revision与If-Match如何一致需细化。
4. PATCH未传不变、null清可空字段；类型建议创建后不可变；完整重排PUT须有序ID列表，重复/越界422，旧revision409。发布/手动存版/重试/恢复/导出等建议支持Idempotency-Key，同身份同键同请求回同结果，异请求复用409，建议保留24小时；自动保存超时先重读判定，不盲目重试覆盖。
5. 时间RFC3339带时区，管理输入/显示Asia/Shanghai，服务器判定当前时间；分页建议默认20上限100，超限400。小集合分类/标签/经历/导航数组。
6. 通用错误包 {error:{code,message,fields,requestId}}，fields安全不回显密码。400 INVALID_REQUEST；401 ADMIN_REQUIRED/SESSION_EXPIRED；403 CSRF_FAILED/CONTENT_LOCKED；404 NOT_FOUND；409 VERSION_CONFLICT/STATE_CONFLICT；413 FILE_TOO_LARGE；415 UNSUPPORTED_MEDIA_TYPE；422 VALIDATION_FAILED；429 RATE_LIMITED加Retry-After；503 TEMPORARILY_UNAVAILABLE，故障不伪报成功。各端点特有错误见下。
7. PublicCard=C={id,type,typeName,slug,url,title?,cover?,category?,tags[],publishedAt,accessMode,locked}；仅summaryPublic真返回人工summary、showUpdatedAt真返回updatedAt、showReadCount开启返回readCount；cover及派生图公开。列表不得含正文/私有摘要/项目详情/内部revision/状态/物理路径/受保护媒体URL。
8. ReadableContent=B=C+bodyMarkdown,media[],project?；project建议name,oneLineIntro,backgroundMarkdown,responsibilityMarkdown,resultMarkdown,techStack[],projectPeriod,sourceUrl,demoUrl。除公开卡片部分外都随正文保护。
9. EditableContent=E={id,type,revision,status,workingCopy,liveVersion?,hasUnpublishedChanges,accessMode,hasPassword,schedule?,createdAt,readCount}；workingCopy有标题/封面ID/单分类ID/标签ID数组/人工摘要及公开开关/Markdown/项目/首次slug建议/发布日期及更新时间展示。status建议draft/published/withdrawn/trashed，计划独立状态，回收站含deletedAt,purgeAt；密码独立接口，不通过PATCH也不回传密码/摘要。workingCopy与liveVersion严格分离，发布原子切换。
10. 公开投影须统一用于目录/导航/相关文章/首页/分享/RSS/sitemap。原图/派生图/附件/Range/HEAD都逐次鉴权，无长期绕过静态路径；建议保护响应private,no-store、不进公共CDN/Service Worker。非公开文件要求管理员，或“当前内容已发布+本篇凭证有效+当前线上版确实引用”；只传contentId不授权，任意实际合法已发布引用可授权同一文件。撤下/删引用/改密码重算可见性并失效缓存。文件曾公开的事实持续提示。
11. 非公开转公开、密码稿复用已公开文件，管理员显式confirmPublicMediaIds后重试并重校验引用；409 PUBLIC_MEDIA_CONFIRMATION_REQUIRED的fields只给管理员media ID及publicReasons，不向访客暴露引用。草稿保存/上传/计划确认不提前公开文件；专题封面、头像、图标、分享图、开放简历同此规则。

## 三、77项完整方法/路径、请求/响应/错误核对

记号：P=无需管理员但仍受公开/正文条件约束，A=管理员，L=无需既有登录，V=前述If-Match，所有A写请求另有CSRF和通用错误；“分页”沿用顶层page。以下路径除注明根路径均加/api/v1。

### 公开读取（API 69–85行，17项）：

- 01 GET /contents [P] 查询type?,year?,categoryId?,tagIds?,q?,featured?,pinned?,sort?,page,pageSize → items:C[]+分页；sort建议publishedAtDesc/featuredOrder/pinnedOrder、多tag全部匹配、筛选交集、年份publishedAt北京时间；q只标题/中文类型名/标签。类型独立入口建议先类型置顶，其余日期降序，混合默认日期降序；pinnedOrder须type、featuredOrder须featured=true，非法组合400。
- 02 GET /contents/{id} [P] → C+series[]公开专题简要信息；锁定仍仅公开字段，未公开404。
- 03 GET /contents/{id}/body [P或管理员读已发布] → B；403 CONTENT_LOCKED/404未公开；只读liveVersion，不读workingCopy。
- 04 GET /contents/{id}/navigation [P] seriesId? → previous?,next?,related[]:C及seriesId?；专题按成员顺序，普通同类型日期为建议；当前内容/专题不公开或成员关系不符404，过滤隐藏成员。
- 05 GET /archives [P] type? → items:[{year,count}]；只计已发布，可含锁定。
- 06 GET /categories [P] → items:[{id,name,slug}]，不含未公开计数/引用。
- 07 GET /tags [P] → items:[{id,name,slug}]，同上；空分类标签展示待确认，建议仅已发布使用项。
- 08 GET /series [P] page,pageSize → items:[{id,name,slug,cover,intro}]+分页；仅visible。
- 09 GET /series/{seriesId} [P] 分页 → id,name,slug,cover,intro,items:C[]+分页；隐藏404，成员仅已发布、密码仅卡片且不自动解锁。
- 10 GET /profile [P] → 允许公开avatar,nickname,bio,location,contacts,socialLinks,experiences[]；resumeDownloadEnabled，开时本站下载端点；隐藏字段省略，经历按序可空。
- 11 GET /resume/download [P] → PDF字节/安全文件名/Content-Disposition；未设置或关闭404，媒体原地址不能绕开开关，同文件另公开须提示边界。
- 12 GET /site [P] → name,description,icon,shareImage,navigation[],homeSections[],showReadCount；首页内容投影C，不漏草稿ID/数据，外链协议校验。
- 13 GET /links/resolve [P] slug → contentId,canonicalUrl,redirected；仅已发布，否则404。
- 14 GET /c/{slug} [P，根路径] → 当前页或永久跳转（建议308）；旧别名直跳最新地址、不循环、不被别篇复用，目标正文仍鉴权，不泄露草稿/撤下/删除。
- 15 GET /rss.xml [P，根路径] → RSS XML；公开正文/摘要策略待定，密码项仅公开元信息/链接，不出正文/非公开摘要/媒体，撤下删除移除，无邮件。
- 16 GET /sitemap.xml [P，根路径] → XML URL集合；无后台/预览/下载密钥，锁定元信息页是否收录待定。
- 17 POST /contents/{id}/reads [P且正文可读] 建议无body、匿名浏览器短窗去重 → counted:boolean，开关开才readCount；404未公开/403未解锁，管理员不计，非账号/画像。

### 解锁/媒体（API 95–96行，2项）：

- 18 POST /contents/{id}/unlock [P] {password} → contentId,unlocked:true,expiresAt及Cookie；仅已发布密码内容；403 INVALID_CONTENT_PASSWORD、429、404；对public建议409 STATE_CONFLICT，不回JS凭证。
- 19 GET /media/{mediaId}/file [P/单篇/管理员按文件权限] contentId?,variant?:original/display/thumbnail → 字节/Content-Type/附件文件名；公开文件无需身份，非公开按前述当前线上引用鉴权；403/404不泄其他引用，原图/所有派生/Range/HEAD均同权限。

### 账号（API 114–117行，4项）：

- 20 POST /admin/session [L] {username,password} → administrator:{username},expiresAt,csrfToken+7天Cookie；401 INVALID_CREDENTIALS不区分用户是否存在、429。
- 21 GET /admin/session [A] → administrator,expiresAt,csrfToken；401过期，是否不续期待确认。
- 22 DELETE /admin/session [A] →204，撤销当前会话，重复可204；前端清本地编辑暂存。
- 23 PUT /admin/password [A，无V] {currentPassword,newPassword} → sessionsRevoked:true并清Cookie；403 REAUTH_FAILED/422密码规则，含当前全部既有会话失效须重登。

### 内容编辑与生命周期（API 125–133行，9项）：

- 24 GET /admin/contents [A] status?,type?,q?,year?,categoryId?,tagIds?,scheduleStatus?,page,pageSize → items含id/type/title/status/revision/hasUnpublishedChanges/schedule/readCount+分页；所有非回收站；后台q仍仅标题/类型名/标签。
- 25 POST /admin/contents [A，无V] {type,workingCopy?} →201 E，draft；允许不完整，422非法type/媒体ID；冲突另存仅当前编辑数据，不带liveVersion/已发布状态，不公开草稿媒体。
- 26 GET /admin/contents/{id} [A] → E（完整编辑及线上快照摘要）；404，回收站不直接编辑。
- 27 PATCH /admin/contents/{id} [A,V] workingCopy字段与发布元信息建议值 → 新revision,完整workingCopy,savedAt,hasUnpublishedChanges；409暂停保存/422非法引用；不切liveVersion、不建历史、不收密码；若计划转needs_confirmation响应也须反映。
- 28 POST /admin/contents/{id}/preview [A,V] {revision} → bodyMarkdown,project?,media[],renderContext:{preview:true},validation；409过期/422不安全引用；只预览已保存稿，不生成匿名分享链接、不计阅读。
- 29 POST /admin/contents/{id}/publish [A,V] {revision,publishedAt?,showUpdatedAt?,confirmPublicMediaIds?} → status,publishedVersionId,revision,publishedAt,updatedAt,historyVersionId,url；409未保存/计划冲突/媒体未确认，422必填/未完成上传/缺文件；原子发布+存历史，失败保旧线上。
- 30 POST /admin/contents/{id}/withdraw [A,V] → status:withdrawn,revision,schedule:null；409状态错误；立即全渠道移除，建议取消计划及撤销本篇凭证。
- 31 PUT /admin/contents/{id}/access [A,V] {mode:public|password,password?,confirmPreviouslyPublic?,confirmPublicMediaIds?} → accessMode,hasPassword,revision,credentialsRevoked；设/改密码必带新password；409 PUBLIC_MEDIA_CONFIRMATION_REQUIRED、422缺提醒确认；取消密码不自动发布；不改正文updatedAt。
- 32 DELETE /admin/contents/{id} [A,V] 前端确认 → id,status:trashed,revision,deletedAt,purgeAt；404，立即下线并取消计划，保留媒体，建议撤凭证。

### 定时（API 143–146行，4项）：

- 33 GET /admin/schedules [A] status?,page,pageSize → items:{id,contentId,publishAt,timeZone,targetRevision,status,lastError?,attempts}+分页；状态pending/needs_confirmation/running/succeeded/failed/cancelled，安全错误。
- 34 PUT /admin/contents/{id}/schedule [A,V] {publishAt,revision,confirmPublicMediaIds?} → schedule,revision；targetRevision绑定本次最终编辑版；422非未来/发布校验失败、409执行中/已执行/并发/媒体未确认，一篇最多一个待执行计划。
- 35 DELETE /admin/contents/{id}/schedule [A,V] → schedule:null,revision；409执行中/已执行，不撤下已有线上。
- 36 POST /admin/contents/{id}/schedule/retry [A,V] {revision,confirmPublicMediaIds?} →202 schedule,revision，随后列表查实际结果；409非failed/目标已改，重校验，失败保稿与lastError。后台执行共享内容并发边界，改稿暂停并重新确认为建议，计划保存的公开确认不提前公开文件，访问/引用变化可使确认失效。

### 历史/回收（API 158–164行，7项）：

- 37 GET /admin/contents/{id}/versions [A] 分页 → items:{id,reason:publish|manual,createdAt,title}+分页；最多30版，404，自动保存不计。
- 38 POST /admin/contents/{id}/versions [A,V] {revision,label?} → versionId,createdAt,revision；409基线变，只存已保存稿，超30清最旧，活跃编辑/线上快照建议不算历史额度。
- 39 GET /admin/contents/{id}/versions/{versionId} [A] → id,createdAt,reason,snapshot,missingMediaIds[]；404已淘汰，不返密码/摘要哈希，媒体可已删除。
- 40 POST /admin/contents/{id}/versions/{versionId}/restore [A,V] → E,missingMediaIds[]；409未确认冲突/有计划、422类型不兼容；只改编辑稿，已发布仍published+hasUnpublishedChanges，线上不变，缺媒体发布前修复，不复活旧密码凭证。
- 41 GET /admin/trash [A] type?,page,pageSize → items:{id,type,title,revision,deletedAt,purgeAt}+分页；到期不再存在。
- 42 POST /admin/trash/{id}/restore [A,V] → E且draft、无liveVersion/计划；404已清理、409 SLUG_CONFLICT，不恢复公开/失效凭证。
- 43 DELETE /admin/trash/{id} [A,V] {confirmation:{contentId}} →204；422确认不匹配、409已恢复；删内容及关联不删媒体，记审计。

### 组织（API 176–191行，16项）：

- 44 GET /admin/categories [A] → items:{id,name,slug,revision,referenceCount},集合revision；计数可含草稿。
- 45 POST /admin/categories [A，无V] {name,slug?} →分类对象+集合revision；name必填，409名称/slug重复。
- 46 PATCH /admin/categories/{categoryId} [A,V] {name?,slug?} →更新对象+revision；409重复/并发，名称改动需更新公开关联呈现。
- 47 DELETE /admin/categories/{categoryId} [A,V] →204；建议被引用409 IN_USE，先解引用，不删内容，无另设批量解引用端点。
- 48 GET /admin/tags [A] → items:{id,name,slug,revision,referenceCount},集合revision；含非公开引用。
- 49 POST /admin/tags [A，无V] {name,slug?} →标签对象+集合revision；409名称/slug重复。
- 50 PATCH /admin/tags/{tagId} [A,V] {name?,slug?} →对象+revision；409重复/并发。
- 51 DELETE /admin/tags/{tagId} [A,V] →204；建议IN_USE拒绝，先移关联，不删内容。
- 52 GET /admin/curation [A] → revision,featuredIds[],pinnedByType:{article:[],note:[],project:[]}；前台仅已发布，后台可提示不可见。
- 53 PUT /admin/curation [A,V] 完整有序featuredIds及pinnedByType →新配置+revision；422无效/重复ID/置顶类型错；精选顺序唯一归此维护，不与site首页项目顺序互覆盖。
- 54 GET /admin/series [A] 分页 → items:{id,name,visible,revision}+分页；含隐藏。
- 55 POST /admin/series [A，无V] {name,coverMediaId?,intro?,visible?,confirmPublicMediaIds?} →专题详情+revision；422缺name、409封面公开未确认。
- 56 GET /admin/series/{seriesId} [A] → id,name,slug,cover,intro,visible,revision,members:{contentId,type,status}[]；草稿仅此端可见。
- 57 PATCH /admin/series/{seriesId} [A,V] {name?,slug?,coverMediaId?,intro?,visible?,confirmPublicMediaIds?} →详情+revision；409 slug重复/公开未确认，不支持专题密码。
- 58 PUT /admin/series/{seriesId}/members [A,V] {contentIds:[]}完整有序混合成员 → members,revision；422重复/无效/回收站ID；多专题复用、加入不解锁。
- 59 DELETE /admin/series/{seriesId} [A,V] →204；只删专题及关联不删成员。

### 媒体（API 197–201行，5项）：

- 60 GET /admin/media [A] kind?,q?,page,pageSize → items:{id,name,mime,size,status,visibility,publicReasons,revision}+分页+uploadPolicy；q仅文件名/说明，不套内容搜索；policy列格式/最大字节，不收视频。
- 61 POST /admin/media [A，无V] multipart file,description? → id,status:processing|ready,variants[],revision,visibility,publicReasons；413/415/422，原图保留/图片优化，processing不能发布引用。
- 62 GET /admin/media/{mediaId} [A] → id,status,lastError?,description,revision,variants[],references:{contentId,versionKind,role}[],publicReasons[],visibility；引用含草稿/线上/历史、封面/简历等，仅管理员。
- 63 PATCH /admin/media/{mediaId} [A,V] {description?} →媒体信息+revision；422非法说明，不能手动绕过计算改公开标记。
- 64 DELETE /admin/media/{mediaId} [A,V] {confirmReferenced?,confirmation:{mediaId}} →204；409 MEDIA_IN_USE+引用；再次确认能否强删待定，不能静默破坏引用，不由删内容级联调用。

### 资料/站点/稳定地址（API 211–216行，6项）：

- 65 GET /admin/profile [A] → revision,fields:{avatar,nickname,bio,location,contacts,socialLinks},visibility,experiences[],resume:{mediaId?,downloadEnabled}。
- 66 PATCH /admin/profile [A,V] fields?,visibility?,experiences?,resume?,confirmPublicMediaIds? →新profile+revision；experiences完整有序数组，education/internship/work、时间/单位/说明，建议逐项visibility；422简历非PDF/非法链接、409公开未确认；保存立即生效，不走发布。
- 67 GET /admin/site [A] → revision,name,description,iconMediaId,shareImageMediaId,navigation[],homeSections[],showReadCount,timeZone；无服务器密钥。
- 68 PATCH /admin/site [A,V] 上述可编辑字段及confirmPublicMediaIds? →新site+revision；navigation/homeSections数组顺序即展示顺序、可含有序项目ID；422非法外链/资源/重复顺序、409公开未确认；前台过滤未发布，timeZone供北京时间显示。
- 69 GET /admin/contents/{id}/links [A] → revision,canonicalSlug,aliases[]；404。
- 70 PUT /admin/contents/{id}/links [A,V] {slug} → canonicalSlug,url,aliases[],revision；409 SLUG_CONFLICT、422非法/保留路径；立即保留旧址直跳最新，workingCopy.slug只首次发布，历史恢复不覆别名；组织slug路由另定。

### 审计/备份/导出（API 228–234行，7项）：

- 71 GET /admin/audit-logs [A] action?,contentId?,from?,to?,page,pageSize → items:{id,action,targetId,occurredAt,result,safeDetails}+分页；发布/撤下/删除/恢复/内容及管理员改密，安全详情无密码/凭证/正文/密钥。
- 72 GET /admin/backups [A] 分页 → items:{id,createdAt,status,scope,size?,lastError?,retentionClass}+分页,lastSuccessAt,lastFailure?,policy；无备份返回空及失败/未执行真状态。
- 73 POST /admin/backups/{backupId}/restore-check [A，无V] {currentPassword} → backupId,scope,warnings[],confirmationToken,expiresAt,currentDataRevision；403 REAUTH_FAILED/422损坏不兼容；令牌绑定管理员/备份/范围/当前数据，不记密码。
- 74 POST /admin/backups/{backupId}/restore [A,V=currentDataRevision] {confirmationToken,confirmOverwrite:true} →202 operationId,status:pending,scope；409备份/数据变化/恢复中、422令牌过期不匹配；先备份当前数据，失败停止覆盖，后查真实操作状态。
- 75 POST /admin/exports [A，无V] {contentIds?:[],types?:[],includeMedia:true} →202 operationId,status；422范围非法/缺文件处理待定；Markdown+元信息+媒体，密码内容仅管理员，包不含密码摘要/会话/密钥；无导入。
- 76 GET /admin/operations/{operationId} [A] → id,kind,status:pending|running|succeeded|failed,progress?,lastError?,downloadAvailable?,expiresAt?；404，真实完成才succeeded，失败可读。
- 77 GET /admin/exports/{operationId}/download [A] →压缩字节及安全文件名；409未完成、404过期，逐次管理员鉴权，无持久公开链接。

## 四、HTTP外责任与验收责任（API 135–152、166、203–205、218–238、365–376）

前端：编辑/预览切换、左右对照/高亮/目录/移动交互，3秒触发、保存状态、上传进度、发布前等待、离开提醒、断网暂存及清理、冲突保留文本并选择加载/另存；不能靠按钮状态认成功。Markdown/嵌入过滤需前后端明确共同责任，禁止任意脚本。无“本地暂存”“目录生成”“推荐算法管理”额外端点。
服务端请求层：权限/CSRF/限流、revision/幂等、字段及链接校验、保存与媒体状态再校验、原子发布、历史/审计/公开投影/文件引用与缓存一致性；所有管理预览/文件下载/导出鉴权。
后台任务：定时到时执行及失败记录/重试状态、原子发布/历史/投影/缓存/审计；图片处理原图保留/派生状态；每日备份/7天4周轮换与失败可见；回收站30天清理、历史超30清理，不级联媒体。管理计划端点只配置观察，不依赖浏览器倒计时或公开触发端点。
部署：唯一管理员初始化/忘记密码重置及权限、密钥/存储配置；备份与运行数据隔离、轮换细则/费用/调度/故障补偿；上线前实际完整恢复演练并记录证据。危险恢复展示范围→当前密码→明确覆盖确认→校验数据版/令牌→先备份→异步恢复；建议期间停写，之后重建投影/引用/缓存并使管理员/单篇凭证失效；失败保前置备份和状态，回滚能力须部署定义，不能承诺未实现的事务恢复。

## 五、第10节全部13项待定（API 407–419行，均未批准）

- D1 必填/默认访问：建议草稿只type；文章标题+非空正文、短记录文字/图/链接至少一项、项目名称+至少一项描述，新稿默认public但显式发布，密码发布须已设密码；最终产品确认，不能硬化校验。
- D2 项目/摘要：oneLineIntro作为人工摘要且受summaryPublic控制，name映射title；结构化与正文组合、长度及URL限制待定，风险是重复编辑及密码详情泄露。
- D3 分页/排序/错误：20/100、关键词100字符、稳定并列排序、普通同类型上下篇/共同标签少量相关均建议；HTTP/code、空值、page总数形式须统一后才能固定类型。
- D4 版本/重试：revision+If-Match、409/428、共享内容并发边界、幂等24小时均建议；超时重读确认，不可重复发布。
- D5 计划/访问：只草稿/撤下、绑定已保存版、改稿暂停、用当前密码重查媒体为建议；已发布定时更新、publishedAt在保存或执行确定、重试是否立即执行待确认。
- D6 历史恢复：只编辑数据、不回密码/访问配置/别名/计数/计划/登录，先取消计划、回收站留历史并限30版、缺媒体提示，是否存访问模式展示快照待确认；不得复活旧凭证。
- D7 slug/组织删除：别名保留至彻删，彻删后占用与否待定；分类标签引用时先解除再删为建议；专题草稿仅管理可见。
- D8 媒体/缓存：格式/大小/派生尺寸/引用语法、历史引用阻删与否、确认删除占位待定；默认私有/发布计算/保护无公共缓存/撤下改密失效为建议；对象存储/签名/CDN均未选。
- D9 备份恢复：北京时间每日/周界、日7周4逻辑标记、一次性5分钟令牌、停写为建议；位置/费用/完整性/加密/失败重试及账号/内容密码备份范围、恢复后密码/会话策略必须另定。
- D10 导出：显式范围、线上/当前编辑版选项、建议默认当前编辑版并标状态；缺媒体建议列清单，包有效期/格式/下载错误码待定。
- D11 搜索/去重：子串忽略大小写及匿名浏览器+内容30分钟建议；q只三类字段是确定需求，具体匿名存储/防滥用未定，不承诺UV。
- D12 sitemap/RSS/分享：锁定元信息页入sitemap、公开RSS全文或摘要待定；预渲染/分享抓取/缓存/导出防正文及workingCopy JSON泄露。
- D13 管理安全/复用：Cookie/CSRF/限流阈值/密码规则随部署；管理员默认7天不变；简历关闭阻断下载，已公开复用无法收回；建议独立简历文件及资料公开确认。

## 六、额外需要评审澄清的契约接缝（不能由实现者自行选定）

- A. 公共包装约定与表中“items,page”等简记容易误做内嵌page；统一为示例的顶层page。PATCH响应承诺完整workingCopy，但7.2示例仅返回bodyMarkdown，按242行“省略可选字段”解释仍不足以证明完整字段形状，需固定完整/局部定义及null语义。
- B. 标准“所有/admin除登录均会话+写CSRF”与重复退出可204的例外需说明无会话/无CSRF退出行为；登录CSRF启动及同源策略、GET session续期、会话到期是否滑动未细化。内容解锁“不读续期”明确，管理员不可自行套用。
- C. 一个内容revision必须同时覆盖编辑/发布/访问/链接/计划，但手动历史存版是否升内容revision、failed重试如何处理已变revision、schedule创建后targetRevision绑定最终r9与内部状态变更如何避免立即自冲突，以及header/body revision不一致均需规则。
- D. “封面始终公开”与“草稿媒体不因保存公开”、隐藏专题封面/私有avatar何时成为公开原因需统一为“实际公开投影使用”还是“配置即公开”；否则可能提前泄露草稿媒体。正文摘要/访问设置哪些立即生效、哪些待发布也应明确。
- E. 简历关闭阻断/resume/download，但通用媒体文件若可凭密码正文或曾公开引用访问，同文件独立公开性与简历开关边界必须回写；无需承诺撤回已下载副本。publicReasons引用结构目前只有内容ID示例，资料/站点/专题/简历的非内容所有者如何表达待定。
- F. 资料逐项visibility、经历字段、site navigation/homeSections、媒体variants及status/visibility、uploadPolicy、validation、safeDetails等结构未完整定义；固定响应类型前需补齐，不能从示例擅造业务结构。series创建无slug输入但详情有slug，自动生成/冲突规则应统一。
- G. 分类/标签改名是否即时影响已发布卡片与tag关键词、草稿标签变更是否影响公开线上投影；外部组织对象引用与liveVersion的快照边界未明。标签和分类的资源/集合revision在更新/创建/重排时如何同时推进需明确。
- H. 普通导航/相关内容的数量、稳定排序、空值（省略还是null）；公开分类标签空项；后台year对无publishedAt草稿如何筛；tagIds/数组查询编码；媒体kind/q及各长度限制未明，归入联调契约补齐。
- I. 计划手动发布/撤下/删除互斥和重复请求、定时错过触发时间/服务重启补偿/多执行者争抢需要可验证语义；不能由“有schedule端点”推定任务可靠性已达标。MEDIA_UNAVAILABLE只在341行示例出现，不是统一枚举已定。
- J. 彻删/过期后的slug占用、专题关联/首页配置/curation清理、回收站恢复后旧引用顺序，历史与线上媒体引用删除保护缺少完整矩阵；避免默改线上内容或假称可完整恢复。
- K. 备份currentDataRevision需说明覆盖哪些写入（上传/读计数/会话/审计是否影响）、restore-check到执行的状态锁、令牌重放和幂等交互；账号/密码是否进包和恢复后失效方案为安全阻塞项。恢复失败如何报告/人工恢复，不可虚构原子回滚。
- L. 导出API body没有明确version选择字段，但第10节要求确认线上/编辑版；types/contentIds组合和空数组语义、includeMedia能否false、缺文件/包过期状态与异步并发数据快照未定。不能默认导出旧线上版或泄露工作稿。
- M. 基础需求只说打开正文后才计；服务端仅检查可读并不能证明客户端真正渲染正文，需确认reads接口可接受的防滥用范围，不引入画像或复杂统计。

## 实现前决策登记

下表保留首次审计及字段对齐状态；当前逐项实施选择、用户明确确认项和受影响测试以 implementation-decisions.md 为准。产品、架构、成本与数据安全选择由用户确认；常规协议细节由协调者与前后端对齐并记录，不能反过来改变已确认需求。reviewer 审查一致性，不替用户决定。

| 编号 | 决策主题 | 状态 | 确认结论与依据 |
| --- | --- | --- | --- |
| D1 | 必填字段与默认访问 | 待定 | 无 |
| D2 | 项目字段与摘要映射 | 待定 | 无 |
| D3 | 分页、排序与错误细节 | 待定 | 无 |
| D4 | 版本与幂等窗口 | 待定 | 无 |
| D5 | 计划范围、改稿与重试 | 待定 | 无 |
| D6 | 历史恢复边界 | 待定 | 无 |
| D7 | slug 占用与组织删除 | 待定 | 无 |
| D8 | 媒体格式、引用、删除与缓存 | 待定 | 无 |
| D9 | 备份轮换、恢复与秘密范围 | 待定 | 无 |
| D10 | 导出版本、缺文件与期限 | 待定 | 无 |
| D11 | 匹配和阅读去重 | 待定 | 无 |
| D12 | sitemap、RSS 与分享 | 待定 | 无 |
| D13 | Cookie、CSRF、限流与文件复用 | 待定 | 无 |
| A | envelope 与完整/局部响应 | 待定 | 无 |
| B | 登录、退出与会话续期 | 待定 | 无 |
| C | 共享 revision、计划目标与请求版本 | 待定 | 无 |
| D | 媒体公开时机与立即生效字段 | 待定 | 无 |
| E | 简历下载与文件复用边界 | 待定 | 无 |
| F | 未定义完整的资源结构 | 部分技术对齐，其余待定 | 首页分区、资料与媒体确认错误形状见 api/integration-shapes.md；非产品批准，Media 等完整结构仍待定 |
| G | 分类标签与线上快照、集合版本 | 待定 | 无 |
| H | 导航数量、空值及查询编码 | 待定 | 无；重复 tagIds 为讨论建议 |
| I | 生命周期互斥与任务补偿 | 待定 | 无 |
| J | 彻删、关联清理与恢复引用 | 待定 | 无 |
| K | 数据版本、恢复锁与失败处理 | 待定 | 无 |
| L | 导出范围及异步快照 | 待定 | 无 |
| M | 阅读计数防滥用边界 | 待定 | 无 |

## 七、可独立开发模块建议（仅责任划分，不选栈/数据库/任务平台）

建议先评审共享契约，再按六条完整业务线分工；跨模块只用约定接口，同一内容状态仍单一所有者。
- M1 账号/权限/安全基础：4个账号端点(20–23)，服务端初始化/重置、管理员鉴权/CSRF/限流、管理员及内容凭证校验/撤销原语、统一安全错误。内容访问模式写入仍由M2拥有；M1不直接改内容生命周期。
- M2 内容创作与生命周期：9项内容管理(24–32)+4项计划(33–36)+7项历史回收(37–43)+2项链接(69–70)=22项，统一拥有workingCopy/liveVersion/content revision/slug别名/历史/回收/发布及定时执行；三种类型复用模型与发布流程，项目不单拆另一套生命周期。任务调度触发作为适配边界，执行与手动发布共用原子业务操作。
- M3 媒体文件与保护：1项公共文件(19)+5项媒体管理(60–64)=6项；上传/优化/状态/引用查询/公开原因/确认及逐次文件授权；M2/M4/M5只提交引用差异和预检，不能自行改visibility。历史/草稿/线上/资料引用角色统一。
- M4 内容组织与公开阅读：16项组织管理(44–59)+公开内容01–09/地址解析13/页面14/RSS15/sitemap16/reads17/解锁18=31项；分类标签/精选置顶/混合专题、公共投影读取/筛选搜索/导航/XML/累计阅读；解锁委托M1验证凭证并从M2读当前访问代次，页面/别名解析委托M2。无另设项目生命周期，不复制受保护正文过滤规则。
- M5 资料与网站设置：公开10–12+管理65–68=7项；资料逐项可见/经历/简历开关/首页导航/设置立即生效及独立项目排序；公开内容一律取M4的C投影，媒体委托M3，精选唯一委托curation。
- M6 审计/备份恢复导出：7项(71–77)，统一operation状态及受控包下载、每日备份/轮换/恢复前备份/完整性状态、内容Markdown+元信息+媒体导出；审计记录接收各业务事件，恢复通过各所有者重建投影/引用/缓存和撤权，不通过跨模块直接绕过业务写表。
模块端点计数4+22+6+31+7+7=77。这是建议归属，M4范围较大，可后续内部按读侧适配器拆工作，但不得各写一份权限/公开投影。

## 八、共享基础接口建议及集成验收清单（逻辑能力名，不新增HTTP端点）

- S1 RequestContext/RequireAdmin/VerifyCSRF/RateLimit：输出已验证身份与安全requestId；ReadAccess(contentId,liveVersion,credentialGeneration)作为正文/文件/reads/导出/预览共用判断。
- S2 RevisionGuard/Idempotency：CompareAndMutate(resource,expectedRevision,action)及同身份同键同载荷结果；明确内容域和集合域边界、正文header版本一致、失败不改revision的规则后再实现。
- S3 ContentRead/PublishService：读取已保存稿与线上快照、ValidatePublish(type,revision)、原子Publish与ScheduleExecute共用入口，产出历史/审计/公开投影/引用/缓存变更；不可从调度复制一套发布逻辑。
- S4 PublicProjection/PublicCardQuery：按已发布+visible+summary/showUpdatedAt/readCount开关生成最小C；所有列表/专题/首页/导航/搜索/RSS/sitemap/分享共用，搜索字段白名单统一。
- S5 MediaReferenceService：ValidateReady、ResolveReferences(owner,versionKind,role)、CheckPublicExposure(confirmations,context)、ApplyReferenceChanges及AuthorizeVariantRead；确认绑定目标稿/访问设置，受保护文件无静态旁路；曾公开事实与当前公开原因区分。
- S6 StableLinkService：首次生成/占用/换址/保留别名/解析/过滤不可见内容，正文恢复和自动保存不越权改当前别名。
- S7 AuditSink/ChangeInvalidation：安全事件字段白名单；发布/撤下/删除/改密码/摘要开关/组织可见性/引用/资料设置/恢复等变更联动公共缓存与文件访问，事务或失败补偿机制随技术方案确认，不预选实现。
- S8 OperationService/BackupManifest/ExportSnapshot：真实pending/running/succeeded/failed状态、范围/完整性/缺文件清单/安全错误/包到期；RestoreBarrier与CredentialRevocation能力在恢复完成时统一调用。
- S9 Clock/后台作业适配：统一服务器时间/Asia-Shanghai展示、7天会话/解锁、30天回收、30版历史、7天4周保留；已确认时间与待定去重30分钟/幂等24小时/确认5分钟不得混成获批默认。
后续集成必须验证：保存与线上隔离；旧revision不会覆盖发布/改密码/计划；手动和定时发布竞争仅一次生效且一次历史；改稿/改访问使计划确认失效；单篇解锁不越权别篇/未引用文件，原图缩略图Range/HEAD同鉴权；公开复用确认失败不产生部分公开；撤下/删除全渠道移除；历史恢复不上线/不回密码、回收站恢复draft；资料隐藏/简历关闭无端点旁路；导出包及下载管理员鉴权；备份前置失败不覆盖且202不算成功。

## 未覆盖与证据限制

没有运行应用、请求API、执行测试/构建/功能或安全测试、数据库/缓存/任务竞态验证、媒体实际处理、真实备份或恢复演练，没有验证远程PR或部署状态；本报告只说明文档分析与端点集合覆盖，不证明实现存在或测试通过。没有选择语言/框架/数据库/存储/缓存/调度/部署方案；第10节与上述接缝按决策登记逐项确认。

review 权限按工作区及其子工作区归属划分。用户已关闭原develop reviewer，新ZCode session为 `872b1e6d-85b5-49c6-84fe-e2956e2c34bc`，终端 `term_08fa8b46-5048-4e75-bf9f-b548fc76720d`，只验收develop及其子工作区，实现PR须其针对待审SHA明确“验收通过”。frontend reviewer不替本线放行，接口协作不扩大权限。

用户关于工作区范围的直接澄清及旧授权解释撤回，见 [授权依据与对齐记录](development-status.md#授权依据与对齐记录)。用户随后已明确技术栈并授权本地开发，当前实现和测试状态见development-status；未取得本线新reviewer明确通过前仍不创建实现PR，不自行合并或部署。
