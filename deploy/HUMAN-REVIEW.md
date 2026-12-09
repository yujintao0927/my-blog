# 环境配置整理：人工 review 操作方案

接续更新：用户随后要求由开发会话继续执行本地/目标机验证并授权 SSH，IDEA 实际运行和服务器隔离验证已经完成，详见 [现场验证记录](SITE-VERIFICATION.md)。下文保留可复现的人工检查步骤；第 6 节原未验证表描述的是此前审阅时点，当前剩余项以现场记录为准。

当前受测实现为 `22ddb5cdd7138b35a9056dbf03d5a5fbabf73203`，包含现场发现的 Python 3.6 兼容修复；任务基线为 `4d2ffe2f18e4d3e5ed3fdb2c49d7f0a18b2b7c7c`。此前 `3ef6ab7` 及其 CI 属于上一阶段实现/验证证据，不代替本次新增修复的验证。后续审阅文档及 `.idea` 忽略调整不改变这一应用与部署脚本实现。审阅对象是配置、启动、迁移和验证流程，不要求重新验收全部博客功能。

开发已确认自查，独立 reviewer 已只读复审新增的 `7f07915..117d712`、重跑部署 26 项并核对现场证据，未发现阻塞缺陷；其要求本文档同步当前实现、CI 和测试数量，本次仅作该文档收尾。用户人工审阅尚未批准，代码审查不构成发布或部署批准。

PR：<https://github.com/yujintao0927/my-blog/pull/10>。当前实现 CI：<https://github.com/yujintao0927/my-blog/actions/runs/48020585841>（22ddb5c，success）。历史 3ef6ab7 CI 为 48015295364，保留在实施记录中。

## 1. 先确认审阅版本与证据

在仓库根目录 `D:/orca/workspaces/my-blog/deploy` 执行：

```powershell
git status --short --branch
git log -3 --oneline
git diff --stat 4d2ffe2 22ddb5c
```

预期：截至受测实现 22ddb5c，相对任务基线涉及 52 个文件（含配置、测试和文档）；后续仅文档/忽略调整可另查看 `git diff --stat 22ddb5c HEAD`。PR 相对 main 的完整差异还含之前的部署工作，不能将两个范围混为一谈。不要为获得干净状态执行 reset 或清理忽略目录。

在上述 CI 页面核对：frontend、backend、deployment-config、application-images 成功；images、deploy 跳过。查看 application-images 的 `Real production Compose acceptance (isolated Linux)`，应出现 secret 权限、管理员初始化、HTTPS 业务链路和重启持久化四组 PASS。

独立 reviewer 已重跑当前部署测试：26 项通过；已核对当前实现 CI。CI 还在 Python 3.6 容器单独运行两项进程 API 兼容回归，保留原两项真实容器和完整应用 Compose；后端为 Surefire 25 项、Failsafe 134 项，前端 221 项。目标服务器实际验证另有 SITE-VERIFICATION.md 的现场证据，不能用 CI 临时环境代替。

## 2. 阅读配置职责，确认符合你的使用习惯

先读 `deploy/ENVIRONMENTS.md`，再检查下列文件。此步骤只查看模板与代码，不展示或分享实际密码文件。

| 检查入口 | 你要确认的结果 |
| --- | --- |
| `backend/server/src/main/resources/application*.properties` | common 无本机凭据；local 明确导入项目私有配置；prod 要求参数和 secret，不退回 local |
| `backend/server/src/test/resources/application-test.properties` | 仅测试 classpath；显式 test，默认关闭调度 |
| `.run/BlogLocal.run.xml` | local Profile、server 模块、仓库根工作目录，无个人路径或密码 |
| `frontend/app/src/lib/server-config.ts` 与 `.env.example` | 服务端读取 API_ORIGIN；默认 API 8080 / 站点 3000；浏览器使用同源 API |
| `deploy/.env.example` 与 `compose.yml` | 普通配置、密码、发布镜像职责分离；Java 仅挂应用密码，MySQL 才挂 root 密码 |
| `.github/workflows/ci-cd.yml` | PR 构建并验收实际镜像；main 发布同次验收产物；PR 不发布、不 SSH |

## 3. 在 IDEA 直接运行本地后端

前提：本地 MySQL、JDK 21+、Maven 和 Node 22 可用。使用专门的本地 review 数据库，例如 `my_blog_dev_review`，由你在自己的数据库工具准备，并授予本地配置用户必要权限。不要使用生产库。

首次没有 `backend/.local/development/backend.properties` 时，选择以下一条准备命令；已有文件不必重建，也不要删除以触发导入。

```powershell
./backend/scripts/init-local-config.ps1
# 或明确选择一次性导入个人 MySQL 连接：
# ./backend/scripts/init-local-config.ps1 -ImportPersonalMySql
```

无密码模板需要你在本机编辑器填写。不要把内容贴进聊天。正常启动不应再读取个人 `local-services.toml`。

为避免占用其他会话的 3000/8080，本方案示例用 13000/18080。先确认这两个端口空闲；若已占用，选另一对端口并同步下文配置，保留已有进程。

在 IDEA 打开仓库根，导入 `backend/server/pom.xml`，选择 **BlogLocal**。核对模块 `server`、Profile `local`、工作目录仓库根。仅在你的本地运行配置中增加以下程序参数，不提交个人修改：

```text
--server.port=18080 --blog.public-origin=http://127.0.0.1:13000 --blog.data-dir=backend/.local/manual-review/runtime --blog.backup-dir=backend/.local/manual-review/backups --spring.datasource.url=jdbc:mysql://localhost:3306/my_blog_dev_review?useUnicode=true&characterEncoding=UTF-8&connectionTimeZone=UTC
```

