'use client';
import {useState} from 'react';
import Link from 'next/link';
import {query} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import {typeLabels, type ContentType, type NamedItem, type Schedule} from '@/lib/types';
import {Empty, Loading, Notice, PageHeading, Pagination} from '@/components/ui';
import {statusLabels, type Collection} from '@/features/editor/contracts';
import '@/features/editor/editor.css';

type Row = {id: string; type: ContentType; title?: string; status: string; revision: string; hasUnpublishedChanges?: boolean; readCount?: number; schedule?: Schedule};
export default function ContentsPage() {
  const [filters, setFilters] = useState({type: '', status: '', q: '', year: '', categoryId: '', tagIds: [] as string[], scheduleStatus: ''});
  const [page, setPage] = useState(1);
  const categories = useResource<{items: NamedItem[]; revision?: string}>('/admin/categories');
  const tags = useResource<{items: NamedItem[]; revision?: string}>('/admin/tags');
  const resource = useResource<Collection<Row>>('/admin/contents' + query({...filters, page, pageSize: 20}));
  function filter(key: string, value: string | string[]) {setFilters(current => ({...current, [key]: value})); setPage(1);}
  return <div className="authoring"><PageHeading title="内容"><Link href="/admin/contents/new">新建内容</Link></PageHeading>
    <form className="editor-filters" onSubmit={event => event.preventDefault()}>
      <label>内容类型<select value={filters.type} onChange={event => filter('type', event.target.value)}><option value="">全部类型</option>{Object.entries(typeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>发布状态<select value={filters.status} onChange={event => filter('status', event.target.value)}><option value="">全部状态</option>{['draft', 'published', 'withdrawn'].map(key => <option key={key} value={key}>{statusLabels[key]}</option>)}</select></label>
      <label>关键词<input type="search" value={filters.q} maxLength={100} onChange={event => filter('q', event.target.value)} /></label>
      <label>年份<input type="number" min="1" max="9999" value={filters.year} onChange={event => filter('year', event.target.value)} /></label>
      <label>分类<select value={filters.categoryId} onChange={event => filter('categoryId', event.target.value)}><option value="">全部分类</option>{categories.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>计划状态<select value={filters.scheduleStatus} onChange={event => filter('scheduleStatus', event.target.value)}><option value="">全部计划</option>{['pending', 'needs_confirmation', 'running', 'failed', 'succeeded', 'cancelled'].map(key => <option key={key} value={key}>{statusLabels[key]}</option>)}</select></label>
    </form><p className="muted">关键词仅匹配标题、类型名称和标签，不搜索摘要或正文。</p>
    <fieldset><legend>标签交集（可多选）</legend><div className="editor-tags">{tags.data?.items.map(item => <label key={item.id}><input type="checkbox" checked={filters.tagIds.includes(item.id)} onChange={event => filter('tagIds', event.target.checked ? [...filters.tagIds, item.id] : filters.tagIds.filter(id => id !== item.id))} />{item.name}</label>)}</div></fieldset>
    {categories.error !== undefined && <Notice error={categories.error} retry={categories.reload} />}{tags.error !== undefined && <Notice error={tags.error} retry={tags.reload} />}
    <button type="button" onClick={() => {setFilters({type: '', status: '', q: '', year: '', categoryId: '', tagIds: [], scheduleStatus: ''}); setPage(1);}}>清空筛选</button>
    {resource.loading && <Loading />}{resource.error !== undefined && <Notice error={resource.error} retry={resource.reload} />}
    {resource.data && (resource.data.items.length ? <ul className="item-list">{resource.data.items.map(item => <li key={item.id}><h2 className="editor-list-title"><Link href={`/admin/contents/${encodeURIComponent(item.id)}/edit`}>{item.title || (item.type === 'note' ? '查看无标题短记录' : `编辑${typeLabels[item.type]}`)}</Link></h2><div className="editor-meta"><span>{typeLabels[item.type]}</span><span>{statusLabels[item.status] ?? item.status}</span>{item.hasUnpublishedChanges && <span>修改尚未发布</span>}<span>累计阅读 {item.readCount ?? 0}</span>{item.schedule && <span>计划：{statusLabels[item.schedule.status] ?? item.schedule.status}{item.schedule.lastError && `，${item.schedule.lastError}`}</span>}</div></li>)}</ul> : <Empty>暂无匹配内容，可清空筛选或新建内容。</Empty>)}
    {resource.page && <Pagination page={resource.page.number} size={resource.page.size} total={resource.page.total} onChange={setPage} />}
  </div>;
}
