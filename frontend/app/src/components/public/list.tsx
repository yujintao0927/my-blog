'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { usePublicResource as useResource, type PublicSeed } from '@/lib/public-resource';
import { filtersFrom, type FilterOptions } from '@/lib/public';
import type { ContentType, PublicCard } from '@/lib/types';
import { typeLabels } from '@/lib/types';
import { Empty, Loading, Notice, PageHeading, Pagination } from '@/components/ui';
import { Card } from './cards';

export function ContentList({type, title, initial, initialPath}: {type?: ContentType; title: string; initial?: PublicSeed<{items: PublicCard[]}>; initialPath?: string}) {
  const search = useSearchParams(); const router = useRouter(); const pathname = usePathname();
  const filters = filtersFrom(new URLSearchParams(search.toString()), type);
  const resource = useResource<{items: PublicCard[]}>(filters.invalid ? null : `/contents?${filters.params}`, initial, initialPath);
  const categories = useResource<FilterOptions>('/categories'); const tags = useResource<FilterOptions>('/tags');
  const archives = useResource<{items: {year: number; count: number}[]}>(`/archives${type ? `?type=${type}` : ''}`);
  function update(values: Record<string, string | string[]>, reset = true) {
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(values)) {next.delete(key); for (const item of Array.isArray(value) ? value : [value]) if (item) next.append(key, item);}
    if (reset) next.delete('page'); router.push(`${pathname}${next.size ? `?${next}` : ''}`, {scroll: false});
  }
  return <><PageHeading title={title} /><form className="public-filters" key={search.toString()} onSubmit={event => {
    event.preventDefault(); const values = new FormData(event.currentTarget);
    update({q: String(values.get('q') || '').trim()});
  }}>
    <label>关键词<input name="q" type="search" maxLength={100} defaultValue={search.get('q') || ''} /></label><button type="submit">搜索</button>
    <p className="muted">仅搜索标题、类型名称和标签。</p>
    {!type && <label>类型<select value={search.get('type') || ''} onChange={e => update({type: e.target.value})}><option value="">全部类型</option>{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
    <label>年份<select value={search.get('year') || ''} onChange={e => update({year: e.target.value})}><option value="">全部年份</option>{archives.data?.items.map(item => <option key={item.year} value={item.year}>{item.year} ({item.count})</option>)}</select></label>
    <label>分类<select value={search.get('categoryId') || ''} onChange={e => update({categoryId: e.target.value})}><option value="">全部分类</option>{categories.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <fieldset><legend>标签（同时匹配）</legend>{tags.data?.items.map(item => <label key={item.id}><input type="checkbox" checked={search.getAll('tagIds').includes(item.id)} onChange={e => update({tagIds: e.target.checked ? [...search.getAll('tagIds'), item.id] : search.getAll('tagIds').filter(id => id !== item.id)})} />{item.name}</label>)}</fieldset>
    <button type="button" onClick={() => router.push(pathname)}>清空筛选</button>
  </form>
    {[categories, tags, archives].map((option, index) => option.error ? <Notice key={index} error={option.error} retry={option.reload} /> : null)}
    {filters.invalid ? <Notice>筛选条件无效，请清空后重试。</Notice> : resource.loading ? <Loading /> : resource.error ? <Notice error={resource.error} retry={resource.reload} /> : resource.data && <>
      {!resource.data.items.length && <Empty>{filters.page > 1 ? '此页没有内容，请返回上一页或清空筛选。' : '没有匹配内容，可调整或清空筛选。'}</Empty>}
      {resource.data.items.map(card => <Card key={card.id} card={card} />)}
      {resource.page && <Pagination page={resource.page.number} size={resource.page.size} total={resource.page.total} onChange={page => update({page: String(page)}, false)} />}
    </>}
  </>;
}
