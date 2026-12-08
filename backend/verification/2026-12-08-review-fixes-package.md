# 独立审查修复后验收材料

## 工作区、基线与待审范围

工作区 `develop`，分支 `yujintao0927/develop`；需求/API基线 `7477de34150435339804fdffdd141d9970ea7489`，实施起点 `a0a7f12`，本轮反馈基线 `861f5d420cd6fa6a60919da2d5d247d70c66e6d0`。最终待审SHA由本材料同提交保存后随投递明确提供；整个PR范围为需求基线至最终SHA，本轮增量范围为861f5d4至最终SHA。

已集成：媒体修复原始efb9d1a→develop ed5896c，内容修复原始2300a58→develop 90517e6，最后成功备份保留与白名单恢复验证60e8c9f。父区将白名单测试期望改为独立列明12个kind，避免与生产常量共同遗漏。代码只涉及backend及配套记录，没有frontend/ui代码、服务器部署或生产数据操作。

审查结论仍待独立ZCode reviewer针对新SHA明确确认。之前128项通过并没有得到验收通过；本轮150项通过也不自行替代审查门禁。不得据本材料创建或合并PR。

## 命令、环境与原始结果

Windows PowerShell，JDK22编译Java21字节码，Maven3.9.11、Spring Boot3.5.16，已有Docker mysql-dev。脚本从受控本地配置读取凭据，仅传子进程环境，不将秘密写命令或输出。为避免本机内存不足，本轮仅设置临时进程参数：

```powershell
$env:JAVA_HOME = 'C:/Users/28795/.jdks/openjdk-22.0.1'
$env:JAVA_TOOL_OPTIONS = '-Xms32m -Xmx192m -XX:ReservedCodeCacheSize=48m -XX:+UseSerialGC'
$env:MAVEN_OPTS = '-Xms32m -Xmx192m -XX:+UseSerialGC'
./backend/scripts/local-mysql.ps1 `
  -MavenPath C:/Users/28795/.m2/wrapper/dists/apache-maven-3.9.11-bin/6mqf5t809d9geo83kj4ttckcbc/apache-maven-3.9.11/bin/mvn.cmd `
  -MavenArguments 'clean','verify'
```

2026-12-08 11:19:09+08:00完成，退出0，耗时04:39。原始结果：

```text
[INFO] Tests run: 18, Failures: 0, Errors: 0, Skipped: 0
Acceptance request coverage: 77/77; details: target/acceptance-coverage.tsv
[INFO] Tests run: 132, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

以JUnit XML分层核验：**18单元 +125集成 +7跨模块API验收 =150项，0失败/0错误/0跳过**。集成含真实MySQL服务层、随机端口HTTP、文件、任务、双连接并发和子JVM，不把所有IT称为HTTP或浏览器测试。七个CrossDomainAcceptanceIT场景全部使用真实CookieManager/HttpClient登录、CSRF、数据库和文件。77方法路径实际请求，76有2xx；七场景中schedule/retry只覆盖409拒绝，202在ContentHttpIT等较低层另有验证，不能据77/77宣称所有验收成功路径覆盖。

独立新库 `my_blog_test_acceptance_2c6e8af44f4744fb842b502ce6040114` 已清理，拥有记录state=cleaned。未对my_blog_dev运行验收或破坏性测试。

同目录证据：`2026-12-08-review-fixes.raw.log.gz`保留原始捕获字节；`.log`为仅规范UTF-8与行尾空白的可读副本；`-coverage.tsv`为本轮生成的77行请求记录；`-source-sha256.tsv`固定87份源码/脚本/pom实际字节；`-summary.json`为XML聚合和拥有记录验证结果。未覆盖记录见review-followup.md及acceptance-mapping.md。

## 修复与回归

| 审查项 | 行为与实际回归 |
| --- | --- |
| B1 | 发布元数据同步working/live；ContentReviewIT对article/note真实重复发布、回收恢复后发布和ZIP导出逐项核对 |
| B2 | 不再整JSON正则拒绝普通文本，按Markdown字段识别代码区；真实保存/预览/发布与JSON/RSS/稳定页转义、危险链接零写分别验证 |
| B3 | 输入引用缺失/非法422，实际寻址资源缺失仍404；MediaReviewHttpIT覆盖内容PATCH/publish、专题、资料、站点及revision/文件/审计零变化 |
| B4 | 历史提示涵盖absent、tombstone、processing和物理文件缺失；真实强删、历史GET/restore、缺图publish拒绝且不改live/revision/历史/审计 |
| B5 | 全部公开Media JSON统一{id,url,mime}；公开/锁定卡片、解锁正文、专题、头像、站点扫管理name/description canary；管理GET保留原字段 |
| N1/N2/N11/N14 | 撤下schedule:null、两个发布版本ID有意同值、安全accessMode审计、未来发布日期拒绝，见ContentReviewIT |
| N3/N4 | 缺file及畸形multipart安全400真实HTTP回归；轮询计数引用各次TSV，不混用历史次数 |
| N5/N6 | 12个独立列明业务kind归档/改变/恢复payload逐项一致及排除凭据；超窗口和近期失败仍保留最后成功归档，可真实读取 |

子线和父区行为红绿原始日志在受控临时协作目录及backend/.local/evidence；编译错误或native内存失败均明确标为环境/准备失败，没有当作行为红灯。内容集成12个真实断言先红后绿，媒体缺引用/投影/multipart回归先红后绿；父区保留最后成功备份回归在旧实现断言失败、修复后通过，最终全量保持全部旧检查。

## §10假设、未覆盖与风险

已确认的Java/MySQL、本地范围及恢复密码/管理员/凭证策略不变；其余工程选择见implementation-decisions.md，不将本轮修复说成用户逐项批准产品细节。公开Media白名单见api/integration-shapes.md。

本轮没有浏览器HTTPS/SameSite、前端安全渲染、代理/CDN缓存或服务器部署验收。MarkdownSafety是有界输入校验，不是完整CommonMark解析器或HTML sanitizer，前端必须禁止raw HTML并校验解析后协议/嵌入。B4额外路径安全、大小不符、变体声明故障分支未各增专项注入用例。

恢复支持真实隔离往返、前置备份失败零覆盖、确定性崩溃状态重建；没有每个失败点实际kill证据。提交结果不明或补偿失败仍保留journal并停止混合状态服务，不声称无条件自动回滚。PDF仅签名检查、GIF派生首帧、上传落位后数据库回滚的孤立文件、再认证限流/过期文档有界清理、HTTPS Cookie配置一致性、少量并发读取404等未在本轮扩展，详细N7–N16状态见review-followup.md。它们不因测试全绿而消失。
