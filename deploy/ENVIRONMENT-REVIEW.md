# 环境配置整理：实施与审阅记录

用户已批准交接中的框架原生配置方案；本会话在 deploy 工作区执行，用户最终审阅。基线 `4d2ffe2`，不连接服务器、不合并、不发布、不启用部署。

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

## 状态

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

## 实施决定与自查

- 只复用 Spring 原生 datasource 绑定；BlogProperties 绑定并校验自定义配置，不引入新依赖。
- 显式配置缺失即失败；本地启动不再顺手建库，首次准备库/权限写入文档。个人导入是明确选择的一次性操作，正常运行无需个人配置路径。
- production 密码文件源目录 root-only，应用文件 root:10001 0440，root 文件 root:root 0400；不用 Compose 的 uid/gid/mode 声明冒充源文件权限保证。
- `release_env.py` 保留原函数入参兼容脚本调用，但输出只有两份 digest；旧 `.env` 的快照/启动路径仍保留，供已运行旧 release 接续。
- 新共享文档 `ENVIRONMENTS.md` 为当前操作入口；README 已同步替换旧的密码 env/全栈 pull 命令，历史验证文档明确不证明本轮版本。
- 指定独立 reviewer：`bb37284d-10b8-49ce-956c-382158204269`。开发完成后通过 Orca 原消息回复发送完整范围、最终 SHA 和证据；不把 CI 通过当用户批准。
