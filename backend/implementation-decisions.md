# 本地首版实施决策

本文件将 API §10 的建议与额外接缝转为可核验的实施记录，日期以本轮会话为准。除下列明确用户决定外，均为协调者沿契约建议选取的工程规则，**未获用户逐项批准**；不得将本文件声称为用户产品确认。若实际实现需要显著改变业务、兼容、成本或数据安全，先提出，不通过修改测试掩盖差异。

用户已确认：Java + Spring Boot + MySQL；按 API 文档开发；本轮只本地，库名自行选择；恢复保留内容密码安全摘要、不覆盖当前管理员账号、先备份当前数据并撤销所有既有登录/单篇解锁凭证，实际恢复限隔离测试。

## §10 决策映射

| 编号 | 本轮规则 / 状态 | 影响与验收归属 |
| --- | --- | --- |
| D1 | 沿建议：草稿只要求 type，默认 public 但不自动发布；文章发布标题+正文，note 非空文字/媒体/链接，project 名称+描述 | content 发布校验；无标题短记录保存/发布测试；工程选择 |
| D2 | 沿建议：项目 name 为卡片 title，oneLineIntro 只有 summaryPublic 才可公开；结构化 Markdown 随正文保护，不自动拼成重复正文 | content 投影/项目字段泄漏测试；工程选择 |
| D3 | 默认 page=1,size=20，上限100；q 上限100、三类公开字段子串忽略大小写；日期排序并列 ID 稳定，手排不丢序 | core 参数、content 与组织真实HTTP；工程选择 |
| D4 | 单内容共享 revision/If-Match，缺失428、旧版409；幂等24小时，同身份+方法+路径+键绑定载荷，副作用与重放记录同事务 | core IdempotencyService、content 并发/丢响应/重启测试；工程选择 |
| D5 | 沿建议：初版仅 draft/withdrawn 定时，绑定最终保存版；改稿/改访问使计划 needs_confirmation；到期延迟≤5分钟允许扫描执行，超过则failed与SCHEDULE_MISSED_WINDOW，必须手动retry重校验；不静默补发数天旧稿 | content 内部 runDue、时钟/双执行器/重启及grace边界测试；5分钟为工程选择，不扩大已发布定时更新 |
| D6 | 恢复只改 workingCopy，不回退密码/访问/计数/链接；遇pending/running/needs_confirmation返回409 STATE_CONFLICT，要求管理员先取消/重设，不自动取消；回收保留历史且恢复draft；最近30版不含活跃快照 | content 历史/计划/回收回归；工程选择 |
| D7 | 旧 slug 保留至彻删；彻删释放但旧址不映射他篇前需明确处理；分类标签有引用409 IN_USE，先解引用 | content 链接、organization 引用测试；彻删后复用行为实施前复核，不默改线上数据 |
| D8 | 默认非公开、只按实际公开投影引用计算；草稿/计划不提前公开；PNG/JPEG/GIF/PDF 的实际支持和大小由上传策略显式返回，禁止视频/SVG；当前live/visible专题/公开资料站点引用存在一律409 MEDIA_IN_USE，不能强删；仅历史引用可明确确认后强删并报告历史缺文件 | media 真实文件/变体/HEAD/Range/公开确认/引用删除矩阵；具体优化尺寸与限制在实现文档记录 |
| D9 | **用户已确认恢复安全范围**：保留内容密码摘要、不覆盖管理员、前置备份、撤销全部凭证；白名单业务文档与上传文件，排除session/rate-limit/idempotency/确认令牌/账号；北京时间每日和每周档，7天/4周，token一次性5分钟 | operations 隔离备份/恢复/哈希与失败注入；保留和安全范围中未明确的工程细节不标用户批准 |
| D10 | 沿建议：显式 contentIds/types，导出当前编辑版并标状态、附媒体；缺媒体列清单不静默忽略；仅管理员创建/查询/下载，包期限由实际实现记录 | operations 导出解包及鉴权；工程选择，无导入 |
| D11 | q 仅标题/类型名/标签；阅读按匿名浏览器+篇30分钟去重，管理员不计；不做画像 | content 搜索/reads测试；30分钟为工程选择 |
| D12 | RSS 公开项先人工摘要与链接，密码项仅允许公开卡片字段；sitemap仅已发布元信息页，禁止正文/工作稿/密钥 | content XML/canary泄漏；工程选择 |
| D13 | 本地同源 HttpOnly/SameSite 会话，HTTPS配置启用Secure；CSRF令牌+Origin校验；固定7天；登录/解锁错误限流；URL仅安全协议，简历开关阻断受控下载 | security/media/profile真实HTTP；阈值及密码规则须在实际文档说明 |

## A–M 接缝处理

