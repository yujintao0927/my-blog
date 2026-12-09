import { expect, test } from '@playwright/test';

test('filter content, create a titleless note, preview it and publish', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '内容管理' })).toBeVisible();
  await expect(page.getByRole('link', { name: /陶釉旧街 ·?项目作品/ })).toBeVisible();
  await page.locator('.thumb img').evaluate(image => image.decode());
  await page.getByRole('button', { name: '项目作品', exact: true }).click();
  await expect(page.getByText('给日常留一点空白')).toHaveCount(0);
  await page.getByRole('button', { name: '新建内容' }).click();
  await page.getByRole('radio', { name: /短记录/ }).check();
  await page.getByRole('button', { name: '创建草稿' }).click();
  const textarea = page.getByRole('textbox', { name: 'Markdown 正文' });
  await textarea.fill('## 一条测试记录\n\n一段 Markdown。');
  await page.getByRole('button', { name: '预览', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: '一条测试记录' })).toBeVisible();
  await page.getByRole('button', { name: '发布', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '发布', exact: true }).click();
  await expect(page.getByRole('button', { name: '更新发布' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Markdown 正文' })).toHaveValue(/一条测试记录/);
});

test('mobile navigation opens each documented administration surface', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  for (const name of ['发布计划', '回收站', '分类与标签', '系列专题', '媒体库', '个人资料', '网站设置', '操作记录', '备份与导出', '账号安全']) {
    await page.getByRole('button', { name: '导航菜单' }).click();
    await page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  expect(errors).toEqual([]);
});

test('settings and export update through their visible controls', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByLabel('网站名称').fill('我的创作站');
  await page.getByRole('button', { name: '保存网站设置' }).click();
  await expect(page.getByRole('status')).toHaveText('网站设置已保存');
  await page.reload();
  await expect(page.getByLabel('网站名称')).toHaveValue('我的创作站');
  await page.getByRole('navigation').getByRole('link', { name: '备份与导出' }).click();
  await page.getByRole('button', { name: '导出内容' }).click();
  await page.getByRole('dialog').getByLabel('长文章').check();
  await page.getByRole('button', { name: '开始导出' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '下载 ZIP' }).click();
  expect((await downloadPromise).suggestedFilename()).toBe('blog-export.zip');
});

test('a stale tab can preserve its edits in a new draft', async ({ page, context }) => {
  await page.goto('/#/edit/c1');
  const other = await context.newPage();
  await other.goto('/#/edit/c1');
  const original = page.getByRole('textbox', { name: 'Markdown 正文' });
  await expect(original).toBeVisible();
  await other.getByRole('textbox', { name: 'Markdown 正文' }).fill('另一窗口先保存的内容');
  await other.getByRole('button', { name: '保存', exact: true }).click();
  await expect(other.locator('#toast')).toHaveText('已保存');
  await original.fill('需要保留的独立修改');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('其他页面保存了新版本，当前稿件已保留。')).toBeVisible();
  await page.getByRole('button', { name: '另存草稿', exact: true }).click();
  await expect(page).not.toHaveURL(/#\/edit\/c1$/);
  await expect(page.locator('.editor-meta .status')).toHaveText('草稿');
  await expect(original).toHaveValue('需要保留的独立修改');
  await page.goto('/#/edit/c1');
  await expect(original).toHaveValue('另一窗口先保存的内容');
});

test('real mode uses the session API and sends its CSRF token for writes', async ({ page }) => {
  await page.route('**/api/v1/admin/**', async requestRoute => {
    const request = requestRoute.request();
    const path = new URL(request.url()).pathname.split('/admin')[1];
    if (path === '/session' && request.method() === 'GET') {
      await requestRoute.fulfill({ status: 401, json: { error: { code: 'ADMIN_REQUIRED' } } });
    } else if (path === '/session') {
      expect(request.postDataJSON().username).toBe('browser-test');
      await requestRoute.fulfill({ json: { data: { administrator: { username: 'browser-test' }, csrfToken: 'browser-test-csrf' } } });
    } else if (path === '/contents' && request.method() === 'POST') {
      expect(request.headers()['x-csrf-token']).toBe('browser-test-csrf');
      expect(request.headers()['idempotency-key']).toBeTruthy();
      await requestRoute.fulfill({ status: 201, json: { data: { id: 'remote-draft' } } });
    } else if (path === '/contents/remote-draft') {
      await requestRoute.fulfill({ json: { data: { id: 'remote-draft', type: 'article', status: 'draft', revision: 'r1', workingCopy: {} } } });
    } else {
      await requestRoute.fulfill({ json: { data: { items: [] }, page: { number: 1, size: 10, total: 0 } } });
    }
  });
  await page.goto('/?mode=live');
  await expect(page.getByRole('heading', { name: '登录博客后台' })).toBeVisible();
  await page.getByLabel('用户名').fill('browser-test');
  await page.getByLabel('密码').fill('browser-test-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.getByRole('button', { name: '新建内容' }).click();
  await page.getByRole('button', { name: '创建草稿' }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown 正文' })).toBeVisible();
  await expect(page.getByText('演示模式')).toHaveCount(0);
});
