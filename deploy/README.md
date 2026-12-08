# 单机 IP 部署

目标机器：Alibaba Cloud Linux 3、x86_64，内存 1.8 GiB、Swap 4 GiB、系统盘 40 GB（已知剩余约 29 GB）。入口为 **https://139.224.75.93**，无域名依赖。

本文和配置准备于 2026-12-08。尚未在该服务器执行或上线。main 的正式前后端现已同步；[自动部署接续文档](AUTODEPLOY.md) 说明 GitHub Actions、用户手工初始化和启用流程。后续采用自动流程时，以该文档的 shared/release 布局为准；下文保留原始手工部署说明。

## 1. 结构与边界

```text
Internet → Nginx :80/:443 → Next.js :3000 → Spring Boot :8080 → MySQL :3306
                                              ↓
                                          runtime 文件
                                              ↓
                                        本地业务备份 → 异地存储（待配置）
```

四个服务用 Compose 管理。Nginx 是唯一对外入口；Next.js、Java、MySQL 不发布宿主端口。浏览器 API 经过现有 Next.js `/api/v1` 代理，不旁路到 Java。`application`、`database` 网络为 internal，后端不能直接访问互联网；未来需要外部存储 SDK 或远程 API 时再明确调整网络。

| 服务 | 容器内存上限 | 配套控制 |
| --- | ---: | --- |
| Nginx | 64 MiB | TLS、流式代理、21 MiB 请求上限 |
| Next.js | 384 MiB | Node 堆上限 256 MiB |
| Spring Boot | 640 MiB | Java 堆 64–320 MiB、直接内存上限 64 MiB、连接池最多 5 |
| MySQL | 448 MiB | InnoDB buffer pool 128 MiB、最多 20 连接、禁用 binlog |

总上限 1536 MiB，余量很小；这是待实测的起始配置，不是容量承诺。Swap 只缓冲压力。首次初始化 MySQL、图片处理、导出、备份和证书续期均需观察内存峰值。Certbot 为临时容器，额外上限 256 MiB，不常驻。binlog 禁用意味着不提供按时间点恢复，仅依赖已验证的备份。

## 2. 文件与源码前置条件

服务器建议只放本目录的配置和拉取的运行镜像，不在 2 GB 机器编译。布局固定如下；续期脚本和 systemd 单元依赖这个位置：

```text
/opt/my-blog/deploy/      本目录文件、.env（权限 600）
/opt/my-blog/state/
  mysql/                 MySQL 原始数据（由镜像初始化）
  runtime/               后端上传文件及运行数据（UID/GID 10001）
  backups/               后端生成的业务备份（UID/GID 10001）
  acme/                  HTTP-01 验证文件
  letsencrypt/           证书、私钥与续期配置
  certbot-work/          Certbot 工作数据
  certbot-logs/          Certbot 日志
```

本部署分支已同步 main `23b9d9f`，包含 `frontend/app/`、`backend/server/` 正式工程。Dockerfile 使用 Next.js、Java 21 / Spring Boot、MySQL。生产构建取同一受审整合提交，不从静态原型构建，不把未提交的开发工作树拼接发布。合并源码不等于已完成服务器验收。

镜像构建文件在 `docker/`，使用仓库根目录为 context。Dockerfile 专用 `.dockerignore` 限制输入，排除本地环境文件和构建产物。前端使用标准 Next 运行输出，保留 TypeScript 及安装的依赖以支持 `next.config.ts`；本轮不修改前端配置做 standalone。

在独立构建机/CI、通过前后端已有测试与联调之后：

```bash
# 在包含正式工程与 deploy/ 的仓库根目录；先确认工作树干净。
git status --short
RELEASE=$(git rev-parse --short=12 HEAD)
# 改成你能推送、服务器能拉取的镜像仓库；不是可直接使用的地址。
REGISTRY=registry.example.com/your-namespace
docker build --platform linux/amd64 -f deploy/docker/frontend.Dockerfile \
  -t "$REGISTRY/my-blog-frontend:$RELEASE" .
docker build --platform linux/amd64 -f deploy/docker/backend.Dockerfile \
  -t "$REGISTRY/my-blog-backend:$RELEASE" .
docker push "$REGISTRY/my-blog-frontend:$RELEASE"
docker push "$REGISTRY/my-blog-backend:$RELEASE"
```

后端镜像只打包，`-DskipTests` 不代替测试；生产候选必须先通过项目已有的真实 MySQL 隔离测试。JAR 路径当前按 `server-0.1.0-SNAPSHOT.jar`，版本变更时同步 Dockerfile。前端构建时不注入生产凭据；若页面构建依赖实时 API，应先由前端实现修复构建接缝，不能用生产数据或 mock 兜底。

