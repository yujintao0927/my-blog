# 基础层阶段验证

运行目录：`D:/orca/workspaces/my-blog/frontend/frontend/app`。基于已提交 `76c8e05` 加本轮公共渲染／代理修复工作差异运行，下次最终审查仍须在最终待审SHA上运行全量检查。

实际命令：`npm run test`，输出：

```text
> my-blog-frontend@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/orca/workspaces/my-blog/frontend/frontend/app

 Test Files  4 passed (4)
      Tests  18 passed (18)
   Start at  23:28:35
   Duration  2.35s (environment 66%, import 24%, tests 7%, transform 2%)
```

实际命令：`npm run typecheck`，输出：

```text
> my-blog-frontend@0.1.0 typecheck
> tsc --noEmit
```

两个命令均通过。覆盖：Cookie/CSRF/版本条件、退出获取CSRF、初次401与过期区分、冲突不重写、重复标签参数、URL边界、请求切换不展示旧数据、Markdown SSR及锚点/格式化重复标题、原始HTML/危险链接移除、图片portal hydration与焦点恢复、Origin反向代理、受信IP选择、上传流、Cookie及Range、缺配置503。

gzip用真实本机临时HTTP上游和Node原生fetch验证：上游发送gzip压缩体及压缩后Content-Length，代理输出完整解压后的JSON类型/文件流/RSS/sitemap响应，不透传过期压缩长度或编码；这是协议回归，不是实际业务服务联调。

未覆盖：实际Next构建（公开根路由由另一工作区开发）、浏览器视觉/响应式、真实业务API、媒体服务端权限、真实原始IP限流与正式TLS入口。指定reviewer仍未给最终验收通过，不创建实现PR。
