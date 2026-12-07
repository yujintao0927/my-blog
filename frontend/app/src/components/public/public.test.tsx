import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { Reader } from './reader';
import { Card } from './cards';
import { Home } from './home';
import { About } from './about';
import { PublicImage } from './image';
import type { PublicMetadata } from '@/lib/public';

const card: PublicMetadata = {id: 'c1', type: 'note', slug: 'one', url: '/c/one', tags: [], publishedAt: '2026-12-07T10:00:00+08:00', accessMode: 'password', locked: true};
function json(data: unknown, status = 200, headers?: HeadersInit) {return new Response(JSON.stringify(status >= 400 ? {error: {code: status === 403 ? 'CONTENT_LOCKED' : 'FAIL', message: '请求失败'}} : {data}), {status, headers: {'Content-Type': 'application/json', ...headers}});}
let unlocked = false;
let unlockStatus = 200;
let readsStatus = 200;
let metadataGone = false;
let expiryMilliseconds = 60000;
let bodyStatus = 200;
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  unlocked = false; unlockStatus = 200; readsStatus = 200; metadataGone = false; expiryMilliseconds = 60000; bodyStatus = 200;
  fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/navigation')) return json({related: []});
    if (url.endsWith('/unlock')) {if (unlockStatus >= 400) return json(null, unlockStatus, {'Retry-After': '30'}); unlocked = true; return json({expiresAt: new Date(Date.now() + expiryMilliseconds).toISOString()});}
    if (url.endsWith('/reads')) return json({counted: true}, readsStatus);
    if (url.endsWith('/body')) return unlocked && bodyStatus === 200 ? json({...card, locked: false, bodyMarkdown: '## Saved heading\n\nSAVED BODY\n\n![private](media:secret)'}) : json(null, 403);
    return metadataGone ? json(null, 404) : json({...card, locked: !unlocked});
  });
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {cleanup(); vi.unstubAllGlobals();});
async function unlock() {fireEvent.change(screen.getByLabelText('内容密码'), {target: {value: 'entered-only'}}); fireEvent.submit(screen.getByLabelText('内容密码').closest('form')!); await act(async () => {});}
describe('public rendering', () => {
  it('locked SSR does not contain protected text or media', () => {
    const html = renderToString(<Reader metadata={card} body={{...card, bodyMarkdown: 'SECRET ![](media:hidden)'}} />);
    expect(html).not.toMatch(/SECRET|media:hidden|\/media\/hidden/); expect(html).toContain('内容密码'); expect(fetcher).not.toHaveBeenCalled();
  });
  it('readable saved Markdown is present in SSR HTML', () => {
    const html = renderToString(<Reader metadata={{...card, locked: false, accessMode: 'public'}} body={{...card, bodyMarkdown: '## Saved title\n\nServer rendered text'}} />);
    expect(html).toContain('Server rendered text'); expect(html).toContain('Saved title');
  });
  it('renders home/profile server seeds without invented biography or body', () => {
    const html = renderToString(<Home initial={{site: {data: {name: '真实站名', homeSections: [{id: 'featured', enabled: true, items: [card]}]}}, profile: {data: {nickname: '公开昵称', bio: '公开简介'}}, featured: {data: {items: [{...card, title: '真实精选'}]}}, selection: {ids: ['c1'], data: {items: [card]}}}} />);
    expect(html).toContain('公开简介'); expect(html).toContain('真实精选'); expect(html).not.toContain('软件工程大四'); expect(fetcher).not.toHaveBeenCalled();
    expect(renderToString(<About initial={{data: {nickname: '公开资料'}}} />)).toContain('公开资料');
  });
  it('untitled note does not derive title/summary from body; image failures keep placeholder', () => {
    render(<><Card card={card} /><PublicImage src="/broken.png" alt="内容封面" /></>);
    expect(screen.getByRole('link', {name: '查看短记录'}).getAttribute('href')).toBe('/c/one');
    fireEvent.error(screen.getByAltText('内容封面')); expect(screen.getByText('图片暂不可用')).toBeTruthy();
  });
  it('renders a public card when the API omits optional tags', () => {
    render(<Card card={{...card, tags: undefined} as unknown as PublicMetadata} />);
    expect(screen.getByRole('link', {name: '查看短记录'})).toBeTruthy();
  });
  it('paginates the full series directory inside the locked reader without opening members', async () => {
    const fallback = fetcher.getMockImplementation()! as (input: RequestInfo | URL) => Promise<Response>;
    fetcher.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.includes('/series/')) return fallback(input);
      const number = new URL(url, 'https://blog.test').searchParams.get('page') === '2' ? 2 : 1;
      return new Response(JSON.stringify({data: {name: '专题', items: [{...card, id: `member${number}`, slug: `member${number}`, title: `Member ${number}`}]}, page: {number, size: 100, total: 101}}));
    });
    render(<Reader metadata={{...card, series: [{id: 's1', name: '专题'}]}} />);
    await screen.findByRole('link', {name: 'Member 1'});
    expect((screen.getByRole('button', {name: '上一页'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', {name: '下一页'}));
    await screen.findByRole('link', {name: 'Member 2'});
    expect((screen.getByRole('button', {name: '下一页'}) as HTMLButtonElement).disabled).toBe(true);
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/body'))).toBe(false);
  });
  it('locked mount never requests body or reads', async () => {
    render(<Reader metadata={card} />); await waitFor(() => expect(fetcher).toHaveBeenCalled());
    expect(fetcher.mock.calls.every(([url]) => !String(url).endsWith('/body') && !String(url).endsWith('/reads'))).toBe(true);
  });
  it('unlocks via POST, refetches metadata then body and counts only opened content', async () => {
    render(<Reader metadata={card} />); await unlock();
    await screen.findByText('SAVED BODY');
    const calls = fetcher.mock.calls.map(([url]) => String(url));
    expect(calls.indexOf('/api/v1/contents/c1/unlock')).toBeLessThan(calls.indexOf('/api/v1/contents/c1/body'));
    expect(calls.filter(url => url.endsWith('/reads'))).toHaveLength(1);
    expect((screen.queryByLabelText('内容密码') as HTMLInputElement | null)?.value || '').toBe('');
  });
  it.each([403, 429])('failed unlock %s never fetches body or leaks media', async status => {
    unlockStatus = status; const {container} = render(<Reader metadata={card} />); await unlock();
    await screen.findByRole('alert'); expect(container.innerHTML).not.toContain('SAVED BODY');
    expect(container.innerHTML).not.toContain('/media/secret');
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/body'))).toBe(false);
    if (status === 429) expect(screen.getByRole('alert').textContent).toContain('30');
  });
  it('changed password and media failure remove body and protected URLs', async () => {
    const {container} = render(<Reader metadata={card} />); await unlock(); await screen.findByText('SAVED BODY');
    fireEvent.error(screen.getByAltText('private'));
    await waitFor(() => expect(screen.getByLabelText('内容密码')).toBeTruthy());
    expect(container.innerHTML).not.toContain('SAVED BODY'); expect(container.innerHTML).not.toContain('/media/secret');
  });
  it('revalidates on focus and relocks after credential invalidation', async () => {
    render(<Reader metadata={card} />); await unlock(); await screen.findByText('SAVED BODY');
    unlocked = false; fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByText('SAVED BODY')).toBeNull()); expect(screen.getByLabelText('内容密码')).toBeTruthy();
  });
  it('404 after body opened removes content without offering password', async () => {
    render(<Reader metadata={card} />); await unlock(); await screen.findByText('SAVED BODY');
    metadataGone = true; fireEvent.focus(window);
    await screen.findByText('未找到内容'); expect(screen.queryByLabelText('内容密码')).toBeNull(); expect(screen.queryByText('SAVED BODY')).toBeNull();
  });
  it('reads 404 clears body and renders unavailable state', async () => {
    readsStatus = 404; render(<Reader metadata={card} />); await unlock(); await screen.findByText('未找到内容');
    expect(screen.queryByLabelText('内容密码')).toBeNull(); expect(screen.queryByText('SAVED BODY')).toBeNull();
  });
  it('credential expiry wipes body and media URLs and requires a new password', async () => {
    expiryMilliseconds = 200;
    const {container} = render(<Reader metadata={card} />); await unlock(); await screen.findByText('SAVED BODY');
    await waitFor(() => expect(screen.getByLabelText('内容密码')).toBeTruthy());
    expect(container.innerHTML).not.toContain('SAVED BODY'); expect(container.innerHTML).not.toContain('/media/secret');
    expect(screen.getByRole('alert').textContent).toContain('已过期');
  });
  it('body 403 after readable metadata relocks without exposing saved text', async () => {
    const {container} = render(<Reader metadata={card} />); await unlock(); await screen.findByText('SAVED BODY');
    bodyStatus = 403; fireEvent.focus(window);
    await screen.findByLabelText('内容密码'); expect(container.innerHTML).not.toContain('SAVED BODY'); expect(container.innerHTML).not.toContain('/media/secret');
  });
});
