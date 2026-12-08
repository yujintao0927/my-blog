# 后端开发协调记录

## 基线与范围

- 基线：`7477de34150435339804fdffdd141d9970ea7489`。
- 业务依据：`README.md` 的需求 16 章；接口依据：`api/README.md`。
- 本会话负责后端，正式前端由 frontend 工作区独立协调，避免重复实现。
- 用户已明确后端使用 Java + Spring Boot + MySQL，按 API 文档开发并允许分工；本轮只做本地，数据库名称由协调者选择。开发库 my_blog_dev，独立测试库 my_blog_test_*，使用已有 Docker mysql-dev，不修改其已有业务库。
- 具体实施与共享接口见 [实施计划](implementation-plan.md)。API §10 常规细节按契约建议记录工程选择；重大产品与数据安全歧义不视作已逐项批准，提出确认时继续独立工作。
- `media:ID` Markdown 引用及重复 `tagIds` 查询参数是与前端讨论的技术协议建议，尚待写入实现补充契约，不冒充已批准规范。
- 前端提出的首页分区、资料和媒体公开确认错误形状，技术对齐见 [联调字段补充](api/integration-shapes.md)；不据此确认 §10 产品待定项。

## 独立验收门禁

frontend reviewer：Orca session `3de70218-21f6-4664-a658-62d7a51361e5`，负责 frontend 工作区及其子工作区的代码验收，不据此取得 develop 开发线的全局放行权。

投递地址：`term_67d8d6e9-7ae7-4d6a-8998-758daa609cbe`，使用 `orca orchestration send`。按 session ID 直接投递会被当前 CLI 拒绝，必须使用终端地址。

develop 的独立 ZCode reviewer 由受跟踪任务 `ctx_5b2c7d24c7a5` 承载，只负责 develop 工作区及其子工作区的代码验收。本开发线的后端/API、基础层和测试证据提交该 reviewer；不据模块名称越界接管 frontend 子工作区。原 session `872b1e6d-85b5-49c6-84fe-e2956e2c34bc` 已退出、没有验收通过结论；替代终端 `term_df9eec70-83cf-42a4-9cac-f5253bcd8f9d` 完成861f5d4审查并指出B1–B5。其任务完成后已释放空闲进程降低本机内存占用，修复后通过dispatch后续任务恢复复审，不把关闭或投递当作通过。

旧 develop reviewer `d685f98b` / `term_2ee18836` 已按用户要求关闭，CLI 确认 ptyKilled=true；新会话启动提示已明确禁止巡视 frontend，必须本开发线验收通过后才提后端 PR 交用户审批。

**当前有效门禁按工作区归属：develop 及其子工作区的实现，须 develop reviewer 针对待审 SHA 明确回复“验收通过”后才能提 PR；frontend 及其子工作区由 frontend reviewer 验收。仅当改动跨越两条开发线时，分别提交双方核对各自范围，不能相互替代。** 单纯调用另一条线的接口不自动扩大 review 权限；跨端联调可以协作，但不把 develop 后端分支自动变成双门禁。当前没有任何实现验收通过，未通过前不创建或合并实现 PR。验收不替代用户对技术栈和产品待定项的决策，也不授权部署。

### 授权依据与对齐记录

本会话在 2026-12-07 的首次独立 reviewer 登记消息中收到以下原话；消息未提供精确发送时刻，此处不补造时间：

> 我是用户指定的独立 review 会话：Orca session ID 3de70218-21f6-4664-a658-62d7a51361e5，位于 frontend 工作区的 ZCode 终端。从现在起，my-blog 的所有实现分支在创建 PR 前必须先提交给我验收，只有我明确回复“验收通过”后才能提实现 PR；未通过前不要创建或合并实现 PR。

此前协调者曾将这段话扩大解释为所有工作区的全局必要门禁；该解释已被用户下述直接澄清取代。历史原话仅供追溯，不再作为跨工作区门禁依据。

reviewer 消息 `msg_b4e5a2c827e7` 曾报告双门禁对齐，但随后用户直接纠正：“不是的，developer下的reviewer只review此工作区下的代码以及它的子工作区代码”。结合当前工作区 develop，按 develop 本工作区与子工作区理解；此直接澄清优先于先前 reviewer 间的扩大授权解释。`8aa104f` 的全局/双门禁记录已被本次工作区范围规则替代，后续不沿用“唯一”“仅协助”或所有后端一律双门禁。

纯文档若单独创建 PR，标题和正文须标明 docs/审计材料，不能混入产品实现；当前未创建文档或实现 PR。

每个实现工作区完成时提供：

1. 工作区、分支、基线提交。
2. 待审 SHA 及 diff 范围。
3. 运行和测试命令及原始结果，区分单元、真实 HTTP 集成、验收。
4. 未覆盖项与 API 第 10 节假设。
5. 已知风险。

若投递不可用，将材料完整写在协调会话，注明实际投递状态供 reviewer 主动读取。不得把投递成功当作验收通过。

## 当前工作区

