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

本工作区用独立的本地 MySQL 库，管理页面监听 `127.0.0.1:4178`，后端监听 `127.0.0.1:18178`。

从仓库根目录启动已完成构建和初始化的本地后端。

```powershell
.\backend\scripts\start-local.ps1 -Port 18178 -PublicOrigin http://127.0.0.1:4178
```

在 `ui/admin/.env.local` 设置 `ADMIN_API_ORIGIN=http://127.0.0.1:18178`，再启动 Vite。访问 [真实登录入口](http://127.0.0.1:4178/?mode=live)，使用 `backend/.local/development/admin-credentials.json` 中的本地账号。请求走同源 `/api/v1`，Vite 代理该前缀，Cookie 由后端管理。若本机另有访客前端，可在 `.env.local` 设置 `VITE_PUBLIC_SITE_URL` 以显示「访问博客」入口。

`npm run build` 生成 `dist/`。构建后的默认入口走真实登录，静态站点需要提供同源 `/api/v1`。可添加 `?mode=demo` 打开演示入口。

macOS 使用系统 SF Pro 和苹方，其他系统使用本机字体回退。项目不打包 Apple 字体文件。

个人资料的所在地可以选择省、市、区县，也可以通过「其他地区」保留原有地点或输入境外地点。头像和 PDF 简历可拖入上传区，也可选择已有文件。填写社交网址时会自动识别站点，加载站点图标失败时显示内置平台图标或通用图标。省市区数据和内置平台图标分别来自 [Vant Area Data](https://www.npmjs.com/package/@vant/area-data) 和 [Simple Icons](https://github.com/simple-icons/simple-icons)。

内容封面、专题封面、网站图标和默认分享图片均可直接上传，也可复用已有图片。各后台入口在上传前核对媒体原文件字节，相同文件沿用已有媒体记录和说明。首页精选按混合内容顺序管理，列表置顶按内容类型管理，两处分别保存。操作记录可从下拉列表选择具体操作类型。

## 验证

```powershell
npm test
npm run test:browser
npm run build
```

浏览器测试使用本机 Microsoft Edge。配置好上述独立联调库后，`node tests/live-smoke.mjs` 会用真实登录打开后台，创建一条短记录，验证预览、定时计划、发布、历史和删除，然后移除该记录。