| 接缝 | 当前冻结规则 | 责任/证据 |
| --- | --- | --- |
| A | page在顶层；PATCH返回完整workingCopy；null只清可空字段 | core Responses，content HTTP断言 |
| B | 除登录外admin均鉴权和CSRF，首次退出204，已失效会话再次退出401；GET session不续期 | security；不利用重复退出放宽鉴权 |
| C | 内容修改/发布/访问/链接/计划共享行锁和版本；If-Match与body revision必须一致；计划targetRevision绑定计划写入后的内容版 | content 事务竞争测试 |
| D | MediaVisibilityService单一计算当前publicReasons；实际已发布cover/body、visible专题、公开profile/site/resume才公开，workingCopy/历史不授权 | media唯一拥有，其他包只消费 |
| E | 简历关则resume端点404，同文件别处实际公开的边界须提示；不承诺收回下载 | media/profile开关与复用测试 |
| F | 首页/profile/确认错误形状按api/integration-shapes.md；其他结构由实际类型定义与文档同步，不猜同义字段 | 各域类型/HTTP响应 |
| G | collection/categories、collection/tags、collection/series分别独立集合版本；创建改名删除同事务推进；资源修改If-Match仍验资源版；curation/main独立版 | organization 集合/资源竞争测试 |
| H | 多tagIds重复参数；导航缺项省略，related数组；默认同类型日期/ID稳定；空分类标签只展示已发布使用项 | content/organization测试；media:ID稳定引用按共享端口提取 |
| I | SELECT FOR UPDATE claim内容，执行/取消/改稿互斥；重启仅在5分钟grace内补执行，超时置failed待手动retry重校验；仅一次切live/历史/审计；失败保安全lastError与稿 | content Scheduler时钟与竞争测试 |
| J | 删除清理当前公开关联，媒体不级联删除；历史缺媒体显式报告，回收恢复不自动重上首页 | content/media集成 |
| K | 恢复检查绑定白名单业务数据revision摘要、管理员、备份和范围；先完整预验证/备份再覆盖，暂停写，重建后撤销登录和解锁；不宣称尚无证据的自动回滚 | operations安全阻塞；按用户确认范围实现 |
| L | contentIds/types选择的快照在创建导出操作时固定；工作稿与状态明确，未知/空/重复范围422，缺媒体清单 | operations真实导出测试 |
| M | reads只验证当前正文可读和短窗去重，不声称证明真人渲染，不加入复杂防刷画像 | content真实HTTP边界 |

## 共享所有权与原子性

- core 独占 pom/schema/config、持久化、请求协议、账号、Clock、事务/IdempotencyService、AuditSink；content/media 不各造一套基础。
- core.ContentReader 是公开投影/ReadAccess的窄端口，由 ContentService 唯一实现；媒体/reads/公开输出消费同一规则。core.ContentMediaPolicy 由 MediaService 实现，内部 MediaVisibilityService 唯一计算当前公开原因与真实引用。
- 预检 validateReferences/preflightContent/preflight 全部无写副作用；recordPublicExposure 只与实际公开变更同事务写 everPublic。role 使用 content_cover/content_body/series_cover/profile_avatar/site_icon/site_share/resume；只有真实内容引用带 contentId。
- 发布/更新发布、计划执行：版本检查、live切换、历史、计划状态、媒体公开事实、审计与幂等结果必须同一数据库事务。不得把幂等留到集成后补。
- 幂等完整结果为 core.HttpResult(status,body,headers)，executeResponse保存并重放HTTP状态及必要安全头，不缓存Set-Cookie/凭证头；旧execute仅200适配。记录24小时，清理测试含过期边界。
- 备份白名单：content、media、profile、site、category、tag、series、curation、audit及实际历史/链接持久化种类；不使用 kinds() 全量导出，账号及所有临时授权/幂等/操作令牌记录均排除。
- 隔离恢复目标须先通过单独管理员初始化命令建立当前管理员；恢复不从备份引入或覆盖账号。恢复确认须提示旧内容密码摘要会重新生效（原密码可重新解锁），但所有旧session/unlock均撤销，需重新登录/输入密码。测试分别证明当前管理员保留、旧会话/解锁失效、原内容密码可重新输入解锁。

### 精确共享端口语义

core.ContentReader由content唯一实现：`ObjectNode publicCard(Document document,HttpServletRequest request)`返回当前已发布元信息投影，未发布抛404且不写；`boolean canRead(Document document,HttpServletRequest request)`对非发布返回false，公开/有效本篇凭证/管理员读取当前线上版时true，拒绝不抛业务403供文件调用方统一处理；`Document publishedContent(String id)`不存在或未发布404；`Set<String> references(ObjectNode version)`纯提取封面ID及media:ID引用，不鉴权、不写。读取不要求事务；需一致快照的调用者在自己的事务内调用。

core.ContentMediaPolicy由media唯一实现：`void validateReferences(ObjectNode version)`检查引用存在及格式（草稿可processing），失败422，不写；`void preflightContent(String contentId,ObjectNode version,String accessMode,Set<String> confirmedPublicMediaIds)`检查ready/实际公开风险，未ready/失效422，需公开确认409 PUBLIC_MEDIA_CONFIRMATION_REQUIRED，不改变公开状态；`void recordPublicExposure(Set<String> ids)`仅在调用者活动数据库事务内记录实际公开事实，未开启事务拒绝执行，不替代预检。实际可见性由当前引用计算，不依everPublic授权。文件不满足实际引用授权返回403，资源不存在404；不能以伪contentId读取文件。

## 可复现验证要求

backend/scripts/local-mysql.ps1 从本机受控配置读取密码，创建限定名称数据库，分离 runtime/backups，仅向子进程传环境；不输出秘密。测试使用my_blog_test_随机后缀，与开发库隔离；数据库/网络失败必须失败，不skip。测试库清理只允许明确本次创建名单，不能对其他库操作。

core先交可编译共享基础SHA，content/media基于此提交开发；集成顺序core→content/media→operations→全部真实测试。每条线所有权限定独立包及测试，未定义共享文件变更须先协调。

本文件仍是实施规则。通过声明只有在真实测试及对应工作区新ZCode reviewer明确验收之后成立。
