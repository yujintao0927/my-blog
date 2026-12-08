# 环境配置整理：实施与审阅记录

用户已批准交接中的框架原生配置方案；本会话在 deploy 工作区执行，用户最终审阅。基线 `4d2ffe2`，不连接服务器、不合并、不发布、不启用部署。

## 当前审阅状态

代码候选 `61a67d578b8fecf4ff527502757cf80c3bf98237` 的 [完整 CI 48013220517](https://github.com/yujintao0927/my-blog/actions/runs/48013220517) 已成功。后续文档提交 `ac0edec` 仅补充审阅记录与参数迁移说明；随后最终自查又修复首次配置导入器的解析失败回显，详见下方记录。最终提交的 CI 以 PR #10 Checks 和会话交付链接为准，不将旧 SHA 的通过结果冒充最终提交结果。

| 检查 | 实际结果 |
| --- | --- |
| 前端全部行为测试 | 31 文件、221 项通过，maxWorkers=2 |
| 前端生产构建、类型检查 | 通过 |
| 真实 Next production 代理运行时 | gzip/Brotli 完整字节、HEAD、缺失/恶意 Origin 拒绝通过 |
| 后端 Surefire | 25 项通过，含 5 项新增配置测试及 2 项原场景隔离测试；不是全部纯单元 |
| 后端 Failsafe | 134 项真实 MySQL/HTTP/子 JVM 集成测试通过，无跳过 |
| 部署配置与迁移 | 该代码候选 23 项通过；随后补充脱敏错误回归，当前本地套件 24 项通过，最终 CI 见 PR Checks |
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

开发自查结论：批准范围内未发现已知阻塞项，保留业务功能与全部有效断言。独立 reviewer 尚未审查最终提交，用户也尚未批准。审阅入口为 [草稿 PR #10](https://github.com/yujintao0927/my-blog/pull/10)，当前配置/启动/迁移入口为 [ENVIRONMENTS.md](ENVIRONMENTS.md)。

未验证：IDEA 图形界面实际点击运行；目标服务器 Linux bind mount/SELinux 与资源峰值；GHCR 实际认证和镜像层下载；首次线上业务验收、真实常驻续期 timer、异地备份与生产恢复。已有证书状态以用户提供的初始化输出为准，不据本机 CI 声称服务器已就绪上线。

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

- 已核对基线、干净工作树、前端规则、现有启动与部署脚本。
- 实现已落地，尚未完成最终验证/独立审查。
- 本地 `npm --prefix frontend/app test -- --maxWorkers=1`：31 文件、221 项通过。
- 本地 `python -m unittest discover -s deploy/tests -v`：22 项通过，包含真实 Compose 渲染、迁移/冲突/幂等、PowerShell 隔离准备器、生产最终模型拒绝路径。
- 本地 `mvn ... -Dtest=BlogPropertiesTest test`：5 项通过。新增“无效配置不能触碰数据库”回归修复前失败（SchemaMigrations 已调用 getConnection），增加迁移依赖后通过。
- actionlint 1.7.7 与 shellcheck 0.10.0 本地容器检查通过；Python 语法检查通过。
- 首次完整本地 `backend/scripts/local-mysql.ps1`：Surefire 25 项通过，Failsafe 134 项有 1 失败；失败为管理员 CLI 子 JVM 未显式激活 test。修复时只补启动参数，全部原鉴权/退出码/秘密不回显断言保留。
- 修复后隔离重跑 `local-mysql.ps1 -MavenArguments @('verify','-Dtest=BlogPropertiesTest','-Dit.test=ProcessPersistenceIT')`：5 项配置测试、2 项真实进程测试通过，owned 数据库已清理。完整套件将由下一次 Linux CI 重新执行。
- 首次提交 `8933320` 的 [CI 48011841993](https://github.com/yujintao0927/my-blog/actions/runs/48011841993)：前端（全部测试、build、typecheck、真实 Next 代理）、部署（22 项及 2 项容器）通过；后端与本地同一 CLI 测试失败，所以镜像 job 正确未启动。
- PR 完整 Linux 应用镜像和全部后端真实 MySQL 套件仍待修复后 SHA 的 CI 证明，不能引用旧基线结果。
- `8718148` 的 [CI 48012404460](https://github.com/yujintao0927/my-blog/actions/runs/48012404460)：后端 Surefire 25 / Failsafe 134 全通过；部署通过；前端恢复稿用例在恢复点击后立即读 DOM 时偶发读到旧正文，阻止后续镜像 job。本地单独用例通过。测试改为在默认时限内等待同一精确正文结果，不删除或降低任何业务断言，不修改编辑器产品代码；本地完整前端以 CI 相同的 maxWorkers=2 重跑 221 项通过。
- Linux 临时容器新增复现：将迁移旧配置备份权限放宽到 0644 后重跑，原实现未修复权限而失败。修复后 3 项迁移测试通过；重跑会收紧 shared/secrets 目录所有权与 0700、备份 root:root 0600，不改密码内容。Windows 全部 22 项部署测试仍通过。
- 补充新服务器初始化边界：即使传入 --initialize，存在 server-ready 标记或已有 MySQL 数据时，也拒绝为缺失凭据重新生成密码。先复现两条拒绝路径均未生效，再修复；部署套件增加为 23 项。
- 最终自查用合成的格式错误密码复现：PowerShell ConvertFrom-Json 会在错误消息回显输入。新增回归先失败；捕获解析异常并只输出固定脱敏消息后通过，且失败时不创建私有配置。全部本地部署套件增至 24 项通过。未操作或回显真实个人密码。

## 实施决定与自查

- 只复用 Spring 原生 datasource 绑定；BlogProperties 绑定并校验自定义配置，不引入新依赖。
- 显式配置缺失即失败；本地启动不再顺手建库，首次准备库/权限写入文档。个人导入是明确选择的一次性操作，正常运行无需个人配置路径。
- production 密码文件源目录 root-only，应用文件 root:10001 0440，root 文件 root:root 0400；不用 Compose 的 uid/gid/mode 声明冒充源文件权限保证。
- `release_env.py` 保留原函数入参兼容脚本调用，但输出只有两份 digest；旧 `.env` 的快照/启动路径仍保留，供已运行旧 release 接续。
- 新共享文档 `ENVIRONMENTS.md` 为当前操作入口；README 已同步替换旧的密码 env/全栈 pull 命令，历史验证文档明确不证明本轮版本。
- 指定独立 reviewer：`bb37284d-10b8-49ce-956c-382158204269`。开发完成后通过 Orca 原消息回复发送完整范围、最终 SHA 和证据；不把 CI 通过当用户批准。
