# 五项反馈回归核对

## content-length 风险更正（用户端到端复测）

用户后续在真实 Next dev 13100 + gzip 上游复测：压缩50B、解压2058B，Next 输出 chunked、无 content-length、正文完整；HEAD 也无 content-length。故此前“当前运行时必然截断”的推断撤回，定为建议清理/防御性修正，不作为阻断。用户同次复测无Origin/恶意Origin POST403、路径穿越400/404；这些为用户提供的证据，不冒领为本会话运行结果。

当前代码保留移除过期长度头及真实压缩上游测试。另新增 `tests/proxy-runtime.mjs`，实际启动 Next production runtime 与临时 HTTP 压缩上游，实测 gzip/Brotli GET完整6020B、HEAD空正文且无content-length、缺少/恶意Origin POST403，exit0。首次脚本错误地禁止Next合法重新压缩而失败，已纠正测试前提，不改产品代理；最终检查实际解码正文完整与长度头，而非禁止Next自行设置content-encoding。

```text
PASS real Next gzip: GET 6020 decoded bytes, no stale content-length; HEAD empty without content-length
PASS real Next br: GET 6020 decoded bytes, no stale content-length; HEAD empty without content-length
PASS real Next missing/evil Origin POST: 403
```

以下保留此前反馈核对记录；后续块级前缀和最终全量证据见 integration-review.md 与最终审查消息。

日期：2026-12-08。工作区：`D:/orca/workspaces/my-blog/frontend`，运行目录：`frontend/app`。核对基线 `1aafdd9`；本记录所在提交仅补测试及记录，不修改产品行为。以下结果不构成 reviewer 最终验收，也不证明真实后端安全性。

1. 图片弹窗：当前 `components/markdown.tsx` 已使用 `createPortal(..., document.body)`，dialog 有可访问名称。补强 SSR/hydrate 测试：打开后的 dialog 父节点为 body、不是 p 后代；关闭后 dialog 消失、焦点回触发按钮，完整打开/关闭过程没有 hydration/非法嵌套 console error。
2. 标题：当前不使用 `String(children)`，解析树插件 `lib/markdown-headings.ts` 从格式化内容提取文本并消歧。测试精确输入 `## 标题 **加粗** 和代码片段`（代码片段使用反引号）两次，断言 `标题-加粗-和-代码` 与 `标题-加粗-和-代码-1`。额外 StrictMode SSR/hydration 回归验证渲染重复调用仍稳定。
3. 压缩代理：当前响应头白名单不转发 content-length/content-encoding。已有回归启动临时 HTTP 上游并真实 gzip/Brotli 压缩；遍历 JSON、媒体文件、RSS、sitemap，断言代理不带压缩长度和编码，解码后的全文与原文完全相等。另覆盖 HEAD/204/304/Range、流式上传。
4. 401 恢复：SaveController 每次输入同步持久化白名单字段，早于三秒保存请求。新增集成测试使用实际共享 api、AdminShell、ContentEditor：输入最新文字，立即断言暂存；保存请求返回 401 后实际触发过期事件并卸载编辑器；暂存保留；新的成功会话校验后实际显示恢复提示，点击恢复返回最新文字。没有前端假登录或恢复时自动覆盖服务端。主动退出仍依需求清理暂存，和会话过期保留分开验证。存储禁用/额度不足时只能提示复制，不能承诺恢复。
5. 高亮：根布局导入 globals.css，含 hljs 关键词/字符串/数字/注释配色。实际 Markdown 测试确认 token 类生成；本地浏览器测试文章中 getComputedStyle 实测 const 为 rgb(115,77,131)、字符串为 rgb(51,108,76)，正文默认 rgb(41,50,56)。属于隔离测试数据下的浏览器证据，不冒充全站视觉验收。

## 实际运行结果

命令（exit 0）：

```text
npm test -- src/components/markdown.test.tsx src/lib/proxy.test.ts src/integration/strict-hydration.test.tsx src/integration/session-recovery.test.tsx src/features/editor/save-controller.test.ts --reporter=verbose
```

原始汇总输出（逐项 verbose 输出已在本次执行工具记录中完整返回）：

```text
 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend/frontend/app

 Test Files  5 passed (5)
      Tests  34 passed (34)
   Start at  00:25:27
   Duration  3.38s (environment 56%, import 34%, tests 7%, transform 3%)
```

`npm run typecheck`（exit 0）：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

本轮未重复生产构建：Home 重排还在集成中，最终统一 SHA 将运行全量 test/typecheck/build 并提供完整原始输出。当前新增跨模块测试已复现旧首页两项失败，不能将这 34 项通过写成整站全部通过。真实 API、真实重新登录会话 Cookie、安全/限流/服务端幂等和全视口/读屏仍未验证；任何实现 PR 都等待指定 frontend reviewer 明确放行。
