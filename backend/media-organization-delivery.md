# 媒体、组织与资料实现记录

本轮只在本地实现 `media`、`organization`、`profile` 三个包；不修改 frontend/ui、不推送、不创建 PR、不合并或部署。公共基础由 core 工作线提供，内容实际投影/凭证校验委托 `core.ContentReader`。本记录不代表用户逐项批准 API §10 产品建议。

## 实现边界

- 媒体 6 个端点：管理列表/上传/详情/说明更新/删除，以及 GET/HEAD 受控 file。Range、original/display/thumbnail 共用存在性与权限校验。公开响应不包含路径、引用原因、revision。
- 组织 16 个管理端点：分类和标签各 4 个、curation 2 个、series 6 个。另提供公开 categories/tags、series 列表/详情；archives 由 content 拥有。
- 资料/站点/简历 7 个端点：公开与管理 profile/site、两个 PATCH、简历 GET/HEAD 下载。profile 按整体 visibility 和逐项 visible 双重过滤；首页只返回已发布 PublicCard。
- `MediaVisibilityService` 唯一计算当前公开原因和实际线上引用授权。roles 为 content_cover/content_body/series_cover/profile_avatar/site_icon/site_share/resume；仅内容原因含真实 contentId。内容仅扫描 liveVersion 的 coverMediaId、bodyMarkdown、project；不因标题/摘要字符串、草稿、workingCopy 或历史授权。
- `MediaService` 实现 core.ContentMediaPolicy。validateReferences/preflightContent/preflight 不写持久化数据；recordPublicExposure 必须参与调用者现有事务，且校验实际当前公开原因与 ready 状态，失败回滚。
- 文件目录为 `BLOG_DATA_DIR/uploads/{m_ID}/{original|display|thumbnail}`。variants 元数据仅包含 name/mime/size/url/width?/height?，无物理路径。完整文件先写同磁盘 `.upload-staging`，再 ATOMIC_MOVE 入 uploads。处理失败保留 failed/lastError；删除保留 tombstone 与历史引用，清理失败保留 delete_failed/lastError。

## API §10 的本轮工程选择

- 新上传默认 private，资料字段 visibility、经历整体开关和简历下载默认关闭；专题默认隐藏。公开使用媒体须带本次真实原因及 confirmPublicMediaIds；已稳定生效的相同公开原因不反复要求确认，密码内容复用当前公开文件仍要求确认。everPublic 永久保留传播事实，移除当前公开原因后不再授权新请求。
- PNG/JPEG/GIF 通过 ImageIO 实际解码和尺寸校验；WebP 仅同时存在读写支持时出现在策略中。PDF 验证文件头签名，以 attachment 方式提供，未加入完整 PDF 解析/消毒依赖。禁止 SVG、脚本和视频。图片最多 10 MiB，PDF 最多 20 MiB；最多 4000 万像素，display/thumbnail 最大边长 1920/320，不放大，保留原图。GIF 派生图为首帧，策略明确说明。
- 文件响应统一 private, no-store、nosniff；单区间 Range，非法/多区间返回 416。文件不存在或已不可用为 404，存在但未授权为 403；公共投影需要内容 reader 而 provider 缺失时返回 503，不伪造卡片或解锁。
- 当前内容、资料、站点、专题引用须先移除，不能确认强删；仅历史引用可用匹配 mediaId 的二次确认删除，历史记录保留并能报告缺文件。
- 分类/标签只公开已发布版本使用项，后台计数涵盖工作稿与线上。名称去首尾空白、大小写不敏感去重；默认 slug 使用生成的稳定 ID，显式 slug 仅小写字母数字与连字符。
- categories/tags/series 集合各有独立 collection 文档；资源写入校验资源 revision，同事务锁集合并推进集合版。curation 是唯一精选排序来源。featured 首页分区的 contentIds 必须为空，公开 items 从 curation.featuredIds 生成；其他分区使用契约中的 id/enabled/contentIds。
- 导航使用 label/url；允许 HTTP(S) 或安全本站绝对路径。社交链接仅 HTTP(S)，拒绝脚本协议、控制字符、反斜线及带 userinfo 的 URL。经历日期允许真实有效的 YYYY-MM 或 YYYY-MM-DD，结束日期不得早于开始日期；经历类型仅 education/internship/work。
- 文件和数据库不是同一种事务资源：原子落盘和数据库提交之间的磁盘/数据库灾难性故障仍可能产生孤立文件或缺文件；不会公开未 ready 文件，读取缺文件返回明确错误。本轮不宣称跨资源两阶段提交或崩溃恢复已实现。

## 验证记录

隔离 MySQL 数据库 `my_blog_test_media_7401`，来自受控 mysql-env.ps1；所有测试文件使用独立临时根，不读写产品上传目录，不操作既有业务库或容器。

- 已观察到断言红灯并修复：公开当前引用被确认强删、密码内容复用公开文件漏确认、事务外 everPublic 写入、content-version 历史引用遗漏、null 确认 NPE、标题/摘要误判真实引用、缺 revision 返回 409。
- 已验证原图逐字节保留、1920/320 缩放、线上/工作稿隔离、resume 关闭撤权、逐项资料过滤、集合版与资源版区别、审计失败时资料及 everPublic 原子回滚。
- MySQL 服务测试对未交接的安全/审计依赖作测试隔离；这不等于真实会话/CSRF/解锁 HTTP 验收。MediaHttpIT 使用真实 TCP HTTP、会话 Cookie、CSRF、MySQL 和磁盘文件，无 MockMvc 或安全替身；其运行结果在基础交接后补记。

后续整合必须以实际 content reader 验证：公开/密码混合专题卡片、工作稿不覆盖线上首页、真实单篇解锁凭证访问媒体、改密/撤下/删除立即撤权，以及媒体发布与删除并发。分类/标签集合唯一性还要求外层幂等事务采用 READ_COMMITTED，避免 MySQL 可重复读快照在集合锁等待后漏掉新资源；此要求已交协调者核对。
