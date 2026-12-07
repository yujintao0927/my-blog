import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { Home } from './home';
import type { PublicCard } from '@/lib/types';
import type { PublicSite } from '@/lib/site-profile-contracts';

function card(id: string, type: PublicCard['type'], title?: string): PublicCard {
  return {id, type, title, slug: id, url: `/c/${id}`, tags: [], publishedAt: '2026-12-07T20:00:00Z', accessMode: 'public', locked: false};
}
const article = card('a1', 'article', '文章模块的内容');
const note = card('n1', 'note');
const projectOne = card('p1', 'project', '第一个项目');
const projectTwo = card('p2', 'project', '第二个项目');
const featuredOne = card('f1', 'article', '精选第一项');
const featuredTwo = card('f2', 'note', '精选第二项');
const injectedFeatured = card('site-only', 'article', '不能覆盖精选集合的设置项');
function initial(order = ['articles', 'notes', 'projects', 'featured'], disabled: string[] = []) {
  const items: Record<string, PublicCard[]> = {articles: [article], notes: [note], projects: [projectTwo, projectOne], featured: [injectedFeatured]};
  const homeSections = order.map(id => ({id, enabled: !disabled.includes(id), items: items[id] || []}));
  const all = homeSections.filter(section => section.enabled).flatMap(section => section.items);
  return {site: {data: {name: '测试桌面', homeSections} as PublicSite}, profile: {data: {}},
    featured: {data: {items: [featuredOne, featuredTwo]}}, selection: {ids: all.map(item => item.id), data: {items: all}}};
}
function section(container: HTMLElement, id: string) {
  const result = container.querySelector<HTMLElement>(`[data-home-section="${id}"]`);
  expect(result, `missing module: ${id}`).not.toBeNull();
  return result!;
}
beforeEach(() => {vi.stubGlobal('fetch', vi.fn(() => {throw new Error('Unexpected API request in seeded Home');}));});
afterEach(() => {cleanup(); vi.unstubAllGlobals();});

