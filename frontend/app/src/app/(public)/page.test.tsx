import React from 'react';
import {renderToString} from 'react-dom/server';
import {afterEach, expect, it, vi} from 'vitest';
vi.mock('@/lib/public-server', () => ({publicSeed: vi.fn()}));
import {publicSeed} from '@/lib/public-server';
import Page from './page';

afterEach(() => vi.restoreAllMocks());
it('renders section cards from the site seed using three fixed requests, without per-item detail or body requests', async () => {
  const cards = Array.from({length: 250}, (_, index) => ({id: `p${index}`, type: 'project', title: `首页项目${index}`, url: `/c/p${index}`,
    slug: `p${index}`, tags: [], publishedAt: '2026-12-08', locked: true, accessMode: 'password'}));
  const seed = vi.mocked(publicSeed);
  seed.mockImplementation(async path => ({data: path === '/site' ? {name: '首页SSR测试', homeSections: [{id: 'projects', enabled: true, items: cards}]} : path === '/profile' ? {} : path.startsWith('/contents?') ? {items: []} : cards[0]}) as never);
  const page = await Page();
  expect(seed.mock.calls.map(([path]) => path)).toEqual(['/site', '/profile', '/contents?featured=true&sort=featuredOrder&page=1&pageSize=100']);
  expect(page.props.initial).not.toHaveProperty('selection');
  expect(renderToString(page)).toContain('首页项目0');
  expect(seed).toHaveBeenCalledTimes(3);
});
