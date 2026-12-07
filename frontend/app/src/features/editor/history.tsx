'use client';
import {useState} from 'react';
import Link from 'next/link';
import {api, ApiError, query} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import type {EditableContent, WorkingCopy} from '@/lib/types';
import {Empty, Loading, Notice, PageHeading, Pagination} from '@/components/ui';
import {contentPath, dateLabel, mutationKey, statusLabels, type Collection} from './contracts';
import {CopyPreview} from './content-editor';
import './editor.css';

type Version = {id: string; reason: 'publish' | 'manual'; createdAt: string; title?: string};
type VersionDetail = Version & {snapshot: WorkingCopy | {workingCopy: WorkingCopy}; missingMediaIds?: string[]};
export async function restoreVersion(id: string, version: string, revision: string) {
  return (await api<EditableContent & {missingMediaIds?: string[]}>(contentPath(id) + `/versions/${encodeURIComponent(version)}/restore`, {method: 'POST', revision, idempotencyKey: mutationKey()})).data;
}
export function HistoryPage({id}: {id: string}) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [message, setMessage] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const content = useResource<EditableContent>(contentPath(id));
  const versions = useResource<Collection<Version>>(contentPath(id) + '/versions' + query({page, pageSize: 20}));
  const detail = useResource<VersionDetail>(selected ? contentPath(id) + '/versions/' + encodeURIComponent(selected) : null);
  async function act(restore: boolean) {
    if (!content.data || (restore && !selected)) return;
    if (restore && !confirm('恢复仅生成草稿或修改稿，不会自动发布，也不恢复旧密码。确认恢复？')) return;
    setBusy(true); setError(undefined); setMessage('');
    try {
      if (restore) {
        const result = await restoreVersion(id, selected!, content.data.revision);
        setMessage(`已恢复到编辑稿，服务器状态：${statusLabels[result.status] ?? result.status}。仍需预览并明确发布。${result.missingMediaIds?.length ? `缺失媒体：${result.missingMediaIds.join('、')}` : ''}`);
      } else {await api(contentPath(id) + '/versions', {method: 'POST', body: {revision: content.data.revision}, revision: content.data.revision, idempotencyKey: mutationKey()}); setMessage('已手动存版。最近最多保留 30 版，由服务器维护上限。');}
      content.reload(); versions.reload();
    } catch (reason) {setError(reason); if (!(reason instanceof ApiError) || reason.status >= 500) setUncertain(true);}
    finally {setBusy(false);}
  }
  return <div className="authoring"><PageHeading title="历史版本"><Link href={`/admin/contents/${encodeURIComponent(id)}/edit`}>返回编辑器</Link></PageHeading>
    <p>历史版本 {versions.page?.total ?? '—'} / 最多 30 版。自动保存不生成历史；第 31 版由服务器淘汰最早版本。恢复只进入草稿或修改稿，媒体文件可能已被单独删除。</p>
    {(content.loading || versions.loading) && <Loading />}{content.error !== undefined && <Notice error={content.error} retry={content.reload} />}{versions.error !== undefined && <Notice error={versions.error} retry={versions.reload} />}{error !== undefined && <Notice error={error} />}{message && <Notice>{message}</Notice>}
    {uncertain && <Notice>请求结果未核实，请查看当前编辑稿和版本列表后再继续。<button type="button" onClick={() => {content.reload(); versions.reload();}}>刷新服务器状态</button><Link href={`/admin/contents/${encodeURIComponent(id)}/edit`}>核对编辑稿</Link></Notice>}
    <button type="button" disabled={busy || uncertain || !content.data} onClick={() => void act(false)}>将服务器已保存稿手动存版</button>
    {versions.data && (versions.data.items.length ? <ul className="item-list">{versions.data.items.map(item => <li key={item.id}><button type="button" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>{item.title || '无标题版本'} · {dateLabel(item.createdAt)} · {item.reason === 'manual' ? '手动存版' : '发布版本'}</button></li>)}</ul> : <Empty>尚无历史版本，可手动存版或发布后查看。</Empty>)}
    {versions.page && <Pagination page={versions.page.number} size={versions.page.size} total={versions.page.total} onChange={setPage} />}
    {detail.loading && <Loading />}{detail.error !== undefined && <Notice error={detail.error} retry={detail.reload} />}{detail.data && <section className="editor-paper"><h2>所选历史版本</h2><p>{dateLabel(detail.data.createdAt)}</p>{Boolean(detail.data.missingMediaIds?.length) && <Notice>缺失媒体：{detail.data.missingMediaIds!.join('、')}，发布前请修复。</Notice>}<CopyPreview copy={'workingCopy' in detail.data.snapshot ? detail.data.snapshot.workingCopy : detail.data.snapshot} id={id} /><button type="button" disabled={busy || uncertain || !content.data} onClick={() => void act(true)}>恢复为草稿 / 修改稿</button></section>}
  </div>;
}
