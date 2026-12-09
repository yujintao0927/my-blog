> 当前静态夜街接入与旧前端退役见 [夜街部署](NIGHT-STREET-DEPLOYMENT.md)。用户已开启 DEPLOY_ENABLED，合并 main 将实际部署，须先完成 UI 和主工作区审查。不能重建已有数据库或重复生成密码。

# GitHub Actions 自动部署接续

目标仍为 root@139.224.75.93、单机 Compose、IP HTTPS，已完成首次上线。本轮在用户授权的受控连接上做独立临时环境验证，正式夜街切换待审；异地备份尚未准备。

## 流程

1. PR 执行 `node --test ui/tests/*.test.cjs`；后端在独立 MySQL 8.4.8 服务执行 `mvn verify`；部署配置与真实 TLS/API 代理回归也必须通过。不再运行已删除的 frontend/app 或构建 Next。
2. PR 和 main 都构建两份 amd64 应用镜像并运行隔离完整 Compose 验收；合并 main 后，同样验证通过才加载已验证镜像产物（不重建），发布至 `ghcr.io/yujintao0927/my-blog/frontend` 与 `/backend`。镜像标签是完整提交 SHA，部署引用使用不可变 digest，同时验证 OCI revision 标签。
3. `DEPLOY_ENABLED=true` 时通过 SSH 部署；关闭时仅验证和发布镜像。首次可在 main 上手动运行 workflow，勾选 `deploy=true`，无需提前开启后续自动部署。
4. Actions 下载当前提交的 deploy 配置到服务器 release 目录，用本次 GITHUB_TOKEN 临时登录 GHCR。令牌走 SSH stdin，Docker 登录文件结束后删除，不保留 PAT。
5. 先确认 Nginx/MySQL 基础镜像已离线导入且为 linux/amd64，只从 GHCR 拉取两份应用镜像。拉取成功、证书有效且磁盘足够后，升级前停机快照，再启动候选版本。匿名 HTTPS 页面、真实 API envelope、匿名管理接口拒绝检查成功，才标记此次发布成功并启用证书续期 timer。

生产 job 串行、不取消已开始的升级；执行前核对 main HEAD，已被更新取代的提交跳过部署。存在失败标记则停止下一次自动部署，避免不断覆盖现场。

## GitHub 设置

| 类型 | 名称 | 值/来源 |
| --- | --- | --- |
| Repository variable | DEPLOY_ENABLED | 初始 `false`；首次验收后再改 `true` |
| Repository variable | DEPLOY_HOST | `139.224.75.93` |
| Repository variable | DEPLOY_USER | `root` |
| Repository variable | DEPLOY_PORT | 根据服务器实际 SSH 监听端口填写，尚未确认 |
| Repository secret | DEPLOY_SSH_KEY | 专用 Actions Ed25519 私钥；不复用个人登录密钥 |
| Repository secret | DEPLOY_KNOWN_HOSTS | 从服务器本机读取并确认的公开 host key；不以未经核验的 ssh-keyscan 代替 |
| Environment | production | 生产部署 job 使用；不额外设置必须手工批准的门禁 |

GitHub 连接工具未提供 secret/variable 写入能力，相关配置通过已登录的官方 `gh` CLI 处理。Actions 发布使用 `GITHUB_TOKEN` 的 `packages:write`，部署 job 只申请 `packages:read`。PR 不执行发布或 SSH job，不接触服务器密钥。参考：[GitHub 容器发布](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images)。

首次 GHCR 包默认可能为 private；同一工作流的令牌应有包读取权限。若权限失败，检查包与仓库的关联及 Actions access，不改为公开包掩盖授权问题。服务器能否访问 GHCR 尚需实际验证；若拉取失败，现有应用保持不变。

### 已确认的 Docker Hub 网络限制

用户服务器访问 `registry-1.docker.io` 连接超时，GHCR 返回 HTTP 响应。前后端继续经 GHCR 发布；后者的完整认证/镜像层下载仍待首次发布验证。服务器采用官方基础镜像的离线导入方式，脚本不会执行会强制重新访问 Docker Hub 的全栈 `compose pull`。

当前需要缓存 `nginx:1.28.0-alpine`、`mysql:8.4.8`、`certbot/certbot:v5.4.0`。Nginx 已下载，Certbot 已离线导入并完成签发；MySQL 离线包由本次交付提供。上传至服务器 `/root/` 后：

```bash
docker load -i /root/mysql-8.4.8-linux-amd64.tar.gz
docker image inspect mysql:8.4.8 --format '{{.Os}}/{{.Architecture}}'
```

预期 `linux/amd64`。基础镜像缺失或架构错误会在停机前拒绝部署；应用拉取失败也不会停止现有服务。后续更换基础镜像版本需先导入相应的受信版本并验证，不能只修改标签后直接发布。离线包保存在本地忽略的 `deploy/state/transfer/`，不提交 Git。

## 服务器首次初始化

先在阿里云安全组和主机防火墙确认 HTTP 80、HTTPS 443 可达，保留现有 SSH 访问。检查 `ss -lntp` 与 `docker ps -a`，确认没有需要保留的服务占用入口端口。脚本不修改防火墙、不安装 Docker、不关闭 SELinux，也不改 SSH 端口。

