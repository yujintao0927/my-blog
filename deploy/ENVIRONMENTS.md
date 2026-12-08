# 环境配置、迁移与审阅入口

本文最初对应环境配置整理。PR #10 合并后，用户已另行授权首次生产部署，当前网站已上线，执行记录与续期修复见 [首次生产部署记录](FIRST-PRODUCTION.md)。`DEPLOY_ENABLED` 仍为 false，后续自动部署尚未开启。

## 文件职责

| 文件 | 内容与读取入口 |
| --- | --- |
| `backend/server/src/main/resources/application.properties` | 各环境共有的非敏感框架配置，无默认环境 |
| `application-local.properties` | 127.0.0.1:8080、my_blog_dev、浏览器 3000、非 Secure Cookie、本地目录与必需私有 import |
| `application-prod.properties` | 0.0.0.0:8080、可信代理、Secure Cookie、必需的运行参数和 `/run/secrets/` configtree |
| `backend/server/src/test/resources/application-test.properties` | 独立测试连接与目录、默认关闭调度；基类与重启子 JVM 显式选择 test |
| `backend/server/local.properties.example` | 无真实密码的本地模板 |
| `backend/.local/development/backend.properties` | 忽略的个人配置，Spring 原生 datasource 属性；不随镜像打包 |
| `.run/BlogLocal.run.xml` | IDEA 主类、server 模块、仓库根工作目录与 local Profile，无个人路径或密码 |
| `frontend/app/.env.example` / `.env.local` | 示例 / 忽略的本机实际配置；API 8080、站点 3000 |
| `frontend/app/src/lib/server-config.ts` | 只允许服务端导入，集中校验 Origin 和受信入口头；按请求读取运行配置 |
| `deploy/compose.yml` | 生产四服务、内网、挂载、内存与日志限制、健康检查、显式 prod / production |
| `/opt/my-blog/shared/deploy.env` | 该服务器普通配置，无数据库密码、无应用镜像版本 |
| `/opt/my-blog/shared/secrets/mysql_app_password` | 原应用数据库密码；root:10001，0440 |
| `/opt/my-blog/shared/secrets/mysql_root_password` | 原 root 密码；root:root，0400，仅挂给 MySQL |
| `/opt/my-blog/releases/<SHA>/release.env` | 只含前后端 GHCR digest，与 shared 分开显式加载 |

Spring 配置按标准优先级覆盖；不要保留旧的全局 `BLOG_*` / `SPRING_*` 环境变量，否则可能覆盖本地私有文件。生产部署前会拒绝与文件同名的 shell 变量及 Compose/Spring 配置覆盖，校验最终模型，避免静默连错环境。不要使用 `NODE_ENV=prod`、`NEXT_PUBLIC_API_ORIGIN` 或 Next `env` 构建注入地址。

## 本地首次准备与启动

需要 JDK 21+、Maven、Node 22 和可连接的本地 MySQL。在仓库根运行：

```powershell
# 只生成无密码模板，然后在自己编辑器填写忽略文件。
./backend/scripts/init-local-config.ps1
# 或者首次就明确选择从个人 local-services.toml 导入一次：
# ./backend/scripts/init-local-config.ps1 -ImportPersonalMySql
```

两条是二选一。已存在文件时不覆盖、不导入；如需迁移旧配置，请在自己的编辑器核对后编辑该文件。导入支持旧平铺格式和 `[mysql]`，不改个人配置，不打印秘密。个人配置路径可用 `-ServicesFile` 指定；应用、IDEA 和正常启动脚本不再读取它。Windows 新建私有文件只授予当前用户访问。

旧 `start-local.ps1` 的 `-Container`、`-ServicesFile` 参数已移除：`-ServicesFile` 改在首次准备器使用，`-Container` 仍可用于隔离验证脚本 `local-mysql.ps1`；日常启动直接读取项目 properties，不再依赖 Docker exec 或个人凭据导入。

在 MySQL 中准备 `my_blog_dev`（UTF-8），并为配置的用户授予此库所需权限。脚本不再隐式创建数据库，连接参数可以在私有文件用 `spring.datasource.url/username/password` 覆盖。不能将真实密码放到运行参数或共享 IDEA 配置。

导入 `backend/server/pom.xml` Maven 模块，在 IDEA 打开仓库根目录，选择共享 **BlogLocal** 配置运行。检查工作目录为 `$PROJECT_DIR$`，模块为 `server`。IDEA 不需要先执行启动脚本。

命令行可选入口（构建产物与 IDEA 使用同一 local Profile）：

```powershell
mvn -f backend/server/pom.xml package -DskipTests
./backend/scripts/start-local.ps1 -InitializeAdministrator -InitializeOnly
./backend/scripts/start-local.ps1
```

管理员命令拒绝覆盖已有管理员，凭据保存在忽略且受 ACL 保护的 `backend/.local/development/admin-credentials.json`。该文件不是修改密码后的同步记录。开发运行/备份仍位于 `backend/.local/development/runtime`、`backups`，不移动或删除原目录。

