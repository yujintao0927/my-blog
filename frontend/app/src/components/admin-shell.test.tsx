import React, { useEffect } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const navigation = vi.hoisted(() => ({pathname: '/admin/contents', replace: vi.fn(), refresh: vi.fn()}));
vi.mock('next/navigation', () => ({usePathname: () => navigation.pathname, useRouter: () => navigation}));
vi.mock('next/link', () => ({default: ({href, children, ...props}: React.ComponentProps<'a'>) => <a href={href} {...props}>{children}</a>}));
import { AdminShell } from './admin-shell';
import { DRAFT_PREFIX } from '@/lib/drafts';
import { setCsrfToken } from '@/lib/api';

beforeEach(() => {navigation.pathname = '/admin/contents'; navigation.replace.mockClear(); navigation.refresh.mockClear(); localStorage.clear(); setCsrfToken();});
afterEach(() => {cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks();});
it('never mounts management children before session verification', async () => {
  const mounted = vi.fn();
  function Protected() {useEffect(() => {mounted();}, []); return <p>管理内容</p>;}
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({error: {code: 'ADMIN_REQUIRED'}}, {status: 401})));
  render(<AdminShell><Protected /></AdminShell>);
  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/admin/login?next=%2Fadmin%2Fcontents'));
  expect(mounted).not.toHaveBeenCalled(); expect(screen.queryByText('管理内容')).toBe(null);
});
it('unmounts protected state on expiration but preserves unsaved recovery text', async () => {
  const unmounted = vi.fn();
  function Protected() {useEffect(() => () => {unmounted();}, []); return <p>已验证的内容</p>;}
  localStorage.setItem(`${DRAFT_PREFIX}c1`, '{"text":"未保存"}');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({data: {administrator: {username: 'owner'}, csrfToken: 'csrf', expiresAt: '2026-12-14T00:00:00+08:00'}})));
  render(<AdminShell><Protected /></AdminShell>);
  await screen.findByText('已验证的内容');
  fireEvent(window, new Event('blog:session-expired'));
  await waitFor(() => expect(unmounted).toHaveBeenCalledOnce());
  expect(screen.queryByText('已验证的内容')).toBe(null);
  expect(localStorage.getItem(`${DRAFT_PREFIX}c1`)).toContain('未保存');
});
it('successful explicit logout clears only editing recovery and unmounts management', async () => {
  localStorage.setItem(`${DRAFT_PREFIX}c1`, 'local'); localStorage.setItem('unrelated', 'keep');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({data: {administrator: {username: 'owner'}, csrfToken: 'csrf'}}))
    .mockResolvedValueOnce(new Response(null, {status: 204}));
  vi.stubGlobal('fetch', fetcher);
  render(<AdminShell><p>管理内容</p></AdminShell>);
  await screen.findByText('管理内容');
  fireEvent.click(screen.getByRole('button', {name: '退出后台'}));
  await waitFor(() => expect(localStorage.getItem(`${DRAFT_PREFIX}c1`)).toBe(null));
  expect(localStorage.getItem('unrelated')).toBe('keep');
  expect(screen.queryByText('管理内容')).toBe(null);
  expect(new Headers(fetcher.mock.calls[1][1].headers).get('X-CSRF-Token')).toBe('csrf');
});
it('cleans local editing recovery and leaves management if logout finds an expired session', async () => {
  localStorage.setItem(`${DRAFT_PREFIX}c1`, 'local');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({data: {administrator: {username: 'owner'}, csrfToken: 'csrf'}}))
    .mockResolvedValueOnce(Response.json({error: {code: 'SESSION_EXPIRED'}}, {status: 401})));
  render(<AdminShell><p>管理内容</p></AdminShell>);
  await screen.findByText('管理内容'); fireEvent.click(screen.getByRole('button', {name: '退出后台'}));
  await waitFor(() => expect(localStorage.getItem(`${DRAFT_PREFIX}c1`)).toBe(null));
  expect(screen.queryByText('管理内容')).toBe(null); expect(navigation.replace).toHaveBeenCalledWith('/admin/login');
});
