'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';
import { safeUrl } from '@/lib/safe-url';
import type { PublicCard, ReadableContent } from '@/lib/types';
import { cardTitle, type PublicMetadata, type PublicNavigation } from '@/lib/public';
import { Markdown } from '@/components/markdown';
import { Loading, Notice, Pagination } from '@/components/ui';
import { Card } from './cards';
import { PublicImage } from './image';
import { publicDate, publicImage } from '@/lib/public';

export function Reader({metadata: initialMetadata, body: initialBody, bodyError, seriesId}: {
  metadata: PublicMetadata; body?: ReadableContent; bodyError?: string; seriesId?: string;
}) {
  const [metadata, setMetadata] = useState(initialMetadata);
  const [body, setBody] = useState(initialMetadata.locked ? undefined : initialBody);
  const [error, setError] = useState<unknown>(bodyError ? new Error(bodyError) : undefined);
  const [busy, setBusy] = useState(false); const [expiresAt, setExpiresAt] = useState<number>();
  const [unavailable, setUnavailable] = useState(false);
  const counted = useRef(false);
  const mounted = useRef(false);
  const [toc, setToc] = useState<{id: string; label: string}[]>([]);
  const container = useRef<HTMLDivElement>(null); const active = useRef<AbortController | undefined>(undefined);
  const id = encodeURIComponent(initialMetadata.id); const endpoint = `/contents/${id}`;
  const navigation = useResource<PublicNavigation>(`${endpoint}/navigation${seriesId ? `?seriesId=${encodeURIComponent(seriesId)}` : ''}`);
  const directoryId = seriesId || metadata.series?.[0]?.id;
  const [directoryPosition, setDirectoryPosition] = useState({id: directoryId, number: 1});
  const directoryPage = directoryPosition.id === directoryId ? directoryPosition.number : 1;
  const directory = useResource<{name: string; items: PublicCard[]}>(directoryId ? `/series/${encodeURIComponent(directoryId)}?page=${directoryPage}&pageSize=100` : null);
  const relock = useCallback(() => {setBody(undefined); setToc([]); setExpiresAt(undefined); setMetadata(current => ({...current, locked: true}));}, []);
  const refresh = useCallback(async (password?: string) => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    setBody(undefined); setToc([]); setError(undefined); setBusy(true);
    try {
      if (password !== undefined) {
        const unlocked = await api<{expiresAt: string}>(`${endpoint}/unlock`, {method: 'POST', body: {password}, signal: controller.signal});
        setExpiresAt(Date.parse(unlocked.data.expiresAt));
      }
      const next = await api<PublicMetadata>(endpoint, {signal: controller.signal});
      if (controller.signal.aborted) return;
      setMetadata(next.data);
      if (next.data.locked) {relock(); return;}
      const readable = await api<ReadableContent>(`${endpoint}/body`, {signal: controller.signal});
      if (!controller.signal.aborted) {if (readable.data.locked) relock(); else setBody(readable.data);}
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 404) {setUnavailable(true); setBody(undefined); setToc([]); setExpiresAt(undefined);}
      else if (reason instanceof ApiError && [401, 403].includes(reason.status)) relock();
      setError(reason);
    } finally {if (!controller.signal.aborted) setBusy(false);}
  }, [endpoint, relock]);
  useEffect(() => {mounted.current = true; return () => {mounted.current = false; active.current?.abort();};}, []);
  useEffect(() => {
    if (!body) return;
    setToc(Array.from(container.current?.querySelectorAll('.markdown h2[id], .markdown h3[id]') || []).map(node => ({id: node.id, label: node.textContent || ''})));
    if (!counted.current) {
      counted.current = true;
      // This already-opened view is counted once; StrictMode cleanup must not cancel its sole POST.
      api(`${endpoint}/reads`, {method: 'POST'}).catch(reason => {
        if (mounted.current && reason instanceof ApiError && [401, 403, 404].includes(reason.status)) {
          active.current?.abort(); setBusy(false);
          if (reason.status === 404) {setUnavailable(true); setBody(undefined); setToc([]); setExpiresAt(undefined);} else relock();
          setError(reason);
        }
      });
    }
  }, [body, endpoint, relock]);
  useEffect(() => {
    const check = () => {if (document.visibilityState === 'visible') void refresh(); else {active.current?.abort(); setBody(undefined); setToc([]);}};
    window.addEventListener('focus', check); document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(() => {if (document.visibilityState === 'visible') void refresh();}, 60000);
    return () => {window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); clearInterval(timer);};
  }, [metadata.accessMode, refresh]);
  useEffect(() => {
    if (!expiresAt || !Number.isFinite(expiresAt)) return;
    const timer = window.setTimeout(() => {active.current?.abort(); relock(); setBusy(false); setError(new Error('解锁已过期，请重新输入密码。'));}, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt, relock]);
  if (unavailable) return <section><h1>未找到内容</h1><p>此内容暂不可用。</p><Link href="/contents">返回内容目录</Link></section>;
  return <article className="public-reader">
    <p><Link href="/contents">返回内容目录</Link></p>
    <p className="muted"><time dateTime={metadata.publishedAt}>{publicDate(metadata.publishedAt)}</time>{metadata.updatedAt && ` · 更新 ${publicDate(metadata.updatedAt)}`}</p>
    <h1>{cardTitle(metadata)}</h1>{metadata.summary && <p className="reader-intro">{metadata.summary}</p>}
    {publicImage(metadata.cover) && <PublicImage src={publicImage(metadata.cover)!} alt={`${cardTitle(metadata)}的封面`} />}
    {metadata.readCount !== undefined && <p className="muted">{metadata.readCount} 次阅读</p>}
    {!!error && <Notice error={error} retry={metadata.locked ? undefined : () => void refresh()} />}
    {busy && <Loading />}
    {metadata.locked && <form className="public-unlock" onSubmit={event => {event.preventDefault(); const form = event.currentTarget; const password = String(new FormData(form).get('password') || ''); form.reset(); void refresh(password);}}>
      <h2>这篇内容需要密码</h2><label htmlFor="content-password">内容密码</label>
      <input id="content-password" name="password" type="password" autoComplete="off" required disabled={busy} />
      <button type="submit" disabled={busy}>解锁阅读</button><p className="muted">密码由作者分享，解锁仅对本篇有效。</p>
    </form>}
    {body && !metadata.locked && <div ref={container} onErrorCapture={event => {
      if (metadata.accessMode === 'password' && (event.target as HTMLElement).tagName === 'IMG') {active.current?.abort(); relock(); setError(new Error('图片无法访问，请重新验证内容密码。'));}
    }}>
      {toc.length > 0 && <nav className="public-toc" aria-label="本文目录"><h2>目录</h2>{toc.map((heading, index) => <a key={`${heading.id}-${index}`} href={`#${heading.id}`}>{heading.label}</a>)}</nav>}
      <Markdown text={body.bodyMarkdown || ''} contentId={metadata.id} idPrefix="body" />
      {body.project && <section className="project-sections">
        {body.project.techStack?.length ? <p>技术栈：{body.project.techStack.join(' / ')}</p> : null}
        {body.project.projectPeriod && <p>项目时间：{body.project.projectPeriod}</p>}
        {(['backgroundMarkdown', 'responsibilityMarkdown', 'resultMarkdown'] as const).map((key, index) => body.project?.[key] ? <section key={key}><h2>{['背景', '个人职责', '成果'][index]}</h2><Markdown text={body.project[key]} contentId={metadata.id} idPrefix={`project-${key}`} /></section> : null)}
        {(['sourceUrl', 'demoUrl'] as const).map((key, index) => {const url = safeUrl(body.project?.[key]); return url ? <a key={key} href={url} rel="noopener noreferrer" target="_blank">{['源码', '演示'][index]}</a> : null;})}
      </section>}
    </div>}
    {!metadata.locked && !body && !busy && !error && <button onClick={() => void refresh()}>加载正文</button>}
    {metadata.series?.length ? <nav aria-label="所属专题">{metadata.series.map(series => <Link key={series.id} href={`/series/${encodeURIComponent(series.id)}`}>{series.name}</Link>)}</nav> : null}
    {directoryId && <section aria-label="专题目录"><h2>{directory.data?.name || '专题目录'}</h2>
      {directory.loading ? <Loading /> : directory.error ? <Notice error={directory.error} retry={directory.reload} /> : directory.data?.items.map(card => <Card key={card.id} card={card} context={directoryId} />)}
      {directory.page && <Pagination page={directory.page.number} size={directory.page.size} total={directory.page.total} onChange={number => setDirectoryPosition({id: directoryId, number})} />}
      <Link href={`/series/${encodeURIComponent(directoryId)}`}>完整专题目录</Link>
    </section>}
    <section aria-label={seriesId ? '专题内翻阅' : '内容翻阅'}>
      {navigation.loading ? <Loading /> : navigation.error ? <Notice error={navigation.error} retry={navigation.reload} /> : <>
        {navigation.data?.previous && <><h2>上一篇</h2><Card card={navigation.data.previous} context={seriesId} /></>}
        {navigation.data?.next && <><h2>下一篇</h2><Card card={navigation.data.next} context={seriesId} /></>}
        {navigation.data?.related?.length ? <><h2>相关内容</h2>{navigation.data.related.map(card => <Card key={card.id} card={card} />)}</> : null}
      </>}
    </section>
  </article>;
}
