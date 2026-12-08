import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const navigation = vi.hoisted(() => ({replace: vi.fn(), refresh: vi.fn()}));
vi.mock('next/navigation', () => ({usePathname: () => '/admin/login', useRouter: () => navigation}));
vi.mock('next/link', () => ({default: ({href, children, ...props}: React.ComponentProps<'a'>) => <a href={href} {...props}>{children}</a>}));
import { AdminShell } from './admin-shell';
import LoginPage from '@/app/admin/login/page';
import { setCsrfToken } from '@/lib/api';

beforeEach(() => {setCsrfToken(); navigation.replace.mockClear(); window.history.replaceState(null, '', '/admin/login');});
afterEach(() => {cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/');});
it('does not flash an error on initial session 401 and reports a wrong password without false expiration', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({error: {code: 'ADMIN_REQUIRED'}}, {status: 401}))
    .mockResolvedValueOnce(Response.json({error: {code: 'INVALID_CREDENTIALS', message: '用户名或密码不正确'}}, {status: 401})));
  render(<AdminShell><LoginPage /></AdminShell>);
  const button = await screen.findByRole('button', {name: '登录'});
  expect(screen.queryByRole('alert')).toBe(null); expect(screen.queryByText('登录已过期')).toBe(null);
  fireEvent.change(screen.getByLabelText('用户名'), {target: {value: 'fixture-user'}});
  fireEvent.change(screen.getByLabelText('密码'), {target: {value: 'fixture-only'}});
  fireEvent.click(button);
  await screen.findByText('用户名或密码不正确'); expect(screen.queryByText('登录已过期')).toBe(null);
});
it('returns to a permitted management page after successful authentication', async () => {
  window.history.replaceState(null, '', '/admin/login?next=%2Fadmin%2Fcontents%2Fc1%2Fedit');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({error: {code: 'ADMIN_REQUIRED'}}, {status: 401}))
    .mockResolvedValueOnce(Response.json({data: {administrator: {username: 'fixture-user'}, csrfToken: 'fixture-csrf'}})));
  render(<AdminShell><LoginPage /></AdminShell>);
  const button = await screen.findByRole('button', {name: '登录'});
  fireEvent.change(screen.getByLabelText('用户名'), {target: {value: 'fixture-user'}});
  fireEvent.change(screen.getByLabelText('密码'), {target: {value: 'fixture-only'}});
  fireEvent.click(button);
  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/admin/contents/c1/edit'));
});
it('ignores an external next target for an authenticated visit', async () => {
  window.history.replaceState(null, '', '/admin/login?next=https%3A%2F%2Fevil.example');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({data: {administrator: {username: 'fixture-user'}, csrfToken: 'fixture-csrf'}})));
  render(<AdminShell><LoginPage /></AdminShell>);
  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/admin/contents'));
});
