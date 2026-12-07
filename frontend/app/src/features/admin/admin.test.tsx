import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, setCsrfToken } from '@/lib/api';
import { DRAFT_PREFIX } from '@/lib/drafts';
import type { PublicSite } from '@/lib/site-profile-contracts';
import { publicMediaFrom, useWrite } from './common';
import { MediaForm, validateFile } from './media';
import { ProfileForm, type Profile } from './profile';
import { SettingsPage } from './settings';
import { checkUsable, downloadExport, MaintenancePage, OperationStatus, RestorePanel, restoreBackup, type RestoreCheck } from './maintenance';
import { OrganizationPage } from './organization';
import { SeriesPage } from './series';
import { changePassword } from './account';
import { auditDetails } from './audit';

vi.mock('next/navigation', () => ({useRouter: () => ({replace: vi.fn(), refresh: vi.fn()})}));
const ok = (data: unknown) => Response.json({data});
const failure = (status: number, code: string, message: string, fields = {}) => Response.json({error: {code, message, fields}}, {status});
beforeEach(() => {setCsrfToken('test-csrf');});
afterEach(() => {cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear(); setCsrfToken();});
function WriteHarness({multipart = false, revision = 'r1'}: {multipart?: boolean; revision?: string}) {
  const write = useWrite(); const [title, setTitle] = React.useState('原稿');
  return <><input aria-label="标题" value={title} onChange={e => setTitle(e.target.value)} />{write.feedback}<button onClick={() => void write.execute('/admin/site', {method: 'PATCH', revision, idempotencyKey: 'initial-write-key', body: multipart ? new FormData() : {title}}, () => {})}>保存</button></>;
}
describe('admin mutations', () => {
  it('requires a specific 409 code and actual reasons for every media ID', () => {
    expect(publicMediaFrom(new ApiError(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', 'confirm', {mediaIds: ['unknown']}))).toBeUndefined();
    expect(publicMediaFrom(new ApiError(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', 'confirm', {media: [{id: 'a', publicReasons: []}]}))).toBeUndefined();
    expect(publicMediaFrom(new ApiError(422, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', 'confirm', {media: [{id: 'a', publicReasons: ['cover']}]}))).toBeUndefined();
  });
  it('shows actual IDs and reasons and retries only on explicit confirmation with frozen form and If-Match', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(failure(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', '需要确认', {media: [{id: 'm1', publicReasons: [{role: 'cover', contentId: 'c1'}]}]})).mockResolvedValueOnce(ok({revision: 'r2'})); vi.stubGlobal('fetch', fetcher);
    render(<WriteHarness />); fireEvent.click(screen.getByText('保存'));
    await screen.findByText('m1'); expect(screen.getByText('cover / c1')).toBeTruthy(); expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('标题'), {target: {value: '新输入'}}); fireEvent.click(screen.getByText('确认以上 ID 的公开用途并提交'));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const options = fetcher.mock.calls[1][1]; expect(JSON.parse(options.body)).toEqual({title: '原稿', confirmPublicMediaIds: ['m1']}); expect(new Headers(options.headers).get('If-Match')).toBe('"r1"');
    const initialHeaders = new Headers(fetcher.mock.calls[0][1].headers); const confirmedHeaders = new Headers(options.headers);
    expect(initialHeaders.get('X-CSRF-Token')).toBe('test-csrf'); expect(confirmedHeaders.get('X-CSRF-Token')).toBe('test-csrf'); expect(initialHeaders.get('Idempotency-Key')).toBe('initial-write-key'); expect(confirmedHeaders.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/); expect(confirmedHeaders.get('Idempotency-Key')).not.toBe(initialHeaders.get('Idempotency-Key'));
    await screen.findByText('操作已由服务器确认。');
  });
  it('refuses writes without a revision before contacting the transport', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); render(<WriteHarness revision="" />); fireEvent.click(screen.getByText('保存')); await screen.findByText('服务未返回版本号，请重新加载，不能覆盖未知版本。'); expect(fetcher).not.toHaveBeenCalled(); expect(screen.queryByText('操作已由服务器确认。')).toBeNull();
  });
  it('does not offer a public media retry for multipart data', async () => {
    const fetcher = vi.fn().mockResolvedValue(failure(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', '需要确认', {media: [{id: 'm1', publicReasons: ['cover']}]})); vi.stubGlobal('fetch', fetcher);
    render(<WriteHarness multipart />); fireEvent.click(screen.getByText('保存')); await screen.findByText('需要确认'); expect(screen.queryByText('确认以上 ID 的公开用途并提交')).toBeNull(); expect(fetcher).toHaveBeenCalledOnce();
  });
  it('preserves conflict errors and input, never reports success or retries', async () => {
    const fetcher = vi.fn().mockResolvedValue(failure(409, 'VERSION_CONFLICT', '版本冲突')); vi.stubGlobal('fetch', fetcher); render(<WriteHarness />); fireEvent.click(screen.getByText('保存')); await screen.findByText('版本冲突'); expect((screen.getByLabelText('标题') as HTMLInputElement).value).toBe('原稿'); expect(screen.queryByText('操作已由服务器确认。')).toBeNull(); expect(fetcher).toHaveBeenCalledOnce();
  });
  it('offers confirmation for a safe string reason from the agreed fields.media shape', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(failure(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', '需要确认', {media: [{id: 'm-string', publicReasons: ['用于公开站点图标']}]})));
    render(<WriteHarness />); fireEvent.click(screen.getByText('保存')); await screen.findByText('用于公开站点图标'); expect(screen.getByText('m-string')).toBeTruthy(); expect(screen.getByText('确认以上 ID 的公开用途并提交')).toBeTruthy();
  });
  it.each([
    {mediaIds: ['m-unknown']},
    {media: [{id: 'm-empty', publicReasons: []}]},
    {media: [{id: 'm-invalid', publicReasons: [{role: ''}]}]},
    {media: [{id: 'm-valid', publicReasons: ['公开封面']}, {id: 'm-partial', publicReasons: []}]},
  ])('blocks the entire confirmation UI for incomplete media evidence %#', async fields => {
    const fetcher = vi.fn().mockResolvedValue(failure(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', '需要确认', fields)); vi.stubGlobal('fetch', fetcher);
    render(<WriteHarness />); fireEvent.click(screen.getByText('保存')); await screen.findByText('公开媒体确认材料不完整，已阻止确认。请核对服务器返回的实际 ID 及公开原因。'); expect(screen.queryByText('确认以上 ID 的公开用途并提交')).toBeNull(); expect((screen.getByLabelText('标题') as HTMLInputElement).value).toBe('原稿'); expect(fetcher).toHaveBeenCalledOnce();
  });
});
describe('media restrictions and referenced delete', () => {
  it('requires policy, rejects video, size and unsupported MIME', () => {
    const policy = {allowedMimeTypes: ['image/png', 'application/pdf'], maxBytes: 4};
    expect(validateFile(new File(['v'], 'v.mp4', {type: 'video/mp4'}), policy)).toContain('不支持视频');
    expect(validateFile(new File(['x'], 'x.png', {type: 'image/png'}))).toContain('未提供完整');
    expect(validateFile(new File(['12345'], 'x.png', {type: 'image/png'}), policy)).toContain('超过');
    expect(validateFile(new File(['x'], 'x.exe', {type: 'application/octet-stream'}), policy)).toContain('不接受');
    expect(validateFile(new File(['x'], 'x.pdf', {type: 'application/pdf'}), policy)).toBeUndefined();
  });
  it('requires reference acknowledgement and exact ID for delete', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, {status: 204})); vi.stubGlobal('fetch', fetcher); const done = vi.fn();
    render(<MediaForm initial={{id: 'm1', revision: 'r1', status: 'ready', references: [{contentId: 'c1', role: 'body'}]}} done={done} />);
    const remove = screen.getByText('永久删除此文件') as HTMLButtonElement; expect(remove.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('输入媒体 ID m1 确认删除'), {target: {value: 'm1'}}); expect(remove.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('我已核对以上引用，确认删除会使这些引用失效')); fireEvent.click(remove);
    await waitFor(() => expect(done).toHaveBeenCalledOnce()); expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({confirmation: {mediaId: 'm1'}, confirmReferenced: true}); expect(new Headers(fetcher.mock.calls[0][1].headers).get('If-Match')).toBe('"r1"');
  });
  it('shows failed processing and prevents copying unready media', () => {render(<MediaForm initial={{id: 'm1', status: 'failed', revision: 'r1', lastError: '原图损坏'}} done={() => {}} />); expect(screen.getByRole('alert').textContent).toContain('原图损坏'); expect((screen.getByText('复制 media:m1') as HTMLButtonElement).disabled).toBe(true);});
});
describe('profile and site payloads', () => {
  it('saves independent visibility and complete reordered optional experiences', async () => {
    const consoleErrors = vi.spyOn(console, 'error');
    const initial: Profile = {revision: 'r1', fields: {nickname: '', contacts: [{label: '邮箱', value: 'a@example.test', visible: false}], socialLinks: [{label: '源码', value: 'https://example.test/source', visible: true}]}, visibility: {nickname: false, contacts: false}, experiences: [{type: 'education', organization: '学校', visible: false}, {type: 'work', organization: '单位', startDate: '2020-01', endDate: '2021-02', description: '工作说明', visible: true}], resume: {downloadEnabled: false}};
    const fetcher = vi.fn().mockResolvedValue(ok({...initial, revision: 'r2'})); vi.stubGlobal('fetch', fetcher); render(<ProfileForm initial={initial} />);
    fireEvent.click(screen.getByLabelText('公开昵称')); fireEvent.click(screen.getByLabelText('第 2 项上移')); fireEvent.click(screen.getByText('保存个人资料'));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce()); const payload = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(payload.visibility).toEqual({nickname: true, contacts: false}); expect(payload.fields.contacts[0].visible).toBe(false); expect(payload.experiences.map((row: {type: string}) => row.type)).toEqual(['work', 'education']); expect(payload.resume.downloadEnabled).toBe(false); expect(payload.revision).toBeUndefined();
    expect(payload.fields.socialLinks).toEqual([{label: '源码', value: 'https://example.test/source', visible: true}]); expect(payload.experiences[0]).toEqual({type: 'work', organization: '单位', startDate: '2020-01', endDate: '2021-02', description: '工作说明', visible: true}); expect(JSON.stringify(payload.experiences)).not.toMatch(/"title"|"period"/);
    expect(consoleErrors).not.toHaveBeenCalled();
  });
  it('site uses contentIds and ordered contract fields, excludes timeZone, defaults read counts off', async () => {
    const site = {revision: 'r1', name: '网站', description: '', navigation: [{label: '文章', url: '/articles'}], homeSections: [{id: 'projects', enabled: true, contentIds: ['p1', 'p2']}], timeZone: 'Asia/Shanghai'};
    const fetcher = vi.fn().mockImplementation((path: string, options: RequestInit) => Promise.resolve(path.includes('/admin/contents') ? ok({items: []}) : options.method === 'PATCH' ? ok({...site, revision: 'r2'}) : ok(site))); vi.stubGlobal('fetch', fetcher); render(<SettingsPage />);
    await screen.findByText('保存网站设置'); fireEvent.click(screen.getByLabelText('第 2 项上移')); fireEvent.click(screen.getByText('保存网站设置'));
    await waitFor(() => expect(fetcher.mock.calls.some(call => call[1].method === 'PATCH')).toBe(true)); const options = fetcher.mock.calls.find(call => call[1].method === 'PATCH')![1]; const payload = JSON.parse(options.body);
    expect(payload.homeSections).toEqual([{id: 'projects', enabled: true, contentIds: ['p2', 'p1']}]); expect(payload.timeZone).toBeUndefined(); expect(payload.showReadCount).toBe(false); expect(JSON.stringify(payload)).not.toContain('projectIds');
    const publicProjection: PublicSite = {homeSections: [{id: 'projects', enabled: true, items: payload.homeSections[0].contentIds.map((id: string) => ({id, type: 'project', title: id, slug: id, url: `/c/${id}`, tags: [], publishedAt: '2026-01-01T00:00:00+08:00', accessMode: 'public', locked: false}))}]};
    expect(publicProjection.homeSections?.find(section => section.id === 'projects')?.items.map(item => item.id)).toEqual(['p2', 'p1']);
  });
});
const futureCheck = (): RestoreCheck => ({backupId: 'b1', scope: ['contents', 'siteSettings', 'uploads'], warnings: ['覆盖当前数据'], confirmationToken: 'short-token', expiresAt: new Date(Date.now() + 60000).toISOString(), currentDataRevision: 'db-r1'});
describe('maintenance boundaries', () => {
  it('export requires an explicit scope and sends only documented scope and media fields', async () => {
    const fetcher = vi.fn().mockImplementation((path: string, options: RequestInit) => Promise.resolve(path.includes('/admin/backups') ? ok({items: []}) : options.method === 'POST' ? ok({operationId: 'op3', status: 'pending'}) : ok({id: 'op3', kind: 'export', status: 'pending'}))); vi.stubGlobal('fetch', fetcher); render(<MaintenancePage />);
    const create = screen.getByText('创建导出任务') as HTMLButtonElement; expect(create.disabled).toBe(true); fireEvent.click(screen.getByLabelText('短记录')); fireEvent.click(create);
    await screen.findByText('服务器操作 op3'); const options = fetcher.mock.calls.find(call => call[1].method === 'POST')![1]; expect(JSON.parse(options.body)).toEqual({types: ['note'], includeMedia: true}); expect(new Headers(options.headers).get('Idempotency-Key')).toBeTruthy(); expect(screen.queryByText('执行成功')).toBeNull();
  });
  it('expired export is not downloadable and reports authenticated download failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({id: 'op4', kind: 'export', status: 'succeeded', downloadAvailable: true, expiresAt: '2000-01-01T00:00:00Z'}))); render(<OperationStatus id="op4" exportFile />); await screen.findByText('导出包已过期，请重新创建导出。'); expect((screen.getByText('鉴权下载导出文件') as HTMLButtonElement).disabled).toBe(true);
    const expired = vi.fn(); window.addEventListener('blog:session-expired', expired); const fetcher = vi.fn().mockResolvedValue(failure(401, 'SESSION_EXPIRED', '需要重新登录')); vi.stubGlobal('fetch', fetcher); await expect(downloadExport('op4')).rejects.toMatchObject({status: 401}); expect(expired).toHaveBeenCalledOnce(); expect(fetcher.mock.calls[0][1]).toEqual({credentials: 'same-origin', cache: 'no-store'}); window.removeEventListener('blog:session-expired', expired);
  });
  it('rejects expired tokens before any restore request', async () => {
    const check = {...futureCheck(), expiresAt: new Date(Date.now() - 1).toISOString()}; const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); expect(checkUsable(check, 'b1')).toBe(false); await expect(restoreBackup(check)).rejects.toThrow('已过期'); expect(fetcher).not.toHaveBeenCalled();
  });
  it('requires password check then scope acknowledgement and final confirmation; submits If-Match and polls failed 202', async () => {
    const check = futureCheck();
    const fetcher = vi.fn().mockResolvedValueOnce(ok(check)).mockResolvedValueOnce(ok({operationId: 'op1', status: 'pending'})).mockResolvedValueOnce(ok({id: 'op1', kind: 'restore', status: 'failed', lastError: '前置备份失败，未覆盖'})); vi.stubGlobal('fetch', fetcher);
    render(<RestorePanel backupId="b1" />); expect(screen.queryByText('确认覆盖并请求恢复')).toBeNull(); fireEvent.change(screen.getByLabelText('当前管理员密码'), {target: {value: 'current'}}); fireEvent.click(screen.getByText('校验密码与恢复范围')); await screen.findByText('覆盖当前数据'); expect(fetcher).toHaveBeenCalledTimes(1);
    const confirm = screen.getByText('确认覆盖并请求恢复') as HTMLButtonElement; expect(confirm.disabled).toBe(true); fireEvent.click(screen.getByLabelText('我确认覆盖以上范围，已阅读所有警告')); fireEvent.click(confirm);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({currentPassword: 'current'}); expect(new Headers(fetcher.mock.calls[0][1].headers).has('If-Match')).toBe(false); expect(fetcher.mock.calls[1][1].method).toBe('POST');
    await screen.findByText('执行失败'); expect(screen.getByText('前置备份失败，未覆盖')).toBeTruthy(); expect(screen.queryByText('执行成功')).toBeNull(); expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({confirmationToken: 'short-token', confirmOverwrite: true}); expect(new Headers(fetcher.mock.calls[1][1].headers).get('If-Match')).toBe('"db-r1"'); expect(fetcher.mock.calls[0][0]).toContain('/restore-check'); expect(fetcher.mock.calls[2][0]).toContain('/operations/op1');
  });
  it('disables second confirmation when server token expires', async () => {
    const check = {...futureCheck(), expiresAt: new Date(Date.now() + 3000).toISOString()}; vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(check))); render(<RestorePanel backupId="b1" />); fireEvent.change(screen.getByLabelText('当前管理员密码'), {target: {value: 'current'}}); fireEvent.click(screen.getByText('校验密码与恢复范围')); await screen.findByText('第二步：核对覆盖范围'); fireEvent.click(screen.getByLabelText('我确认覆盖以上范围，已阅读所有警告')); vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 4000); await waitFor(() => expect((screen.getByText('确认覆盖并请求恢复') as HTMLButtonElement).disabled).toBe(true), {timeout: 2000});
  });
  it('never retries an ambiguous dangerous write', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(ok(futureCheck())).mockRejectedValueOnce(new TypeError('网络中断')); vi.stubGlobal('fetch', fetcher); render(<RestorePanel backupId="b1" />); fireEvent.change(screen.getByLabelText('当前管理员密码'), {target: {value: 'current'}}); fireEvent.click(screen.getByText('校验密码与恢复范围')); await screen.findByText('第二步：核对覆盖范围'); fireEvent.click(screen.getByLabelText('我确认覆盖以上范围，已阅读所有警告')); fireEvent.click(screen.getByText('确认覆盖并请求恢复')); await screen.findByText('网络中断'); expect(screen.queryByText('确认覆盖并请求恢复')).toBeNull(); expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('pending export is not successful or downloadable; shows failed poll and missing media', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(ok({id: 'op2', kind: 'export', status: 'pending'})).mockResolvedValueOnce(ok({id: 'op2', kind: 'export', status: 'failed', lastError: '媒体丢失', missingMediaIds: ['missing']})); vi.stubGlobal('fetch', fetcher); render(<OperationStatus id="op2" exportFile />); await screen.findByText('已受理，等待执行'); expect((screen.getByText('鉴权下载导出文件') as HTMLButtonElement).disabled).toBe(true); await screen.findByText('执行失败', {}, {timeout: 3500}); expect(screen.getByText('执行失败')).toBeTruthy(); expect(screen.getByText('缺失媒体：missing')).toBeTruthy(); expect(screen.queryByText('执行成功')).toBeNull();
  });
});
describe('organization and mixed series', () => {
  it('loads category and tag collections without pagination query parameters', async () => {
    const fetcher = vi.fn().mockImplementation((path: string) => Promise.resolve(path.includes('/curation') ? ok({revision: 'r1', featuredIds: [], pinnedByType: {article: [], note: [], project: []}}) : ok({items: [], revision: 'r1'})));
    vi.stubGlobal('fetch', fetcher); render(<OrganizationPage />); await screen.findByText('保存全部精选与置顶顺序');
    expect(fetcher.mock.calls.filter(call => /\/(categories|tags)/.test(call[0])).map(call => call[0])).toEqual(['/api/v1/admin/categories', '/api/v1/admin/tags']);
  });
  it('blocks a nonexistent series cover and keeps form input after a failed lookup', async () => {
    const fetcher = vi.fn().mockImplementation((path: string) => Promise.resolve(path.includes('/media/') ? failure(404, 'NOT_FOUND', '封面文件不存在') : ok({items: []})));
    vi.stubGlobal('fetch', fetcher); render(<SeriesPage />); fireEvent.click(screen.getByText('新建专题')); fireEvent.change(screen.getByLabelText('专题名称'), {target: {value: '保留的专题名'}}); fireEvent.change(screen.getByLabelText('封面媒体 ID'), {target: {value: 'missing'}});
    await screen.findByText('封面文件不存在'); expect((screen.getByText('保存专题资料') as HTMLButtonElement).disabled).toBe(true); expect((screen.getByLabelText('专题名称') as HTMLInputElement).value).toBe('保留的专题名'); expect(fetcher.mock.calls.some(call => call[1]?.method === 'POST')).toBe(false);
  });
  it('previews a ready image cover and requires explicit public reuse confirmation before saving series', async () => {
    const fetcher = vi.fn().mockImplementation((path: string, options: RequestInit) => {
      if (path.includes('/media/m-cover')) return Promise.resolve(ok({id: 'm-cover', status: 'ready', mime: 'image/png'}));
      if (options.method === 'POST') {
        const body = JSON.parse(options.body as string);
        return Promise.resolve(body.confirmPublicMediaIds ? ok({id: 's1', revision: 'r1', name: '专题', visible: false}) : failure(409, 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED', '封面需要公开确认', {media: [{id: 'm-cover', publicReasons: [{role: 'series-cover'}]}]}));
      }
      return Promise.resolve(ok({items: []}));
    });
    vi.stubGlobal('fetch', fetcher); render(<SeriesPage />); fireEvent.click(screen.getByText('新建专题')); fireEvent.change(screen.getByLabelText('专题名称'), {target: {value: '专题'}}); fireEvent.change(screen.getByLabelText('封面媒体 ID'), {target: {value: 'm-cover'}});
    const preview = await screen.findByAltText('专题封面预览'); expect(preview.getAttribute('src')).toBe('/api/v1/media/m-cover/file'); fireEvent.click(screen.getByText('保存专题资料')); await screen.findByText('series-cover'); expect(fetcher.mock.calls.filter(call => call[1].method === 'POST')).toHaveLength(1);
    fireEvent.click(screen.getByText('确认以上 ID 的公开用途并提交')); await waitFor(() => expect(fetcher.mock.calls.filter(call => call[1].method === 'POST')).toHaveLength(2)); const options = fetcher.mock.calls.filter(call => call[1].method === 'POST')[1][1]; expect(JSON.parse(options.body as string)).toEqual({name: '专题', coverMediaId: 'm-cover', intro: '', visible: false, confirmPublicMediaIds: ['m-cover']});
  });
  it('preserves distinct complete featured and per-type pinned orders with revision', async () => {
    const curation = {revision: 'r1', featuredIds: ['a', 'b'], pinnedByType: {article: ['a'], note: ['n'], project: ['p']}};
    const fetcher = vi.fn().mockImplementation((path: string, options: RequestInit) => Promise.resolve(path.includes('/curation') ? ok(options.method === 'PUT' ? {...curation, revision: 'r2'} : curation) : ok({items: [], revision: 'r1'}))); vi.stubGlobal('fetch', fetcher); render(<OrganizationPage />); await screen.findByText('保存全部精选与置顶顺序'); fireEvent.click(screen.getAllByLabelText('第 2 项上移')[0]); fireEvent.click(screen.getByText('保存全部精选与置顶顺序'));
    await waitFor(() => expect(fetcher.mock.calls.some(call => call[1].method === 'PUT')).toBe(true)); const options = fetcher.mock.calls.find(call => call[1].method === 'PUT')![1]; expect(JSON.parse(options.body)).toEqual({featuredIds: ['b', 'a'], pinnedByType: curation.pinnedByType}); expect(new Headers(options.headers).get('If-Match')).toBe('"r1"');
  });
  it('series reordering and removal save associations without mutating member content', async () => {
    const series = {id: 's1', revision: 'r1', name: '混合专题', visible: true, slug: 'mixed', members: [{contentId: 'a', type: 'article'}, {contentId: 'n', type: 'note'}, {contentId: 'p', type: 'project'}]};
    const fetcher = vi.fn().mockImplementation((path: string, options: RequestInit) => Promise.resolve(path.endsWith('/members') ? ok({members: [{contentId: 'p'}, {contentId: 'a'}], revision: 'r2'}) : path.includes('/contents') ? ok({items: []}) : path.includes('/series/s1') ? ok(series) : ok({items: [series]}))); vi.stubGlobal('fetch', fetcher); render(<SeriesPage />); fireEvent.click(await screen.findByText('编辑 混合专题')); await screen.findByText('保存成员顺序'); fireEvent.click(screen.getByLabelText('第 3 项上移')); fireEvent.click(screen.getByLabelText('第 2 项上移')); fireEvent.click(screen.getAllByText('移除')[2]); fireEvent.click(screen.getByText('保存成员顺序'));
    await waitFor(() => expect(fetcher.mock.calls.some(call => call[1].method === 'PUT')).toBe(true)); const writes = fetcher.mock.calls.filter(call => call[1].method === 'PUT'); expect(writes).toHaveLength(1); expect(writes[0][0]).toBe('/api/v1/admin/series/s1/members'); expect(JSON.parse(writes[0][1].body)).toEqual({contentIds: ['p', 'a']});
  });
});
describe('account and audit', () => {
  it('cleans drafts, clears CSRF and dispatches session expiration only after server revocation', async () => {
    localStorage.setItem(`${DRAFT_PREFIX}one`, 'draft'); localStorage.setItem('unrelated', 'keep'); const expired = vi.fn(); window.addEventListener('blog:session-expired', expired);
    const fetcher = vi.fn().mockResolvedValueOnce(ok({sessionsRevoked: true})).mockResolvedValueOnce(ok({csrfToken: 'new'})).mockResolvedValueOnce(ok({})); vi.stubGlobal('fetch', fetcher); await changePassword('old', 'new'); expect(localStorage.getItem(`${DRAFT_PREFIX}one`)).toBeNull(); expect(localStorage.getItem('unrelated')).toBe('keep'); expect(expired).toHaveBeenCalledOnce();
    await api('/admin/exports', {method: 'POST', body: {types: ['article']}}); expect(fetcher.mock.calls[1][0]).toBe('/api/v1/admin/session'); expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({currentPassword: 'old', newPassword: 'new'}); window.removeEventListener('blog:session-expired', expired);
  });
  it('failed password change retains drafts and session', async () => {
    localStorage.setItem(`${DRAFT_PREFIX}one`, 'draft'); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(failure(403, 'REAUTH_FAILED', '当前密码错误'))); await expect(changePassword('wrong', 'new')).rejects.toMatchObject({code: 'REAUTH_FAILED'}); expect(localStorage.getItem(`${DRAFT_PREFIX}one`)).toBe('draft');
  });
  it('does not render credential, body, or arbitrary safeDetails values', () => {expect(auditDetails({contentId: 'c1', password: 'secret', bodyMarkdown: 'private', arbitrary: 'secret', csrfToken: 'token', status: 'published'})).toEqual(['contentId: c1', 'status: published']);});
});