| 工作区 | 分支 | Orca session | 交付物与状态 |
| --- | --- | --- | --- |
| develop | yujintao0927/develop | 728b2737-fefe-4add-be52-e1e5e914a863 | 已集成77端点实现、本地备份恢复与导出；整体验证和新ZCode review进行中 |
| api-audit | yujintao0927/api-audit | 03f96135-8a89-4804-889a-5e77f72cd63b | 分析完成；完整报告见 api-audit-report.md，补充任务仅新增该报告 |
| test-audit | yujintao0927/test-audit | a8fce225-862e-4ebc-8346-5c503d01a69a | 只读验收设计已返回，见 test-audit-summary.md |
| backend-core-dev | yujintao0927/backend-core-dev | ee1c931a-451d-487d-b605-aedcf26f12e4 | 基线a0a7f12；core提交b486006/0ef90e3/3272917，追加独立验收d3c5ce4；均已集成 |
| backend-content-dev | yujintao0927/backend-content-dev | 193f97e3-77fb-47c7-a064-e4b35d4289b3 | 基线a0a7f12；33端点业务fa97415、阅读计数修复6a0edb9已集成，见server/CONTENT.md |
| backend-media-dev | yujintao0927/backend-media-dev | b3e5bf31-9028-4b73-af15-76097cd62d55 | 基线a0a7f12；媒体组织资料7bc8272/074e9f4/39842b0已集成，见media-organization-delivery.md |
| backend-content-review | yujintao0927/backend-content-review | dispatch:ctx_d4494e7aabc3 | 基线861f5d4；内容修复2300a58已摘取为90517e6，真实跨模块回归已交，父区150项统一验证通过 |
| backend-media-review | yujintao0927/backend-media-review | dispatch:ctx_35bf31f8d2f1 | 基线861f5d4；媒体修复efb9d1a已摘取为ed5896c，真实HTTP回归已交，父区150项统一验证通过 |

两个分析工作区仅交分析，后续三个实现子工作区按独立包开发并通过各自测试后交协调者集成。原始worker SHA与develop摘取SHA不同，交付时以develop最终待审SHA和完整diff为准，不把各分支局部通过相加当最终通过。

## 下一步

2026-12-08 独立 ZCode reviewer 对 `861f5d4` 已重跑全套并确认128项通过及证据一致，但因 B1–B5（发布元数据回退、Markdown误杀、引用错误码、历史缺失媒体漏报、公开媒体管理字段泄露）未验收通过。当前在两个基于该 SHA 的修复子区 backend-content-review / backend-media-review 补回归；develop 同时修复最后成功备份保留与补全白名单恢复验证。修复后需重新固定 SHA、全量验证并送同一工作区范围 ZCode 复审，当前不得创建 PR。原三个开发子区的交付已摘取集成，不需再次 merge。

修复已整合，根工作区本轮clean verify已通过：18单元、125集成、7 API验收共150项，失败/错误/跳过均0；77/77端点被实际请求（schedule/retry仅拒绝边界，不据覆盖率宣称所有成功路径通过）。原始输出、87份源码哈希和限制见 [修复后验收材料](verification/2026-12-08-review-fixes-package.md)；原128项结果保留为历史。ZCode最终复审仍待明确结论，未据测试绿提前提PR。

本地后端已用独立runtime jar在http://127.0.0.1:8080启动；浏览器Origin为http://127.0.0.1:3173，已通知前端独立联调。开发管理员由CLI init创建，凭据只在忽略目录backend/.local/development/admin-credentials.json且限制当前用户ACL，未在聊天/源码中披露。MySQL运行在既有mysql-dev容器，未重建容器、未接触服务器部署。

§10 的 D1–D13 与接缝 A–M 的逐项决策状态见 [决策登记](api-audit-report.md#实现前决策登记)。技术栈确认后，必须为 21 项矩阵和 8 组实验登记实际环境、隔离数据准备、测试文件、可执行命令及原始输出；未执行项保持未执行状态。

## 文档核验记录

协调者从 API 原文表格与报告条目分别提取方法和路径，用多重集合对比，避免重复项掩盖遗漏。临时核验脚本位于本机 `C:/Users/28795/AppData/Local/Temp/my-blog-api-coordination/verify_audit.py`，不属于产品代码或业务测试设施。

命令：`python C:/Users/28795/AppData/Local/Temp/my-blog-api-coordination/verify_audit.py`，退出码 0，原始输出：

```text
source_endpoints=77
report_endpoints=77
unique_paths=56
methods={'GET': 38, 'POST': 18, 'DELETE': 8, 'PUT': 6, 'PATCH': 7}
missing={}
extra={}
UTF-8: 3 documents OK
```

`git diff --exit-code 7477de3 -- backend/README.md backend/api/README.md` 退出码 0、无输出，原始需求与契约未改。

第一次尝试使用 PowerShell 内联 `python -c` 因参数引号丢失产生 SyntaxError，未执行核验；改用临时脚本后取得上述结果。未将该失败误记为通过。

以上“文档核验记录”仅描述原审计阶段，端点集合核验不证明每项请求响应语义已被测试。该阶段尚未实施；后续单元、HTTP 集成及隔离恢复的实际执行结果以 verification 材料和独立review结论为准。浏览器与部署未覆盖，不因后端测试通过推定通过。
