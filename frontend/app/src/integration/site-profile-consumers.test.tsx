import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('next/link', () => ({default: ({prefetch: _prefetch, href, children, ...props}: React.ComponentProps<'a'> & {prefetch?: boolean}) => <a href={href} {...props}>{children}</a>}));
import { SettingsPage, sitePayload } from '@/features/admin/settings';
import { ProfileForm, profilePayload } from '@/features/admin/profile';
import { Home } from '@/components/public/home';
import { About } from '@/components/public/about';
import { profileProjection, siteProjection } from '@/lib/public';
import { setCsrfToken } from '@/lib/api';
import type { AdminProfile, AdminSite, PublicSite } from '@/lib/site-profile-contracts';
import { adminSiteFixture, adminProfileFixture, contentFixture, projectSavedSiteForFixture, projectSavedProfileForFixture } from './contract-fixture';

beforeEach(() => setCsrfToken('fixture-csrf'));
afterEach(() => {cleanup(); vi.unstubAllGlobals(); setCsrfToken();});
function homeInitial(site: PublicSite) {
  const items = [...new Map((site.homeSections ?? []).filter(section => section.enabled).flatMap(section => section.items).map(item => [item.id, item])).values()];
  return {site: {data: site}, profile: {data: {}}, featured: {data: {items: [contentFixture.a1.card, contentFixture.p1.card]}}, selection: {ids: items.map(item => item.id), data: {items}}};
}
async function saveSiteThroughPage(disableProjects = false, reorderModules = false, enableAll = false) {
  let saved: Omit<AdminSite, 'revision'> | undefined;
  const fetcher = vi.fn(async (input: string, options: RequestInit = {}) => {
    const url = new URL(input, 'http://fixture.test');
    if (url.pathname === '/api/v1/admin/site') {
      if (options.method === 'PATCH') {
        saved = JSON.parse(String(options.body));
        return Response.json({data: {...saved, revision: 'site-r2'}});
      }
      return Response.json({data: structuredClone(adminSiteFixture)});
    }
    if (url.pathname === '/api/v1/admin/contents') return Response.json({data: {items: Object.values(contentFixture).map(entry => ({...entry.card, status: entry.status}))}, page: {number: 1, size: 20, total: 5}});
    throw new Error(`Unexpected fixture request: ${input}`);
  });
  vi.stubGlobal('fetch', fetcher); render(<SettingsPage />);
  await screen.findByRole('button', {name: '保存网站设置'});
  if (disableProjects) fireEvent.click(screen.getByRole('checkbox', {name: '展示模块 projects'}));
  if (enableAll) for (const id of ['notes', 'featured']) fireEvent.click(screen.getByRole('checkbox', {name: `展示模块 ${id}`}));
  if (reorderModules) {
    const section = screen.getByRole('heading', {name: 'articles'}).closest('section')!;
    fireEvent.click(within(section).getByRole('button', {name: '模块上移'}));
    fireEvent.click(within(section).getByRole('button', {name: '模块上移'}));
  }
  fireEvent.click(screen.getByRole('button', {name: '保存网站设置'}));
  await waitFor(() => expect(saved).toBeDefined());
  if (!reorderModules && !enableAll) expect(saved!.homeSections).toEqual(sitePayload({...adminSiteFixture,
    homeSections: adminSiteFixture.homeSections.map(section => section.id === 'projects' && disableProjects ? {...section, enabled: false} : section)}).homeSections);
  cleanup(); return {saved: saved!, fetcher};
}
it('uses the actual settings payload and the same card map in Home with ordered enabled public projects', async () => {
  const {saved, fetcher} = await saveSiteThroughPage();
  expect(saved.homeSections[0].contentIds).toEqual(['p2', 'draft', 'p1', 'withdrawn', 'trashed']);
  expect(saved.homeSections[0].id).toBe('projects');
  const site = siteProjection(projectSavedSiteForFixture(saved));
  expect(site.homeSections?.[0].items.map(item => item.id)).toEqual(['p2', 'p1']);
  expect(site.homeSections?.[1].items).toEqual([]);
  expect(JSON.stringify(site)).not.toMatch(/draft-private|withdrawn-private|trashed-private|contentIds|projectIds|"kind"/);
  render(<Home initial={homeInitial(site)} />);
  const preview = screen.getByRole('region', {name: '项目预览'});
  expect(within(preview).getByRole('heading', {name: '第二个测试项目'})).toBeDefined();
  fireEvent.click(within(preview).getByRole('button', {name: '进展'}));
  const projectButtons = within(preview).getAllByRole('button').filter(button => /第[一二]个测试项目/.test(button.textContent ?? ''));
  expect(projectButtons.map(button => button.textContent)).toEqual(['第二个测试项目', '第一个测试项目']);
  fireEvent.click(projectButtons[1]);
  expect(within(preview).getByRole('heading', {name: '第一个测试项目'})).toBeDefined();
  expect(screen.queryByText('关闭分区中的记录')).toBe(null); expect(screen.queryByText('不可公开草稿')).toBe(null);
  expect(fetcher.mock.calls.every(([url]) => !url.includes('/body'))).toBe(true);
});
it('propagates an actual settings toggle to the public consumer without rendering disabled project items', async () => {
  const {saved} = await saveSiteThroughPage(true);
  const site = siteProjection(projectSavedSiteForFixture(saved));
  expect(site.homeSections?.[0]).toEqual({id: 'projects', enabled: false, items: []});
  render(<Home initial={homeInitial(site)} />);
  expect(screen.queryByText('第一个测试项目')).toBe(null); expect(screen.queryByText('第二个测试项目')).toBe(null);
  expect(screen.queryByRole('region', {name: '项目预览'})).toBe(null);
});
it('renders all four modules in the order saved through the actual settings controls', async () => {
  const {saved, fetcher} = await saveSiteThroughPage(false, true, true);
  expect(saved.homeSections.map(section => section.id)).toEqual(['articles', 'projects', 'notes', 'featured']);
  for (const section of saved.homeSections) expect(Object.keys(section).sort()).toEqual(['contentIds', 'enabled', 'id']);
  const projected = projectSavedSiteForFixture(saved);
  for (const section of projected.homeSections!) expect(Object.keys(section).sort()).toEqual(['enabled', 'id', 'items']);
  expect(JSON.stringify(projected)).not.toMatch(/contentIds|projectIds|"kind"|draft-private|withdrawn-private|trashed-private/);
  const {container} = render(<Home initial={homeInitial(siteProjection(projected))} />);
  expect([...container.querySelectorAll('[data-home-section]')].map(node => node.getAttribute('data-home-section'))).toEqual(['articles', 'projects', 'notes', 'featured']);
  expect(screen.getByRole('region', {name: '项目预览'})).toBeDefined();
  expect(fetcher.mock.calls.every(([url]) => !url.includes('/body'))).toBe(true);
});
async function saveProfileThroughForm(configure?: () => void) {
  let saved: Omit<AdminProfile, 'revision'> | undefined;
  vi.stubGlobal('fetch', vi.fn(async (input: string, options: RequestInit = {}) => {
    if (input !== '/api/v1/admin/profile' || options.method !== 'PATCH') throw new Error(`Unexpected fixture request: ${input}`);
    saved = JSON.parse(String(options.body)); return Response.json({data: {...saved, revision: 'profile-r2'}});
  }));
  render(<ProfileForm initial={structuredClone(adminProfileFixture)} />); configure?.();
  fireEvent.click(screen.getByRole('button', {name: '保存个人资料'}));
  await waitFor(() => expect(saved).toBeDefined());
  expect(Object.keys(saved!).sort()).toEqual(Object.keys(profilePayload(adminProfileFixture)).sort());
  cleanup(); return saved!;
}
it('carries actual profile form order and visibility through the agreed projection into About', async () => {
  const saved = await saveProfileThroughForm(() => {
    const group = screen.getByRole('group', {name: '经历（可选，按当前顺序展示）'});
    fireEvent.click(within(group).getByRole('button', {name: '第 3 项上移'}));
    fireEvent.click(within(group).getByRole('button', {name: '第 2 项上移'}));
  });
  expect(saved.fields.avatar).toBe('avatar-test');
  const profile = profileProjection(projectSavedProfileForFixture(saved));
  expect(profile.experiences?.map(item => item.type)).toEqual(['education', 'work']);
  expect(JSON.stringify(profile)).not.toMatch(/visible|隐藏|"period"|"title"/);
  render(<About initial={{data: profile}} />);
  expect(screen.getAllByRole('heading', {level: 2}).map(node => node.textContent)).toEqual(['测试昵称', '教育经历', '工作经历']);
  expect(screen.getByText(/2018-09.*2022-06/)).toBeDefined(); expect(screen.getByText(/2024-01.*2026-12/)).toBeDefined();
  expect(screen.getByRole('link', {name: '测试主页'}).getAttribute('href')).toBe('https://example.test/profile');
  expect(screen.getByRole('img', {name: '测试昵称的头像'}).getAttribute('src')).toBe('/api/v1/media/avatar-test/file');
  expect(screen.getByRole('link', {name: '下载 PDF 简历'}).getAttribute('href')).toBe('/api/v1/resume/download');
  expect(screen.queryByText(/隐藏联系|隐藏实习|隐藏所在地/)).toBe(null);
  const contacts = screen.getAllByText(/公开联系/); expect(contacts.map(node => node.textContent)).toEqual(['公开联系二 second@example.test', '公开联系一 first@example.test']);
});
it('does not let individually visible rows bypass a group toggle and honors avatar and resume switches', async () => {
  const saved = await saveProfileThroughForm(() => {
    fireEvent.click(screen.getByRole('checkbox', {name: '公开联系方式分组'}));
    fireEvent.click(screen.getByRole('checkbox', {name: '公开社交链接分组'}));
    fireEvent.click(screen.getByRole('checkbox', {name: '公开头像'}));
    fireEvent.click(screen.getByRole('checkbox', {name: '允许公开下载'}));
  });
  expect(saved.fields.contacts?.some(item => item.visible)).toBe(true);
  const projected = projectSavedProfileForFixture(saved);
  expect(projected.contacts).toBeUndefined(); expect(projected.socialLinks).toBeUndefined(); expect(projected.avatar).toBeUndefined();
  render(<About initial={{data: profileProjection(projected)}} />);
  expect(screen.queryByRole('img')).toBe(null); expect(screen.queryByRole('link', {name: '下载 PDF 简历'})).toBe(null);
  expect(screen.queryByText(/公开联系|测试主页|隐藏/)).toBe(null);
});
