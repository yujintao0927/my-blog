'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api, errorMessage, setCsrfToken } from '@/lib/api';
import { clearLocalDrafts } from '@/lib/drafts';
import type { Session } from '@/lib/types';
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
  const [everAuthenticated, setEverAuthenticated] = useState(false);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api<Session>('/admin/session').then(result => {
      if (active) {setSession(result.data); setEverAuthenticated(true);}
    }).catch(reason => {if (active) {setSession(null); if (reason?.status !== 401) setError(reason);}});
    const expired = () => {setSession(null); setCsrfToken();};
    window.addEventListener('blog:session-expired', expired);
    return () => {active = false; window.removeEventListener('blog:session-expired', expired);};
  }, []);
  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(undefined);
    const form = new FormData(event.currentTarget);
    try {
      const response = await api<Session>('/admin/session', {method: 'POST', body: {username: form.get('username'), password: form.get('password')}});
      setSession(response.data); setEverAuthenticated(true);
      if (pathname === '/admin/login') router.replace('/admin/contents');
    } catch (reason) {setError(reason);} finally {setBusy(false);}
  }
  async function logout() {
    if (!window.confirm('退出后会清除当前浏览器的编辑暂存，确定退出？')) return;
    setBusy(true); setError(undefined);
    try {
      await api('/admin/session', {method: 'DELETE'});
      clearLocalDrafts(); setCsrfToken(); setSession(null); setEverAuthenticated(false);
      router.replace('/admin/login'); router.refresh();
    } catch (reason) {setError(reason);} finally {setBusy(false);}
  }
  if (session === undefined) return <main id="main-content" className="app-page"><Loading /></main>;
  return <div className="admin-shell">
    <aside className="admin-sidebar"><Link href="/">回到桌面</Link><nav aria-label="管理导航">
      {entries.map(([slug, title]) => <Link key={slug} href={`/admin/${slug}`} aria-current={pathname.startsWith(`/admin/${slug}`) ? 'page' : undefined}>{title}</Link>)}
    </nav>{session && <><p className="muted">{session.administrator.username}</p><button onClick={logout} disabled={busy}>退出后台</button></>}</aside>
    <main id="main-content" className="admin-main">
      {!session && <section className="form-stack"><h1>{everAuthenticated ? '登录已过期' : '登录后台'}</h1>
        <p>{everAuthenticated ? '请重新登录后继续编辑；当前浏览器的未保存文本仍保留。' : '仅供博主管理内容。登录状态默认保留 7 天。'}</p>
        <form onSubmit={login} className="form-stack">
          <label>用户名<input name="username" autoComplete="username" required /></label>
          <label>密码<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="primary" disabled={busy}>{busy ? '正在登录…' : '登录'}</button>
        </form><p className="muted">忘记密码请使用服务器管理命令重置，不提供邮件找回。</p>
        {error !== undefined && <Notice error={error} />}
      </section>}
      {session && error !== undefined && <Notice>{errorMessage(error)}</Notice>}
      {(session || everAuthenticated) && <div hidden={!session} key="protected-content">{children}</div>}
    </main>
  </div>;
}
