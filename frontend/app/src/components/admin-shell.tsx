'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api, ApiError, setCsrfToken } from '@/lib/api';
import { clearLocalDrafts } from '@/lib/drafts';
import type { Session } from '@/lib/types';
import { AdminAuthContext } from './admin-auth';
import { Loading, Notice } from './ui';

const entries = [
  ['contents', '内容'], ['schedules', '发布计划'], ['trash', '回收站'], ['organization', '分类与标签'],
  ['series', '系列专题'], ['media', '媒体库'], ['profile', '个人资料'], ['settings', '网站设置'],
  ['audit', '操作记录'], ['maintenance', '备份与导出'], ['account', '账号安全'],
];
export function AdminShell({children}: {children: React.ReactNode}) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<Session | null>();
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const loginPage = pathname === '/admin/login';
  useEffect(() => {
    let active = true;
    api<Session>('/admin/session').then(result => {if (active) setSession(result.data);})
      .catch(reason => {if (active) {setSession(null); if (reason?.status !== 401) setError(reason);}});
    const onExpired = () => {setSession(null); setExpired(true); setCsrfToken();};
    window.addEventListener('blog:session-expired', onExpired);
    return () => {active = false; window.removeEventListener('blog:session-expired', onExpired);};
  }, []);
  useEffect(() => {
    if (session === null && !loginPage) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [session, loginPage, pathname, router]);
  async function login(username: string, password: string) {
    setBusy(true); setError(undefined);
    try {
      const response = await api<Session>('/admin/session', {method: 'POST', body: {username, password}});
      setSession(response.data); setExpired(false);
    } catch (reason) {setError(reason);} finally {setBusy(false);}
  }
  async function logout() {
    if (!window.confirm('退出后会清除当前浏览器的编辑暂存，确定退出？')) return;
    setBusy(true); setError(undefined);
    try {
      try {await api('/admin/session', {method: 'DELETE'});}
      catch (reason) {if (!(reason instanceof ApiError && reason.status === 401)) throw reason;}
      clearLocalDrafts(); setCsrfToken(); setSession(null); setExpired(false);
      router.replace('/admin/login'); router.refresh();
    } catch (reason) {setError(reason);} finally {setBusy(false);}
  }
  if (session === undefined) return <main id="main-content" className="app-page"><Loading /></main>;
  return <AdminAuthContext.Provider value={{session, busy, error, expired, login}}><div className="admin-shell">
    <aside className="admin-sidebar"><Link href="/">回到桌面</Link>{session && <><nav aria-label="管理导航">
      {entries.map(([slug, title]) => <Link key={slug} href={`/admin/${slug}`} aria-current={pathname.startsWith(`/admin/${slug}`) ? 'page' : undefined}>{title}</Link>)}
    </nav><p className="muted">{session.administrator.username}</p><button type="button" onClick={logout} disabled={busy}>退出后台</button></>}</aside>
    <main id="main-content" className="admin-main">
      {session && error !== undefined && !loginPage && <Notice error={error} />}
      {loginPage ? children : session ? children : <Loading />}
    </main>
  </div></AdminAuthContext.Provider>;
}
