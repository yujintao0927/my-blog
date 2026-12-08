import React from 'react';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {api} from '@/lib/api';
import type {EditableContent, Schedule} from '@/lib/types';
import TrashPage from '@/app/admin/trash/page';
import SchedulesPage from '@/app/admin/schedules/page';
import {HistoryPage} from './history';

vi.mock('@/lib/api', async importOriginal => ({...await importOriginal<typeof import('@/lib/api')>(), api: vi.fn()}));
const request = vi.mocked(api);
const draft = (): EditableContent => ({id: 'c1', type: 'note', status: 'draft', revision: 'r1', workingCopy: {bodyMarkdown: 'draft body'}, accessMode: 'public', hasPassword: false, hasUnpublishedChanges: false});
const trashed = {id: 'c1', title: 'Deleted note', type: 'note', revision: 'trash-r1', deletedAt: '2026-12-01T10:00:00+08:00', purgeAt: '2026-12-31T10:00:00+08:00'};
const page = {number: 1, size: 20, total: 1};
beforeEach(() => {request.mockReset();});
afterEach(cleanup);

it('restores trash only after confirmation and reports draft without publishing', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false); let restored = false;
  request.mockImplementation(async (path, options) => {
    if (path.startsWith('/admin/trash?')) return {data: {items: restored ? [] : [trashed]}, page} as never;
    if (path === '/admin/trash/c1/restore' && options?.method === 'POST') {restored = true; return {data: {...draft(), revision: 'r2'}} as never;}
    throw new Error(`Unexpected test request ${path}`);
  });
  render(<TrashPage />);
  const restore = await screen.findByRole('button', {name: '恢复为草稿'});
  fireEvent.click(restore); expect(request.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
  confirm.mockReturnValue(true); fireEvent.click(restore);
  expect(await screen.findByText('已恢复为草稿，仍需预览并明确发布。')).toBeTruthy();
  const writes = request.mock.calls.filter(([, options]) => options?.method);
  expect(writes).toHaveLength(1); expect(writes[0][0]).toBe('/admin/trash/c1/restore');
  expect(writes[0][1]).toMatchObject({method: 'POST', revision: 'trash-r1'}); expect(writes[0][1]?.idempotencyKey).toBeTruthy();
});

it('requires the exact content ID and a second confirmation before permanent deletion, never deleting media', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false); let deleted = false;
  request.mockImplementation(async (path, options) => {
    if (path.startsWith('/admin/trash?')) return {data: {items: deleted ? [] : [trashed]}, page} as never;
    if (path === '/admin/trash/c1' && options?.method === 'DELETE') {deleted = true; return {data: undefined} as never;}
    throw new Error(`Unexpected test request ${path}`);
  });
  render(<TrashPage />); fireEvent.click(await screen.findByRole('button', {name: '永久删除…'}));
  const input = screen.getByLabelText('确认内容 ID');
  const remove = screen.getByRole('button', {name: '永久删除此内容'}) as HTMLButtonElement;
  const form = remove.closest('form')!;
  fireEvent.change(input, {target: {value: 'wrong'}}); expect(remove.disabled).toBe(true);
  fireEvent.submit(form); expect(confirm).not.toHaveBeenCalled();
  expect(request.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
  fireEvent.change(input, {target: {value: 'c1'}}); fireEvent.submit(form);
  expect(request.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
  confirm.mockReturnValue(true); fireEvent.submit(form);
  expect(await screen.findByText('已永久删除内容，媒体文件保留。')).toBeTruthy();
  const writes = request.mock.calls.filter(([, options]) => options?.method);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toEqual(['/admin/trash/c1', expect.objectContaining({method: 'DELETE', revision: 'trash-r1', body: {confirmation: {contentId: 'c1'}}})]);
  expect(writes[0][1]?.idempotencyKey).toBeTruthy();
  expect(request.mock.calls.some(([path]) => path.startsWith('/admin/media'))).toBe(false);
});

it('shows historical missing media and restores a published item only into its working copy after confirmation', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const published: EditableContent = {...draft(), status: 'published', liveVersion: {id: 'live1', publishedAt: '2026-01-01T10:00:00+08:00'}};
  const version = {id: 'v1', title: 'Old version', reason: 'publish', createdAt: '2026-01-01T10:00:00+08:00'};
  request.mockImplementation(async (path, options) => {
    if (path === '/admin/contents/c1') return {data: published} as never;
    if (path.startsWith('/admin/contents/c1/versions?')) return {data: {items: [version]}, page} as never;
    if (path === '/admin/contents/c1/versions/v1') return {data: {...version, snapshot: {bodyMarkdown: 'historic body'}, missingMediaIds: ['missing1']}} as never;
    if (path === '/admin/contents/c1/versions/v1/restore' && options?.method === 'POST') return {data: {...published, revision: 'r2', hasUnpublishedChanges: true, workingCopy: {bodyMarkdown: 'historic body'}, missingMediaIds: ['missing1']}} as never;
    throw new Error(`Unexpected test request ${path}`);
  });
  render(<HistoryPage id="c1" />);
  fireEvent.click(await screen.findByRole('button', {name: /Old version/}));
  expect(await screen.findByText('historic body')).toBeTruthy();
  expect(screen.getByText('缺失媒体：missing1，发布前请修复。')).toBeTruthy();
  const restore = screen.getByRole('button', {name: '恢复为草稿 / 修改稿'});
  fireEvent.click(restore); expect(request.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
  confirm.mockReturnValue(true); fireEvent.click(restore);
  expect(await screen.findByText(/已恢复到编辑稿，服务器状态：已发布。仍需预览并明确发布。缺失媒体：missing1/)).toBeTruthy();
  const writes = request.mock.calls.filter(([, options]) => options?.method);
  expect(writes).toHaveLength(1); expect(writes[0][0]).toBe('/admin/contents/c1/versions/v1/restore');
  expect(writes[0][1]).toMatchObject({revision: 'r1', method: 'POST'}); expect(writes[0][1]?.idempotencyKey).toBeTruthy();
});

it('shows schedule retry acceptance as pending and never publishes from the browser', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true); let retried = false;
  const failed: Schedule = {id: 's1', contentId: 'c1', targetRevision: 'r1', status: 'failed', publishAt: '2026-12-10T10:00:00+08:00', attempts: 1, lastError: 'MEDIA_UNAVAILABLE'};
  const pending: Schedule = {...failed, status: 'pending', targetRevision: 'r2', lastError: undefined};
  request.mockImplementation(async (path, options) => {
    if (path.startsWith('/admin/schedules?')) return {data: {items: [retried ? pending : failed]}, page} as never;
    if (path === '/admin/contents/c1') return {data: {...draft(), schedule: failed}} as never;
    if (path === '/admin/contents/c1/schedule/retry' && options?.method === 'POST') {retried = true; return {data: {schedule: pending, revision: 'r2'}} as never;}
    throw new Error(`Unexpected test request ${path}`);
  });
  render(<SchedulesPage />);
  expect(await screen.findByText('MEDIA_UNAVAILABLE')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: '请求重试'}));
  expect(await screen.findByText('重试已受理，服务器返回：待执行。请刷新查看最终结果。')).toBeTruthy();
  await waitFor(() => expect(screen.getByRole('heading', {name: '待执行'})).toBeTruthy());
  const writes = request.mock.calls.filter(([, options]) => options?.method);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toEqual(['/admin/contents/c1/schedule/retry', expect.objectContaining({method: 'POST', revision: 'r1', body: {revision: 'r1'}})]);
  expect(request.mock.calls.some(([path]) => path.endsWith('/publish'))).toBe(false);
});
