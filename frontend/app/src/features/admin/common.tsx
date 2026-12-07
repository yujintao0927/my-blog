'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, errorMessage, query, type RequestOptions } from '@/lib/api';
import { useResource } from '@/lib/use-resource';
import { Empty, Loading, Notice, Pagination } from '@/components/ui';
import { typeLabels, type ContentType, type PageInfo } from '@/lib/types';
import { parseMediaConfirmation, type MediaConfirmation } from '@/lib/media-confirmation';
import './admin.css';

export const idPath = (id: string) => encodeURIComponent(id);
export type ContentChoice = {id: string; type: ContentType; title?: string; status: string};
export function publicMediaFrom(error: unknown): MediaConfirmation[] | undefined {
  if (!(error instanceof ApiError) || error.status !== 409 || error.code !== 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED') return;
  const media = parseMediaConfirmation(error.fields);
  return media.length ? media : undefined;
}
export function Reasons({reasons}: {reasons: (Record<string, unknown> | string)[]}) {
  return <ul>{reasons.map((reason, index) => <li key={index}>{typeof reason === 'string' ? reason : Object.entries(reason).map(([key, value]) => `${key}: ${typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : '[复合用途信息]'}`).join('；')}</li>)}</ul>;
}
// A confirmation retries the frozen request, never whatever happens to be in the form later.
export function useWrite() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState<{media: MediaConfirmation[]; path: string; options: RequestOptions; done: (data: unknown) => void}>();
  async function execute(path: string, options: RequestOptions, done: (data: unknown) => void) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(undefined); setSaved(false); setPending(undefined);
    let response: {data: unknown} | undefined;
    try {
      if (['PATCH', 'PUT', 'DELETE'].includes(options.method ?? '') && path !== '/admin/password') requireRevision(options.revision);
      response = await api(path, options);
    }
    catch (reason) {
      setError(reason);
      const media = publicMediaFrom(reason);
      if (media && options.body && Object.getPrototypeOf(options.body) === Object.prototype) setPending({media, path, options: {...options, body: structuredClone(options.body)}, done});
    } finally {lock.current = false; setBusy(false);}
    if (response) {setSaved(true); done(response.data);}
  }
  const incompleteConfirmation = error instanceof ApiError && error.code === 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED' && !publicMediaFrom(error);
  const feedback = <>{error !== undefined && <Notice error={error} />}{incompleteConfirmation && <Notice>公开媒体确认材料不完整，已阻止确认。请核对服务器返回的实际 ID 及公开原因。</Notice>}{saved && <Notice>操作已由服务器确认。</Notice>}{pending && <section className="admin-confirm" aria-label="公开媒体确认">
    <h3>这些文件将公开或已被公开使用</h3><p>文件传播后无法收回；密码内容中的复用无法使同一文件重新保密。请核对实际媒体 ID 和用途。</p>
    {pending.media.map(media => <div key={media.id}><strong>{media.id}</strong><ul>{media.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul></div>)}
    <button type="button" disabled={busy} onClick={() => {const request = pending; void execute(request.path, {...request.options, idempotencyKey: crypto.randomUUID(), body: {...request.options.body as object, confirmPublicMediaIds: request.media.map(m => m.id)}}, request.done);}}>确认以上 ID 的公开用途并提交</button>
    <button type="button" onClick={() => setPending(undefined)}>取消确认</button>
  </section>}</>;
  return {busy, execute, feedback};
}
export function ResourceState({resource, children}: {resource: {loading: boolean; error: unknown; data: unknown; reload: () => void}; children: ReactNode}) {
  if (resource.loading) return <Loading />;
  if (resource.error !== undefined) return <Notice error={resource.error} retry={resource.reload} />;
  if (resource.data === undefined) return <Empty />;
  return children;
}
export function Pager({page, onChange}: {page?: PageInfo; onChange: (n: number) => void}) {
  return page && <Pagination page={page.number} size={page.size} total={page.total} onChange={onChange} />;
}
export function move<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  const next = [...items]; [next[index], next[target]] = [next[target], next[index]]; return next;
}
export function RowActions({index, length, onMove, onRemove}: {index: number; length: number; onMove: (delta: number) => void; onRemove: () => void}) {
  return <span className="actions"><button type="button" aria-label={`第 ${index + 1} 项上移`} disabled={index === 0} onClick={() => onMove(-1)}>上移</button><button type="button" aria-label={`第 ${index + 1} 项下移`} disabled={index === length - 1} onClick={() => onMove(1)}>下移</button><button type="button" onClick={onRemove}>移除</button></span>;
}
export function OrderedContent({label, value, onChange, type}: {label: string; value: string[]; onChange: (ids: string[]) => void; type?: ContentType}) {
  const [page, setPage] = useState(1); const [search, setSearch] = useState(''); const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {const timer = setTimeout(() => {setSearchQuery(search); setPage(1);}, 300); return () => clearTimeout(timer);}, [search]);
  const resource = useResource<{items: ContentChoice[]}>(`/admin/contents${query({type, q: searchQuery, page, pageSize: 20})}`);
  return <fieldset><legend>{label}</legend><ol className="item-list">{value.map((id, index) => <li key={id}><span>{id} {resource.data?.items.find(item => item.id === id)?.title}</span><RowActions index={index} length={value.length} onMove={delta => onChange(move(value, index, delta))} onRemove={() => onChange(value.filter(v => v !== id))} /></li>)}</ol>
    {!value.length && <p className="muted">尚未选择内容。</p>}
    <label>查找可添加的内容（标题、类型、标签）<input value={search} onChange={e => {setSearch(e.target.value); setPage(1);}} /></label>
    <ResourceState resource={resource}>{resource.data?.items.length === 0 && <Empty>没有匹配内容。</Empty>}<ul className="item-list">{resource.data?.items.map(item => <li key={item.id}><span>{item.title || '无标题'} · {typeLabels[item.type]} · {item.status} · {item.id}</span><button type="button" disabled={value.includes(item.id) || item.status === 'trashed'} onClick={() => onChange([...value, item.id])}>加入{label}</button></li>)}</ul><Pager page={resource.page} onChange={setPage} /></ResourceState>
  </fieldset>;
}
export function requireRevision(revision?: string): string {
  if (!revision) throw new Error('服务未返回版本号，请重新加载，不能覆盖未知版本。');
  return revision;
}
export function safeError(error: unknown) {return errorMessage(error);}
