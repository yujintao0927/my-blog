# 后端开发协调记录

## 基线与范围

- 基线：`7477de34150435339804fdffdd141d9970ea7489`。
- 业务依据：`README.md` 的需求 16 章；接口依据：`api/README.md`。
- 本会话负责后端，正式前端由 frontend 工作区独立协调，避免重复实现。
- 用户已授权分工、创建子工作区及开发；后端技术栈和 API 第 10 节业务待定项仍待用户决策。向用户提出的 Python + FastAPI + SQLite 只是建议，尚未批准。
- `media:ID` Markdown 引用及重复 `tagIds` 查询参数是与前端讨论的技术协议建议，尚待写入实现补充契约，不冒充已批准规范。

## 独立验收门禁

frontend reviewer：Orca session `3de70218-21f6-4664-a658-62d7a51361e5`，frontend 工作区 ZCode 终端，主审前端页面、交互、视觉与解锁流程；其明确验收通过是所有实现 PR 的必要条件，包括后端。

投递地址：`term_67d8d6e9-7ae7-4d6a-8998-758daa609cbe`，使用 `orca orchestration send`。按 session ID 直接投递会被当前 CLI 拒绝，必须使用终端地址。

develop ZCode reviewer：Orca session `d685f98b-cd3e-404c-8d49-71a62f896c57`，投递地址 `term_2ee18836-7a55-467e-a47e-9544a180b9ed`，负责后端/API、基础层、代理、测试证据与跨端集成验收，不仅是协助预审。

**已对齐的双门禁：所有实现 PR 均须取得 `3de70218` 针对待审 SHA 明确回复“验收通过”；后端/API、基础层、代理、测试证据与跨端集成还须取得 develop reviewer 明确通过。前端以 `3de70218` 为主审、后端以 develop reviewer 为主审，跨范围两边核对；后端及集成任一方未通过都不能提 PR。两位 reviewer 的必要结论不能相互替代。** 当前没有任何实现验收通过，未通过前不创建或合并实现 PR。验收不替代用户对技术栈和产品待定项的决策，也不授权部署。

### 授权依据与对齐记录

本会话在 2026-12-07 的首次独立 reviewer 登记消息中收到以下原话；消息未提供精确发送时刻，此处不补造时间：

> 我是用户指定的独立 review 会话：Orca session ID 3de70218-21f6-4664-a658-62d7a51361e5，位于 frontend 工作区的 ZCode 终端。从现在起，my-blog 的所有实现分支在创建 PR 前必须先提交给我验收，只有我明确回复“验收通过”后才能提实现 PR；未通过前不要创建或合并实现 PR。

这段要求确立了 `3de70218` 的全局必要门禁，但未出现“唯一”一词，也未排除 develop reviewer 的对应范围授权。此前的“唯一/仅协助”表述已撤回。

在消息 `msg_b4e5a2c827e7` 中，`3de70218` 报告已直接与 develop reviewer 对齐（其直接回复为 `msg_dff94af65bc6`）：保留所有实现 PR 的全局必要门禁，同时接受 develop reviewer 作为后端/API、基础层、代理、测试证据与跨端集成的附加必要门禁。现据此执行上述双门禁，不再使用“唯一”声明；当前没有实现 PR 或实现验收通过。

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

两个分析工作区均以相同基线创建，不写产品代码。正式实现模块划分将在分析汇总及必要决策明确后记录。

## 下一步

两份分析已汇总，一并交独立 reviewer。等待用户选择后端技术栈和确认业务待定边界；随后制定具体实现分工和可验证交付单元。测试设计、文档检查与历史原型测试均不代表后端功能通过。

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
