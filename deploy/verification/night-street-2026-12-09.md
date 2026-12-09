# 夜街部署适配：隔离验收记录

本次只验证候选，不切换正式入口。UI 基线为 PR #13 的 `c3715b05a21068689b36c520bbc6d365cbe79661`；整套旧 `frontend/` 按用户最终决定从 Git 删除，未复制或迁移旧页面。

## 制品与环境

- 本机构建 `my-blog-frontend:night-street`，镜像 ID 为 `sha256:6b9de374ab033b696a965dd70949154d80932031bd9a7bb5569cbd5bf0b73922`，运行身份 `nginx`，没有 Node 或 `/app`。
- 通过 SSH 传入目标服务器的镜像 tar SHA256 为 `0e5b362971d62cced7d4d3881f7799dedbe6b77b5ca307e3967e891479321279`，两端一致。候选验收源码包 SHA256 为 `b4eb582600ec51475b619815f79cdfec92d47e86f0af03e7a8be127b9f2abc25`。
- 目标机验证目录 `/opt/my-blog/verification/night-street-c3715b0-deploy`，Python 3.6.8、Compose 2.27。运行新增完整应用验收，使用随机 `my-blog-acceptance-*` 项目、回环端口、临时证书、临时数据库密码和独立 state。
- 本轮后端使用正式已验证 `d6697f77…` digest；候选没有修改后端业务或数据库结构，仅修正生产属性中的代理说明注释。PR CI 仍会重新构建并验证两份实际候选镜像。
- 回滚基线是服务器实际 `last-successful=629d93e` 的 Compose/Nginx 配置及正式旧镜像 digest，具体值见 [部署与回滚说明](../NIGHT-STREET-DEPLOYMENT.md)。基线复制包含已修复的续期脚本，不是重新构建的旧镜像。

## 实际结果

| 检查 | 结果 |
| --- | --- |
| UI 行为回归 | 21 项通过 |
| Windows 部署回归 | 27 项执行，26 通过，Linux 续期回归 1 项按平台跳过；不将 Windows 视为权限证明 |
| Windows 真实基础容器 | 2 项通过；TLS/客户端 IP/缺失或恶意 Origin/跨站写入、gzip 原始字节/HEAD/Range，以及 448 MiB MySQL；Linux CI 首轮失败情况另见下文 |
| 非 root 静态运行 | Nginx 在 3000 启动；此前发现默认 proxy_temp 路径权限错误，改为 /tmp 下的临时路径后真实启动成功 |
| 目标机完整新架构 | 根页面精确等于 UI 入口，24 份资源逐字节/MIME 验证，视频 Range/HEAD，退役页面/测试/文档 404 |
| 直接 API 链路 | HTTPS Nginx → Java → MySQL 登录，Secure/HttpOnly/SameSite/七天 Cookie，Origin/CSRF 拒绝，编辑发布与公开 API，PDF 字节及私有鉴权通过 |
| 重启持久化 | 临时 MySQL/Java/静态前端重启后，正文、会话及附件鉴权通过 |
| 旧发布回滚 | 在同一独立 state 上切回实际旧发布，旧页面、管理员会话、正文、附件字节及匿名拒绝通过 |
| 候选重新应用 | 再切回候选，根入口和 24 份资源、会话、正文及附件通过，没有删除数据库或文件 |
| 工作流语法 | actionlint 通过 |

完整应用命令输出如下，未输出密码、Cookie 或 CSRF Token：

```text
PASS real UID/GID 10001 read-only application secret; root secret absent; unreadable source rejected
PASS schema migration and one-shot administrator init exit; repeated init refused
PASS root night street, 24 byte-exact static assets, video Range/HEAD, retired pages and source-file exclusion
PASS HTTPS Nginx → Java → MySQL login, Secure Cookie, Origin/CSRF, edit/publish and private attachment bytes without a Next runtime
PASS restart persistence of published content, administrator session and attachment bytes/authorization
PASS previous verified release rollback: legacy page, session, content and private attachment bytes retained
PASS root night street, 24 byte-exact static assets, video Range/HEAD, retired pages and source-file exclusion
PASS candidate re-applied after rollback without deleting database, sessions or files
```

## 浏览器与正式现场边界

Orca 浏览器打开实际静态镜像的本地回环端口：横屏选择 `assets/landscape.mp4`，竖屏 390×844 选择 `assets/portrait.mp4`；竖屏视频 readyState=4、error=null，资源失败列表为空。浏览器当前 WebGL 2 不可用，实际走视频回退，不把这一结果当作 WebGL 2 交互验收。WebGL 2 实机证据、UI 审查和主工作区批准仍是生产切换前置条件。

结束后验收项目容器/网络/临时 state 由脚本清理。服务器仅剩原四个正式容器，ID 与运行时长保持原值；正式入口、数据库、账号和 release 链接未改。保存的候选镜像缓存和 root-only 验收代码属于验证资料，不代表上线。

本记录不声称 PR CI 已结束或生产已切换。部署 PR 应先等待 PR #13 审查通过与合并，再由主工作区审查并决定生产合并；由于自动部署开关为 true，合并到 main 是实际部署动作。

## Linux CI 首轮失败与修正

`8583454` 的 [CI 48272231037](https://github.com/yujintao0927/my-blog/actions/runs/48272231037) 中，Linux 部署单测 27 项、Python 3.6 专项及 shell 语法均通过，但真实容器测试的 gzip GET 得到 403，导致 application-images 未执行。该轮不能作为候选新构建两份镜像的验收证明。

已在独立 Linux 容器复现上游错误 `open() "/fixtures/api.json.gz" failed (13: Permission denied)`：Nginx 非 root worker 无法遍历绑定的 TemporaryDirectory 0700 根目录。将假响应目录改为 0755 后，同一请求从 403 变为 200，生产鉴权配置不变。修复只将专用 compressed 子目录以 0755、假响应文件以 0644 挂载；含测试 TLS 材料的父临时目录继续私有，所有状态、字节、HEAD/Range 断言保留。容器命令封装同时采用 Python 3.6 支持的进程 API，便于在目标 Linux 独立复验。修复后的 Linux 完整 CI 需另行记录，不复用旧轮结果。

修复后在目标 Linux/Python 3.6.8/Compose 2.27 上独立重跑完整 `verify_runtime.py`：两项均通过（29.136 秒），包括全部 gzip GET/HEAD/Range 断言。Windows 部署套件再次为 26 项通过、1 项按平台跳过。这些结果仍不代替修复 SHA 的 GitHub 完整镜像构建与验收。
