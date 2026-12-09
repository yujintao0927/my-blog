# 博客管理员工作台

本目录是独立的后台网页，功能范围以 [后端需求](../../backend/README.md) 和 [API 契约](../../backend/api/README.md) 为准。

## 打开网页

在本目录运行：

```powershell
npm ci
npm run dev
```

打开 [http://127.0.0.1:4178/](http://127.0.0.1:4178/) 查看演示。示例内容及编辑操作保存在当前浏览器。演示中的定时计划只展示和保存配置，真实发布由后端执行。演示恢复只还原本机示例库。

## 连接本地后端

配置已隔离的后端，使它允许浏览器源 `http://127.0.0.1:4178`。例如，现有本地启动脚本支持传入 `-PublicOrigin http://127.0.0.1:4178`。在启动 Vite 前设置 `ADMIN_API_ORIGIN` 为本地 API 源，例如 `http://127.0.0.1:18080`。然后访问 [真实登录入口](http://127.0.0.1:4178/?mode=live)。请求走同源 `/api/v1`，Vite 只代理该前缀，Cookie 由后端管理。

`npm run build` 生成 `dist/`。构建后的默认入口走真实登录，静态站点需要提供同源 `/api/v1`。可添加 `?mode=demo` 打开演示入口。

macOS 使用系统 SF Pro 和苹方，其他系统使用本机字体回退。项目不打包 Apple 字体文件。

## 验证

```powershell
npm test
npm run test:browser
npm run build
```

浏览器测试使用本机 Microsoft Edge，并在独立浏览器上下文验证。演示测试覆盖主要交互，还需使用真实后端核对鉴权与写入行为。
