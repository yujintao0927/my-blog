# 单机 IP 部署

本分支准备静态「陶釉旧街」根入口并退役整套旧前端；当前部署契约、API 边界、验收与旧发布回滚见 [夜街部署](NIGHT-STREET-DEPLOYMENT.md)。生产切换仍待 UI 与主工作区审查。

2026-12-08 已按用户授权完成首次生产上线；当前结果、续期路径修复和仍待验收项目见 [首次生产部署记录](FIRST-PRODUCTION.md)。下文历史准备状态须结合此记录阅读。

当前配置、迁移、本地启动入口见 [ENVIRONMENTS.md](ENVIRONMENTS.md)，本轮实现/测试与 reviewer 结论见 [ENVIRONMENT-REVIEW.md](ENVIRONMENT-REVIEW.md)，GitHub 流程见 [AUTODEPLOY.md](AUTODEPLOY.md)。旧计划/验证文档保留为历史证据，不证明当前版本已上线。

目标：Alibaba Cloud Linux 3 x86_64、约 1.8 GiB 内存、4 GiB Swap、40 GB 系统盘，入口 https://139.224.75.93。2026-12-08 已在用户授权下启动正式数据库与网站，启用续期 timer 并验证 service 成功。当前证书到期 2026-12-14；首次管理员已初始化，初始凭据只保留在服务器受控文件。

## 1. 服务与资源

Internet → Nginx 80/443：静态页面转发 frontend 3000，`/api/v1/` 直接转发 Java 8080 → MySQL 3306。不再运行 Next 或配置 API_ORIGIN。只有入口 Nginx 发布宿主端口，Java/MySQL 使用内部网络。

| 服务 | 内存上限 | 配套限制 |
| --- | ---: | --- |
| Nginx | 64 MiB | TLS、21 MiB 上传限制、流式代理 |
| 静态 frontend | 64 MiB | 非 root Nginx，夜街及本地媒体 |
| Java | 640 MiB | 堆 64–320 MiB、直接内存 64 MiB、连接池最多 5 |
| MySQL | 448 MiB | InnoDB 128 MiB、连接 20、禁用 binlog |

合计 1216 MiB，不能据此承诺容量。Certbot 是额外 256 MiB 的临时容器。PR 在隔离 Linux runner 中用真实应用镜像与相同资源限制验证；大负载、备份与续期峰值仍须持续观察。

## 2. 文件与镜像

- `compose.yml` 专用于生产，Java 显式 prod；common/local/test/prod 为同一 Java 产物的运行配置。静态前端没有 Node 环境或数据库参数。
- `/opt/my-blog/shared/deploy.env` 仅普通配置；`shared/secrets/` 两个文件保留已生成密码。
- `/opt/my-blog/releases/<SHA>/release.env` 仅两份前后端 digest，`deploy/` 放该版本编排配置。
- `/opt/my-blog/deploy` 指向当前尝试版本；`last-successful` 指向最近成功版本；`bootstrap/deploy` 用于证书准备。
- `/opt/my-blog/state/` 保留 mysql、runtime、backups、acme、letsencrypt、certbot-work、certbot-logs；不清空这些目录。

Dockerfile 从仓库根构建，排除个人环境文件和产物，后端 UID/GID 10001。PR 构建两份 Linux amd64 应用镜像，完成完整 Compose 流程后保存镜像产物；main 验证通过后加载相同产物发布到 GHCR，不重新构建。PR 不发布、不 SSH；用户已开启 DEPLOY_ENABLED，main 验证和发布通过后会实际部署。

服务器 Docker Hub 不通，已准备 Nginx/MySQL/Certbot 基础镜像。`prepare_images.py` 在停机前验证本地基础镜像及 amd64，只拉两份 GHCR 应用镜像，禁止回退为全栈 compose pull。GHCR HTTP 可达不证明应用认证和层下载成功，首次发布仍需验证。

## 3. 已有服务器迁移与全新初始化

已有服务器先审阅再手工运行 `migrate_secrets.py`，参见 [迁移步骤](ENVIRONMENTS.md)。它原样保留两份密码、备份旧配置、拒绝冲突、不改账号或数据；不要重新初始化，不需要再导入已就绪的基础镜像。

仅全新机器才在 `/opt/my-blog/bootstrap/deploy` 运行 `initialize-server.sh`。它检查前置工具、生成配置与 secret 文件，保留已有 authorized_keys，要求专用 Actions 公钥并提示证书通知邮箱。不要回传密码或私钥。

Compose 操作必须明确加载文件：

