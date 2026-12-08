# 后端本地验收材料

此文件保留 `861f5d4` 原轮次证据。后续独立审查未通过，B1–B5修复及新一轮结果见 review-followup.md 和 2026-12-08-review-fixes 系列材料；下文原session/终端已退出，现由ctx_5b2c7d24c7a5受跟踪ZCode任务复核。历史测试通过不能替代新SHA的验收。

## 基线与修改范围

工作区 develop，分支 yujintao0927/develop；业务需求/API 基线7477de34150435339804fdffdd141d9970ea7489，实现任务共享起点a0a7f120a56f5321431498344eb4dd5743456676。本材料与待审代码同提交保存，最终SHA由协调者投递时注明；源码逐文件SHA-256见同目录source-sha256.tsv，可核对本轮实际验证源。

范围：backend/server 的Java应用、MySQL迁移、测试和文档；backend/scripts 本地验证/启动；配套backend审计与实施记录、根忽略策略。没有frontend/ui代码修改、服务器部署、生产数据操作或PR合并。

所有代码来自develop及其子工作区，独立ZCode reviewer为session872b1e6d-85b5-49c6-84fe-e2956e2c34bc / term_08fa8b46-5048-4e75-bf9f-b548fc76720d；当前提交材料不等于其验收通过。只有其明确通过后才提后端PR交用户审批。

## 运行命令与原始结果

环境：Windows PowerShell、JDK22编译Java21字节码、Maven3.9.11、Spring Boot3.5.16、已有Docker mysql-dev。数据库密码从个人受控配置进子进程环境，不写命令或日志。验证脚本创建专属my_blog_test_acceptance_随机库，并为本次runtime/backups留下ownership.json和库内token，结束只清本次创建对象。

实际命令（仓库根目录）：

```powershell
./backend/scripts/local-mysql.ps1 `
  -MavenPath C:/Users/28795/.m2/wrapper/dists/apache-maven-3.9.11-bin/6mqf5t809d9geo83kj4ttckcbc/apache-maven-3.9.11/bin/mvn.cmd `
  -MavenArguments 'clean','verify'
```

退出码0。未经文本改动的捕获原始输出压缩保存为 `2026-12-08-local-verify.raw.log.gz`；可直接阅读的 `2026-12-08-local-verify.log` 只规范UTF-8和行尾空白，未改测试内容或结果。原始Maven的空白INFO行触发git差异空白检查，故保留原件并单独规范展示副本，未绕过该检查。末尾包括：

```text
[INFO] Tests run: 18, Failures: 0, Errors: 0, Skipped: 0
Acceptance request coverage: 77/77; details: target/acceptance-coverage.tsv
[INFO] Tests run: 110, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  04:16 min
```

110项failsafe中按JUnit XML拆分：103项集成 + 7项CrossDomainAcceptanceIT。测试不是全用真实HTTP：core/content/operations纯逻辑18项为单元，媒体SQL服务28项归MediaOrganizationIT，其他IT分别覆盖实际MySQL、行锁、文件、后台任务、随机端口HTTP或子JVM；七场景验收全部真实CookieManager/HttpClient登录、CSRF、数据库、文件，无鉴权替身。不要把所有IT都说成浏览器测试。

XML聚合校验原始结果：

```text
XML verified: unit=18; integration=103; acceptance=7; failures=0; errors=0; skipped=0
Observed API paths=77; paths with 2xx=76; schedule/retry refusal-only
Owned database cleanup verified
```

本次库my_blog_test_acceptance_0a2992a0af394395bbc1217c386e3bc7已清理，ownership记录状态cleaned。验证没有触碰my_blog_dev已有记录。本地持久服务使用独立jar副本在8080运行，Origin3173；真实烟测site/contents200、匿名admin401、登录200及CSRF退出204，开发管理员由init拒绝覆盖式初始化，凭据仅在忽略且当前用户ACL的本地文件中。

## 契约和验收证据

- 同目录 `2026-12-08-acceptance-coverage.tsv` 为77个路径模板实际方法/响应计数，无密码、Cookie或确认令牌。77/77收到实际响应，76个收到至少一个成功状态；schedule/retry验收只请求到409拒绝，不能当作其202成功路径证明。其服务失败/重试另有ContentLifecycleIT及内容HTTP用例，详见映射。
- `backend/acceptance-mapping.md` 关联21项矩阵/8实验和实际测试文件。七个场景覆盖三类生命周期、工作稿隔离/公开输出canary、真实并发和幂等、真实图像上传与A/B/共享媒体所有变体HEAD/Range、组织资料/简历、真实ZIP及隔离恢复。
- 恢复验收实际改变文件字节、内容密码和当前管理员密码，再证明文件/正文/原内容密码恢复，当前管理员新密码保留，旧会话/解锁/If-Match不复活。恢复前备份失败零覆盖、令牌到点过期、归档损坏/路径穿越、7天/4周轮换、HTTP切换闸门和崩溃状态重建有独立测试。
- core测试包括两连接CAS/行锁/屏障、事务失败不变、同键并发201/202及响应头、改密/到期/限流、实际双JVM重启和初始化/重置CLI。原始局部红绿日志由各模块文档定位到受控临时目录，最终整合输出以本材料为准。

## 已修问题与未覆盖项

首次整合46项测试阶段检查和75项IT中RSS1失败：媒体服务的局部published夹具缺日期并遗留到RSS，后加测试清理，保持RSS断言，定向28媒体+18内容绿。媒体DB测试改名*IT并移至failsafe，全部用例仍跑；去掉缺环境自动skip，只有专门后台任务测试开启调度并在类后关闭上下文，避免测试时钟互相污染。轮换retentionClass曾1断言失败，修为与实际daily/weekly保留一致后3项策略测试绿。PowerShell原生stderr包装曾将JVM警告当终止错误，现仍打印原输出且以native退出码判定失败，未忽略失败码。

§10选择及A–M接缝见implementation-decisions.md：除用户明确的Java/MySQL、本地范围和恢复密码/账号策略外，其他参数是沿API建议的工程规则，不冒充用户逐项批准。未覆盖浏览器SameSite/HTTPS/代理缓存视觉交互、服务器部署、每个磁盘/网络故障点真实进程kill。恢复的崩溃测试为确定性状态重建；遇提交结果不明或补偿失败保留journal并停服务，不能声称无条件自动回滚。媒体PDF仅签名检查、GIF派生首帧等限制见media-organization-delivery.md。

当前没有实现PR验收通过或合并结论。任何review发现仍须修复并执行相应回归；只修改文字报告不重新运行无关测试，生产或测试源变更后按影响范围重验并更新清单。
