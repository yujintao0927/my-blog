import { expect, test } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xcn0AAAAASUVORK5CYII=', 'base64');

test('uploading identical files under different names reuses the original media record', async ({ page }) => {
  await page.goto('/#/media');
  for (const name of ['first.png', 'renamed.png']) {
    await page.getByRole('button', { name: '上传文件', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('选择文件').setInputFiles({ name, mimeType: 'image/png', buffer: png });
    await dialog.getByRole('button', { name: '上传文件' }).click();
    await expect(dialog).not.toBeVisible();
  }
  await expect(page.locator('#toast')).toContainText('复用');
  await expect(page.locator('.media-item')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /first\.png/ })).toBeVisible();
});

test('upload controls are present for content covers, series covers and website images', async ({ page }) => {
  await page.goto('/#/edit/c1');
  await page.getByRole('button', { name: '摘要与封面' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: '选择图片' })).toBeVisible();
  await dialog.locator('input[type=file]').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png });
  await expect(dialog.getByText('已上传 cover.png', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('navigation').getByRole('link', { name: '系列专题' }).click();
  await page.getByRole('button', { name: '新建专题' }).click();
  await expect(dialog.getByRole('button', { name: '选择图片' })).toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('navigation').getByRole('link', { name: '网站设置' }).click();
  await expect(page.getByRole('button', { name: '选择图片' })).toHaveCount(2);
});

test('audit logs offer a labeled choice for known actions', async ({ page }) => {
  await page.goto('/#/audit');
  await page.getByRole('combobox', { name: '操作类型' }).selectOption({ label: '发布内容' });
  await page.getByRole('button', { name: '筛选' }).click();
  await expect(page.getByRole('cell', { name: '发布内容', exact: true })).toBeVisible();
});

test('featured and pinned editing keep independent ordering and explicit saves', async ({ page }) => {
  await page.goto('/#/organization');
  const curation = page.getByRole('region', { name: '内容展示' });
  await expect(curation.getByRole('heading', { name: '首页精选' })).toBeVisible();
  await curation.getByRole('button', { name: '下移 陶釉旧街' }).click();
  await curation.getByRole('button', { name: '列表置顶' }).click();
  await curation.getByRole('button', { name: '短记录' }).click();
  await curation.getByRole('button', { name: '添加内容' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: /十一月末的几张照片/ }).check();
  await dialog.getByRole('button', { name: '加入置顶' }).click();
  await curation.getByRole('button', { name: '保存列表置顶' }).click();
  await expect(page.locator('#toast')).toHaveText('列表置顶已保存');
  const featuredIds = await page.evaluate(async () => {
    const { createDemoApi } = await import('/src/demo.js');
    return (await createDemoApi(localStorage)('/curation')).data.featuredIds;
  });
  expect(featuredIds).toEqual(['c2', 'c1']);
  await curation.getByRole('button', { name: '首页精选' }).click();
  await expect(curation.locator('.curation-list .curation-item strong')).toHaveText(['给日常留一点空白', '陶釉旧街']);
  await expect(curation.getByText('有未保存的修改', { exact: true })).toBeVisible();
  await expect(curation.getByText('十一月末的几张照片', { exact: true })).toHaveCount(0);
});
