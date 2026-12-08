# 首次生产部署记录：2026-12-08

用户在 PR #10 合并后明确授权首次生产部署。正式入口为 <https://139.224.75.93>，后台登录为 `/admin/login`。应用版本为 main 合并提交 `629d93ec7c1620179fe046a1298f1a3839962044`。

## 执行与恢复

- 只读核对服务器尚未初始化正式数据库/管理员，原密码、缓存基础镜像及有效 IP 证书均存在。生产 secret 迁移保留原两份密码和旧配置备份，没有重建账号或数据。
- 手动触发 [workflow 48045981103](https://github.com/yujintao0927/my-blog/actions/runs/48045981103)，前端、后端、部署检查、镜像构建、完整 Compose 验收及 GHCR 发布成功，`DEPLOY_ENABLED` 仍为 false。
- 首次部署 job 的 GHCR 镜像层下载过慢。下载本轮 `verified-amd64-images`，通过 SSH 导入相同镜像缓存；两端压缩文件 SHA256 均为 `57cbfbddc3b87dea15cceb12c2e4b34db9b1287e020da0a3673825129578db69`，两份镜像 revision 均为上述 main SHA。停止的仅为切换前的拉取进程，因此第一次 job 记录 SIGTERM 失败，此时尚未初始化数据库。
- 仅重跑部署 job 后，GHCR 认证/digest 拉取、真实非 root secret 检查、数据库迁移、管理员 init、四服务启动和 HTTPS smoke 均通过。大镜像层使用 SSH 导入缓存，不能将此记录理解为已验证全量镜像层从 GHCR 直连下载的速度。
- 第二次 job 在续期服务收尾失败：Compose 将 `/opt/my-blog/deploy/../release.env` 规范化为 `/opt/my-blog/release.env`。正式网站已经运行，未降级或恢复数据库。
- 在独立临时目录用真实 Compose 2.27 回归复现后，将续期脚本改为先进入物理发布目录，再使用其父目录的 release.env。原脚本保存在服务器 root-only 的 `/opt/my-blog/verification/renew-path-regression/renew-certificate.original.sh`，修复脚本 SHA256 为 `a2ecb5296dc9f2e82114ed4c81d09dc9142a77acb2e1cce9c3b2bfa7e15d331d`。
- 将此修复应用到当前 release 的续期脚本，真实 systemd 续期服务成功，重新运行 HTTPS smoke 后才创建 `last-successful` 并移除失败标记。服务器此处包含已记录的脚本修复；应用镜像未改。修复通过独立分支交付，尚未合并 main，不应重跑旧提交的部署去覆盖修复。

## 验证结果

- 公网 HTTPS 首页、后台登录页、site/contents API 为 200，匿名管理员会话为 401；客户端未跳过证书校验。浏览器实际打开首页，显示新站点无启用首页内容的空状态。
- 使用服务器受控文件在内存读取初始凭据，验证正式管理员登录、Secure/HttpOnly/SameSite/七天 Cookie、会话读取与退出撤销；没有打印凭据、Cookie 或 CSRF Token，没有修改管理员密码。
- 后台备份策略读取为 Asia/Shanghai、7 天日备份和 4 周周备份；尚未经历首次定时备份，没有把读取策略当作备份/恢复验收完成。
- MySQL/后端/前端 healthcheck 均健康，Nginx 正常运行；只公开 80/443，内部应用和数据库端口未发布。
- `my-blog-cert-renew.timer` enabled/active，实际 service 为 success、ExecMainStatus=0；发布链接和管理员标记正确，失败标记不存在。
- 部署套件在 Windows 为 26 项通过、1 项 Linux 专属回归跳过；新增回归在目标 Linux/Python 3.6.8/Compose 2.27 上修复前失败、修复后通过。ShellCheck 通过。

## 使用与待办

初始管理员凭据仅留在服务器 `/opt/my-blog/shared/admin-credentials.env`。用户在自己的受信服务器终端读取后登录，并通过后台修改初始密码；不要把文件内容贴入聊天。该文件不跟踪后续密码变更。

上线已完成；Actions 第二次部署 job 的失败记录仍保留，它描述修复前的续期错误，不能冒称该次 workflow 全绿。后续需要审阅并合并续期路径修复；`DEPLOY_ENABLED=false` 保留，未来自动部署另行决定。异地备份、真实定时备份及生产恢复验收仍未完成。