若本地 MySQL 非 localhost:3306，将 URL 改成自己已确认的连接地址；用户名和密码继续来自私有文件，不放进参数。直接点击 Run，无需先执行 start-local.ps1。

预期：激活 local、监听回环地址 18080、数据写入独立 manual-review 目录；不读生产 secret、不连接生产库。浏览器打开 `http://127.0.0.1:18080/api/v1/site` 应得到含 `data` 的 JSON。若运行失败，保留错误并检查模块、工作目录、数据库与端口，不通过清空数据排错。

## 4. 启动前端并检查真实业务链路

如果已有 `.env.local`，先在自己的编辑器保留原配置，再临时调整；没有时从 `.env.example` 复制。仅设置本地普通参数：

```dotenv
API_ORIGIN=http://127.0.0.1:18080
SITE_ORIGIN=http://127.0.0.1:13000
```

前端目录运行：

```powershell
cd frontend/app
npm ci
npm run dev -- --port 13000
```

打开 `http://127.0.0.1:13000` 和 `/admin/login`。开发者工具 Network 中，浏览器 API 应请求 `http://127.0.0.1:13000/api/v1/...`，不直接请求 18080。

使用该独立 review 库的管理员。若库为空，可先停掉自己的 IDEA 进程，在同一个本地运行配置保留上述数据库/目录参数，额外加 `--blog.admin-command=init --blog.jobs.enabled=false --blog.content.scheduler-enabled=false`，并在 IDEA 本地环境变量输入自选的 `BLOG_ADMIN_USERNAME`、`BLOG_ADMIN_PASSWORD`。运行应正常退出；随后移除这三个程序参数及两个管理员变量，再正常运行。不要把密码保存进共享 `.run` 文件；已有管理员不要重置或重复初始化。

| 人工操作 | 预期结果 |
| --- | --- |
| 无痕窗口访问 `/api/v1/admin/session` | 401，不返回管理员资料 |
| 正常登录 | 可进入后台；Network 请求同源，响应不包含数据库凭据 |
| 新建标记为“配置 review”的临时动态，保存、修改再发布 | 后台操作成功；无痕窗口能读到最终发布正文 |
| 上传一份临时 PDF，保持私有 | 管理员能下载；将实际下载地址放到无痕窗口，无法读取文件正文 |
| 只重启自己启动的 IDEA 后端和本地 Next | 发布正文和附件仍在；登录会话仍有效 |

local 使用 HTTP，Cookie 不要求 Secure；生产 CI 已另行验证 HTTPS 下 Secure、HttpOnly、SameSite 和七天有效期。不要因为本地 Cookie 无 Secure 就修改生产设置。

完成后可以通过后台正常删除本次测试内容，保留问题现场；还原自己的前端配置和 IDEA 临时参数。不要删除已有开发库、runtime 或备份来清理。

## 5. 检查拒绝路径与服务器迁移代码

仓库根运行已有隔离回归：

```powershell
python -m unittest discover -s deploy/tests -v
```

需要 Docker Compose 和 PowerShell。预期 26 项通过；包含凭据导入脱敏、迁移保留密码/重复运行/冲突拒绝、生产模型拒绝、仅拉应用镜像及进程 API 兼容检查。Python 3.6 API 由当前 CI 的独立容器回归和目标机 3.6.8 实际回归验证；Windows 通过不证明 Linux 文件所有权生效，实际非 root 访问另有 CI 与目标机现场证据。

人工阅读 `migrate_secrets.py` 和 `validate-production.py`，确认以下约束符合你的要求：

- 既有服务器原两份密码保留，备份 `deploy.env.before-secrets`，不创建替代账号密码，不访问数据库。
- 冲突、缺失来源和不支持的格式拒绝；不能用 `--initialize` 修复既有服务器缺失凭据。
- shared/secrets 目录 root-only，应用密码 root:10001 / 0440，root 密码 root:root / 0400。
- deploy.env 无密码和镜像版本；release.env 仅两份 digest；不把 MYSQL_PASSWORD_FILE 当作密码轮换功能。
- `prepare_images.py` 保留离线基础镜像检查，不要求目标机重新从 Docker Hub 拉全栈。

本阶段只审阅迁移方案，不在目标服务器执行迁移、初始化、发布、修改开关或恢复。服务器的具体执行步骤在你批准本轮代码后，结合当时版本与现场单独确认。

## 6. 记录结论

反馈时给出：审阅代码 SHA、完成的步骤、实际结果、问题操作与预期/实际差异。日志和截图先去掉密码、Cookie、CSRF Token 与私钥。

可以批准“本轮配置整理代码”，同时保留下列上线前验收项；代码批准不等于合并、镜像发布或生产部署批准。

| 尚未实际验证 | 后续需要的证据 |
| --- | --- |
| IDEA GUI | 第 3 步直接点击运行的结果 |
| 目标机挂载与 SELinux | 目标机脱敏校验和实际非 root 容器访问，不能关闭 SELinux 掩盖错误 |
| GHCR 认证及镜像层下载 | 目标机实际拉取指定 digest 成功 |
| 首次上线资源峰值 | 目标机迁移、业务请求、备份和续期时的资源数据 |
| 常驻证书续期 | 首次成功发布后的 timer 状态和 service 结果 |
| 异地备份及生产恢复 | 确认的备份目的地与隔离恢复验收；当前尚未完成 |

服务器证书状态与到期日沿用此前用户提供的信息，没有在本轮独立连接核验。不要根据该历史日期推定审阅当天证书仍有效。
