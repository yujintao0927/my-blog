import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
const routing = vi.hoisted(() => ({search: 'q=hello&tagIds=one&page=2', push: vi.fn()}));
vi.mock('next/navigation', () => ({usePathname: () => '/notes', useSearchParams: () => new URLSearchParams(routing.search), useRouter: () => ({push: routing.push})}));
import { ContentList } from './list';
import { SeriesList } from './series';
import type { PublicCard } from '@/lib/types';
const card: PublicCard = {id: 'n', type: 'note', slug: 'note', url: '/c/note', publishedAt: '2026-12-07T00:00:00Z', tags: [], locked: false, accessMode: 'public'};
afterEach(() => {cleanup(); vi.unstubAllGlobals(); routing.push.mockClear();});
it('SSR list contains server cards and page title without a loading-only shell', () => {
  const html = renderToString(<ContentList title="短记录" type="note" initialPath="/contents?type=note&q=hello&tagIds=one&page=2&pageSize=20&sort=pinnedOrder" initial={{data: {items: [card]}}} />);
  expect(html).toContain('查看短记录'); expect(html).toContain('/c/note'); expect(html).not.toContain('没有匹配内容');
});
it('submits trimmed q and resets page while retaining repeated tag filters', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({data: {items: []}}))));
  render(<ContentList title="短记录" type="note" />);
  fireEvent.change(screen.getByLabelText('关键词'), {target: {value: '  fresh  '}}); fireEvent.click(screen.getByRole('button', {name: '搜索'}));
  expect(routing.push).toHaveBeenCalledWith('/notes?tagIds=one&q=fresh', {scroll: false});
});
it('SSR series includes public name, cover and locked member without body', () => {
  routing.search = '';
  const html = renderToString(<SeriesList id="s1" initialPath="/series/s1?page=1&pageSize=20" initial={{data: {id: 's1', name: '混合专题', cover: {id: 'cover', url: '/cover.png'}, items: [{...card, locked: true}]}}} />);
  expect(html).toContain('混合专题'); expect(html).toContain('/cover.png'); expect(html).toContain('需密码'); expect(html).not.toContain('/body');
  routing.search = 'q=hello&tagIds=one&page=2';
});