```bash
cd -P /opt/my-blog/deploy
# bootstrap / certbot 只加载 shared：
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml config --quiet
# 生产同时加载 shared + release：
docker compose --env-file /opt/my-blog/shared/deploy.env \
  --env-file ../release.env -f compose.yml ps
```

不要输出完整 config JSON / inspect 环境；校验器只给脱敏结果。不要向公网开放 3000/8080/3306 或 Docker API。SELinux 拒绝需检查 AVC 与指定目录标签，不能关闭 SELinux 掩盖问题。

## 4. 证书与续期

bootstrap 只服务 ACME webroot，其余路径 503。`initialize-server.sh` 全新签发时先 staging 再真实 IP 证书，并删除 staging；已有生产证书重跑只 renew 和 dry-run，不重建 lineage。使用 Certbot v5.4.0 的 shortlived profile，用户报告目标证书到期 2026-12-14。

现有证书在首次发布前仍由用户检查/续期：

```bash
cd /opt/my-blog/bootstrap/deploy
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot renew --quiet
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot renew --dry-run
openssl x509 -in /opt/my-blog/state/letsencrypt/live/139.224.75.93/fullchain.pem -noout -checkend 86400
```

首次成功发布后安装并启用 systemd timer，每次续期用 shared 文件，Nginx reload 同时读取 release 文件。2026-12-08 已验证 timer enabled/active、真实 service 成功；之后用户可检查 `systemctl list-timers my-blog-cert-renew.timer` 和 service journal。

## 5. 发布前检查

`validate-production.py` 检查最终模型、HTTPS 与入口一致、prod Profile、内部库/专用账号、Secure Cookie、路径、必需 secret、文件权限与意外 shell 覆盖。镜像准备后还实际以 UID/GID 10001 运行容器验证应用密码只读且 root 密码不可见。普通文件 secret 不自动加密，也不保证 uid/gid/mode 声明改变宿主权限。

`deploy-release.sh` 在全部停机前检查通过后才切换版本。Socket healthcheck 只是就绪调度；发布 smoke 验证 API 链路与匿名管理员拒绝；PR 完整应用测试还验证登录、CSRF、编辑发布、附件和重启持久化。用户最终 review 与生产实际业务验收仍独立。

## 6. 首次管理员

首次发布运行非 Web 的 `--blog.admin-command=init`，禁用调度，成功退出才创建 admin-initialized 标记。重复 init 拒绝，不自动 reset。初始随机凭据只在服务器 root-only 的 `shared/admin-credentials.env`，首次登录后修改密码；该文件不跟踪后续变更，后续发布不再读取。

若已有管理员但标记缺失，先确认已有账号可登录，再人工恢复标记，不能用 reset 或重建数据库排错。不要把密码放入 GitHub、Compose 环境模板、运行参数或日志。

## 7. 备份与恢复

业务备份沿用 [后端运维](../backend/server/OPERATIONS.md)：北京时间 03:00、最近 7 天与 4 周，状态及失败可经管理员 API 查询，运行目录与备份分开。旧管理网页已退役；内容密码/现有管理员的恢复边界不变。异地备份目标尚待用户配置，不把同盘目录视为异地完成。

升级前发布脚本估算空间、干净停止数据库并核对退出码/OOM 状态，才离线打包 mysql/runtime，同时保存普通配置、secret 文件及其权限、旧 release.env 或 legacy.env。快照目录 0700，含敏感资料；需复制到受控异地存储，不自动删除旧快照。

恢复先在隔离机器或独立目录解包与原配置一起验证。核对 MySQL 版本、镜像 digest、目录所有权、两份 secret 与原账号匹配，再验证账号登录、内容与附件字节及解锁策略。不能将 MYSQL_PASSWORD_FILE 当作轮换已有账号密码的开关。不得在线 tar MySQL、删除 state 或用 docker system prune --volumes 排错。

## 8. 更新与失败现场

新版本可能已运行迁移，因此不自动降级或自动覆盖数据。失败保留 deployment-failed 与当前尝试链接，last-successful 保留原版本。先查看具体服务状态和日志，判定迁移兼容性，再决定修复候选、兼容回退或隔离恢复。生产覆盖/不可逆迁移仍需用户明确授权。解决根因后才移除失败标记，不能只反复重试。

原旧版本私有 `.env` 与迁移前备份必须保留以支持接续；新版本统一 shared + release 双文件。部署/恢复不能复制一套新密码替代原账号密码。尚未验证：目标机 SELinux 与实际文件挂载、GHCR 下载、首次上线资源峰值、真实 timer、异地备份与生产恢复。
