# 陶釉旧街静态部署与旧前端退役

本变更对应用户最终决定：夜街接管 `/`，删除 Git 中整个 `frontend/`，不迁移旧访客页面、管理页面或旧首页，不提供 `/blog/`。业务后端、数据库、附件与管理员账号保留。夜街尚未展示正式博客数据，本次不把静态体验描述成已实现的博客管理系统。

UI 来源为 PR #13；部署分支取入 `c3715b0`，主工作区仍负责 UI 审查和 WebGL 2 实机验收。部署 PR 在 UI 审查与主工作区审核完成前不得合并。`DEPLOY_ENABLED` 已实测为 true，合并 main 将触发正式发布和部署。

本轮真实容器、目标机隔离 API/回滚及浏览器回退结果见 [2026-12-09 验收记录](verification/night-street-2026-12-09.md)。

## 服务与路径

- `frontend.Dockerfile` 使用 Nginx 1.28.0-alpine，非 root 用户监听 3000。只打包 `ui/index.html`、CSS、顶层 JS、assets 和 vendor；不打包测试、说明文档、个人配置或旧前端。原始 `ui/index.html` 不改写，保留离线打开能力。
- 入口 Nginx 的 `/api/v1/` 走内网 Java；其他路径交静态前端。根路径提供夜街，不使用 SPA 通配回退。旧 `/admin/*`、`/articles`、`/notes`、`/projects`、`/about`、`/contents`、`/series`、`/blog/` 等页面不再提供，返回 404。旧 RSS/sitemap/Next 静态资源也不再作为产品能力保留。
- 保留入口 `/healthz`；前端健康检查实际读取 `index.html` 与 `shot.js`，不再以已删除的后台登录页判断健康。
- 四服务保持 Nginx、静态 frontend、Java、MySQL。只有入口发布 80/443；静态前端只接 edge 网络，入口另接内部 application 网络访问 Java，数据库仍只接 database 网络。前端上限从 384 MiB 降为 64 MiB，四服务合计 1216 MiB；这不构成容量保证。
- 静态资源 URL 不变，因此使用 `max-age=0, must-revalidate`，避免升级/回滚后继续使用不匹配脚本。横/竖屏 MP4 支持 Range、HEAD 与正确 MIME。

## 移除 Next 后的 API 边界

入口对 API 写入要求真实 Origin 精确匹配 `https://PUBLIC_IP`，并拒绝 `Sec-Fetch-Site: cross-site`；缺失 Origin 也拒绝。不为调用方伪造 Origin，不启用跨域。Nginx 只转发既有代理允许的业务头，以及原始 Content-Type、Cookie、Origin、Sec-Fetch-Site、CSRF、If-Match、幂等键、Range 等；客户端 IP/Forwarded 头由入口覆盖，客户端不能伪造。

Java 的管理员会话、Secure/HttpOnly/SameSite Cookie、Origin/CSRF、版本冲突、内容发布、附件鉴权和数据持久化继续由原后端负责。管理 API 保留不意味着管理网页保留；当前仅可由明确授权的同源 API 客户端使用。API 响应维持 private/no-store，压缩响应按原始字节流转发，保留编码、长度和 Range 语义。

## 验收入口

```powershell
node --test ui/tests/*.test.cjs
python -m unittest discover -s deploy/tests -v
python deploy/tests/verify_runtime.py
docker build -f deploy/docker/frontend.Dockerfile -t my-blog-frontend:night-street .
```

完整应用验收需要独立 Linux Docker 环境与已构建的两份镜像：

```bash
sudo python3 deploy/tests/verify_application.py CANDIDATE_FRONTEND CANDIDATE_BACKEND \
  --rollback-deploy /path/to/previous-verified/deploy \
  --rollback-frontend PREVIOUS_VERIFIED_FRONTEND_DIGEST \
  --rollback-backend PREVIOUS_VERIFIED_BACKEND_DIGEST
```

脚本创建随机 Compose 项目、回环端口、临时证书、数据库和目录。它验证夜街根路径、24 份资源的真实字节/MIME、视频 Range/HEAD、旧页面与源文件 404、管理员 API 登录、安全 Cookie、Origin/CSRF、编辑发布、私有 PDF 和重启持久化。传入回滚参数时，在同一隔离数据上切到上一个已验证发布，检查旧页面、会话、正文与附件，再恢复候选并重验。不会对正式数据库或 state 执行恢复、删除或覆盖。

## 回滚基线与限制

2026-12-09 只读核查：正式 `last-successful` 仍为 `629d93ec7c1620179fe046a1298f1a3839962044`，没有 deployment-failed 标记；正式续期 timer active。实际镜像为：

```text
ghcr.io/yujintao0927/my-blog/frontend@sha256:8a2994999b2ac3c53a626ee7913dd689df6a7ac079e0602d9650eb857dd298dc
ghcr.io/yujintao0927/my-blog/backend@sha256:d6697f77bfee0f9f85bec26ba7ff89381532a9aab2b6275baf035d2dee0dd4d7
```

保留该 release 的两份 digest、Compose/Nginx/MySQL 配置及已经修复的续期脚本。镜像/配置不复制进新生产源码；历史 Git 和服务器旧 release 保留用于恢复。不能只重置 Git 或对旧 SHA 执行 Actions：发布入口会拒绝非当前 main。

本次不改数据库结构或后端业务代码。需要正式回滚时，先核对候选和旧发布的迁移/数据兼容性、旧镜像缓存及证书配置；在维护窗口停止候选入口、静态前端和 Java，使用旧发布的真实路径与两份 env 启动旧栈，验证旧页面、API、会话及附件，再更新 deploy/last-successful 链接。保持数据库和文件目录，不运行管理员 init，不恢复快照覆盖新数据。若数据兼容性不成立，必须另行设计恢复，不能照搬本方案。

候选失败标记应在根因修复、回滚或恢复并验收后才处理。不要只删除标记后重试；不要把回滚测试或 CI 通过视为主工作区批准生产切换。
