import React from 'react';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {api, ApiError} from '@/lib/api';
import type {EditableContent} from '@/lib/types';
import {ContentEditor} from './content-editor';

vi.mock('next/navigation', () => ({useRouter: () => ({push: vi.fn(), replace: vi.fn()})}));
vi.mock('@/lib/api', async importOriginal => ({...await importOriginal<typeof import('@/lib/api')>(), api: vi.fn()}));
const request = vi.mocked(api);
const initial = (): EditableContent => ({id: 'c1', type: 'article', revision: 'r1', status: 'draft', accessMode: 'public', hasPassword: false, hasUnpublishedChanges: false,
  workingCopy: {title: 'original title', bodyMarkdown: 'original body', publishedAt: '2026-12-01T10:00:00+08:00', showUpdatedAt: false}});
beforeEach(() => {localStorage.clear(); request.mockReset(); vi.spyOn(window, 'confirm').mockReturnValue(true);});
afterEach(cleanup);

it.each(['publish', 'schedule', 'access'] as const)('%s confirms the exact rejected request despite later local typing', async action => {
  const path = `/admin/contents/c1/${action}`;
  let attempts = 0;
  request.mockImplementation(async (url, options) => {
    if (url.endsWith('/categories') || url.endsWith('/tags')) return {data: {items: [], revision: 'collection-r1'}} as never;
    if (options?.method === 'PATCH') return {data: {revision: 'r2', workingCopy: {bodyMarkdown: 'new local body', publishedAt: '2026-12-02T11:00:00+08:00'}}} as never;
    if (url === path && options?.method !== 'GET') {
      if (++attempts === 1) throw new ApiError(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', '需要确认媒体', {media: [{id: 'm1', publicReasons: [{role: 'cover', contentId: 'c2'}]}]});
      return {data: {revision: 'r3'}} as never;
    }
    if (url === '/admin/contents/c1') return {data: {...initial(), revision: 'r3'}} as never;
    throw new Error(`Unexpected test request ${url}`);
  });
  render(<ContentEditor initial={initial()} />);
  const body = await screen.findByLabelText('正文（Markdown）') as HTMLTextAreaElement;
  if (action === 'publish') fireEvent.click(screen.getByRole('button', {name: '立即发布'}));
  if (action === 'schedule') {
    fireEvent.change(screen.getByLabelText('计划时间（北京时间）'), {target: {value: '2026-12-10T12:30'}});
    fireEvent.click(screen.getByRole('button', {name: '创建计划'}));
  }
  if (action === 'access') {
    fireEvent.change(screen.getByLabelText('访问方式'), {target: {value: 'password'}});
    fireEvent.change(screen.getByLabelText('设置密码'), {target: {value: 'original-password'}});
    fireEvent.click(screen.getByLabelText('我了解此前已公开、下载或传播的内容无法收回'));
    fireEvent.submit(screen.getByRole('button', {name: '保存访问设置'}).closest('form')!);
  }
  const confirm = await screen.findByRole('button', {name: '我已了解，确认这些媒体并重新提交'});
  expect(body.matches(':disabled')).toBe(true);
  expect(screen.getByLabelText('选择图片或附件').matches(':disabled')).toBe(true);
  const first = request.mock.calls.find(([url]) => url === path)![1]!;
  // Synthetic events deliberately bypass the disabled UI to verify the frozen
  // request also survives a future internal/programmatic edit path.
  fireEvent.change(body, {target: {value: 'new local body'}});
  fireEvent.change(screen.getByLabelText(/发布日期（北京时间，可补录）/), {target: {value: '2026-12-02T11:00'}});
  if (action === 'schedule') fireEvent.change(screen.getByLabelText('计划时间（北京时间）'), {target: {value: '2026-12-11T13:00'}});
  if (action === 'access') fireEvent.change(screen.getByLabelText('设置密码'), {target: {value: 'later-password'}});
  expect(body.value).toBe('new local body');
  fireEvent.click(confirm);
  await waitFor(() => expect(attempts).toBe(2));
  const second = request.mock.calls.filter(([url]) => url === path)[1][1]!;
  expect(second.method).toBe(first.method);
  expect(second.revision).toBe('r1');
  expect(second.idempotencyKey).toBe(first.idempotencyKey);
  expect(second.body).toEqual({...first.body as object, confirmPublicMediaIds: ['m1']});
  expect(request.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
  expect((screen.getByLabelText('正文（Markdown）') as HTMLTextAreaElement).value).toBe('new local body');
});
