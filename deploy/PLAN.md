> 历史计划/验证记录，不能证明本轮 SHA。当前配置与迁移以 [ENVIRONMENTS.md](ENVIRONMENTS.md)、本轮证据以 [ENVIRONMENT-REVIEW.md](ENVIRONMENT-REVIEW.md) 为准。

# IP 单机部署配置实施记录

用户已选择：现有 Alibaba Cloud Linux 3 / x86_64 服务器，约 2 GB 内存、40 GB 系统盘、4 GB Swap；公网 IP `139.224.75.93`，不依赖域名。此次只交付部署配置和文档，不远程执行、不签发实际证书、不发布网站。

使用 writing-plans 记录步骤，按用户已授权范围在当前部署工作树直接完成，不修改其他开发工作树，不合并开发分支。

## 任务与验收

- [x] 编排：`compose.yml`、`compose.bootstrap.yml`、`nginx/`、`mysql/`。只有入口发布端口，内存总上限 1536 MiB，数据持久化、日志轮转、HTTPS 同源、可信代理链。
- [x] 构建与证书：`docker/` 构建文件和专用忽略规则；`scripts/renew-certificate.sh`、`systemd/` 提供自动续期与 reload。源码取自未来完成联调的同一整合提交，本分支无正式源码，不声称已构建应用镜像。
- [x] 运维文档：`README.md` 覆盖配置、首次证书、启动、管理员初始化边界、备份恢复、更新回退和验收阻塞；不编造尚未集成的任务或命令。
- [x] 验证：`tests/test_compose.py` 的 6 项配置回归和 `tests/verify_runtime.py` 的 2 项容器回归通过；Compose 2.27.0 兼容解析通过。服务器验收单独列出，详见 `VALIDATION.md`。
- [x] 独立只读审查完成，无阻塞配置与文档交付的重要问题；选择性提交及推送结果以 Git 记录为准。

## 配套决定

- 前端保留标准 `next start` 运行方式和 TypeScript 依赖；不擅自修改前端 `next.config.ts`，以后由前端所有者评估 standalone。代价是镜像较大。
- 后端 socket 探针只代表端口监听，不代表业务健康；现有源码无已确认的健康 API，部署层不虚构 `/actuator/health`。
- 自动业务备份沿用后端职责；外存目标尚未提供，配置不假装已经实现异地备份。文档提供独立的停机灾备快照步骤。
- 默认基础镜像使用明确版本/主版本标签；首次正式部署前记录构建产物 digest，并核对基础镜像维护状态。
- 本地验证不访问用户公网 IP，不读取真实凭据，不使用已有业务数据库或容器。
