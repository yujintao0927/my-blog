'use client';
import {useState} from 'react';
import Link from 'next/link';
import {api, ApiError, query} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import {typeLabels, type ContentType, type EditableContent} from '@/lib/types';
import {Empty, Loading, Notice, PageHeading, Pagination} from '@/components/ui';
import {dateLabel, mutationKey, type Collection} from '@/features/editor/contracts';
import '@/features/editor/editor.css';
type TrashItem = {id: string; title?: string; type: ContentType; revision: string; deletedAt: string; purgeAt: string};
export async function restoreTrash(id: string, revision: string) {return (await api<EditableContent>(`/admin/trash/${encodeURIComponent(id)}/restore`, {method: 'POST', revision, idempotencyKey: mutationKey()})).data;}
export default function TrashPage() {
  const [page, setPage] = useState(1), [type, setType] = useState('');
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState<unknown>();
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState<TrashItem>(), [confirmation, setConfirmation] = useState('');
  const resource = useResource<Collection<TrashItem>>('/admin/trash' + query({page, pageSize: 20, type}));
  async function act(item: TrashItem, permanent: boolean) {
    if (!permanent && !confirm('恢复后为草稿，不会自动重新发布。确认恢复？')) return;
    if (permanent && (confirmation !== item.id || !confirm('永久删除不可撤销，确认仅删除此内容？媒体文件保留。'))) return;
    setBusy(true); setError(undefined); setMessage('');
    try {
      if (permanent) {await api(`/admin/trash/${encodeURIComponent(item.id)}`, {method: 'DELETE', revision: item.revision, body: {confirmation: {contentId: confirmation}}, idempotencyKey: mutationKey()}); setMessage('已永久删除内容，媒体文件保留。'); setDeleting(undefined); setConfirmation('');}
      else {const result = await restoreTrash(item.id, item.revision); setMessage(result.status === 'draft' ? '已恢复为草稿，仍需预览并明确发布。' : `服务器返回状态 ${result.status}，请核对编辑稿。`);}
      resource.reload();
    } catch (reason) {setError(reason); if (!(reason instanceof ApiError) || reason.status >= 500) setUncertain(true);}
    finally {setBusy(false);}
  }
  return <div className="authoring"><PageHeading title="回收站"><Link href="/admin/contents">内容列表</Link></PageHeading><p>删除后保留 30 天，到期时间和清理由服务器确定。恢复仅为草稿，删除内容不会连带删除媒体。</p><label className="editor-field">内容类型<select value={type} onChange={event => {setType(event.target.value); setPage(1);}}><option value="">全部类型</option>{Object.entries(typeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    {resource.loading && <Loading />}{resource.error !== undefined && <Notice error={resource.error} retry={resource.reload} />}{error !== undefined && <Notice error={error} />}{message && <Notice>{message}</Notice>}{uncertain && <Notice>操作结果待核实，先刷新列表核对，避免重复操作。<button type="button" onClick={resource.reload}>刷新服务器状态</button></Notice>}
    {resource.data && (resource.data.items.length ? <ul className="item-list">{resource.data.items.map(item => <li key={item.id}><h2 className="editor-list-title">{item.title || '无标题内容'}</h2><p>{typeLabels[item.type]} · {item.id}</p><p>删除：{dateLabel(item.deletedAt)}<br />服务器到期清理：{dateLabel(item.purgeAt)}</p><div className="actions"><button type="button" disabled={busy || uncertain} onClick={() => void act(item, false)}>恢复为草稿</button><button type="button" className="danger" disabled={busy || uncertain} onClick={() => {setDeleting(item); setConfirmation('');}}>永久删除…</button></div></li>)}</ul> : <Empty>回收站为空。</Empty>)}
    {resource.page && <Pagination page={resource.page.number} size={resource.page.size} total={resource.page.total} onChange={setPage} />}
    {deleting && <form className="editor-recovery" onSubmit={event => {event.preventDefault(); void act(deleting, true);}}><h2>永久删除二次确认</h2><p>请输入内容 ID：{deleting.id}。此操作不可撤销，媒体不会删除。</p><label className="editor-field">确认内容 ID<input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" /></label><button type="submit" className="danger" disabled={busy || uncertain || confirmation !== deleting.id}>永久删除此内容</button><button type="button" onClick={() => setDeleting(undefined)}>取消</button></form>}
  </div>;
}
