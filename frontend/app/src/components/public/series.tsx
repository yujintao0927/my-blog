'use client';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { usePublicResource as useResource, type PublicSeed } from '@/lib/public-resource';
import { PublicImage } from './image';
import { publicImage, type PublicSeries } from '@/lib/public';
import type { PublicCard } from '@/lib/types';
import { Card } from './cards';
import { Empty, Loading, Notice, PageHeading, Pagination } from '@/components/ui';
export type SeriesData = Partial<PublicSeries> & {items: (PublicCard | PublicSeries)[]};
export function SeriesList({id, initial, initialPath}: {id?: string; initial: PublicSeed<SeriesData>; initialPath: string}) {
  const search = useSearchParams(); const router = useRouter(); const pathname = usePathname();
  const page = search.get('page') || '1'; const valid = /^[1-9]\d*$/.test(page) && Number.isSafeInteger(Number(page));
  const resource = useResource<SeriesData>(valid ? `/series${id ? `/${encodeURIComponent(id)}` : ''}?page=${page}&pageSize=20` : null, initial, initialPath);
  return <><PageHeading title={id ? resource.data?.name || '系列专题' : '系列专题'} />
    {id && publicImage(resource.data?.cover) && <PublicImage src={publicImage(resource.data?.cover)!} alt={`${resource.data?.name || '专题'}的封面`} />}{resource.data?.intro && <p>{resource.data.intro}</p>}
    {!valid ? <Notice>页码无效。<Link href={pathname}>返回第一页</Link></Notice> : resource.loading ? <Loading /> : resource.error ? <Notice error={resource.error} retry={resource.reload} /> : <>
      {!resource.data?.items.length && <Empty />}{resource.data?.items.map(item => id ? <Card key={item.id} card={item as PublicCard} context={id} /> : <article className="public-card" key={item.id}>{publicImage(item.cover) && <PublicImage src={publicImage(item.cover)!} alt={`${(item as PublicSeries).name}的封面`} />}<div><h2><Link href={`/series/${encodeURIComponent(item.id)}`}>{(item as PublicSeries).name}</Link></h2>{(item as PublicSeries).intro && <p>{(item as PublicSeries).intro}</p>}</div></article>)}
      {resource.page && <Pagination page={resource.page.number} size={resource.page.size} total={resource.page.total} onChange={number => router.push(`${pathname}?page=${number}`)} />}
    </>}
  </>;
}
