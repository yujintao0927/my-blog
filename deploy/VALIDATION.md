> 历史计划/验证记录，不能证明本轮 SHA。当前配置与迁移以 [ENVIRONMENTS.md](ENVIRONMENTS.md)、本轮证据以 [ENVIRONMENT-REVIEW.md](ENVIRONMENT-REVIEW.md) 为准。

# 配置验证记录

日期：2026-12-08（Asia/Shanghai）。范围为本地 Docker Engine 上的部署配置验证，未连接 `139.224.75.93`，未签发证书、初始化服务器数据库或发布应用。

| 检查 | 结果 | 实际覆盖 |
| --- | --- | --- |
| `python -m unittest discover -s deploy/tests -v` | 6/6 通过 | 真实 Compose JSON 渲染；公网端口、内网隔离、内存合计、日志轮转、HTTPS 同源、缺失凭据/镜像时拒绝、独立 bootstrap |
| Compose 2.27.0 容器内解析 | 两份配置通过 | 使用 `docker/compose-bin:v2.27.0` 对照服务器版本，不只依赖本机 Compose 5.5.1 |
| `python deploy/tests/verify_runtime.py` | 2/2 通过 | 临时 Nginx/Certbot/MySQL 容器，独立网络/卷、本机随机端口 |
| bootstrap HTTP | 通过 | ACME 文件可读，管理路径返回 503 |
| Nginx HTTPS | 通过 | 临时自签名测试证书被测试客户端显式信任；`nginx -t`、HTTP 308、URI/query 保留、ACME 路径在正式配置下仍可读 |
| 可信代理头 | 通过入口测试 | 伪造 X-Real-IP/XFF/Host 被覆盖，协议为 https；并未验证尚未整合的 Java 实际限流行为 |
| 前端容器更换地址 | 通过 | 强制占用旧 IP，新 upstream 使用不同 IP；DNS 缓存过期后代理恢复，无需重启入口 |
| MySQL 首次初始化 | 通过 | MySQL 8.4.8，内存上限 448 MiB、禁用 Swap；TCP 查询成功、buffer pool 128 MiB、max_connections=20、binlog=OFF，进程未 OOM |
| Certbot 版本 | 5.4.0 | 镜像可拉取且版本满足 webroot IP 支持前置条件；未向 CA 发起请求 |
| 续期脚本 `bash -n` | 通过 | 在本地 MySQL 镜像的 Bash 内做语法检查；未执行真正续期和 systemd |
| `git diff --check` / 忽略规则 | 提交前检查 | `.env`、state、私钥与 Python 缓存排除在提交之外 |

首次 MySQL 测试在 Windows bind mount 下将配置识别为 world-writable 并忽略，导致默认配置初始化 OOM。通过日志确认根因后，测试改为将同一配置复制为容器内 `0644` 文件；部署步骤增加 `chmod 644 mysql/my.cnf`。最终完整回归通过。不能把这项测试解释为默认 MySQL 配置也能在 448 MiB 下工作。

## 本次实际拉取的运行镜像

以下 digest 是本地验证使用的镜像记录，不表示已对目标服务器做漏洞或维护状态验收。正式部署可以据此固定版本，后续升级需重新验证：

```text
nginx:1.28.0-alpine
nginx@sha256:30f1c0d78e0ad60901648be663a710bdadf19e4c10ac6782c235200619158284
certbot/certbot:v5.4.0
certbot/certbot@sha256:c23159d30afdd9c97960578aa4654f5901de6cae394958f894074dedd55e599d
mysql:8.4.8
mysql@sha256:2952e3be7807f06fc18de50b3ea1a632d5c70d63482ff7d7376fe3aa8999babf
```

## 尚未验证

- 正式前后端镜像构建：部署分支尚无正式工程，不能声称 Java/Next 应用已构建或联调通过。
- 目标服务器实际 CPU、带宽、SELinux、端口、安全组、Docker 26.1.3 运行行为，以及四服务共同运行的内存峰值。
- IP 生产证书签发、自动续期 dry-run、systemd timer、到期与失败通知。
- 管理员一次性命令、Cookie/CSRF/客户端 IP 端到端、媒体鉴权和业务任务。
- 业务自动备份、异地上传、完整恢复、数据迁移与应用回退。

以上作为上线前验收事项继续跟踪，详见 [部署文档](README.md#9-验证与上线清单)。
