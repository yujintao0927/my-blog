# IDEA 与目标服务器接续验证

用户在独立审查后要求继续 IDEA 实际启动和目标服务器验证，并明确授权使用已经配置在 Orca 中的 SSH；随后同意临时将 IDEA 切到前台操作。此前“未连接服务器”的记录描述的是原实施阶段，不再代表本阶段状态。

## 当前结果

- Python 3.6 兼容修复提交 `22ddb5cdd7138b35a9056dbf03d5a5fbabf73203` 的 [CI 48020585841](https://github.com/yujintao0927/my-blog/actions/runs/48020585841) 全部验证通过。前端 221 项、后端 Surefire 25 / Failsafe 134、部署 26 项、额外 Python 3.6 容器 2 项进程 API 回归、原 2 项真实容器及完整应用 Compose 均通过，images/deploy 跳过。指定 reviewer 已只读复审新增实现与现场证据并重跑 26 项通过，未发现阻塞缺陷；本次文档收尾待复审，用户人工审阅尚未批准。
- IDEA 的 deploy 项目已在新窗口打开，保留原项目。自动发现并加载 `backend/server` Maven 模块后，共享 `BlogLocal` 被正确识别；实际通过界面选择该配置并点击 Run，构建后启动成功。
- IDEA PID 29792 早于私有配置准备器启动；其子进程 23092 的主类为 BlogApplication，显式 local Profile，未带 datasource 密码参数，监听回环 18080。应用无需从 PowerShell 继承数据库变量，依靠仓库根工作目录及原生私有 import 启动。
- 真实 HTTP：`GET /api/v1/site` 200 且包含 data；匿名 `GET /api/v1/admin/session` 401；正确 Origin 的合成无效凭据登录 401；恶意 Origin 登录 403。截图保存在本机忽略的 `deploy/state/idea-local-running.png`。
- 本地隔离数据库 `my_blog_test_acceptance_d27608cad9a74f268b1351ae71d069c8`，owned run `d27608cad9a74f268b1351ae71d069c8` 已在验证后按 marker 清理。已核对 PID、父进程和主类并只停止本次验证应用；移除本次新建的临时 properties 文件，未停止其他会话进程或删除原开发数据。IDEA 个人元数据现加入 `.gitignore`，共享 `.run` 仍提交。
- 远端 Orca 环境为 `root@139.224.75.93`。仅注册 `/opt/my-blog` 的 folder 元数据并建立验证终端，没有新建 Git 工作树或改动生产应用。
- 现有专用 SSH 密钥通过受控本地文件使用，未打印内容；主机公钥从用户已信任的 Orca 连接核对，并使用本任务独立 known_hosts 严格验证。没有修改全局 SSH 配置或 GitHub 凭据。

## 目标机只读核查：2026-12-08

- x86_64，物理内存 1871 MiB、Swap 4095 MiB，磁盘约 28 GiB 可用。
- 默认 Python 3.6.8；没有发现额外的 python3.8/3.9/3.11/3.12 命令。Docker Compose v2.27.0。
- Nginx 1.28.0-alpine、MySQL 8.4.8、Certbot v5.4.0 均为 Linux amd64，本地镜像就绪。
- 只有原 bootstrap Nginx 运行，内存上限 64 MiB；80/22 对外监听，未启动正式网站、MySQL 或管理员。
- `shared/deploy.env` 为 root:root 0600，原两份不同密码仍存在；没有输出密码、长度或摘要。secret 文件与 state/mysql 尚未创建。
- runtime/backups 仍为 10001:10001 0700，未修改。
- SELinux 当前现场为 Disabled；本轮未修改该设置，不将此环境的通过结论推广到 Enforcing。
- 证书 IP SAN 为 139.224.75.93，Let’s Encrypt YE1 签发，到期 2026-12-14 21:36:10 UTC，当前至少 24 小时有效。续期 timer 未启用、inactive。
- GHCR `/v2/` 返回 401，验证 TLS 与服务可达；这还不证明应用镜像的认证与层下载成功。

## Python 3.6 兼容修复

目标机实际解释器复现：prepare_images.py 和 validate-production.py 使用的 subprocess capture_output/text 参数均导致 TypeError。新增两个兼容回归使用真实 Python 子进程验证该 API；它们只验证进程 API，不能代替 Docker/业务端到端测试。

修复使用 stdout/stderr PIPE 与 universal_newlines，适配系统 Python 3.6，不安装或替换服务器 Python。CI 增加 Python 3.6.15 容器中的同一回归，保留所有原检查。本地部署套件 26 项通过；目标机 Python 3.6.8 中同一两项回归已修复后通过（修复前两项均失败），未触及正式配置；完整 CI 已通过。

## 目标机实际迁移副本与完整 Compose

- 代码与产物放在 root-only 的 `/opt/my-blog/verification/20261208-22ddb5c-b34a`。应用镜像由原已验证 CI 48015295364 的 `verified-amd64-images` 制品传输，SHA256 两端一致：`1565ca585de687fcf6b6ef876a4b28acd79486053de2d85cfc6e8962af639196`。它们的 OCI revision 为该次 PR merge `f2ab96a386423054e74b76b6e5ef8832aee4787c`；部署脚本为 `22ddb5c`。新修复未改前后端业务源码；不把这一制品的 revision 冒充新的 HEAD。
- 迁移只对服务器原 deploy.env 的 root-only 临时副本执行，原两份密码逐字相同、旧配置备份相同、重复迁移幂等均实际验证；没有输出密码、长度或摘要。目标 Compose 2.27 最终模型和实际文件 uid/gid/mode 校验通过。
- 使用真实 Docker、UID/GID 10001 和只读 bind mount 验证应用密码可读不可写、root 密码不可见；源文件改为不可读时真实拒绝，恢复正确权限后继续。此检查也在完整后端镜像内通过。
- `verify_application.py` 已在目标机两次完整通过：真实迁移、管理员 init 退出/重复拒绝、HTTPS Nginx→Next→Java→MySQL 登录、Cookie/CSRF/Origin、编辑发布、PDF 字节/私有鉴权、MySQL/后端/前端重启后正文/会话/附件持久化。使用全新测试密码、临时证书、独立临时数据库/目录、随机项目和回环端口，保留生产容器内存上限；未启动正式网站。
- 第二次同时进行 30 次资源采样，容器采样峰值分别为 MySQL 381996236 B（约 364 MiB）、后端 170288742 B（约 162 MiB）、前端 82910904 B（约 79 MiB）、Nginx 7361003 B（约 7 MiB）。主机最低 MemAvailable 470724 KiB（约 460 MiB），最大 Swap 使用 114952 KiB（约 112 MiB）。流程无 OOM；这些是短时、小规模功能流程的采样结果，不是所有生产负载/大备份容量承诺。
- 正式 deploy.env 字节未变；正式 secret 布局、MySQL 数据目录、管理员标记仍未创建。结束后只剩原 bootstrap Nginx 运行，测试容器/网络/临时数据已清理。保存的镜像缓存及 root-only 验证日志不属于生产发布。

## 真实证书续期 dry-run

在服务器复制 root-only 的 Let’s Encrypt 配置到临时目录，使用现有缓存 Certbot v5.4.0 和原 bootstrap ACME webroot，实际执行 `renew --dry-run --non-interactive`，退出 0。正式 fullchain 和私钥逐字未变；临时证书/账号配置副本自动清理，未向本机传出私钥。没有替换正式证书、reload 站点或启用 timer。

## 尚需决定或后续验收

- GHCR 服务 TLS/401 已实测，但应用镜像仅存在 CI 制品、尚未发布到 registry。已向用户询问是否保留原“不发布”边界，或另外授权仅发布验证镜像并在服务器拉取，不部署。在用户决定前不将 SCP 传输/运行当作 GHCR 认证和层下载完成。
- timer 依批准方案仍在首次成功生产发布后启用，尚未启用，不将 dry-run 成功等同于常驻 timer 验证。
- 异地备份目标尚未准备，未购买服务或自行新增存储；生产恢复/大数据备份峰值仍待相应条件和授权。本次没有启用 DEPLOY_ENABLED、合并或触发正式发布部署。
