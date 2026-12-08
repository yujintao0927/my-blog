// Isolated frontend browser-test double. Never imported by the app or used as a fallback.
// It is not the business API and proves no password, persistence or backend security behavior.
import http from 'node:http';

if (process.env.BLOG_FRONTEND_TEST_FIXTURE !== '1') throw new Error('Set BLOG_FRONTEND_TEST_FIXTURE=1 explicitly for isolated browser tests');
const port = Number(process.env.FIXTURE_PORT ?? 3031);
const requests = [];
let homeOrder = ['articles', 'notes', 'projects', 'featured'];
let disabledHomeSections = [];
const tags = [{id: 'fixture-tag', name: '测试标签'}];
const cards = [
  {id: 'fixture-article', type: 'article', typeName: '长文章', slug: 'fixture-article', title: '一页用于验收的测试文章', summary: '这段人工公开摘要仅供界面验收。', publishedAt: '2026-12-07T10:00:00+08:00', accessMode: 'public', locked: false, tags},
  {id: 'fixture-note', type: 'note', typeName: '短记录', slug: 'fixture-note', publishedAt: '2026-12-06T10:00:00+08:00', accessMode: 'public', locked: false, tags: []},
  {id: 'fixture-project', type: 'project', typeName: '项目作品', slug: 'fixture-project', title: '受保护的测试项目', summary: '只有这段人工摘要公开。', publishedAt: '2026-12-05T10:00:00+08:00', accessMode: 'password', locked: true, tags},
];
for (const card of cards) card.url = `/c/${card.slug}`;
const bodies = {
  'fixture-article': '## 测试正文\n\n这段正文用于检查服务端 HTML、目录和窄屏阅读，不代表用户的真实文章。\n\n## **加粗** 与 `代码`\n\n> 这是一段引用。\n\n```js\nconst message = "hello";\n```\n\n## **加粗** 与 `代码`\n\n[返回目录](#测试正文)',
  'fixture-note': '这条测试短记录没有标题和封面。',
  'fixture-project': '保护正文标记：只有测试解锁后才允许返回。',
};
bodies['fixture-article'] += '\n\n### 列表与表格验收\n\n#### 四级标题\n\n- 第一项\n- 第二项\n  - 嵌套项\n\n1. 有序第一步\n2. 有序第二步\n\n---\n\n| 字段名称 | 当前状态 | 失败提示 | 操作说明 | 可访问性检查 | 响应式行为 |\n| --- | --- | --- | --- | --- | --- |\n| 长表格测试字段 | 等待确认 | 保留原文 | 显式点击重试 | 标签与键盘 | 仅表格内部滚动 |\n\n![既有桌面素材的测试插图](/assets/desk-scene.png)\n\n```js\nconst longLine = "' + 'overflow-check-'.repeat(25) + '";\n```';
function send(response, data, page) {response.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}); response.end(JSON.stringify({data, ...(page ? {page} : {})}));}
function error(response, status, code) {response.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}); response.end(JSON.stringify({error: {code, message: ({CONTENT_LOCKED: '需要解锁', ADMIN_REQUIRED: '请登录后台', INVALID_CREDENTIALS: '用户名或密码不正确'})[code] ?? '未找到测试资源'}}));}
function page(items, query) {const number = Number(query.get('page') || 1); const size = Number(query.get('pageSize') || 20); return {items: items.slice((number - 1) * size, number * size), page: {number, size, total: items.length}};}
const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);
  requests.push({method: request.method, path: url.pathname, query: url.search});
  if (url.pathname === '/__test/requests') {response.setHeader('Content-Type', 'application/json'); return response.end(JSON.stringify(requests));}
  // Explicit isolated visual scenario, never a production settings endpoint.
  if (url.pathname === '/__test/home') {
    const order = url.searchParams.get('order')?.split(',');
    if (order?.length === 4 && new Set(order).size === 4 && order.every(id => ['articles', 'notes', 'projects', 'featured'].includes(id))) homeOrder = order;
    disabledHomeSections = (url.searchParams.get('disabled') ?? '').split(',').filter(Boolean);
    return send(response, {homeOrder, disabledHomeSections});
  }
  if (url.pathname === '/api/v1/site') return send(response, {name: '我的桌面', description: '用于前端验收的测试桌面', navigation: [{label: '文章', url: '/articles'}, {label: '作品', url: '/projects'}, {label: '关于', url: '/about'}], showReadCount: false,
    homeSections: homeOrder.map(id => ({id, enabled: !disabledHomeSections.includes(id), items: disabledHomeSections.includes(id) ? [] : [cards[id === 'projects' ? 2 : id === 'notes' ? 1 : 0]]}))});
  if (url.pathname === '/api/v1/profile') return send(response, {nickname: '测试桌面', bio: '资料、文章与项目均为验收测试数据。', contacts: [{label: '测试联系', value: 'fixture@example.test'}], socialLinks: [], experiences: [], resumeDownloadEnabled: false});
  if (url.pathname === '/api/v1/contents') {
    const q = url.searchParams.get('q')?.toLowerCase() ?? '';
    const filtered = cards.filter(card => (!url.searchParams.get('type') || card.type === url.searchParams.get('type')) &&
      (!q || `${card.title ?? ''} ${card.typeName} ${card.tags.map(tag => tag.name).join(' ')}`.toLowerCase().includes(q)));
    const result = page(filtered, url.searchParams); return send(response, {items: result.items}, result.page);
  }
  if (url.pathname === '/api/v1/archives') return send(response, {items: [{year: 2026, count: 3}]});
  if (url.pathname === '/api/v1/categories') return send(response, {items: []});
  if (url.pathname === '/api/v1/tags') return send(response, {items: tags});
  if (url.pathname === '/api/v1/series') return send(response, {items: [{id: 'fixture-series', name: '测试专题', intro: '混合内容测试目录'}]}, {number: 1, size: 20, total: 1});
  if (url.pathname === '/api/v1/series/fixture-series') return send(response, {id: 'fixture-series', name: '测试专题', intro: '混合内容测试目录', items: cards}, {number: 1, size: 20, total: 3});
  if (url.pathname === '/api/v1/links/resolve') {
    const slug = url.searchParams.get('slug'); const card = cards.find(item => item.slug === slug || slug === 'fixture-old-article' && item.id === 'fixture-article');
    return card ? send(response, {contentId: card.id, canonicalUrl: card.url, redirected: slug !== card.slug}) : error(response, 404, 'NOT_FOUND');
  }
  const match = /^\/api\/v1\/contents\/([^/]+)(?:\/(body|navigation|reads))?$/.exec(url.pathname);
  if (match) {
    const card = cards.find(item => item.id === match[1]); if (!card) return error(response, 404, 'NOT_FOUND');
    if (match[2] === 'body') return card.locked ? error(response, 403, 'CONTENT_LOCKED') : send(response, {...card, bodyMarkdown: bodies[card.id], media: []});
    if (match[2] === 'navigation') return send(response, {previous: card.id === 'fixture-note' ? cards[0] : undefined, next: card.id === 'fixture-article' ? cards[1] : undefined, related: [cards[2]]});
    if (match[2] === 'reads') return send(response, {counted: false});
    return send(response, {...card, series: [{id: 'fixture-series', name: '测试专题'}]});
  }
  if (url.pathname === '/api/v1/admin/session') return error(response, 401, request.method === 'POST' ? 'INVALID_CREDENTIALS' : 'ADMIN_REQUIRED');
  if (url.pathname === '/rss.xml' || url.pathname === '/sitemap.xml') {response.writeHead(200, {'Content-Type': 'application/xml'}); return response.end('<?xml version="1.0"?><test>Frontend fixture only</test>');}
  error(response, 404, 'NOT_FOUND');
});
server.listen(port, '127.0.0.1', () => console.log(`Frontend test fixture http://127.0.0.1:${port}; not a business API`));
process.on('SIGINT', () => server.close(() => process.exit(0)));
