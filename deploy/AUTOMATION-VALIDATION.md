> 历史计划/验证记录，不能证明本轮 SHA。当前配置与迁移以 [ENVIRONMENTS.md](ENVIRONMENTS.md)、本轮证据以 [ENVIRONMENT-REVIEW.md](ENVIRONMENT-REVIEW.md) 为准。

# 自动部署验证记录

2026-12-08，基于 main `23b9d9f` 接续。仅准备配置、本机专用密钥与 GitHub 仓库设置；没有通过 SSH 连接或修改服务器。

## 本地已验证

- `python -m unittest discover -s deploy/tests -v`：11 项通过，包含 Compose 隔离/资源/缺失配置、release env 凭据保留及 digest/角色校验、无权限管理接口 smoke 失败路径。
- `rhysd/actionlint:1.7.7`：workflow 检查通过，包括 GitHub context 使用范围。
- `koalaman/shellcheck:v0.10.0`：四个 shell 脚本检查通过；远端命令中的变量在 runner 侧有意展开，展开前按固定 host/repository 和 SHA/digest 格式验证。
- `npm ci`：成功，安装 217 个包，审计报告 0 个漏洞。
- GitHub 仓库已设置 `DEPLOY_ENABLED=false`、`DEPLOY_HOST=139.224.75.93`、`DEPLOY_USER=root`、专用 `DEPLOY_SSH_KEY` 和 production environment。未设置尚未确认的 SSH 端口与主机公钥。

## 应用检查与环境限制

本机 Windows 约 16 GB 物理内存，运行测试时系统可提交内存只剩约 150 MB。首次 Vitest 默认 worker 自动扩张，出现 V8 分配失败；限制 worker=2 后进程仍在约 5 MB 堆阶段报 `Committing semi space failed`。保留失败事实，没有删除测试或降低断言，也没有关闭用户其他应用。

GitHub workflow 固定最多 2 个测试 worker，在独立 Ubuntu runner 上执行完整前端检查；后端使用独立 MySQL 服务执行全部 `mvn verify`。PR 上的 Actions 状态是这一整合版本的远端验证依据，不将本机环境失败冒充应用通过。

PR #10 首轮远端运行 `47997737971` 中，前端 30 个文件、219 项测试，以及生产构建、类型检查、proxy-runtime 全部通过。部署配置的 11 项回归和 MySQL 小内存初始化通过，但较旧 Docker Engine 不允许在未显式配置 subnet 的网络上为测试容器指定 IP。测试改为将 Docker 自动分配的 subnet 显式重新创建，保持强制换 IP 的有效断言；本地该 TLS/代理回归重新运行通过。后续完整结果以 PR Checks 为准。

首轮后端 18 项单元和 132 项集成测试通过；第二轮部署配置与前端通过，后端却有 3 项因读取其他测试残留的部分 published fixture 而返回 422。已定位 `MediaHttpIT` 直接写入的缺少发布时间的合成内容；业务查询按预期拒绝无时区时间，不能修改生产校验掩盖测试污染。修复在受 `my_blog_test_` 名称保护的共享测试基类中，每个场景的子类 fixture setup 前清空业务行与幂等 claim，并补充两个有序场景验证残留记录不会跨测试存活。没有删除、跳过或放宽原失败断言。最终整合结果以最新 CI 为准。

首次配置交付的本地真实 Nginx/MySQL 容器回归详见 [原验证记录](VALIDATION.md)，自动化接续并不把原测试重复计为应用端到端验收。

## 审查与未完成项

### 服务器初始化接续

用户回传日志确认生产 IP 证书已成功签发（到期 2026-12-14）、staging 证书已删除、续期 dry-run 成功，并出现 `Initialization ready`。SSH 端口 22 与服务器公钥已配置到 GitHub。应用镜像发布、真实数据库初始化和网站启动尚未执行，部署开关仍为 false。

服务器 Docker Hub 超时已用 curl 复现，而 GHCR 有 HTTP 响应，因此部署接续改为先检查离线 Nginx/MySQL 镜像，仅拉取 GHCR 应用镜像。新增回归覆盖只拉应用、基础镜像缺失及架构错误；不将 GHCR HTTP 可达当作完整镜像拉取验证。

独立审查发现初始化后未启用续期 timer 的等待期可能使已有证书临近到期，重跑只做 dry-run 无法修复；已补真实 renew，再 dry-run/checkend。另外，自动部署开关现在仅作用于 main push，手动运行必须显式选择 deploy=true，避免默认 false 的手动验证意外发布。其余审查结论及修改以提交与 PR 记录为准。

服务器初始化、真实 IP 证书、SSH host key/端口、GHCR 连通性、首次管理员与真实业务验收需要用户执行初始化命令后继续。异地存储和主动通知渠道尚未准备，自动部署保持关闭；不能声称已经上线或完整灾备通过。
