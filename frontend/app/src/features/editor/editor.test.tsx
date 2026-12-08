import React from 'react';
import {renderToString} from 'react-dom/server';
import {act, cleanup, fireEvent, render, renderHook, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {api, ApiError} from '@/lib/api';
import type {EditableContent} from '@/lib/types';
import {ContentEditor} from './content-editor';
import {CopyFields} from './fields';
import {publicMedia, beijingDate, beijingInput, saveCopy} from './contracts';
import {useUploads, uploadsReady} from './uploads';
import {useEditor, useLeaveWarning} from './use-editor';
import {restoreVersion} from './history';
import {restoreTrash} from '@/app/admin/trash/page';

const navigation = vi.hoisted(() => ({push: vi.fn(), replace: vi.fn()}));
vi.mock('next/navigation', () => ({useRouter: () => navigation, useParams: () => ({id: 'c1'})}));
vi.mock('@/lib/api', async importOriginal => ({...await importOriginal<typeof import('@/lib/api')>(), api: vi.fn()}));
const request = vi.mocked(api);
const content = (): EditableContent => ({id: 'c1', type: 'note', revision: 'r1', status: 'draft', accessMode: 'public', hasPassword: false, hasUnpublishedChanges: false, workingCopy: {bodyMarkdown: '正文'}});
beforeEach(() => {
  localStorage.clear(); request.mockReset();
  navigation.push.mockReset(); navigation.replace.mockReset();
  request.mockImplementation(async path => {
    if (path === '/admin/categories') return {data: {revision: 'cats', items: [{id: 'cat1', name: '分类一'}]}} as never;
    if (path === '/admin/tags') return {data: {revision: 'tags', items: [{id: 'tag1', name: '标签一'}]}} as never;
    return {data: content()} as never;
  });
});
afterEach(() => {cleanup(); vi.useRealTimers(); vi.unstubAllGlobals();});

it('SSR renders a loading placeholder without window or browser storage', () => {
  vi.stubGlobal('window', undefined);
  try {expect(renderToString(<ContentEditor initial={content()} />)).toContain('正在加载'); expect(request).not.toHaveBeenCalled();}
  finally {vi.unstubAllGlobals();}
});
it('mounts the editor after the first client render and keeps controller/input on same-ID rerender', async () => {
  const observed: (ReturnType<typeof useEditor>['view'])[] = [];
  const initial = content();
  const hook = renderHook(({value}) => {const result = useEditor(value); observed.push(result.view); return result;}, {initialProps: {value: initial}});
  expect(observed[0]).toBeUndefined();
  await waitFor(() => expect(hook.result.current.controller).toBeDefined());
  const controller = hook.result.current.controller!;
  act(() => controller.change({bodyMarkdown: '尚未保存'}));
  hook.rerender({value: {...initial}});
  expect(hook.result.current.controller).toBe(controller); expect(hook.result.current.view?.copy.bodyMarkdown).toBe('尚未保存');
});
it('renders management category/tag collection envelopes and permits an untitled note', async () => {
  const change = vi.fn(); render(<CopyFields type="note" copy={{bodyMarkdown: 'note'}} change={change} everPublished={false} />);
  expect(await screen.findByRole('option', {name: '分类一'})).toBeTruthy();
  expect(await screen.findByLabelText('标签一')).toBeTruthy();
  const title = screen.getByLabelText('标题（可不填）') as HTMLInputElement;
  expect(title.required).toBe(false); expect(title.value).toBe('');
  fireEvent.click(screen.getByLabelText('标签一'));
  expect(change).toHaveBeenLastCalledWith({bodyMarkdown: 'note', tagIds: ['tag1']});
});
it('sends save through the shared API with only workingCopy and revision', async () => {
  await saveCopy('c1', {bodyMarkdown: 'working only'}, 'r1');
  expect(request).toHaveBeenCalledWith('/admin/contents/c1', expect.objectContaining({method: 'PATCH', revision: 'r1', body: {workingCopy: {bodyMarkdown: 'working only'}}}));
});
it('rejects incomplete public-media evidence including bare IDs, empty reasons and mixed invalid lists', () => {
  const error = (fields: Record<string, unknown>) => new ApiError(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', 'confirm', fields);
  expect(publicMedia(error({mediaIds: ['m1']}))).toEqual([]);
  expect(publicMedia(error({media: [{id: 'm1', publicReasons: []}]}))).toEqual([]);
  expect(publicMedia(error({media: [{id: 'm1', publicReasons: ['cover']}, {id: 'm2', publicReasons: []}]}))).toEqual([]);
  expect(publicMedia(error({media: [{id: 'm1', publicReasons: [{role: 'cover', contentId: 'c2'}]}]}))).toEqual([{id: 'm1', reasons: ['cover / c2']}]);
  expect(publicMedia(new ApiError(409, 'VERSION_CONFLICT', 'other', {media: [{id: 'm1', publicReasons: ['cover']}]}))).toEqual([]);
});
it('normalizes Beijing minutes and seconds with an explicit +08:00 offset', () => {
  expect(beijingDate('2026-12-09T10:15')).toBe('2026-12-09T10:15:00+08:00');
  expect(beijingDate('2026-12-09T10:15:30')).toBe('2026-12-09T10:15:30+08:00');
  expect(beijingInput('2026-12-09T02:15:00Z')).toBe('2026-12-09T10:15');
  expect(beijingDate('')).toBeUndefined(); expect(() => beijingDate('2026-12-09T10:15+08:00')).toThrow();
  expect(() => beijingDate('2026-02-30T10:15')).toThrow();
});
it('blocks publication when a selected upload fails, without ever uploading video', async () => {
  render(<ContentEditor initial={content()} />);
  const fileInput = await screen.findByLabelText('选择图片或附件');
  fireEvent.change(fileInput, {target: {files: [new File(['video'], 'clip.mp4', {type: 'video/mp4'})]}});
  expect(await screen.findByText('不支持视频上传，请在正文使用安全的外部视频链接。')).toBeTruthy();
  expect((screen.getByRole('button', {name: '立即发布'}) as HTMLButtonElement).disabled).toBe(true);
  expect(request.mock.calls.some(([path]) => path === '/admin/media' || path.endsWith('/publish'))).toBe(false);
  fireEvent.click(screen.getByRole('button', {name: '取消此上传'}));
  expect((screen.getByRole('button', {name: '立即发布'}) as HTMLButtonElement).disabled).toBe(false);
});
it('waits for server processing readiness before inserting a stable media reference', async () => {
  vi.useFakeTimers(); const insert = vi.fn();
  request.mockResolvedValueOnce({data: {id: 'm1', status: 'processing'}}).mockResolvedValueOnce({data: {id: 'm1', status: 'ready'}});
  const hook = renderHook(() => useUploads(insert));
  await act(async () => hook.result.current.add([new File(['img'], 'photo.png', {type: 'image/png'})]));
  expect(insert).not.toHaveBeenCalled(); expect(uploadsReady(hook.result.current.items)).toBe(false);
  await act(async () => {await vi.advanceTimersByTimeAsync(1500);});
  expect(insert).toHaveBeenCalledWith('![photo.png](media:m1)'); expect(uploadsReady(hook.result.current.items)).toBe(true);
});
it('turns endlessly processing uploads into a recoverable failure after 3 minutes', async () => {
  vi.useFakeTimers(); request.mockResolvedValue({data: {id: 'm1', status: 'processing'}});
  const hook = renderHook(() => useUploads(vi.fn()));
  await act(async () => hook.result.current.add([new File(['img'], 'photo.png', {type: 'image/png'})]));
  await act(async () => {await vi.advanceTimersByTimeAsync(180001);});
  expect(hook.result.current.items[0].status).toBe('failed'); expect(hook.result.current.items[0].error).toContain('超过 3 分钟');
  act(() => hook.result.current.remove(hook.result.current.items[0])); expect(uploadsReady(hook.result.current.items)).toBe(true);
});
it('preserves editor text when upload network requests fail', async () => {
  request.mockImplementation(async path => {if (path === '/admin/media') throw new TypeError('network'); return {data: {items: [], revision: 'r1'}} as never;});
  render(<ContentEditor initial={content()} />);
  const body = await screen.findByLabelText('正文（Markdown）') as HTMLTextAreaElement;
  fireEvent.change(body, {target: {value: 'important local text'}});
  fireEvent.change(screen.getByLabelText('选择图片或附件'), {target: {files: [new File(['img'], 'photo.png', {type: 'image/png'})]}});
  expect(await screen.findByText('network')).toBeTruthy(); expect(body.value).toBe('important local text');
  expect((screen.getByRole('button', {name: '立即发布'}) as HTMLButtonElement).disabled).toBe(true);
});
it('history and trash restore call only restore endpoints and never publish', async () => {
  const restored = {...content(), status: 'draft' as const}; request.mockResolvedValue({data: restored});
  expect((await restoreVersion('c1', 'v1', 'r1')).status).toBe('draft');
  expect((await restoreTrash('c1', 'r2')).status).toBe('draft');
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/admin/contents/c1/versions/v1/restore', '/admin/trash/c1/restore']);
  expect(request.mock.calls.every(([, options]) => options?.method === 'POST' && options?.revision && options?.idempotencyKey)).toBe(true);
});
it('warns on beforeunload and cancels an internal anchor navigation with unsaved work', () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  renderHook(() => useLeaveWarning(true));
  const unload = new Event('beforeunload', {cancelable: true}); window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(true);
  const anchor = document.createElement('a'); anchor.href = '/admin/contents'; document.body.append(anchor);
  const click = new MouseEvent('click', {bubbles: true, cancelable: true}); anchor.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true); expect(window.confirm).toHaveBeenCalled(); anchor.remove();
});
it('saves published edits first, then explicitly publishes the saved revision while preserving the old publication date', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const published: EditableContent = {...content(), status: 'published', liveVersion: {id: 'live-old', publishedAt: '2020-01-01T10:00:00+08:00'}};
  request.mockImplementation(async (path, options) => {
    if (path.endsWith('/links')) return {data: {canonicalSlug: 'old', aliases: [], revision: 'r1'}} as never;
    if (path.endsWith('/categories') || path.endsWith('/tags')) return {data: {items: [], revision: 'r1'}} as never;
    if (options?.method === 'PATCH') return {data: {revision: 'r2', workingCopy: {bodyMarkdown: 'new working copy'}, hasUnpublishedChanges: true}} as never;
    if (path.endsWith('/publish')) return {data: {status: 'published', revision: 'r3'}} as never;
    return {data: {...published, revision: 'r3', workingCopy: {bodyMarkdown: 'new working copy'}, liveVersion: {id: 'live-new', publishedAt: published.liveVersion!.publishedAt}}} as never;
  });
  render(<ContentEditor initial={published} />);
  fireEvent.change(await screen.findByLabelText('正文（Markdown）'), {target: {value: 'new working copy'}});
  expect(screen.getByText(/修改尚未发布，访客继续看到原版本/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: '更新发布'}));
  await waitFor(() => expect(request.mock.calls.some(([path]) => path.endsWith('/publish'))).toBe(true));
  const writes = request.mock.calls.filter(([, options]) => options?.method === 'PATCH' || options?.method === 'POST');
  expect(writes[0][1]).toMatchObject({method: 'PATCH', revision: 'r1', body: {workingCopy: {bodyMarkdown: 'new working copy'}}});
  expect(writes[1][1]).toMatchObject({method: 'POST', revision: 'r2', body: {revision: 'r2', publishedAt: '2020-01-01T10:00:00+08:00'}});
  expect(writes[1][1]?.idempotencyKey).toBeTruthy();
});
it('requires an explicit public-media confirmation and locks the request snapshot until confirmed or cancelled', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true); let attempts = 0;
  request.mockImplementation(async (path, options) => {
    if (path.endsWith('/categories') || path.endsWith('/tags')) return {data: {items: [], revision: 'r1'}} as never;
    if (path.endsWith('/links')) return {data: {canonicalSlug: 'note-c1', aliases: [], revision: 'r2'}} as never;
    if (path.endsWith('/publish')) {
      attempts++;
      if (attempts === 1) throw new ApiError(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', '需要确认', {media: [{id: 'm1', publicReasons: [{role: 'cover', contentId: 'c2'}]}]});
      return {data: {status: 'published', revision: 'r2'}} as never;
    }
    return {data: {...content(), status: 'published', revision: 'r2'}} as never;
  });
  render(<ContentEditor initial={content()} />); await screen.findByLabelText('正文（Markdown）');
  fireEvent.click(screen.getByRole('button', {name: '立即发布'}));
  const confirmMedia = await screen.findByRole('button', {name: '我已了解，确认这些媒体并重新提交'});
  expect(screen.getByText('m1：cover / c2')).toBeTruthy(); expect(attempts).toBe(1);
  expect(screen.getByLabelText('正文（Markdown）').matches(':disabled')).toBe(true);
  fireEvent.click(confirmMedia); await waitFor(() => expect(attempts).toBe(2));
  const posts = request.mock.calls.filter(([path]) => path.endsWith('/publish'));
  expect(posts[1][1]?.body).toEqual({...posts[0][1]?.body as object, confirmPublicMediaIds: ['m1']});
});
it('never stores an access password in the browser recovery snapshot', async () => {
  render(<ContentEditor initial={content()} />); await screen.findByLabelText('正文（Markdown）');
  fireEvent.change(screen.getByLabelText('访问方式'), {target: {value: 'password'}});
  fireEvent.change(screen.getByLabelText('设置密码'), {target: {value: 'not-in-recovery-123'}});
  fireEvent.change(screen.getByLabelText('正文（Markdown）'), {target: {value: 'recoverable body'}});
  const snapshot = localStorage.getItem('my-blog:editing:c1');
  expect(snapshot).toContain('recoverable body'); expect(snapshot).not.toContain('not-in-recovery-123'); expect(snapshot).not.toContain('password');
});
it('preview waits for the saved revision and uses only the admin preview endpoint without public reads', async () => {
  request.mockImplementation(async (path, options) => {
    if (path.endsWith('/categories') || path.endsWith('/tags')) return {data: {items: [], revision: 'r1'}} as never;
    if (options?.method === 'PATCH') return {data: {revision: 'r2', workingCopy: {bodyMarkdown: 'fresh'}}} as never;
    if (path.endsWith('/preview')) return {data: {bodyMarkdown: '服务器保存版正文'}} as never;
    return {data: content()} as never;
  });
  render(<ContentEditor initial={content()} />);
  fireEvent.change(await screen.findByLabelText('正文（Markdown）'), {target: {value: 'fresh'}});
  fireEvent.click(screen.getByRole('button', {name: '预览'}));
  expect(await screen.findByText('服务器保存版正文')).toBeTruthy();
  const writes = request.mock.calls.filter(([, options]) => options?.method);
  expect(writes.map(([path]) => path)).toEqual(['/admin/contents/c1', '/admin/contents/c1/preview']);
  expect(writes[1][1]).toMatchObject({method: 'POST', revision: 'r2', body: {revision: 'r2'}});
  expect(request.mock.calls.some(([path]) => !path.startsWith('/admin/'))).toBe(false);
  fireEvent.click(screen.getByRole('button', {name: '编辑', pressed: false}));
  expect((screen.getByLabelText('正文（Markdown）') as HTMLTextAreaElement).value).toBe('fresh');
});
it('pasted images and dropped attachments enter the same upload queue and insert stable references', async () => {
  let uploads = 0;
  request.mockImplementation(async (path, options) => {
    if (path === '/admin/media' && options?.method === 'POST') return {data: {id: `m${++uploads}`, status: 'ready'}} as never;
    return {data: {items: [], revision: 'r1'}} as never;
  });
  render(<ContentEditor initial={content()} />);
  const textarea = await screen.findByLabelText('正文（Markdown）') as HTMLTextAreaElement;
  fireEvent.paste(textarea, {clipboardData: {files: [new File(['image'], 'pasted.png', {type: 'image/png'})]}});
  await waitFor(() => expect(textarea.value).toContain('![pasted.png](media:m1)'));
  fireEvent.drop(textarea, {dataTransfer: {files: [new File(['pdf'], 'dropped.pdf', {type: 'application/pdf'})]}});
  await waitFor(() => expect(textarea.value).toContain('[dropped.pdf](media:m2)'));
  expect(uploads).toBe(2);
  expect(request.mock.calls.filter(([path]) => path === '/admin/media').every(([, options]) => options?.body instanceof FormData && options.idempotencyKey)).toBe(true);
});
it('copies recovered conflicting text into a new draft before navigating, without publishing or copying lifecycle state', async () => {
  localStorage.setItem('my-blog:editing:c1', JSON.stringify({revision: 'older', workingCopy: {bodyMarkdown: 'conflicting recovery'}}));
  request.mockImplementation(async (path, options) => {
    if (path === '/admin/contents' && options?.method === 'POST') return {data: {...content(), id: 'new-draft'}} as never;
    return {data: {items: [], revision: 'r1'}} as never;
  });
  render(<ContentEditor initial={content()} />);
  fireEvent.click(await screen.findByRole('button', {name: '恢复本地文字'}));
  fireEvent.click(await screen.findByRole('button', {name: '将当前文字另存新草稿'}));
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith('/admin/contents/new-draft/edit'));
  const writes = request.mock.calls.filter(([, options]) => options?.method === 'POST');
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe('/admin/contents');
  expect(writes[0][1]?.body).toEqual({type: 'note', workingCopy: {bodyMarkdown: 'conflicting recovery'}});
  expect(localStorage.getItem('my-blog:editing:c1')).toBeNull();
});
it('blocks publication for an invalid date while still allowing valid body text to be saved', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  request.mockImplementation(async (path, options) => {
    if (options?.method === 'PATCH') return {data: {revision: 'r2', workingCopy: {bodyMarkdown: 'valid body'}}} as never;
    return {data: {items: [], revision: 'r1'}} as never;
  });
  render(<ContentEditor initial={content()} />);
  const body = await screen.findByLabelText('正文（Markdown）');
  const date = screen.getByLabelText(/发布日期（北京时间，可补录）/) as HTMLInputElement;
  date.type = 'text';
  fireEvent.change(date, {target: {value: '2026-02-30T10:15'}});
  fireEvent.change(body, {target: {value: 'valid body'}});
  fireEvent.click(screen.getByRole('button', {name: '立即发布'}));
  expect(await screen.findByText(/请先修正发布日期的字段错误/)).toBeTruthy();
  expect(request.mock.calls.some(([path]) => path.endsWith('/publish'))).toBe(false);
  fireEvent.click(screen.getByRole('button', {name: '保存修改稿'}));
  await waitFor(() => expect(request.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(true));
  const saved = request.mock.calls.find(([, options]) => options?.method === 'PATCH');
  expect(saved?.[1]?.body).toEqual({workingCopy: {bodyMarkdown: 'valid body'}});
});