镜像仓库尚未提供。可先用 `docker save` / `docker load` 离线传输两个已构建镜像，镜像标签与 `.env` 保持一致；不要因此在服务器运行源码构建。基础镜像默认标签见 `.env.example`；正式发布前确认可拉取及维护状态，尽量将最终运行镜像锁定到 digest，保留来源提交和基础镜像 digest。

## 3. 服务器准备

以下是待执行步骤，不代表已经执行。先检查 `ss -lntp`、`docker ps -a`、磁盘、CPU 核数及带宽，确认 80/443 无现有服务占用。安全组与主机防火墙仅放行需要的 80/443；SSH 保留现有登录方式并限制来源。不要开放 3000、8080、3306 或 Docker API。

将本目录文件复制到 `/opt/my-blog/deploy`，进入该目录：

```bash
cd /opt/my-blog/deploy
umask 077
cp .env.example .env
# 分别生成两次，将不同结果填写到 .env，不要发回聊天或提交 Git。
openssl rand -hex 32
openssl rand -hex 32
chmod 600 .env
chmod 644 mysql/my.cnf
```

填写 `FRONTEND_IMAGE`、`BACKEND_IMAGE`、`DB_PASSWORD`、`DB_ROOT_PASSWORD`。保持 `PUBLIC_IP=139.224.75.93`、`SITE_ORIGIN=https://139.224.75.93` 完全对应，地址末尾不带 `/`。数据库密码推荐随机十六进制，避免 Compose `$` 插值歧义。

```bash
install -d -m 700 /opt/my-blog/state
install -d -m 700 -o 10001 -g 10001 /opt/my-blog/state/runtime /opt/my-blog/state/backups
install -d -m 755 /opt/my-blog/state/acme
install -d -m 700 /opt/my-blog/state/letsencrypt \
  /opt/my-blog/state/certbot-work /opt/my-blog/state/certbot-logs
docker compose config --quiet
docker compose -f compose.bootstrap.yml config --quiet
```

不要将完整 `docker compose config` 或 `docker inspect` 输出发到日志/聊天，其中含数据库密码。`.env` 是受控本机配置，并非秘密管理系统。后端只拿 `blog` 专用账号，不拿数据库 root。MySQL 密码环境变量只在**空数据目录首次初始化**时生效；修改 `.env` 不会修改已有数据库账号密码。

若 SELinux 为 Enforcing 且有 bind mount 拒绝，检查 AVC 日志并为专用目录配置合适容器标签；不要直接关闭 SELinux。此配置尚未在 Alibaba Cloud Linux 的实际 SELinux/防火墙状态下验证。

## 4. 首次 IP 证书

使用 Certbot **5.4+** 的 webroot IP 支持和 Let’s Encrypt `shortlived` profile；有效期约六天，需要自动续期。参考：[Let’s Encrypt IP 证书与 Certbot](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)。不假设 Nginx 插件支持自动安装 IP 证书。

bootstrap 只开放 ACME 验证路径，其他请求返回 503，不提供 HTTP 管理登录：

```bash
docker compose -f compose.bootstrap.yml up -d nginx
docker compose -f compose.bootstrap.yml run --rm --no-deps certbot --version
```

先用暂存 CA 验证公网 80 端口和 IP 控制权。把下列邮箱改成自己的证书通知邮箱：

```bash
docker compose -f compose.bootstrap.yml run --rm --no-deps certbot certonly \
  --staging --non-interactive --agree-tos --email you@example.com \
  --preferred-profile shortlived --webroot --webroot-path /var/www/acme \
  --ip-address 139.224.75.93 --cert-name my-blog-ip-staging
```

暂存证书不受浏览器信任。成功后单独申请生产证书，保留不同名称，避免将暂存证书用于网站：

```bash
docker compose -f compose.bootstrap.yml run --rm --no-deps certbot certonly \
  --non-interactive --agree-tos --email you@example.com \
  --preferred-profile shortlived --webroot --webroot-path /var/www/acme \
  --ip-address 139.224.75.93 --cert-name 139.224.75.93
# 使用 Certbot 自身命令清理测试证书的续期配置。
docker compose -f compose.bootstrap.yml run --rm --no-deps certbot delete \
  --non-interactive --cert-name my-blog-ip-staging
docker compose -f compose.bootstrap.yml stop nginx
```

