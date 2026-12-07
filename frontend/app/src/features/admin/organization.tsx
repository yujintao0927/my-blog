'use client';
import { useState } from 'react';
import { useResource } from '@/lib/use-resource';
import { query } from '@/lib/api';
import { Empty, PageHeading } from '@/components/ui';
import type { NamedItem } from '@/lib/types';
import { idPath, OrderedContent, Pager, ResourceState, useWrite } from './common';

type Named = NamedItem & {referenceCount?: number};
function Taxonomy({kind, title}: {kind: 'categories' | 'tags'; title: string}) {
  const [page, setPage] = useState(1);
  const resource = useResource<{items: Named[]; revision: string}>(`/admin/${kind}${query({page, pageSize: 20})}`);
  const [editing, setEditing] = useState<Named>(); const [name, setName] = useState(''); const [slug, setSlug] = useState('');
  const write = useWrite();
  function clear() {setEditing(undefined); setName(''); setSlug('');}
  return <section className="admin-card"><h2>{title}</h2>{write.feedback}<form onSubmit={e => {e.preventDefault(); void write.execute(`/admin/${kind}${editing ? `/${idPath(editing.id)}` : ''}`, {method: editing ? 'PATCH' : 'POST', revision: editing?.revision, body: {name, ...(slug ? {slug} : {})}, idempotencyKey: crypto.randomUUID()}, () => {clear(); resource.reload();});}}>
    <label>{title}名称<input required value={name} onChange={e => setName(e.target.value)} /></label><label>Slug（新建留空由服务器生成）<input value={slug} onChange={e => setSlug(e.target.value)} /></label>
    <div className="actions"><button className="primary" disabled={write.busy}>{editing ? '保存修改' : `创建${title}`}</button>{editing && <button type="button" onClick={clear}>取消编辑</button>}</div>
  </form><ResourceState resource={resource}>{!resource.data?.items.length && <Empty />}
    <ul className="item-list">{resource.data?.items.map(item => <li key={item.id}><span>{item.name} · {item.slug} · 引用 {item.referenceCount ?? '未知'}</span><div className="actions"><button type="button" disabled={write.busy} onClick={() => {setEditing(item); setName(item.name); setSlug(item.slug ?? '');}}>编辑 {item.name}</button><button type="button" className="danger" disabled={write.busy} onClick={() => {if (window.confirm(`删除${title}“${item.name}”？被引用时必须先解除关联，不会删除内容。`)) void write.execute(`/admin/${kind}/${idPath(item.id)}`, {method: 'DELETE', revision: item.revision}, () => {clear(); resource.reload();});}}>删除 {item.name}</button></div></li>)}</ul><Pager page={resource.page} onChange={setPage} />
    <p className="muted">IN_USE 表示仍有引用，请先在内容中解除关联，再重新加载后删除。</p></ResourceState></section>;
}
type Curation = {revision: string; featuredIds: string[]; pinnedByType: {article: string[]; note: string[]; project: string[]}};
function CurationForm({initial, reload}: {initial: Curation; reload: () => void}) {
  const [value, setValue] = useState(initial); const write = useWrite();
  return <section className="admin-card"><h2>精选与置顶</h2><p>保存完整顺序。未发布内容仅在后台可见；首页项目顺序在网站设置维护。</p>{write.feedback}
    <fieldset disabled={write.busy}><OrderedContent label="首页精选" value={value.featuredIds} onChange={featuredIds => setValue({...value, featuredIds})} />
      {(['article', 'note', 'project'] as const).map(type => <OrderedContent key={type} type={type} label={`${{article: '长文章', note: '短记录', project: '项目'}[type]}置顶`} value={value.pinnedByType[type]} onChange={ids => setValue({...value, pinnedByType: {...value.pinnedByType, [type]: ids}})} />)}
      <button className="primary" type="button" onClick={() => void write.execute('/admin/curation', {method: 'PUT', revision: value.revision, body: {featuredIds: value.featuredIds, pinnedByType: value.pinnedByType}}, data => {setValue(data as Curation); reload();})}>保存全部精选与置顶顺序</button>
    </fieldset></section>;
}
export function OrganizationPage() {
  const curation = useResource<Curation>('/admin/curation');
  return <div className="admin-module"><PageHeading title="分类、标签与推荐顺序" /><Taxonomy kind="categories" title="分类" /><Taxonomy kind="tags" title="标签" /><ResourceState resource={curation}>{curation.data && <CurationForm key={curation.data.revision} initial={curation.data} reload={curation.reload} />}</ResourceState></div>;
}
