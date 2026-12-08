'use client';
import { useState } from 'react';
import { query } from '@/lib/api';
import { useResource } from '@/lib/use-resource';
import { Empty, Notice, PageHeading } from '@/components/ui';
import { idPath, OrderedContent, Pager, ResourceState, useWrite } from './common';
type Series = {id: string; revision: string; name: string; slug?: string; cover?: {id: string} | null; intro?: string; visible: boolean; members?: {contentId: string}[]};
function SeriesForm({initial, done}: {initial?: Series; done: () => void}) {
  const [name, setName] = useState(initial?.name ?? ''); const [slug, setSlug] = useState(initial?.slug ?? ''); const [cover, setCover] = useState(initial?.cover?.id ?? ''); const [intro, setIntro] = useState(initial?.intro ?? ''); const [visible, setVisible] = useState(initial?.visible ?? false);
  const [current, setCurrent] = useState(initial); const [members, setMembers] = useState(initial?.members?.map(m => m.contentId) ?? []); const write = useWrite();
  const coverResource = useResource<{id: string; status: string; mime?: string}>(cover ? `/admin/media/${idPath(cover)}` : null);
  const [previewError, setPreviewError] = useState(false);
  const coverReady = !cover || (coverResource.data?.id === cover && coverResource.data.status === 'ready' && (!coverResource.data.mime || coverResource.data.mime.startsWith('image/')));
  return <section className="admin-card"><h2>{current ? `编辑专题：${current.name}` : '新建专题'}</h2>{write.feedback}<form onSubmit={e => {e.preventDefault(); if (!coverReady) return; void write.execute(`/admin/series${current ? `/${idPath(current.id)}` : ''}`, {method: current ? 'PATCH' : 'POST', revision: current?.revision, idempotencyKey: crypto.randomUUID(), body: {name, ...(current ? {slug} : {}), coverMediaId: cover || null, intro, visible}}, data => {setCurrent(data as Series); done();});}}><fieldset disabled={write.busy}>
    <label>专题名称<input required value={name} onChange={e => setName(e.target.value)} /></label>{current && <label>专题 Slug<input required value={slug} onChange={e => setSlug(e.target.value)} /></label>}
    <label>封面媒体 ID<input value={cover} onChange={e => {setCover(e.target.value); setPreviewError(false);}} /></label>
    {cover && <ResourceState resource={coverResource}>{coverResource.data && (coverReady ? <figure className="admin-cover-preview"><img src={`/api/v1/media/${idPath(cover)}/file`} alt="专题封面预览" onError={() => setPreviewError(true)} /><figcaption>媒体 {cover} 已就绪；保存时仍由服务器校验公开用途。</figcaption></figure> : <Notice error={new Error(coverResource.data.status !== 'ready' ? `封面尚未就绪：${coverResource.data.status}` : '封面需要图片文件，请重新选择媒体 ID。')} />)}</ResourceState>}
    {previewError && <Notice error={new Error('封面预览加载失败，请检查文件或网络。')} retry={() => {setPreviewError(false); coverResource.reload();}} />}
    <label>简介<textarea value={intro} onChange={e => setIntro(e.target.value)} /></label><label className="check"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} />展示专题</label><button className="primary" disabled={!coverReady}>保存专题资料</button></fieldset></form>
    {current && <fieldset disabled={write.busy}><OrderedContent label="专题成员" value={members} onChange={setMembers} /><p>可混合收录三类内容；成员保留各自访问规则。移除仅解除关联。</p><button type="button" onClick={() => void write.execute(`/admin/series/${idPath(current.id)}/members`, {method: 'PUT', revision: current.revision, body: {contentIds: members}}, data => {setCurrent({...current, ...data as Partial<Series>}); done();})}>保存成员顺序</button></fieldset>}
  </section>;
}
function SeriesDetail({id, done}: {id: string; done: () => void}) {const resource = useResource<Series>(`/admin/series/${idPath(id)}`); return <ResourceState resource={resource}>{resource.data && <SeriesForm key={resource.data.id} initial={resource.data} done={done} />}</ResourceState>;}
export function SeriesPage() {
  const [page, setPage] = useState(1); const [selected, setSelected] = useState<string>(); const [create, setCreate] = useState(false); const write = useWrite();
  const resource = useResource<{items: Series[]}>(`/admin/series${query({page, pageSize: 20})}`);
  return <div className="admin-module"><PageHeading title="系列专题"><p>公开专题只展示已发布成员，不改变成员密码。</p></PageHeading>{write.feedback}<button type="button" onClick={() => {setCreate(true); setSelected(undefined);}}>新建专题</button>
    <ResourceState resource={resource}>{!resource.data?.items.length && <Empty />}<ul className="item-list">{resource.data?.items.map(item => <li key={item.id}><span>{item.name} · {item.visible ? '展示' : '隐藏'}</span><div className="actions"><button type="button" onClick={() => {setSelected(item.id); setCreate(false);}}>编辑 {item.name}</button><button type="button" className="danger" disabled={write.busy} onClick={() => {if (window.confirm(`删除专题“${item.name}”？只解除关联，不删除成员内容。`)) void write.execute(`/admin/series/${idPath(item.id)}`, {method: 'DELETE', revision: item.revision}, () => {setSelected(undefined); resource.reload();});}}>删除 {item.name}</button></div></li>)}</ul><Pager page={resource.page} onChange={setPage} /></ResourceState>
    {create && <SeriesForm done={() => {setCreate(false); resource.reload();}} />}{selected && <SeriesDetail key={selected} id={selected} done={resource.reload} />}
  </div>;
}