生产入口挂载整个 letsencrypt 目录以保留 `live/` 到 `archive/` 的符号链接。ACME 挑战目录与生产 Nginx 共用，后续续期无需停站。验证失败时先查安全组、主机防火墙、端口占用和 CA 错误；不反复请求生产 CA，也不回退到明文管理或关闭 Secure Cookie。

## 5. 启动与代理验证

```bash
docker compose pull
docker compose up -d
docker compose ps
docker compose exec -T nginx nginx -t
curl --fail --silent --show-error https://139.224.75.93/healthz
curl --head http://139.224.75.93/
docker stats --no-stream
```

`/healthz` 只证明 Nginx 活着；后端探针只检查 socket；前端探针检查登录页 HTTP 200。这些均不证明数据库业务、发布或媒体安全。首次启动后还要确认实际首页和已知公开 API 正常，无 503。

Nginx 每 10 秒重新解析 Docker 内部前端地址，避免前端容器更换 IP 后长期 502。Nginx 覆盖客户端 IP、Host、Proto 相关转发头；Next 只信任入口提供的 `x-real-ip`，业务端通过 Tomcat native 转发支持读取远端地址。只有 frontend 与 backend 共享 application 网络，且 backend 不发布端口。上线前必须用不同客户端 IP 验证 Java 实际限流按真实来源区分，并验证伪造 XFF 不能绕过限流；配置声明不是验收证据。

`SITE_ORIGIN` 与 `BLOG_PUBLIC_ORIGIN` 一致，后端启用 Secure Cookie；不设置内部容器 Domain。检查管理员 Cookie 的 HttpOnly/Secure/SameSite/Path，以及同源写操作、CSRF 错误、修改密码后的旧会话失效。没有明文 HTTP 应用模式。CSP 应结合最终 Next 脚本和外部视频来源联调后配置，本轮不写未经验证的 CSP 白名单。

### 管理员初始化

main 的 `BlogApplication` 已支持 `--blog.admin-command=init/reset` 模式：关闭 Web 服务，执行命令后关闭上下文。自动部署脚本通过临时容器首次执行 init，并显式禁用 `blog.jobs.enabled` 和 `blog.content.scheduler-enabled`；成功后记录初始化标记。初始密码只保存在服务器 `/opt/my-blog/shared/admin-credentials.env`，不写进 Compose、GitHub 或日志。

不自动执行 reset，不因 init 冲突而覆盖账号。若命令成功而标记未落盘，应人工确认数据库账号状态再恢复标记。首次上线仍需验证真实登录与 Cookie/CSRF 行为。

## 6. 证书自动续期

先验证挑战可达，启用 timer（这些命令会修改服务器，留待部署时执行）：

```bash
install -m 644 systemd/my-blog-cert-renew.service /etc/systemd/system/
install -m 644 systemd/my-blog-cert-renew.timer /etc/systemd/system/
systemctl daemon-reload
# 使用暂存 CA 走完整续期验证；不替换实际生产证书。
docker compose -f compose.bootstrap.yml run --rm --no-deps certbot renew --dry-run
systemctl enable --now my-blog-cert-renew.timer
systemctl start my-blog-cert-renew.service
systemctl list-timers my-blog-cert-renew.timer
journalctl -u my-blog-cert-renew.service --no-pager -n 50
```

每天检查两次，成功后先 `nginx -t` 再 reload。失败应处理 service 非零状态和日志，不代表已经有主动告警。上线前检查证书实际剩余有效期，并给续期失败/即将到期配置通知；通知渠道未提供，当前未接入。

## 7. 备份与恢复

业务要求仍是每天备份、最近 7 天与 4 周、失败可见、上线前完整恢复演练。main 的后端已实现北京时间 03:00 的业务备份任务和轮换，Compose 为它提供分开的 `runtime/` 与 `backups/`；目标服务器上仍需验证实际执行和失败提示。用户确认异地存储尚未准备，不能将同盘另一个目录当作异地备份完成。

定时任务仅运行单个后端实例；不要另加 cron 重复触发应用的定时发布和业务备份。待后端备份包格式/完成标记确认后，用宿主机任务上传**已完成**的业务备份，传输失败应可见。上传应使用受控本地凭据，优先受限子账号；本轮不猜存储服务或写入凭据。

部署或升级前可另做**停机灾备快照**。它包含 MySQL 原始数据和管理员资料，与应用业务备份的白名单范围不同，必须加密或存放在严格受限位置。以下只创建快照，不做恢复或删除：

