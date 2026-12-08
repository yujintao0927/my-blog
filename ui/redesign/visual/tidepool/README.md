# 潮间笔记 · 全站交互设计

这份设计供站主评审个人博客首版。站名、稿件、项目、个人资料和日期均为演示数据。功能范围取自 [backend/README.md](../../../../backend/README.md)。

## 打开设计

- 完整交互稿已导入 Figma 草稿区。[在线设计稿](https://www.figma.com/design/geIQrjo1Ixd1meAAkGUN90/Tidepool)
- 在 Figma 演示模式直接打开相应起点。[桌面访客](https://www.figma.com/proto/geIQrjo1Ixd1meAAkGUN90/Tidepool?page-id=1%3A6&node-id=1-1679&starting-point-node-id=1%3A1679) · [手机访客](https://www.figma.com/proto/geIQrjo1Ixd1meAAkGUN90/Tidepool?page-id=1%3A12432&node-id=1-13735&starting-point-node-id=1%3A13735) · [站主创作](https://www.figma.com/proto/geIQrjo1Ixd1meAAkGUN90/Tidepool?page-id=1%3A6&node-id=1-2147&starting-point-node-id=1%3A2147) · [异常走查](https://www.figma.com/proto/geIQrjo1Ixd1meAAkGUN90/Tidepool?page-id=1%3A6&node-id=1-1784&starting-point-node-id=1%3A1784)
- [Tidepool.fig](Tidepool.fig) 可作为本地副本。将文件拖入 Figma 文件浏览器即可导入。
- 双击 [本地交互预览](preview.html) 即可在现代浏览器里走查。保留同目录的三张插画。右下角「演示入口」属于评审播放器。
- [查看首页首屏](cover.jpg)。宽屏采用左右对开封面，手机采用竖向封面。读者可以沿专题顺序在三类内容间切换。

## 视觉与动作

首页是一本以海岸为题的个人刊物。章鱼卷动印刷机，项目封面将贝壳变成采样装置，将海岸植物与活字放在一起。中文刊头与章节使用 Noto Serif SC Black，界面操作使用 Noto Sans SC，拉丁副题使用 Instrument Serif Italic。长文给宋体正文独立的阅读区域，后台用墨色 Markdown 原稿与浅色校样做并排对照。

桌面以 1240 × 880、手机以 390 × 844 为滚动视口。封面套准约 420 毫秒，目录从右侧进入，页面切换约 170 毫秒。长文目录跳至文内章节。本地播放器尊重系统的减少动态效果偏好。

## 按需求走查

| 业务依据 | 可从这些位置开始走查 |
| --- | --- |
| §1、§9 三类内容与个人主页 | 首页 → 项目、文章或短记录。无标题短记录用日期进入单条阅读。工作目录 → 个人资料、经历、简历下载。 |
| §2 创作、保存与冲突 | 内容管理 → 新建内容 → 对应编辑器、预览、媒体。长文章 → 修改正文 → 约 3 秒后保存。异常走查 → 断网暂存、离开提醒、多端冲突、加载最新版或另存草稿。 |
| §3 发布与定时 | 发布设置 → 立即发布或北京时间定时。已发布内容 → 修改稿 → 更新发布。待定时 → 改期或取消。异常走查 → 定时失败 → 重试。 |
| §4 版本与回收站 | 版本预览 → 恢复到编辑态 → 确认发布。回收站 → 恢复草稿或二次确认永久删除。保留最近 30 个版本，回收站保留 30 天。 |
| §5 单篇密码 | 打开受保护内容 → 填写本篇密码 → 解锁阅读 → 查看随文附件。错误、限流与旧凭证失效各有入口。前台锁页仅展示公开字段。 |
| §6–7 组织与专题 | 搜索 → 条件筛选 → 结果。关键词匹配标题、类型、标签。专题目录混排三类内容，成员各自解锁。后台可调整成员顺序、隐藏专题或解除关联。 |
| §8 媒体 | 媒体库 → 图片说明、引用、公开复用提醒。上传 → 处理中 → 插入 Markdown。未引用文件可确认删除。外部视频使用嵌入地址。 |
| §9–10 资料与传播 | 工作目录 → 资料、个人经历、PDF 简历、网站设置、首页顺序与项目精选。访客可进入 RSS 与站点地图，旧地址跳转有单独样例。 |
| §11–12 权限与阅读次数 | 站主登录 → 账号与操作记录 → 改密、重新登录或退出。阅读次数按篇展示，前台默认关闭。管理预览标明不计数。 |
| §13 备份、恢复与导出 | 备份列表 → 失败原因或覆盖确认 → 备份当前数据后恢复。Markdown 导出包包含媒体与元信息。 |
| §14–16 范围与验收 | 各流程使用预设样例。密码鉴权、媒体授权、7 天有效期、真实调度、自动备份、恢复与下载须在应用环境验证。 |

## 验证记录

- 文件经过独立的 OpenPencil 解析与场景树重建，得到 3 个 Figma 页面、424 张交互画板、6 个演示起点。桌面与手机各展示相同的 212 个页面或状态。
- 核对 3,919 条原型连线的目标，所有交互画板均从演示入口可达。检查了 9 个本地主组件、2,048 个实例、4,879 个独立文字图层和 3 张内嵌插画的引用。
- 在浏览器实际走通了站主登录到新建长文、定时失败重试、回收站恢复草稿，以及 390 像素宽布局的单篇解锁和附件路径。桌面与手机首页均核对过水平溢出。
- Figma 网页确认完整文件导入成功。使用支持 WebGL 的 Chrome 打开官方演示，检查首屏文字和插画，并点击首页按钮进入项目目录。Orca 内嵌浏览器提示 WebGL 不可用，可用 Chrome 或 Edge 打开在线链接。

## 插画来源

内置 ImageGen 生成两幅原作，第二幅左右各作一个封面。使用文件为 [章鱼印刷机](press.jpg)、[潮声采样器](sound.jpg) 和 [海岸活字](type.jpg)。参考图仅用于理解用户对视觉张力的偏好。

<details>
<summary>本次生成提示词</summary>

**首页封面**

Use case: illustration-story. Create a striking collectible French-Japanese woodcut and screenprint artist book jacket without lettering. Wide landscape 3:2. An indigo octopus, vividly alive and expressively curling seven or eight muscular tentacles, operates a small hand-cranked antique letterpress with a large flywheel and pulls one long shell-pink paper proof from it. Bold brutal but elegant silhouette, finely carved white hatching on the skin and pale pink suckers, imperfect offset ink registration, inky plank engravings on machinery. Huge flat apricot-coral circular setting sun behind creature on a smooth extremely pale celadon ground, dark mulberry ink and deep petrol teal against pale shell. Seaweed contorts in bottom corners and two windswept strands of paper in the air echo the turn of the wheel. Hand made in a tiny coastal print studio, finished cover art, rich negative space, no frame, no letters, no numbers, no text, no symbols, no watermark, no webpage UI. Entire subject and tips of tentacles inside frame, art fills most of canvas.

**项目封面对页**

Artist's proof sheet for a coastal zine, ONE 3:2 landscape sheet divided into TWO equal vertical panels with no margin and no gap. Left half, on deep petrol blue ink ground: large shell-pink conch shell plugged into a tiny strange mechanical field recorder with tangled coral-orange audio cable shaped into waves. Right half, on vivid pale apricot ground: three large indigo movable-type printing blocks precariously stacked among sea lavender and two scraps of newsprint, abstract blank surfaces no legible characters. Each panel is a separate full-bleed editorial illustration composed as a portrait cover, subjects completely inside their own half. Japanese linocut & risograph, large sculptural forms, blackcurrant ink outlines, lush carved ivory hatching, dry flecks of ink, flat colors, art-directed 1960s printmaking. No typography, no words, no labels, no border, no UI. Deliberately tactile and idiosyncratic, not childish.

</details>
