import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const credentialPath = new URL('../../../backend/.local/development/admin-credentials.json', import.meta.url);
const backendConfig = await readFile(new URL('./backend.properties', credentialPath), 'utf8');
const proxyConfig = await readFile(new URL('../.env.local', import.meta.url), 'utf8');
assert.match(backendConfig, /^spring\.datasource\.url=jdbc:mysql:\/\/(?:localhost|127\.0\.0\.1):3306\/my_blog_test_ui_admin_[a-z0-9]+\?/m,
  'Live smoke requires the isolated local UI database.');
assert.match(proxyConfig, /^ADMIN_API_ORIGIN=http:\/\/127\.0\.0\.1:18178\s*$/m,
  'Live smoke requires the local UI API proxy.');
const credentials = JSON.parse((await readFile(credentialPath, 'utf8')).replace(/^\uFEFF/, ''));
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const title = '本地联调短记录 ' + randomUUID().slice(0, 8);
const timeout = 10000;
try {
  await page.goto('http://127.0.0.1:4178/?mode=live');
  await page.getByLabel('用户名').fill(credentials.username);
  await page.getByLabel('密码', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.getByRole('heading', { name: '内容管理' }).waitFor({ timeout });
  await page.getByRole('button', { name: '新建内容' }).click();
  await page.getByRole('radio', { name: /短记录/ }).check();
  await page.getByRole('button', { name: '创建草稿' }).click();
  await page.getByRole('textbox', { name: '标题（可选）' }).fill(title);
  await page.getByRole('textbox', { name: 'Markdown 正文' }).fill('## 本地后端已接通\n\n这是一条隔离环境的验证记录。');
  await page.getByRole('button', { name: '预览', exact: true }).first().click();
  await page.getByRole('heading', { name: '本地后端已接通' }).waitFor({ timeout });

  await page.getByRole('button', { name: '定时发布', exact: true }).click();
  const future = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16);
  await page.getByLabel('发布时间（北京时间）').fill(future);
  await page.getByRole('button', { name: '保存计划' }).click();
  await page.getByRole('status').filter({ hasText: '发布计划已保存' }).waitFor({ timeout });
  await page.getByRole('navigation').getByRole('link', { name: '发布计划' }).click();
  await page.getByRole('link', { name: title, exact: true }).click();
  await page.getByRole('button', { name: '定时发布', exact: true }).click();
  await page.getByRole('button', { name: '取消当前计划' }).click();
  await page.getByRole('button', { name: '取消计划', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '计划已取消' }).waitFor({ timeout });

  await page.getByRole('button', { name: '发布', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '发布', exact: true }).click();
  await page.getByRole('button', { name: '更新发布' }).waitFor({ timeout });
  await page.getByRole('button', { name: '历史版本' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '查看' }).first().click();
  await page.getByRole('dialog').getByRole('heading', { name: '本地后端已接通' }).waitFor({ timeout });
  await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).first().click();

  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '移入回收站' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '移入回收站' }).click();
  await page.getByRole('status').filter({ hasText: '已移入回收站' }).waitFor({ timeout });
  await page.getByRole('navigation').getByRole('link', { name: '回收站' }).click();
  await page.getByRole('row').filter({ hasText: title }).getByRole('button', { name: '彻底删除' }).click();
  await page.getByRole('checkbox', { name: '我确认彻底删除此内容' }).check();
  await page.getByRole('dialog').getByRole('button', { name: '彻底删除' }).click();
  await page.getByRole('status').filter({ hasText: '内容已彻底删除' }).waitFor({ timeout });

  await page.getByRole('navigation').getByRole('link', { name: '媒体库' }).click();
  await page.getByRole('button', { name: '上传文件', exact: true }).click();
  const policy = page.getByRole('dialog').getByText(/图片上限 .*，PDF 上限/);
  await policy.waitFor({ timeout });
  assert.equal(errors.length, 0, errors.join('\n'));
  console.log('LIVE_BROWSER_OK');
} finally {
  await browser.close();
}
