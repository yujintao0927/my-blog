'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, query } from '@/lib/api';
import { useResource } from '@/lib/use-resource';
import { Empty, Notice, PageHeading } from '@/components/ui';
import { idPath, Pager, Reasons, ResourceState, safeError, useWrite } from './common';

export type UploadPolicy = {allowedMimeTypes?: string[]; maxBytes?: number; allowedTypes?: string[]};
export type AdminMedia = {id: string; name?: string; mime?: string; size?: number; description?: string; revision: string; status: 'processing' | 'ready' | 'failed'; lastError?: string; references?: Record<string, unknown>[]; publicReasons?: Record<string, unknown>[]; visibility?: string};
export function validateFile(file: File, policy?: UploadPolicy) {
  if (file.type.startsWith('video/')) return '首版不支持视频上传，请使用外部视频链接。';
  const allowed = policy?.allowedMimeTypes ?? policy?.allowedTypes;
  if (!allowed?.length || !policy?.maxBytes) return '服务器未提供完整上传策略，暂不能上传。';
  if (file.size > policy.maxBytes) return `文件超过服务器限制（${policy.maxBytes} 字节）。`;
  if (!allowed.some(type => type === file.type || (type.endsWith('/*') && file.type.startsWith(type.slice(0, -1))))) return `服务器不接受文件类型 ${file.type || '未知'}。`;
}
function Uploads({policy, done}: {policy?: UploadPolicy; done: () => void}) {
  const [queue, setQueue] = useState<{key: string; name: string; state: string; error?: string; mediaId?: string}[]>([]); const lock = useRef(false); const [busy, setBusy] = useState(false);
  async function add(files: File[]) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    for (const file of files) {
      const key = crypto.randomUUID(); const problem = validateFile(file, policy);
      setQueue(rows => [...rows, {key, name: file.name, state: problem ? '失败' : '上传中', error: problem}]);
      if (problem) continue;
      try {
        const body = new FormData(); body.append('file', file);
        const response = await api<AdminMedia>('/admin/media', {method: 'POST', body, idempotencyKey: key});
        setQueue(rows => rows.map(row => row.key === key ? {...row, state: response.data.status === 'processing' ? '处理中' : response.data.status === 'ready' ? '已就绪' : '失败', mediaId: response.data.id, error: response.data.lastError} : row));
        done();
      } catch (error) {setQueue(rows => rows.map(row => row.key === key ? {...row, state: '失败', error: safeError(error)} : row));}
    }
    lock.current = false; setBusy(false);
  }
  useEffect(() => {
    if (!queue.some(row => row.state === '处理中' && row.mediaId)) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      for (const row of queue.filter(r => r.state === '处理中' && r.mediaId)) {
        try {const response = await api<AdminMedia>(`/admin/media/${idPath(row.mediaId!)}`, {signal: controller.signal}); if (!controller.signal.aborted) {setQueue(rows => rows.map(r => r.key === row.key ? {...r, state: response.data.status === 'processing' ? '处理中' : response.data.status === 'ready' ? '已就绪' : '失败', error: response.data.lastError} : r)); if (response.data.status !== 'processing') done();}}
        catch (error) {if (!controller.signal.aborted) setQueue(rows => rows.map(r => r.key === row.key ? {...r, state: '状态查询失败', error: safeError(error)} : r));}
      }
    }, 2000);
    return () => {clearTimeout(timer); controller.abort();};
  }, [queue, done]);
  return <section className="admin-card"><h2>上传图片或附件</h2><p>允许：{(policy?.allowedMimeTypes ?? policy?.allowedTypes)?.join('、') || '等待服务器策略'}；最大 {policy?.maxBytes ?? '未知'} 字节。不支持视频。</p><div className="drop-zone" onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); void add(Array.from(e.dataTransfer.files));}}><label>选择文件（也可拖放至此）<input type="file" multiple disabled={busy || !policy} accept={(policy?.allowedMimeTypes ?? policy?.allowedTypes)?.filter(t => !t.startsWith('video/')).join(',')} onChange={e => {void add(Array.from(e.target.files ?? [])); e.target.value = '';}} /></label></div>
    <p className="muted">请求通道不提供字节进度；上传时显示不定进度，服务器处理完成后才可复用。上传结果不明时先检查媒体库，避免重复文件。</p><ul className="item-list" aria-live="polite">{queue.map(row => <li key={row.key}><span>{row.name}：{row.state} {row.mediaId}{row.error && <span role="alert"> · {row.error}</span>}</span>{['上传中', '处理中'].includes(row.state) && <progress aria-label={`${row.name} ${row.state}`} />}{row.state === '状态查询失败' && <button type="button" onClick={() => setQueue(rows => rows.map(r => r.key === row.key ? {...r, state: '处理中', error: undefined} : r))}>重新查询处理状态</button>}</li>)}</ul></section>;
}
function MediaDetail({id, done}: {id: string; done: () => void}) {
  const resource = useResource<AdminMedia>(`/admin/media/${idPath(id)}`);
  useEffect(() => {if (resource.data?.status !== 'processing') return; const timer = setTimeout(resource.reload, 2000); return () => clearTimeout(timer);}, [resource.data, resource.reload]);
  return <ResourceState resource={resource}>{resource.data && <MediaForm key={`${resource.data.id}:${resource.data.revision}`} initial={resource.data} done={() => {resource.reload(); done();}} />}</ResourceState>;
}
export function MediaForm({initial, done}: {initial: AdminMedia; done: () => void}) {
  const [description, setDescription] = useState(initial.description ?? ''); const [confirmation, setConfirmation] = useState(''); const [referenced, setReferenced] = useState(false); const [references, setReferences] = useState(initial.references ?? []); const [deleteError, setDeleteError] = useState<unknown>(); const [deleting, setDeleting] = useState(false); const deleteLock = useRef(false); const write = useWrite(); const [copied, setCopied] = useState(false);
  async function remove() {
    if (deleteLock.current || confirmation !== initial.id || (references.length > 0 && !referenced)) return;
    deleteLock.current = true; setDeleting(true); setDeleteError(undefined);
    try {await api(`/admin/media/${idPath(initial.id)}`, {method: 'DELETE', revision: initial.revision, body: {confirmation: {mediaId: confirmation}, confirmReferenced: references.length > 0 && referenced}}); done();}
    catch (error) {setDeleteError(error); if (error instanceof ApiError && error.code === 'MEDIA_IN_USE') {const refs = error.fields.references; if (Array.isArray(refs)) setReferences(refs); setReferenced(false);}}
    finally {deleteLock.current = false; setDeleting(false);}
  }
  return <section className="admin-card"><h2>媒体详情：{initial.id}</h2><p>处理状态：{initial.status} · {initial.visibility}</p>{initial.status === 'failed' && <Notice error={new Error(initial.lastError || '媒体处理失败，请重新选择文件上传。')} />}{write.feedback}{deleteError !== undefined && <Notice error={deleteError} />}
    <button type="button" disabled={initial.status !== 'ready'} onClick={() => void navigator.clipboard.writeText(`media:${initial.id}`).then(() => setCopied(true)).catch(error => setDeleteError(error))}>复制 media:{initial.id}</button>{copied && <Notice>媒体引用已复制。</Notice>}
    <form onSubmit={e => {e.preventDefault(); void write.execute(`/admin/media/${idPath(initial.id)}`, {method: 'PATCH', revision: initial.revision, body: {description}}, done);}}><label>文件说明<textarea disabled={initial.status === 'processing'} value={description} onChange={e => setDescription(e.target.value)} /></label><button disabled={write.busy || deleting || initial.status === 'processing'}>保存文件说明</button></form>
    <h3>引用位置（含历史）</h3>{references.length ? <Reasons reasons={references} /> : <p>当前没有引用。</p>}<h3>公开原因</h3>{initial.publicReasons?.length ? <Reasons reasons={initial.publicReasons} /> : <p>服务器未报告公开用途。</p>}
    <fieldset className="danger-zone" disabled={write.busy || deleting}><legend>删除媒体文件</legend><p>删除可能使正文和历史版本缺少文件；删除内容不会自动删除媒体。</p>{references.length > 0 && <label className="check"><input type="checkbox" checked={referenced} onChange={e => setReferenced(e.target.checked)} />我已核对以上引用，确认删除会使这些引用失效</label>}<label>输入媒体 ID {initial.id} 确认删除<input value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" /></label><button type="button" className="danger" disabled={confirmation !== initial.id || (references.length > 0 && !referenced) || !initial.revision} onClick={() => void remove()}>永久删除此文件</button></fieldset>
  </section>;
}
export function MediaPage() {
  const [page, setPage] = useState(1); const [q, setQ] = useState(''); const [search, setSearch] = useState(''); const [selected, setSelected] = useState<string>();
  const resource = useResource<{items: AdminMedia[]; uploadPolicy: UploadPolicy}>(`/admin/media${query({q: search, page, pageSize: 20})}`);
  return <div className="admin-module"><PageHeading title="媒体库" /><form onSubmit={e => {e.preventDefault(); setSearch(q); setPage(1);}}><label>文件名或说明<input value={q} onChange={e => setQ(e.target.value)} /></label><button>筛选文件</button></form><Uploads policy={resource.data?.uploadPolicy} done={resource.reload} /><ResourceState resource={resource}>{!resource.data?.items.length && <Empty>媒体库中没有匹配文件。</Empty>}<ul className="item-list">{resource.data?.items.map(item => <li key={item.id}><span>{item.name || item.id} · {item.mime} · {item.status} · {item.size} 字节</span><button type="button" onClick={() => setSelected(item.id)}>查看 {item.id}</button></li>)}</ul><Pager page={resource.page} onChange={setPage} /></ResourceState>{selected && <><button type="button" onClick={() => setSelected(undefined)}>关闭媒体详情</button><MediaDetail key={selected} id={selected} done={() => {setSelected(undefined); resource.reload();}} /></>}</div>;
}