前端复制 `frontend/app/.env.example` 为 `.env.local`，在前端目录 `npm ci; npm run dev`。默认前端 3000、后端 8080。若继续使用 3173，可将私有后端文件的 `blog.public-origin` 与前端 `SITE_ORIGIN` 都设为 `http://127.0.0.1:3173`，前端运行 `npm run dev -- --port 3173`；脚本入口另显式传 `-PublicOrigin http://127.0.0.1:3173`。修改后端监听端口时同步私有 `server.port` 和前端 `API_ORIGIN`；脚本另传 `-Port`。不要停止别的工作区服务来腾端口。

## 现有服务器密码迁移（仅供用户审阅后手工执行）

服务器已经生成两份密码，不能重新生成或要求粘贴。将审阅通过的部署目录放到新的配置目录后，在服务器 root 终端运行该版本脚本：

```bash
python3 /path/to/reviewed/deploy/scripts/migrate_secrets.py
```

默认只操作 `/opt/my-blog/shared`。脚本检查原两份不同的未加引号十六进制密码，先拒绝冲突和符号链接，备份为 `deploy.env.before-secrets`（0600），以原字节写入密码文件，设置目录 root-only 0700、应用文件 root:10001 0440、root 文件 root:root 0400，最后原子更新 deploy.env。补充 DB_NAME=my_blog、DB_USER=blog 和 secret 路径，移除旧密码/镜像字段。重复运行保持密码不变。中断后可重跑；来源缺失或冲突时拒绝，不能用 `--initialize` 修复缺失密码。非原初始化器格式需要人工核对，脚本不猜测 dotenv 引号/插值。

此操作不连接 MySQL、不修改账号、不删除 state 或证书。`MYSQL_PASSWORD_FILE` 只参与空数据目录首次初始化，不能用它轮换已有账号密码。已启动过旧版本的环境需核对旧 release 的私有 `.env` 仍能恢复；不要直接删除旧配置和 root-only 备份。当前目标数据库尚未首次启动，所以不需要重建或清空数据库。

普通 Compose 的文件 secret 是 bind mount，`uid/gid/mode` 声明不能代替源文件所有权。root-only 父目录阻止宿主普通用户遍历；Docker 只绑定指定文件，容器 UID/GID 10001 可以按组读取应用文件。部署前会实际运行非 root 镜像，检查应用密码只读、root 密码不可见。源文件和备份仍是明文，应限制主机访问。SELinux/user namespace 与宿主实际挂载行为仍须在目标机验证，不能关闭 SELinux 掩盖拒绝。

## 发布、续期与恢复

生产 Compose 每次显式加载两个文件，不再默认寻找发布目录 `.env`：

```bash
cd -P /opt/my-blog/deploy
docker compose --env-file /opt/my-blog/shared/deploy.env \
  --env-file ../release.env -f compose.yml ps
python3 scripts/validate-production.py --release ../release.env
```

实际路径中的 `deploy` 是指向 `releases/<SHA>/deploy` 的链接。先用 `cd -P` 进入实际发布目录，再加载其父目录的 release.env；不要将符号链接与 `..` 拼接后交给 Compose，否则路径规范化可能指向 `/opt/my-blog/release.env`。发布脚本写 release.env、脱敏校验，再验证本地 Nginx/MySQL amd64 缓存，只拉 GHCR 两份应用镜像。拉取和非 root 权限检查通过后才进入停机窗口，保留 Docker Hub 不通时的离线基础镜像能力。PR 不登录 GHCR、不 SSH；main 在全部验证通过后才发布已验证的镜像。`DEPLOY_ENABLED=false` 保持关闭，合并/首次生产运行均需用户另外决定。

证书 bootstrap/renew 使用 shared 配置；生产 Nginx reload 另加载实际发布目录父级的 release.env。2026-12-08 已核验正式证书到期 2026-12-14，并在首次生产上线后启用 timer，真实续期 service 成功。日后应检查 timer、service journal 与证书剩余时间，不能只依赖历史到期日。

升级脚本干净停止 MySQL 后备份 mysql/runtime，并保存 shared deploy.env、secret 文件（保留所有权和模式）、release.env 或 legacy.env。快照目录 0700，包含账号和敏感数据；异地备份尚待配置。恢复时先在隔离机器/独立目录恢复整套快照，按其原版本配置启动并验证登录、发布内容、附件字节、密码与会话失效策略。恢复后端业务备份沿用 `backend/server/OPERATIONS.md`，不改变已有账号/内容密码恢复边界。不得在线 tar MySQL、清空 state、盲目降级或覆盖生产数据。

## 验证与未验证项

本次命令、SHA、CI 和独立审查结果集中记录于 [实施与审阅记录](ENVIRONMENT-REVIEW.md)。PR 的完整 Compose 测试包括真实迁移、一次性管理员退出/重复拒绝、HTTPS 登录 Cookie/CSRF、编辑发布、私有附件字节/鉴权和重启持久化；使用临时证书、目录、随机项目与回环端口，保留生产容器资源限制。Socket 健康检查只用于调度就绪，不作为业务验收。

目标机隔离验证及首次生产上线已经执行，版本、实际 GHCR 拉取与 SSH 缓存补充、真实续期 timer 结果见 [首次生产部署记录](FIRST-PRODUCTION.md) 和 [此前现场记录](SITE-VERIFICATION.md)。目标机原为 SELinux Disabled，未改设置；全量 GHCR 直连下载速度、生产大负载资源、真实定时备份、异地备份和生产恢复仍需后续验收。
