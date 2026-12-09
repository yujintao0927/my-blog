# 正式前端开发文档

当前阶段：**用户已明确授权前端实现，正在开发与独立审查；验收通过前不创建实现 PR。** 见 [实施记录](implementation-status.md)及[工程运行说明](app/README.md)。下述 v0.1 方案保留为设计依据，不表示所有 API 第10节业务细则已单独确认。

请从 [开发方案与审阅事项](development-plan.md) 阅读。先看第 1 节范围、第 3 节页面、第 4 节技术取舍和第 11 节需要决定的事项；详细流程、接口依赖和验收在其余章节。

- [本目录接续规则](AGENTS.md)：明确确认具体文档版本和实施范围前，不初始化工程、不加依赖、不写产品代码或 mock、不部署。
- [已确认首版需求](../backend/README.md)：全部 16 章的业务依据。
- [旧版首页交接](https://github.com/yujintao0927/my-blog/blob/fe20bb302e5441ae94ea0276b8a9b9ad771e9fb4/ui/FRONTEND-HANDOFF.md)、[设计规格](https://github.com/yujintao0927/my-blog/blob/fe20bb302e5441ae94ea0276b8a9b9ad771e9fb4/ui/design-spec.md)、[实际差距](https://github.com/yujintao0927/my-blog/blob/fe20bb302e5441ae94ea0276b8a9b9ad771e9fb4/ui/frontend-integration.md)。
- [旧版交互原型](https://github.com/yujintao0927/my-blog/blob/fe20bb302e5441ae94ea0276b8a9b9ad771e9fb4/ui/desktop-prototype/README.md)及[历史验证](https://github.com/yujintao0927/my-blog/blob/fe20bb302e5441ae94ea0276b8a9b9ad771e9fb4/ui/desktop-prototype/design-qa.md)：原 Next.js 前端的设计参考。现行 UI 项目见 [陶釉旧街](../ui/README.md)。
- [API 当前文档](../backend/api/README.md)：PR #3 已随主线 `7477de3` 合并，仍为契约草案，尤其关注第 10 节；原固定版本为 `84d5dd0`。

仓库根目录当前就是 Orca 的 `frontend` 工作树；本目录是其下的 `frontend/` 文档目录，不是另一个仓库。正式工程位置仍为提案，尚未创建。

文档原基线为 `30aa23ae897e3b6f42a8f90c13741d8dfd9d04b6`；用户后续直接授权已记录在本目录规则及实施记录中。实现完成后由指定 reviewer 明确验收通过，才能创建实现 PR；文档合并本身从未构成开发或发布授权。
