# IDEA 与目标服务器接续验证

用户在独立审查后要求继续 IDEA 实际启动和目标服务器验证，并明确授权使用已经配置在 Orca 中的 SSH；随后同意临时将 IDEA 切到前台操作。此前“未连接服务器”的记录描述的是原实施阶段，不再代表本阶段状态。

## 当前状态（验证中）

- 当前受测实现基线仍为 `3ef6ab7`，文档基线 `7f07915`。本阶段发现 Python 3.6 兼容问题，正在同一工作区修复并验证；原独立审查结论不自动覆盖新修改。
- 本地 IDEA 已启动，PID 29792，自动恢复原 writing_test 项目。Windows 可访问性仅暴露标题栏；工具在模态弹窗出现后无法置前，已请求用户将弹窗切到前台，未重复强制操作。
- 本地隔离数据库 `my_blog_test_acceptance_d27608cad9a74f268b1351ae71d069c8`，owned run `d27608cad9a74f268b1351ae71d069c8` 已准备。临时 `backend/.local/development/backend.properties` 由当前用户 ACL 保护，只用于该独立库、18080 端口和 owned 测试目录；IDEA 进程先于准备器启动，不继承准备器的数据库环境变量。此文件原先不存在，验证结束后应移除本次临时文件，并通过 owned marker 清理本次库/目录，不删除原开发数据。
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

修复使用 stdout/stderr PIPE 与 universal_newlines，适配系统 Python 3.6，不安装或替换服务器 Python。CI 增加 Python 3.6.15 容器中的同一回归，保留所有原检查。本地部署套件 26 项通过；目标机 Python 3.6.8 中同一两项回归已修复后通过（修复前两项均失败），未触及正式配置。完整 CI 仍在进行。

## 后续验证与边界

继续完成 IDEA 实际点击运行、真实 HTTP；在服务器独立目录及回环端口运行已验证应用镜像、配置迁移副本和非 root 权限正反检查。保留原配置/密码/证书、bootstrap 和所有已有数据，不修改 DEPLOY_ENABLED，不合并或发布应用。若验证需要改变正式环境或发布到 GHCR，应先说明具体受测版本与影响，并由用户作出该操作决定。
