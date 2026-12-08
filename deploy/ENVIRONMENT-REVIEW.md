# 环境配置整理：实施与审阅记录

用户已批准交接中的框架原生配置方案；本会话在 deploy 工作区执行，用户最终审阅。基线 `4d2ffe2`，不连接服务器、不合并、不发布、不启用部署。

## 当前审阅状态

后续接续：用户已要求补齐 IDEA 与目标机验证并授权 SSH。本阶段实际通过 IDEA 界面启动、目标服务器完整隔离 Compose、迁移副本/权限检查、资源采样和证书 dry-run；现场发现并修复 Python 3.6 兼容问题，提交 `22ddb5c` 的完整 CI 已通过。具体版本、证据和仍受发布边界约束的 GHCR 项见 [现场验证记录](SITE-VERIFICATION.md)。以下 `3ef6ab7` 表格及独立审查结论保留为前一阶段证据，不自动覆盖后续新修改。

最终实现提交为 `3ef6ab70e4d8ba5aa00ec13d87fb76cbcf29f706`，对应的 [完整 CI 48015295364](https://github.com/yujintao0927/my-blog/actions/runs/48015295364) 已成功。下表及完整 Compose 证据均对应这一实现 SHA。本次收尾仅更新本审阅文档，不修改实现；后续文档提交与该实现 SHA 的区别可通过 Git 差异核对。

| 检查 | 实际结果 |
| --- | --- |
| 前端全部行为测试 | 31 文件、221 项通过，maxWorkers=2 |
| 前端生产构建、类型检查 | 通过 |
| 真实 Next production 代理运行时 | gzip/Brotli 完整字节、HEAD、缺失/恶意 Origin 拒绝通过 |
| 后端 Surefire | 25 项通过，含 5 项新增配置测试及 2 项原场景隔离测试；不是全部纯单元 |
| 后端 Failsafe | 134 项真实 MySQL/HTTP/子 JVM 集成测试通过，无跳过 |
| 部署配置与迁移 | 最终 CI 24 项通过，包含 Linux 权限、PowerShell 导入成功/脱敏失败路径、最终 Compose 渲染与拒绝路径 |
| 原真实容器验证 | 2 项通过，bootstrap/TLS 代理与 MySQL 实际资源约束保留 |
| 两份真实应用镜像 | Linux amd64 构建成功，后端运行身份 10001:10001，前端镜像无本机 env 文件 |
| 完整生产 Compose | 使用临时证书、MySQL 与目录、随机回环端口和独立项目，在生产内存约束下通过下述流程 |

完整 Compose 原始 PASS 证据位于上述 CI 的 `application-images / Real production Compose acceptance (isolated Linux)`：

- 实际 UID/GID 10001 可只读应用 secret，root secret 不可见；源文件改成不可读后真实容器拒绝，恢复正确模式后继续。
- 真实数据库迁移、一次性管理员 init 正常退出、重复 init 拒绝。
- HTTPS Nginx → Next → Java → MySQL 登录；Secure/HttpOnly/SameSite/七天 Cookie；匿名管理拒绝、错误 CSRF 与恶意 Origin 拒绝。
- 新建、编辑、发布及公开正文；真实 PDF 上传、管理员完整字节下载、匿名私有文件拒绝；检查运行容器未 OOM。
- MySQL/Java/Next 重启后，已发布正文、管理员会话、附件字节和私有鉴权仍成立。

镜像保存为本次 workflow 的验证产物，PR 的 registry 发布和 SSH deploy job 均跳过。没有合并、触发 main workflow、连接服务器或远程迁移。

开发对 `3ef6ab7` 的最终自查确认：批准范围内未发现已知阻塞项，保留业务功能与全部有效断言。指定独立 reviewer 已审查 `4d2ffe2..3ef6ab7` 的实现及最终 CI 证据，重跑部署 24 项通过，反馈未发现本轮阻塞缺陷；其要求补齐本文档中的最终版本与历史状态说明，文档收尾及复审结果见下文。用户尚未人工批准，本次审查不构成上线批准。审阅入口为 [草稿 PR #10](https://github.com/yujintao0927/my-blog/pull/10)，当前配置/启动/迁移入口为 [ENVIRONMENTS.md](ENVIRONMENTS.md)。

独立 reviewer 后续已复审文档收尾提交 `fab8e0e13b78000ad1a516331c68b07614904745`，确认相对 `3ef6ab7` 仅本文件变化，实现未变。开发自查与独立审查双方确认：本轮批准范围内未发现已知阻塞项，可交用户人工审阅。逐项操作、预期结果及上线前未验证项见 [人工 review 方案](HUMAN-REVIEW.md)。后续仅增加审阅文档，不改变上述受测实现，也不构成用户批准、合并或上线授权。

上一阶段交付时尚未验证：IDEA GUI、目标机权限/资源、GHCR、常驻续期 timer、异地备份与生产恢复。IDEA 和目标机本次补测结果及证书现场状态已更新至 SITE-VERIFICATION.md；正式站点仍未上线，GHCR 实际应用拉取、常驻 timer、异地备份和生产恢复仍分别受后续发布/存储条件约束。

## 执行顺序与验收

1. 后端 common/local/test/prod 配置、集中校验、IDEA 与本地准备/启动入口。保留测试数据库命名保护和场景清理，验证错误配置拒绝启动。
2. 前端服务端配置集中校验，统一 3000/8080；保留代理、安全及真实 HTTP 回归。
3. shared 普通配置、服务器 secrets、release digest 分离；迁移保留原密码、拒绝冲突，部署前检查最终 Compose 与实际非 root secret 权限。
4. PR 构建两份 amd64 镜像，隔离 Compose 运行关键业务流程；main 发布同一已验证镜像，生产部署保持关闭。
5. 更新启动、迁移、续期、备份恢复文档，提交推送后核对本次 SHA 的 CI，并交用户审阅。

## 接缝检查

- local 配置 import、IDEA 和脚本共同以仓库根目录为工作目录；容器使用绝对路径。
- test Profile 显式启用；子 JVM 重启场景也使用 test，数据库仍须 `my_blog_test_` 前缀。
- MySQL 与 Java 共用应用密码源文件，但只有 MySQL 挂载 root 密码；不能依赖 Compose secret 的 mode/uid 自动改宿主文件权限。
- 发布、续期、快照必须使用 shared + release 两个 env；bootstrap 只使用 shared。
- CI 的镜像运行和发布必须使用同一构建产物，PR 无 registry/SSH 凭据。

## 执行与失败修正记录（按时间）

以下保留各实施阶段当时的结果与待办；“当时尚未完成”不代表当前状态。最终实现及验证结果以上述 `3ef6ab7` 和 CI 48015295364 为准。

- 已核对基线、干净工作树、前端规则、现有启动与部署脚本。
- 首个实现里程碑时，代码已落地，当时尚未完成最终验证或独立审查。
- 本地 `npm --prefix frontend/app test -- --maxWorkers=1`：31 文件、221 项通过。
- 本地 `python -m unittest discover -s deploy/tests -v`：22 项通过，包含真实 Compose 渲染、迁移/冲突/幂等、PowerShell 隔离准备器、生产最终模型拒绝路径。
- 本地 `mvn ... -Dtest=BlogPropertiesTest test`：5 项通过。新增“无效配置不能触碰数据库”回归修复前失败（SchemaMigrations 已调用 getConnection），增加迁移依赖后通过。
- actionlint 1.7.7 与 shellcheck 0.10.0 本地容器检查通过；Python 语法检查通过。
- 首次完整本地 `backend/scripts/local-mysql.ps1`：Surefire 25 项通过，Failsafe 134 项有 1 失败；失败为管理员 CLI 子 JVM 未显式激活 test。修复时只补启动参数，全部原鉴权/退出码/秘密不回显断言保留。
- 修复后隔离重跑 `local-mysql.ps1 -MavenArguments @('verify','-Dtest=BlogPropertiesTest','-Dit.test=ProcessPersistenceIT')`：5 项配置测试、2 项真实进程测试通过，owned 数据库已清理。当时完整套件仍待下一次 Linux CI 重跑；最终已全部通过。
- 首次提交 `8933320` 的 [CI 48011841993](https://github.com/yujintao0927/my-blog/actions/runs/48011841993)：前端（全部测试、build、typecheck、真实 Next 代理）、部署（22 项及 2 项容器）通过；后端与本地同一 CLI 测试失败，所以镜像 job 正确未启动。
- 首次 CI 失败后，PR 完整 Linux 应用镜像和全部后端真实 MySQL 套件当时仍待修复后 SHA 的 CI 证明，未引用旧基线结果作为通过依据。
- `8718148` 的 [CI 48012404460](https://github.com/yujintao0927/my-blog/actions/runs/48012404460)：后端 Surefire 25 / Failsafe 134 全通过；部署通过；前端恢复稿用例在恢复点击后立即读 DOM 时偶发读到旧正文，阻止后续镜像 job。本地单独用例通过。测试改为在默认时限内等待同一精确正文结果，不删除或降低任何业务断言，不修改编辑器产品代码；本地完整前端以 CI 相同的 maxWorkers=2 重跑 221 项通过。
- Linux 临时容器新增复现：将迁移旧配置备份权限放宽到 0644 后重跑，原实现未修复权限而失败。修复后 3 项迁移测试通过；重跑会收紧 shared/secrets 目录所有权与 0700、备份 root:root 0600，不改密码内容。Windows 全部 22 项部署测试仍通过。
- 补充新服务器初始化边界：即使传入 --initialize，存在 server-ready 标记或已有 MySQL 数据时，也拒绝为缺失凭据重新生成密码。先复现两条拒绝路径均未生效，再修复；部署套件增加为 23 项。
- 最终自查用合成的格式错误密码复现：PowerShell ConvertFrom-Json 会在错误消息回显输入。新增回归先失败；捕获解析异常并只输出固定脱敏消息后通过，且失败时不创建私有配置。全部本地部署套件增至 24 项通过。未操作或回显真实个人密码。
- 最终实现 `3ef6ab7` 的 CI 48015295364 全部验证通过；独立 reviewer 随后完成实现与证据审查，未发现阻塞缺陷。本次依其反馈仅收尾审阅文档，待文档复审后由 reviewer 整理用户人工 review 方案。

## 实施决定与自查

- 只复用 Spring 原生 datasource 绑定；BlogProperties 绑定并校验自定义配置，不引入新依赖。
- 显式配置缺失即失败；本地启动不再顺手建库，首次准备库/权限写入文档。个人导入是明确选择的一次性操作，正常运行无需个人配置路径。
- production 密码文件源目录 root-only，应用文件 root:10001 0440，root 文件 root:root 0400；不用 Compose 的 uid/gid/mode 声明冒充源文件权限保证。
- `release_env.py` 保留原函数入参兼容脚本调用，但输出只有两份 digest；旧 `.env` 的快照/启动路径仍保留，供已运行旧 release 接续。
- 新共享文档 `ENVIRONMENTS.md` 为当前操作入口；README 已同步替换旧的密码 env/全栈 pull 命令，历史验证文档明确不证明本轮版本。
- 指定独立 reviewer：`bb37284d-10b8-49ce-956c-382158204269`。开发完成后通过 Orca 原消息回复发送完整范围、最终 SHA 和证据；不把 CI 通过当用户批准。
