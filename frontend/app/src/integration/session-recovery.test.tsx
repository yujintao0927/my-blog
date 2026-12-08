import React from 'react';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {AdminShell} from '@/components/admin-shell';
import {ContentEditor} from '@/features/editor/content-editor';
import {setCsrfToken} from '@/lib/api';
import type {EditableContent} from '@/lib/types';

vi.mock('next/navigation', () => ({usePathname: () => '/admin/contents/c1/edit', useRouter: () => ({replace: vi.fn(), refresh: vi.fn()})}));
vi.mock('next/link', () => ({default: ({href, children, ...props}: React.ComponentProps<'a'>) => <a href={href} {...props}>{children}</a>}));
afterEach(() => {cleanup(); vi.unstubAllGlobals(); localStorage.clear(); setCsrfToken();});

it('persists the latest text before a real API 401 unmounts the editor and offers recovery after a new verified session', async () => {
  localStorage.clear();
  const initial: EditableContent = {id: 'c1', type: 'note', revision: 'r1', status: 'draft', accessMode: 'public', hasPassword: false,
    hasUnpublishedChanges: false, workingCopy: {bodyMarkdown: '服务器旧正文'}};
  const writes = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (input: string, options: RequestInit = {}) => {
    if (input === '/api/v1/admin/session') return Response.json({data: {administrator: {username: 'fixture-owner'}, csrfToken: 'test-csrf'}});
    if (input === '/api/v1/admin/categories' || input === '/api/v1/admin/tags') return Response.json({data: {items: [], revision: 'collection-r1'}});
    if (input === '/api/v1/admin/contents/c1' && options.method === 'PATCH') {
      writes(JSON.parse(String(options.body)));
      return Response.json({error: {code: 'SESSION_EXPIRED', message: '登录已过期'}}, {status: 401});
    }
    throw new Error(`Unexpected recovery request: ${input}`);
  }));
  const page = (key: number) => <AdminShell key={key}><ContentEditor initial={initial} /></AdminShell>;
  const view = render(page(1));
  fireEvent.change(await screen.findByLabelText('正文（Markdown）'), {target: {value: '未满三秒、尚未保存的最新文字'}});
  expect(localStorage.getItem('my-blog:editing:c1')).toContain('未满三秒、尚未保存的最新文字');
  fireEvent.click(screen.getByRole('button', {name: '保存修改稿'}));
  await waitFor(() => expect(screen.queryByLabelText('正文（Markdown）')).toBe(null));
  expect(writes).toHaveBeenCalledExactlyOnceWith({workingCopy: {bodyMarkdown: '未满三秒、尚未保存的最新文字'}});
  expect(localStorage.getItem('my-blog:editing:c1')).toContain('未满三秒、尚未保存的最新文字');
  // A fresh successful session check simulates returning from login; no fake production login is added.
  view.rerender(page(2));
  expect(await screen.findByRole('heading', {name: '发现浏览器恢复稿'})).toBeDefined();
  expect(writes).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', {name: '恢复本地文字'}));
  // Recovery publishes an external-store update from an async click handler.
  // Observe the committed UI, while retaining the exact recovered-text assertion.
  await waitFor(() => expect((screen.getByLabelText('正文（Markdown）') as HTMLTextAreaElement).value).toBe('未满三秒、尚未保存的最新文字'));
});
