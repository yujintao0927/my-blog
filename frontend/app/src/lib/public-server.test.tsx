import React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
vi.mock('next/headers', () => ({cookies: async () => ({toString: () => 'content=cookie'})}));
vi.mock('next/navigation', () => ({notFound: () => {throw new Error('HTTP404');}, permanentRedirect: (path: string) => {throw new Error(`HTTP308:${path}`);}}));
import { contentMetadata, publicDetail, publicSeed, resolvePublic } from './public-server';
import Page from '../app/(public)/c/[slug]/page';
const card = {id: 'c1', type: 'note', slug: 'one', url: '/c/one', tags: [], publishedAt: '2026-12-07', accessMode: 'password', locked: true} as const;
let locked = true; let status = 200; let redirected = false;
let canonicalUrl = '/c/one'; let bodyStatus = 200;
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv('API_ORIGIN', 'https://api.test'); locked = true; status = 200; redirected = false; canonicalUrl = '/c/one'; bodyStatus = 200;
  fetcher = vi.fn(async (url: string) => new Response(JSON.stringify({data: url.includes('/links/resolve') ? {contentId: 'c1', canonicalUrl, redirected} : url.endsWith('/body') ? {...card, locked: false, bodyMarkdown: 'SSR saved content'} : {...card, locked}}), {status: url.endsWith('/body') ? bodyStatus : status, headers: {'Content-Type': 'application/json'}}));
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {vi.unstubAllGlobals(); vi.unstubAllEnvs();});
it('server locked metadata never triggers body fetch', async () => {
  const detail = await publicDetail('c1'); expect(detail.body).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1); expect(fetcher.mock.calls[0][1]).toMatchObject({cache: 'no-store', headers: {Cookie: 'content=cookie'}});
});
it('server readable content includes saved body in rendered HTML', async () => {
  locked = false; const output = await Page({params: Promise.resolve({slug: 'one'}), searchParams: Promise.resolve({})});
  expect(renderToString(output)).toContain('SSR saved content');
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/body'))).toBe(true);
});
it('old slug issues a permanent redirect before loading metadata/body', async () => {
  redirected = true;
  await expect(Page({params: Promise.resolve({slug: 'old'}), searchParams: Promise.resolve({})})).rejects.toThrow('HTTP308:/c/one');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('normalizes absolute canonical only against configured site origin, never API origin', async () => {
  canonicalUrl = 'https://blog.test/c/one'; vi.stubEnv('SITE_ORIGIN', 'https://blog.test');
  expect((await resolvePublic('one')).canonicalUrl).toBe('/c/one');
  canonicalUrl = 'https://api.test/c/one'; await expect(resolvePublic('one')).rejects.toMatchObject({status: 502});
});
it('SSR body 403 clears readable content even when metadata was readable', async () => {
  locked = false; bodyStatus = 403;
  const detail = await publicDetail('c1'); expect(detail.metadata.locked).toBe(true); expect(detail.body).toBeUndefined();
  expect(JSON.stringify(detail)).not.toContain('SSR saved content');
});
it('404 resolves to notFound, service failure stays unavailable', async () => {
  status = 404; await expect(Page({params: Promise.resolve({slug: 'one'}), searchParams: Promise.resolve({})})).rejects.toThrow('HTTP404');
  vi.stubEnv('API_ORIGIN', ''); expect((await publicSeed('/site')).status).toBe(503);
  await expect(Page({params: Promise.resolve({slug: 'one'}), searchParams: Promise.resolve({})})).rejects.toThrow('内容服务暂不可用');
});
it('share metadata selects only public fields and omits relative image without explicit origin', () => {
  const result = contentMetadata({...card, tags: [], cover: {id: 'cover', url: '/cover.png'}, bodyMarkdown: 'SECRET', workingCopy: {title: 'draft'}} as never, '/c/one');
  expect(JSON.stringify(result)).not.toMatch(/SECRET|workingCopy|draft|cover.png/);
  expect(result.alternates).toEqual({canonical: '/c/one'});
});
