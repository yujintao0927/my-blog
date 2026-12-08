'use client';
import {useState} from 'react';
import Link from 'next/link';
import {api, ApiError, query} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import type {EditableContent, Schedule} from '@/lib/types';
import {Empty, Loading, Notice, PageHeading, Pagination} from '@/components/ui';
import {contentPath, dateLabel, mutationKey, publicMedia, statusLabels, type Collection} from '@/features/editor/contracts';
import '@/features/editor/editor.css';
export default function SchedulesPage() {
  const [page, setPage] = useState(1), [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState<unknown>();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<{item: Schedule; media: ReturnType<typeof publicMedia>}>();
  const resource = useResource<Collection<Schedule>>('/admin/schedules' + query({status, page, pageSize: 20}));
  async function act(item: Schedule, retry: boolean, mediaIds?: string[]) {
    if (!item.contentId) return;
    if (!mediaIds && !confirm(retry ? '确认请求服务器重试失败的发布计划？受理并不代表发布完成。' : '确认取消此发布计划？')) return;
    setBusy(true); setError(undefined); setMessage(''); setPending(undefined);
    let writing = false;
    try {
      const path = contentPath(item.contentId);
      const content = (await api<EditableContent>(path)).data;
      if (content.schedule?.id !== item.id || content.schedule.targetRevision !== item.targetRevision || content.schedule.status !== item.status) throw new ApiError(409, 'VERSION_CONFLICT', '计划已经变化，请刷新后核对。');
      writing = true;
      const result = await api<{schedule: Schedule | null; revision: string}>(path + (retry ? '/schedule/retry' : '/schedule'), {method: retry ? 'POST' : 'DELETE', revision: content.revision, body: retry ? {revision: content.revision, ...(mediaIds ? {confirmPublicMediaIds: mediaIds} : {})} : undefined, idempotencyKey: mutationKey()});
      setMessage(retry ? `重试已受理，服务器返回：${statusLabels[result.data.schedule?.status ?? ''] ?? '待查询'}。请刷新查看最终结果。` : '服务器已确认取消计划。');
      resource.reload();
    } catch (reason) {
      setError(reason); const media = publicMedia(reason);
      if (retry && media.length) setPending({item, media});
      else if (writing && (!(reason instanceof ApiError) || reason.status >= 500)) setUncertain(true);
    } finally {setBusy(false);}
  }
  return <div className="authoring"><PageHeading title="发布计划"><Link href="/admin/contents">编辑内容与创建计划</Link></PageHeading><p>所有时间均为北京时间。发布由服务器执行，页面无需保持打开；“受理”与“发布成功”分别显示。</p>
    <div className="actions"><label>计划状态 <select value={status} onChange={event => {setStatus(event.target.value); setPage(1);}}><option value="">全部状态</option>{['pending', 'needs_confirmation', 'running', 'succeeded', 'failed', 'cancelled'].map(key => <option key={key} value={key}>{statusLabels[key]}</option>)}</select></label><button type="button" onClick={resource.reload}>刷新服务器状态</button></div>
    {resource.loading && <Loading />}{resource.error !== undefined && <Notice error={resource.error} retry={resource.reload} />}{error !== undefined && <Notice error={error} />}{message && <Notice>{message}</Notice>}{uncertain && <Notice>写入结果未核实，请刷新列表核对，勿重复发送。当前页已暂停写入；核对后重新进入本页。</Notice>}
    {pending && <section className="editor-recovery"><h2>确认媒体公开边界</h2><p>文件将公开或已有公开引用；此前传播的副本无法收回。</p><ul>{pending.media.map(item => <li key={item.id}>{item.id}：{item.reasons.join('；')}</li>)}</ul><button disabled={busy} type="button" onClick={() => void act(pending.item, true, pending.media.map(item => item.id))}>确认这些公开原因后请求重试</button><button type="button" onClick={() => setPending(undefined)}>取消</button></section>}
    {resource.data && (resource.data.items.length ? <ul className="item-list">{resource.data.items.map(item => <li key={item.id}><h2 className="editor-list-title">{statusLabels[item.status] ?? item.status}</h2><p>{dateLabel(item.publishAt)}</p><p className="muted">目标版：{item.targetRevision ?? '由服务器返回'}；尝试次数：{item.attempts ?? 0}</p>{item.lastError && <Notice>{item.lastError}</Notice>}{item.status === 'needs_confirmation' && <Notice>编辑稿或访问设置已变化，服务器暂停发布；请进入编辑器确认最新稿与未来时间。</Notice>}{item.contentId && <div className="actions"><Link href={`/admin/contents/${encodeURIComponent(item.contentId)}/edit`}>编辑 / 修改 / 重新确认计划</Link>{['pending', 'needs_confirmation', 'failed'].includes(item.status) && <button disabled={busy || uncertain} type="button" onClick={() => void act(item, false)}>取消计划</button>}{item.status === 'failed' && <button disabled={busy || uncertain} type="button" onClick={() => void act(item, true)}>请求重试</button>}</div>}</li>)}</ul> : <Empty>暂无匹配的发布计划。</Empty>)}
    {resource.page && <Pagination page={resource.page.number} size={resource.page.size} total={resource.page.total} onChange={setPage} />}
  </div>;
}
