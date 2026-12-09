import { expect, test } from '@playwright/test';

test('profile saves a cascading location, repeatable typed contacts, social URLs, and calendar dates', async ({ page }) => {
  await page.route('https://github.com/favicon.ico', route => route.fulfill({ contentType: 'image/png', body: png }));
  await page.goto('/#/profile');
  await page.getByLabel('省份').selectOption({ label: '福建省' });
  await page.getByLabel('城市').selectOption({ label: '泉州市' });
  await page.getByLabel('区县').selectOption({ label: '鲤城区' });
  await page.getByRole('button', { name: '添加联系方式' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('电话号码').fill('13800000001');
  await dialog.getByRole('button', { name: '再添加一项' }).click();
  await dialog.getByLabel('联系方式类型').last().selectOption('email');
  await dialog.getByLabel('电子邮箱').fill('one@example.com');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('button', { name: '添加社交链接' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('网址').fill('https://github.com/example');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('[data-social] img')).toHaveAttribute('src', 'https://github.com/favicon.ico');
  await expect(page.locator('[data-social] [data-platform-icon]')).toHaveCount(1);
  await page.getByRole('button', { name: '添加经历' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('单位').fill('测试学校');
  await expect(dialog.getByLabel('开始时间')).toHaveAttribute('type', 'date');
  await dialog.getByLabel('开始时间').fill('2022-09-01');
  await dialog.getByLabel('结束时间').fill('2026-06-30');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('button', { name: '保存个人资料' }).click();
  await expect(page.locator('#toast')).toHaveText('个人资料已保存');
  await page.reload();
  await expect(page.getByLabel('区县').locator('option:checked')).toHaveText('鲤城区');
  await expect(page.getByText('13800000001', { exact: true })).toBeVisible();
  await expect(page.getByText('one@example.com', { exact: true })).toBeVisible();
  await expect(page.getByText('https://github.com/example', { exact: true })).toBeVisible();
  await expect(page.getByText(/测试学校.*2022-09-01.*2026-06-30/)).toBeVisible();
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xcn0AAAAASUVORK5CYII=', 'base64');

test('avatar and resume accept drops and retain selected media after saving', async ({ page }) => {
  await page.goto('/#/profile');
  for (const [slot, name, mime, bytes] of [
    ['avatar', 'headshot.png', 'image/png', [...png]],
    ['resume', 'resume.pdf', 'application/pdf', [...Buffer.from('%PDF-1.4\n%%EOF')]]
  ]) {
    const drop = page.locator('[data-profile-upload=' + slot + ']');
    const dataTransfer = await page.evaluateHandle(({ name, mime, bytes }) => {
      const eventData = new DataTransfer();
      eventData.items.add(new File([Uint8Array.from(bytes)], name, { type: mime }));
      return eventData;
    }, { name, mime, bytes });
    await drop.locator('[data-drop-area]').dispatchEvent('drop', { dataTransfer });
    await expect(drop.getByRole('status')).toHaveText('已上传 ' + name);
  }
  await page.getByRole('button', { name: '保存个人资料' }).click();
  await expect(page.locator('#toast')).toHaveText('个人资料已保存');
  await page.reload();
  await expect(page.getByLabel('已选头像').locator('option:checked')).toHaveText('headshot.png');
  await expect(page.getByLabel('已选简历').locator('option:checked')).toHaveText('resume.pdf');
});

test('existing custom locations and month-only dates survive profile edits', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const { createDemoApi } = await import('/src/demo.js');
    const api = createDemoApi(localStorage);
    const { data } = await api('/profile');
    await api('/profile', { method: 'PATCH', revision: data.revision, body: {
      fields: { ...data.fields, location: '温哥华' },
      experiences: [{ type: 'education', organization: '原有经历', startDate: '2020-09', endDate: '2024-06', visible: false }]
    } });
  });
  await page.goto('/#/profile');
  await expect(page.getByLabel('省份')).toHaveValue('other');
  await expect(page.getByLabel('地区名称')).toHaveValue('温哥华');
  await page.getByRole('listitem').filter({ hasText: '原有经历' }).getByRole('button', { name: '编辑' }).click();
  await page.getByLabel('单位').fill('已编辑经历');
  await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('button', { name: '保存个人资料' }).click();
  await expect(page.locator('#toast')).toHaveText('个人资料已保存');
  await page.reload();
  await expect(page.getByText('教育 · 已编辑经历 · 2020-09 – 2024-06', { exact: true })).toBeVisible();
  await expect(page.getByLabel('地区名称')).toHaveValue('温哥华');
});