```bash
cd /opt/my-blog/deploy
# 先停止可能写数据的服务，再干净停止 MySQL。
docker compose stop nginx frontend backend
docker compose stop mysql
# 必须先确认四个服务均已停止；若数据库被 OOM/SIGKILL，先修复并干净关闭。
docker compose ps -a
umask 077
SNAPSHOT=/opt/my-blog/snapshots/$(date -u +%Y%m%dT%H%M%SZ)
install -d -m 700 "$SNAPSHOT"
tar --numeric-owner -C /opt/my-blog/state -czf "$SNAPSHOT/data.tar.gz" mysql runtime
cp .env "$SNAPSHOT/deploy.env"
docker compose images > "$SNAPSHOT/images.txt"
sha256sum "$SNAPSHOT/data.tar.gz" > "$SNAPSHOT/data.tar.gz.sha256"
docker compose up -d
```

执行前估算空间，快照会增加同盘占用；该快照只是临时恢复点，需复制到独立受控存储。`deploy.env` 含凭据。不要在线 tar MySQL 数据目录，不要用 `docker system prune --volumes` 或删除 state 来排错。

灾备恢复在隔离机器/空的新 state 目录演练：校验 archive 哈希与路径、停服务后按原 UID/GID 解包，使用与快照相同的 MySQL 版本、应用 digest 和数据库凭据启动；不要合并覆盖已有数据库目录。检查数据、媒体引用、管理员、密码内容、计划和任务后再考虑切换生产。物理快照会恢复旧会话与计划，恢复后的凭据撤销和到期计划处理必须专项验证。正式覆盖生产前另取当前快照并获得明确授权。业务后台恢复则遵守后端自身的账号保留、先备份和凭据撤销规则，不能用物理恢复冒充业务恢复验收。

## 8. 更新、回退与日常维护

1. 记录当前镜像 digest、`.env`、数据库版本和受审提交；检查候选迁移兼容性并完成备份。
2. 在 `.env` 同时更新前后端到对应的同一发布版本，执行 `docker compose config --quiet` 和 `docker compose pull`。
3. 在维护窗口执行 `docker compose up -d`，检查健康、首页、登录、保存发布和文件权限。此方案不承诺零停机，也不运行双实例调度器。
4. 如仅应用变更且数据库兼容，恢复原镜像引用并 `up -d`；若数据库结构或业务数据已改变，不盲目降级，按预先验证的恢复方案处理。

监控 `docker stats`、容器 OOM/退出状态、`free -h`、`df -h`、`vmstat 1` 和业务响应。频繁换页或 OOM 时先定位进程和峰值，再决定调参或升级内存。日志每容器最多约 30 MB，仍需关注 Docker 镜像、Certbot 日志、上传和备份增长。仅在确认前一版本仍可回退后手动清理指定旧镜像；不提供全局清理命令。

## 9. 验证与上线清单

本地配置回归无需服务器或真实凭据：

```bash
python -m unittest discover -s deploy/tests -v
```

需要显式运行真实容器回归时，先确保本机有 Docker Engine 和以下镜像：

```bash
docker pull nginx:1.28.0-alpine
docker pull certbot/certbot:v5.4.0
docker pull mysql:8.4.8
python deploy/tests/verify_runtime.py
```

该回归只访问本机随机端口，使用临时自签名测试证书、独立 Docker 网络和临时数据库卷，并在退出时清理本次创建的资源；不连接部署 IP 或 CA，不使用已有数据库。Windows 挂载权限与 Linux 不同，MySQL 测试先把同一配置复制为容器内 `0644` 文件。它不模拟目标服务器完整的 2 GB 总内存、CPU 或网络环境。

验收记录见 [VALIDATION.md](VALIDATION.md)。尚需在目标服务器逐项验证：

- [ ] 生产候选包含同一版本的正式前后端，通过项目检查与真实 API 联调；镜像 amd64 可拉取。
- [ ] 80/443、安全组、主机防火墙、SELinux bind mount 权限正确；内部端口不可公网访问。
- [ ] IP 生产证书受信任、HTTP 跳转正确、续期 dry-run/reload 成功、失败通知可用。
- [ ] 一次性管理员初始化已确认；Cookie、CSRF、真实客户端 IP 限流、防伪造转发头通过。
- [ ] 首页、在线编辑、发布/撤下、密码内容与媒体鉴权、Range 下载、RSS/sitemap 正常。
- [ ] 定时发布和清理在重启后正常、无重复执行；业务自动备份轮换与后台失败提示通过。
- [ ] 异地备份已配置，隔离完整恢复成功，恢复后会话与计划行为符合约定。
- [ ] 冷启动、图片/导出/备份峰值内存和磁盘满足实际需求；更新与回退已演练。
