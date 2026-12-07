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

develop 新 ZCode reviewer：Orca session `872b1e6d-85b5-49c6-84fe-e2956e2c34bc`，投递地址 `term_08fa8b46-5048-4e75-bf9f-b548fc76720d`，只负责 develop 工作区及其子工作区的代码验收。本开发线的后端/API、基础层和测试证据提交该 reviewer；不据模块名称越界接管 frontend 子工作区。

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
| develop | yujintao0927/develop | 728b2737-fefe-4add-be52-e1e5e914a863 | 后端协调、后续公共基础和集成；尚无产品实现 |
| api-audit | yujintao0927/api-audit | 03f96135-8a89-4804-889a-5e77f72cd63b | 分析完成；完整报告见 api-audit-report.md，补充任务仅新增该报告 |
| test-audit | yujintao0927/test-audit | a8fce225-862e-4ebc-8346-5c503d01a69a | 只读验收设计已返回，见 test-audit-summary.md |
| backend-core-dev | yujintao0927/backend-core-dev | dispatch ctx_deb488349966 | Maven、MySQL 持久化、HTTP 共用协议与账号安全；基线 a0a7f12，开发中 |
| backend-content-dev | yujintao0927/backend-content-dev | dispatch ctx_bec224ec679b | 内容生命周期、公开投影、解锁、计划、历史回收与稳定链接；基线 a0a7f12，开发中 |
| backend-media-dev | yujintao0927/backend-media-dev | dispatch ctx_02571e5a0128 | 媒体与访问、分类标签精选专题、资料站点；基线 a0a7f12，开发中 |

两个分析工作区均以相同基线创建，不写产品代码。正式实现模块划分将在分析汇总及必要决策明确后记录。

## 下一步

技术栈与本地数据库授权已收到，三条实现工作线已启动。协调者整合公共基础与业务，补齐运维备份导出及整体验收；完成后向新 develop reviewer 提交固定 SHA 与真实测试证据。测试设计、文档检查与历史原型测试均不代表后端功能通过。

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

端点集合核验不证明每项请求响应语义已被测试。单元、HTTP 集成、浏览器验收、真实恢复均未运行；无后端运行命令、测试通过或部署结论。
