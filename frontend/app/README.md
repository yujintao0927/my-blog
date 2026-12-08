# 正式前端

React + TypeScript + Next.js；位于独立 `frontend/app/`，原型保持不变。当前为开发及独立审查阶段，尚未完成真实后端联调，不允许提前提实现 PR 或发布。

## 本地运行

Node 22.12 以上，当前使用 Node 22.23.2。在此目录执行 `npm ci`、`npm run dev`，访问 `http://127.0.0.1:3000`。`npm run test` 执行前端行为回归，`npm run typecheck` 检查类型，`npm run build` 构建，`npm start` 启动已构建工程。

本地默认前端 3000、后端 8080。复制 `.env.example` 为忽略且不进入镜像的 `.env.local` 后设置真实 `API_ORIGIN`（业务API服务器的 origin，不带 `/api/v1`）与 `SITE_ORIGIN`（浏览器访问的站点 origin）。示例地址不是实际已运行服务。缺少API配置时明确返回503，不启用演示／mock兜底。业务服务和账号初始化由后端工作区提供。

配置统一由 `src/lib/server-config.ts` 在服务端运行时读取校验，以 `server-only` 防止客户端误导入；不使用 NEXT_PUBLIC_API_ORIGIN，不在 next.config.ts 编译注入地址或密码。NODE_ENV 只使用 Next 标准值。完整后端启动与服务器迁移见 [环境说明](../../deploy/ENVIRONMENTS.md)。

## 代理与部署前置条件

- 浏览器始终访问同源 `/api/v1`，前端代理按白名单转发 Cookie、CSRF、If-Match、幂等键及文件Range；文件流不全量缓冲。所有响应private/no-store，避免跨身份缓存。
- 写请求必须设置合法的 `SITE_ORIGIN`（开发环境也不根据请求地址推测）；其值用于校验浏览器Origin，因此支持TLS在外部反向代理终止，不依赖内网request.url猜测公网站点。
- Next的通用Request不能安全获知原始连接IP。若前面有可信入口，设置 `TRUSTED_CLIENT_IP_HEADER=x-real-ip`：入口必须覆盖该头且禁止绕过入口直连Next；业务服务器只信任来自本前端代理的X-Forwarded-For。未配置不转发调用者可伪造的XFF，正式上线前必须验证原始IP限流链路，不能默认为准确。
- Cookie须由后端设置适当HttpOnly、Secure、SameSite与Path，不设置后端内部Domain；业务服务器识别可信转发Host/Proto及站点Origin，CSRF令牌与来源都要验证，前端校验不替代业务端授权。
- CSP需在实际资源域名、外部视频平台和Next脚本策略确定后与部署共同配置并验证；当前没有声称通过完整部署安全验收。Permissions-Policy默认禁用摄像头、麦克风和定位。
- `media:ID`由Markdown解析为受控file地址并附带内容上下文，tagIds使用重复查询参数；服务端核验真实引用。RSS与sitemap由后端产生XML，前端只转发。没有本地业务API、数据库或计划／备份任务实现。

## 数据与会话

管理页只在会话验证后挂载，登录失效时卸载以清界面数据；异常恢复文本按需求暂存在独立 `my-blog:editing:` 空间，重登后提示恢复。主动退出及成功修改管理员密码清理暂存，密码与会话令牌不进入浏览器存储。具体编辑器恢复行为由对应模块回归覆盖。

当前实现依据：[SaveController](src/features/editor/save-controller.ts) 在输入事件中同步暂存白名单编辑字段，[编辑器](src/features/editor/content-editor.tsx) 在认证后显示恢复提示并要求显式恢复；[401 卸载与恢复集成测试](src/integration/session-recovery.test.tsx) 覆盖实际共享 API、认证壳与编辑器链路。浏览器禁止存储/额度不足时显示复制提醒，不能保证恢复。这里的“已实现”仅指前端代码及隔离回归；真实重新登录 Cookie、跨设备版本与真实 API 联调仍为 **planned**。

Markdown原始HTML禁用、链接安全协议过滤，图片弹窗关闭恢复焦点。Client Component仍会被Next服务端预渲染；公开页必须由服务端先读取允许公开的内容并将正文渲染进HTML，锁定内容只输出元信息，浏览器解锁后按需获取正文。不能据此宣称服务端密码／媒体权限已验收。

当前已存在公开首页、三类列表、稳定阅读 `/c/[slug]`、专题与资料路由；[阅读服务端页面](<src/app/(public)/c/[slug]/page.tsx>) 与 [Reader](src/components/public/reader.tsx) 已实现上述分工，并有 SSR/403/404 前端回归。**planned**：真实 API、Cookie 七天解锁、服务端媒体保护/缓存失效及 SEO 抓取验收。缺少真实服务时页面显示错误，不把隔离测试数据当线上内容。

Markdown 使用块级标题前缀；公开正文采用稳定 `body-` 前缀，项目背景/职责/成果各用独立前缀，未指定的复用组件使用 React `useId` 隔离。块内指向已有标题的 `#fragment` 同步指向本块；阅读目录从实际 DOM 的完整 id 生成。基础阅读样式覆盖标题、列表、引用、代码、表格、分隔线、链接和图片；宽代码/表格在自身容器横向滚动，避免整页溢出。

外部视频使用 Markdown 的 `video` 代码围栏，块内只填写一条 HTTPS 视频地址。初始前端安全策略支持 YouTube、Vimeo 与 Bilibili 的标准视频页，先显示加载按钮，用户点击后才创建受限iframe；未知平台退回安全外链，不接受任意HTML／iframe或视频上传。允许平台范围仍需在跨端契约及独立审查中确认，不扩大本站内容密码对外部平台的保护承诺。

## 隔离浏览器验证数据

`tests/fixtures/api.mjs` 是明确启用的本地前端测试替身，不是业务API，不由工程导入、不在生产失败时兜底。只有设置 `BLOG_FRONTEND_TEST_FIXTURE=1` 才能启动，默认只监听127.0.0.1:3031；可用FIXTURE_PORT改为测试专用端口。所有文章与资料明确标为测试，不包含真实个人内容；锁定测试项目始终拒绝正文，避免模拟安全实现被误用。

浏览器验证时可临时把测试进程的API_ORIGIN指向这个监听地址，`/__test/requests`可只读核对请求记录。它只用于前端路由、SSR、布局、列表与锁定状态检查，不提供真实管理账号或后端业务能力，不能证明服务端密码、媒体权限、保存／发布、任务或备份安全。真实API联调仍需独立完成。

`npm run build` 后可执行 `node tests/proxy-runtime.mjs`：自动启动仅监听回环地址的临时压缩上游及真实 Next production server，验证 gzip/Brotli GET 完整正文、HEAD 无错误长度头及同源拒绝，再清理测试进程。Next 可对自己的响应流重新压缩，因此不禁止其合法 content-encoding；重点是无过期 content-length 及解码正文完整。这是运行时防御性回归，不将旧 content-length 复制直接判定为当前 Next 16 必然截断。
