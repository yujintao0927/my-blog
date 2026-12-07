# 前后端联调字段补充

依据：当前 `README.md` 契约草案及前端协调消息 `msg_1a26a13bea22`。本文件只统一数据形状，不代表服务已实现、功能已验收或用户批准了 §10 产品待定项。后端尚待选栈，默认公开、发布校验、媒体公开策略等仍按决策登记待确认。下述约定不新增端点。

## 首页分区

管理 `/admin/site` 的 `homeSections` 为有序数组：

```typescript
type AdminHomeSection = { id: string; enabled: boolean; contentIds: string[] };
type PublicHomeSection = { id: string; enabled: boolean; items: PublicCard[] };
```

前后端共同使用 `articles`、`notes`、`projects`、`featured` 标识，不使用 `type`、`kind`、`projectIds` 等同义字段。数组顺序为分区顺序，contentIds 为分区内顺序；标识不表示自动启用，也不新增其他展示模块。分区如何与精选配置协作仍须遵循原契约，不能让本字段覆盖 curation 的唯一精选排序责任；具体选取逻辑仍待确认。

公开 `/site` 返回 `items`，不返回 `contentIds`。服务端从当前已发布版本生成 PublicCard，过滤未发布、撤下、回收站内容，不能泄露其 ID 或内部设置；密码内容可出现允许公开的锁定卡片，不附正文或受保护详情。筛选后保持允许公开条目的相对顺序。禁用分区不得携带内容数据，若保留该分区则 items 为空。

## 资料

管理 profile 的形状：

```typescript
type AdminContact = { label: string; value: string; visible: boolean };
type AdminExperience = {
  type: 'education' | 'internship' | 'work';
  startDate?: string;
  endDate?: string;
  organization?: string;
  description?: string;
  visible: boolean;
};
```

`fields.avatar` 是媒体 ID，不是 Media 对象。`fields.contacts`、`fields.socialLinks` 均使用 AdminContact 数组；`experiences` 使用 AdminExperience 有序数组，不增加 `title`、`period`、`url` 别名。可空 avatar 的清除按原契约 PATCH/null 规则，日期精度与格式校验仍待确认，不据字段名默认允许任意字符串。

`visibility` 控制字段整体公开性，逐项 `visible` 不能绕过整体关闭。公开 profile 的 `avatar` 是按公开媒体投影得到的 Media 对象；contacts/socialLinks 只保留可见项的 `{label,value}`；experiences 只保留可见项，保持业务字段及顺序并移除 visible。整体隐藏字段直接省略。Media 内部存储路径、原始引用和管理员信息不得公开；Media 的完整公共字段结构仍待固定，本文件不补造。

此形状支持原需求的逐项公开能力，不决定用户实际填写值或任何公开开关默认值。外链协议仍需校验，不能把任意 value 无条件当作可点击 URL。

## 公开媒体确认错误

409 `PUBLIC_MEDIA_CONFIRMATION_REQUIRED` 仍使用标准 error envelope，确认上下文仅来自：

```typescript
type PublicReason = { role: string; contentId?: string } | string;
type MediaConfirmationField = { id: string; publicReasons: PublicReason[] };
// error.fields.media: MediaConfirmationField[]
```

每个文件须有实际公开原因：对象的 role 非空，contentId 若提供须为实际对应引用；字符串须为非空安全说明。没有内容 ID 的资料/站点/专题引用可用真实 role 或安全说明，不能伪造内容 ID。裸 `mediaIds`、空原因、畸形结构不构成可确认材料；前端不得猜测或提供确认后继续入口，应保留编辑内容并报告协议不完整。

明确确认后只提交原端点已有的 `confirmPublicMediaIds`；服务端仍须重新检查权限、revision、目标稿及引用公开性，不能因前端带 ID 就直接公开。原因文本按纯文本显示，不解释为 HTML。公开原因只给管理员，不出现在访客错误或公共媒体投影。

### 确认重试与幂等键

`PUBLIC_MEDIA_CONFIRMATION_REQUIRED` 是零写前置校验失败；整个事务及幂等 claim 回滚，不持久化该失败键或失败响应。前端可保留原 path/method/revision/Idempotency-Key，仅在 body 追加用户明确确认的 `confirmPublicMediaIds` 重试；服务端仍重查权限、版本与引用。

此规则不允许修改已受理或成功请求的键绑定：已有 202 或成功结果时，任何载荷变化（含追加确认 ID）均返回同键异载荷409。没有请求成功前，不得把等待确认当作已受理。发布、访问方式、资料、站点、专题等公开用途保持一致；不使用幂等键的写操作也须保证确认失败零副作用。此语义为与前端消息 msg_9a6cb905c0fc 的技术对齐，仍待实现测试证明。

## 决策状态与验证限制

以上为协调者对前端提出字段形状的技术对齐，不改变需求、端点、通用 envelope 或权限边界。api-audit 的 F（资源结构）仅此部分已有记录，其余仍待定；D（媒体公开时机）、E（简历复用）、H（查询等细节）等没有因此结案。

后续实施需用真实测试证明：管理/公开分区字段隔离、隐藏资料与条目过滤、密码卡片投影、错误形状不完整时禁止确认、确认后服务端重检及无公开原因泄漏。目前没有后端实现或可执行测试，未运行单元、真实 HTTP 或验收测试。