从已审查、固定提交下载仓库到 `/opt/my-blog/bootstrap`，将聊天提供的专用**公钥**通过 `BLOG_ACTIONS_PUBLIC_KEY` 传入，然后执行：

```bash
cd /opt/my-blog/bootstrap
bash deploy/scripts/initialize-server.sh
```

完整含提交 SHA 与实际公钥的复制命令由本次交付聊天提供。命令依赖 `docker compose`、`python3`、`openssl`、`curl`、`tar`、`flock`、`ssh-keygen`、`systemctl`，缺少则先按系统包管理器安装。脚本会提示输入证书通知邮箱，不要求粘贴数据库或管理员密码。

全新服务器生成两份不同密码到 shared/secrets；已有旧 deploy.env 只迁移原密码并备份，绝不重新生成。权限与手工迁移见 [环境说明](ENVIRONMENTS.md)；为 root 追加带 `restrict` 的专用 Actions 公钥，不覆盖现有 authorized_keys。它启动只提供 ACME 的 HTTP 入口，先通过 staging，再申请真实 IP 证书并验证续期 dry-run。重跑时也执行真实 renew，避免尚未启用 timer 的证书临近过期而无法接续。成功后打印主机**公钥**和 SSH 监听信息，用户可以将其发回以完成 GitHub 配置；不要发送密码或私钥。

若已存在其他 active deploy，脚本拒绝覆盖。初始化失败应读取具体错误再重试；不要删除已有数据库或账号。没有实际服务器输出之前，不能认定证书或 SSH 链路已经完成。

## 文件布局与首次管理员

```text
/opt/my-blog/shared/deploy.env               固定普通配置，无密码/镜像；不被每次发布覆盖
/opt/my-blog/shared/admin-credentials.env    首次随机管理员凭据，600
/opt/my-blog/shared/admin-initialized        仅 init 成功后创建
/opt/my-blog/shared/server-ready             初始化成功标记
/opt/my-blog/shared/deployment-failed        发布失败或中断的诊断标记
/opt/my-blog/bootstrap/deploy/               首次 ACME 配置
/opt/my-blog/shared/secrets/                原数据库密码（应用组只读/root 专属）
/opt/my-blog/releases/<完整 SHA>/release.env 仅两份镜像 digest
/opt/my-blog/releases/<完整 SHA>/deploy/     每次发布的配置，无私有 .env
/opt/my-blog/deploy -> 当前尝试的配置目录
/opt/my-blog/last-successful -> 最近成功配置目录
/opt/my-blog/state/                         数据库、上传、备份、证书
/opt/my-blog/snapshots/                     升级前灾备快照（尚非异地）
```

首次发布使用非 Web 的命令模式初始化唯一管理员，密码为随机十六进制并只留在服务器受控文件中。首次登录时在自己的服务器终端读取 `/opt/my-blog/shared/admin-credentials.env`，不要把输出发给助手；之后修改管理员密码。此文件不自动同步密码变更，后续部署不再读取它或重置账号。

如果数据库已存在管理员而标记缺失，init 会失败：先确认已有管理员可以登录，再人工恢复标记。不得用 reset 自动“修复”。

## 更新与失败处理

升级会有维护窗口。脚本先检查离线基础镜像、只拉取 GHCR 应用镜像并验证 revision，再检查空间；旧栈干净停止、确认 MySQL ExitCode=0 且未 OOM 后才打包 mysql/runtime。快照失败时启动未改变的旧栈并退出。快照包含数据库凭据摘要与管理员资料，应保持目录权限并另行准备异地存储。

启动新应用后数据库可能已迁移，失败时**不自动降级、不自动覆盖数据库**。`deploy` 指向实际尝试的配置，`last-successful` 保留旧版，`deployment-failed` 保留现场。检查 Actions、`docker compose ps -a`、服务日志和具体迁移兼容性后，再决定修复候选版本、兼容回退或隔离恢复。解决根因并确认数据状态后才人工移除失败标记并重新运行；不要只删标记反复重试。

若已发生数据库迁移，先按 [恢复文档](README.md#7-备份与恢复) 在隔离目录/机器验证快照。覆盖生产数据仍需明确授权。快照不会自动轮换删除，需观察磁盘；本轮没有异地上传与失败告警渠道。

## 启用与待完成项

在部署配置合入 main 且 CI 通过后：

```bash
# 本机已登录 gh；前提是服务器初始化与 SSH host key 已确认。
gh workflow run ci-cd.yml --repo yujintao0927/my-blog --ref main -f deploy=true
gh run list --repo yujintao0927/my-blog --workflow ci-cd.yml
# 首次发布和实际业务验收通过后，再开启以后 main 推送的自动部署。
gh variable set DEPLOY_ENABLED --repo yujintao0927/my-blog --body true
```

发布后通过管理员 API 验证登录、保存/发布、媒体保护、定时备份和恢复；新静态夜街不提供旧管理网页。流水线 smoke 是有限的无内容写入连通性检查，不等于全部业务安全验收。异地备份仍待选择存储目标，证书到期/备份失败的主动通知也尚未配置。
