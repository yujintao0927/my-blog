'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, setCsrfToken } from '@/lib/api';
import { clearLocalDrafts } from '@/lib/drafts';
import { Notice, PageHeading } from '@/components/ui';
import './admin.css';
export async function changePassword(currentPassword: string, newPassword: string) {
  const response = await api<{sessionsRevoked: boolean}>('/admin/password', {method: 'PUT', body: {currentPassword, newPassword}});
  if (response.data.sessionsRevoked !== true) throw new Error('服务器未确认撤销登录，请核对会话状态。');
  clearLocalDrafts(); setCsrfToken(); window.dispatchEvent(new Event('blog:session-expired'));
}
export function AccountPage() {
  const router = useRouter(); const [current, setCurrent] = useState(''); const [password, setPassword] = useState(''); const [repeat, setRepeat] = useState(''); const [error, setError] = useState<unknown>(); const [busy, setBusy] = useState(false); const lock = useRef(false);
  return <div className="admin-module"><PageHeading title="账号安全" /><p>修改成功后，包含当前登录在内的所有会话失效，浏览器编辑暂存将清除，请先保存内容。忘记密码请通过服务器管理命令处理。</p>{error !== undefined && <Notice error={error} />}<form onSubmit={async e => {e.preventDefault(); if (lock.current) return; if (password !== repeat) {setError(new Error('两次新密码不一致。')); return;} lock.current = true; setBusy(true); setError(undefined); try {await changePassword(current, password); setCurrent(''); setPassword(''); setRepeat(''); router.replace('/admin/login'); router.refresh();} catch (reason) {setError(reason); setCurrent('');} finally {lock.current = false; setBusy(false);}}}><fieldset disabled={busy}><legend>修改管理员密码</legend><label>当前密码<input type="password" required autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} /></label><label>新密码<input type="password" required autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label><label>再次输入新密码<input type="password" required autoComplete="new-password" value={repeat} onChange={e => setRepeat(e.target.value)} /></label><button className="primary">修改密码并退出全部登录</button></fieldset></form></div>;
}
