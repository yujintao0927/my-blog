# 正式前端开发文档

当前阶段：**文档草案 v0.1，等待用户审阅；没有开始产品实现。**

请从 [开发方案与审阅事项](development-plan.md) 阅读。先看第 1 节范围、第 3 节页面、第 4 节技术取舍和第 11 节需要决定的事项；详细流程、接口依赖和验收在其余章节。

- [本目录接续规则](AGENTS.md)：明确确认具体文档版本和实施范围前，不初始化工程、不加依赖、不写产品代码或 mock、不部署。
- [已确认首版需求](../backend/README.md)：全部 16 章的业务依据。
- [已批准首页交接](../ui/FRONTEND-HANDOFF.md)、[设计规格](../ui/design-spec.md)、[实际差距](../ui/frontend-integration.md)。
- [现有交互原型](../ui/desktop-prototype/README.md)及[历史验证](../ui/desktop-prototype/design-qa.md)：视觉与浏览交互基础，尚非正式首版。
- [API PR #3 固定版本](https://github.com/yujintao0927/my-blog/blob/84d5dd0832cda5ccadababa0ef0dc895e3d9962a/backend/api/README.md)：未合并、未定稿的契约参考，尤其第 10 节。

仓库根目录当前就是 Orca 的 `frontend` 工作树；本目录是其下的 `frontend/` 文档目录，不是另一个仓库。正式工程位置仍为提案，尚未创建。

文档基线为 `30aa23ae897e3b6f42a8f90c13741d8dfd9d04b6`。审阅时以文档 PR 的具体提交 SHA 为版本依据；合并文档、首页已批准、协调者通过审查或未回复均不等于允许实施。确认后也只进入用户明确授权的范围。