describe('configured public home modules', () => {
  it('removes the whole featured notebook and recent index when featured is disabled', () => {
    const {container} = render(<Home initial={initial(undefined, ['featured'])} />);
    expect(container.querySelector('[data-home-section="featured"]')).toBeNull();
    expect(screen.queryByRole('region', {name: '精选笔记本'})).toBeNull();
    expect(container.querySelector('.recent-index')).toBeNull();
    expect(screen.queryByText('精选第一项')).toBeNull();
    expect(screen.getByRole('link', {name: '文章模块的内容'})).toBeTruthy();
  });
  it('removes the whole project preview and note when projects is disabled', () => {
    const {container} = render(<Home initial={initial(undefined, ['projects'])} />);
    expect(container.querySelector('[data-home-section="projects"]')).toBeNull();
    expect(screen.queryByRole('region', {name: '项目预览'})).toBeNull();
    expect(container.querySelector('.home-project-note')).toBeNull();
    expect(screen.queryByText('第二个项目')).toBeNull();
  });
  it.each([
    ['articles', 'notes', 'projects', 'featured'],
    ['featured', 'projects', 'notes', 'articles'],
  ])('renders the configured SSR DOM sequence used by both desktop and mobile: %j', (...order) => {
    const output = document.createElement('div'); output.innerHTML = renderToString(<Home initial={initial(order)} />);
    expect(Array.from(output.querySelectorAll('[data-home-section]')).map(node => node.getAttribute('data-home-section'))).toEqual(order);
  });
  it('keeps article and note content in their own visible modules and leaves notes untitled', () => {
    const seed = initial(); seed.selection = {ids: [], data: {items: []}};
    const {container} = render(<Home initial={seed} />);
    expect(within(section(container, 'articles')).getByRole('link', {name: '文章模块的内容'})).toBeTruthy();
    expect(within(section(container, 'articles')).queryByRole('link', {name: '查看短记录'})).toBeNull();
    expect(within(section(container, 'notes')).getByRole('link', {name: '查看短记录'}).getAttribute('href')).toBe('/c/n1');
    expect(within(section(container, 'notes')).queryByText('文章模块的内容')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('uses the item order inside each article and note section without mixing sections', () => {
    const seed = initial();
    seed.site.data.homeSections!.find(module => module.id === 'articles')!.items = [card('a2', 'article', '第二篇文章'), article];
    seed.site.data.homeSections!.find(module => module.id === 'notes')!.items = [card('n2', 'note', '第二条记录'), note];
    const {container} = render(<Home initial={seed} />);
    expect(Array.from(section(container, 'articles').querySelectorAll('.home-content-list h3')).map(node => node.textContent)).toEqual(['第二篇文章', '文章模块的内容']);
    expect(Array.from(section(container, 'notes').querySelectorAll('.home-content-list h3')).map(node => node.textContent)).toEqual(['第二条记录', '查看短记录']);
  });
  it('takes the featured collection and its order only from featuredOrder, ignoring site items', () => {
    const {container} = render(<Home initial={initial()} />);
    const featured = section(container, 'featured');
    expect(within(featured).getByRole('heading', {name: '精选第一项'})).toBeTruthy();
    expect(within(featured).queryByText('不能覆盖精选集合的设置项')).toBeNull();
    fireEvent.click(within(featured).getByRole('button', {name: '笔记本下一页'}));
    expect(within(featured).getByRole('heading', {name: '精选第二项'})).toBeTruthy();
    expect(Array.from(featured.querySelectorAll('.recent-index button')).map(button => button.textContent)).toEqual(['12-08精选第一项', '12-08精选第二项']);
  });
  it('shows the first configured project and preserves its configured order in project switching', () => {
    render(<Home initial={initial()} />);
    const preview = screen.getByRole('region', {name: '项目预览'});
    expect(within(preview).getByRole('heading', {name: '第二个项目'})).toBeTruthy();
    fireEvent.click(within(preview).getByRole('button', {name: '进展'}));
    const buttons = within(preview).getAllByRole('button').filter(button => /第[一二]个项目/.test(button.textContent || ''));
    expect(buttons.map(button => button.textContent)).toEqual(['第二个项目', '第一个项目']);
    fireEvent.click(buttons[1]); expect(within(preview).getByRole('heading', {name: '第一个项目'})).toBeTruthy();
  });
  it('does not render any disabled modules even if stale items remain in the response', () => {
    const {container} = render(<Home initial={initial(undefined, ['articles', 'notes', 'projects', 'featured'])} />);
    expect(container.querySelectorAll('[data-home-section]')).toHaveLength(0);
    expect(screen.queryByText('文章模块的内容')).toBeNull(); expect(screen.queryByText('精选第一项')).toBeNull();
  });
  it('keeps empty states within each configured module', () => {
    const empty = initial(); empty.site.data.homeSections!.forEach(module => {module.items = [];}); empty.featured.data.items = [];
    const {container} = render(<Home initial={empty} />);
    for (const id of ['articles', 'notes', 'projects', 'featured']) expect(within(section(container, id)).getByRole('status').textContent).toContain('暂时没有');
  });
  it('retries a failed featured request without taking site items as a fallback', async () => {
    const seed = initial();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({data: {items: [featuredTwo]}})));
    render(<Home initial={{...seed, featured: {error: '精选请求失败'}}} />);
    const module = screen.getByRole('region', {name: '精选内容'});
    expect(within(module).getByRole('alert').textContent).toContain('精选请求失败');
    expect(within(module).queryByText('不能覆盖精选集合的设置项')).toBeNull();
    fireEvent.click(within(module).getByRole('button', {name: '重试'}));
    expect(await within(module).findByRole('heading', {name: '精选第二项'})).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.every(([url]) => !String(url).endsWith('/body'))).toBe(true);
  });
  it('shows loading until site configuration supplies the actual module order', async () => {
    const seed = initial(); let finish!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => {finish = resolve;})));
    const {container} = render(<Home initial={{...seed, site: undefined}} />);
    expect(screen.getByRole('status').textContent).toContain('正在加载');
    expect(container.querySelectorAll('[data-home-section]')).toHaveLength(0);
    await act(async () => finish(Response.json({data: seed.site.data})));
    expect(Array.from(container.querySelectorAll('[data-home-section]')).map(node => node.getAttribute('data-home-section'))).toEqual(['articles', 'notes', 'projects', 'featured']);
  });
  it('keeps featured loading separate from successfully loaded article and project modules', async () => {
    const seed = initial(); let finish!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => {finish = resolve;})));
    const {container} = render(<Home initial={{...seed, featured: undefined}} />);
    expect(within(section(container, 'featured')).getByRole('status').textContent).toContain('正在加载');
    expect(screen.getByRole('link', {name: '文章模块的内容'})).toBeTruthy();
    expect(within(screen.getByRole('region', {name: '项目预览'})).getByRole('heading', {name: '第二个项目'})).toBeTruthy();
    await act(async () => finish(Response.json({data: {items: []}})));
    expect(within(section(container, 'featured')).getByRole('status').textContent).toContain('暂时没有');
  });
  it('retries unavailable site configuration before showing modules instead of rendering defaults', async () => {
    const seed = initial(); vi.stubGlobal('fetch', vi.fn(async () => Response.json({data: seed.site.data})));
    const {container} = render(<Home initial={{...seed, site: {error: '首页配置不可用'}}} />);
    expect(screen.getByRole('alert').textContent).toContain('首页配置不可用');
    expect(container.querySelectorAll('[data-home-section]')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', {name: '重试'}));
    expect(await screen.findByRole('region', {name: '文章'})).toBeTruthy();
  });
});
