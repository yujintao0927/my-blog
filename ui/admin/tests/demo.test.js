import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoApi } from '../src/demo.js';

test('editing a published item keeps the public snapshot until publishing again', async () => {
  const api = createDemoApi();
  const { data: original } = await api('/contents/c1');
  const { data: edited } = await api('/contents/c1', {
    method: 'PATCH', revision: original.revision, body: { workingCopy: { title: '更新后的标题' } }
  });
  assert.equal(edited.liveVersion.title, original.liveVersion.title);
  assert.equal(edited.hasUnpublishedChanges, true);
  const { data: published } = await api('/contents/c1/publish', {
    method: 'POST', revision: edited.revision, body: { revision: edited.revision }
  });
  assert.equal(published.liveVersion.title, '更新后的标题');
  assert.equal(published.hasUnpublishedChanges, false);
});

test('search scopes keywords to titles, tags and content types', async () => {
  const api = createDemoApi();
  assert.equal((await api('/contents?q=先把今天的灵感记下来')).page.total, 0);
  assert.ok((await api('/contents?q=项目作品')).data.items.every(item => item.type === 'project'));
  assert.ok((await api('/contents?q=设计')).page.total > 0);
});

test('rejects stale revisions and restores a trashed item as a draft', async () => {
  const api = createDemoApi();
  const { data: original } = await api('/contents/c1');
  await assert.rejects(api('/contents/c1', { method: 'DELETE', revision: 'stale' }),
    { code: 'VERSION_CONFLICT' });
  const { data: trashed } = await api('/contents/c1', { method: 'DELETE', revision: original.revision });
  const { data: restored } = await api('/trash/c1/restore', { method: 'POST', revision: trashed.revision });
  assert.equal(restored.status, 'draft');
  assert.equal(restored.liveVersion, null);
});
