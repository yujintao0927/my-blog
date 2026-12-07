'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAdminAuth } from '@/components/admin-auth';
import { Notice } from '@/components/ui';
export default function LoginPage() {
  const {session, login, busy, error, expired} = useAdminAuth();
  const router = useRouter();
  useEffect(() => {
    if (!session) return;
    const next = new URLSearchParams(window.location.search).get('next');
    router.replace(next?.startsWith('/admin/') && !next.startsWith('/admin/login') ? next : '/admin/contents');
  }, [session, router]);
  if (session) return <p role="status">正在打开内容管理…</p>;
  return <section className="form-stack"><h1>{expired ? '登录已过期' : '登录后台'}</h1>
    <p>{expired ? '请重新登录后继续，未保存文本的异常恢复稿仍留在当前浏览器。' : '仅供博主管理内容，登录状态默认保留 7 天。'}</p>
    <form className="form-stack" onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      void login(String(data.get('username') ?? ''), String(data.get('password') ?? ''));
    }}>
      <label>用户名<input name="username" autoComplete="username" required /></label>
      <label>密码<input name="password" type="password" autoComplete="current-password" required /></label>
      <button className="primary" disabled={busy}>{busy ? '正在登录…' : '登录'}</button>
    </form>{error !== undefined && <Notice error={error} />}
    <p className="muted">忘记密码请使用服务器管理命令重置，不提供邮件找回。</p>
  </section>;
}
