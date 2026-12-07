import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { SeriesList, type SeriesData } from '@/components/public/series';
import { publicSeed } from '@/lib/public-server';
import { Loading } from '@/components/ui';
export async function generateMetadata({params}: {params: Promise<{id: string}>}) {const data = (await publicSeed<SeriesData>(`/series/${encodeURIComponent((await params).id)}?page=1&pageSize=20`)).data; return {title: data?.name || '系列专题', description: data?.intro || null};}
export default async function Page({params, searchParams}: {params: Promise<{id?: string}>; searchParams: Promise<{page?: string}>}) {
  const {id} = await params; const {page = '1'} = await searchParams;
  const path = `/series${id ? `/${encodeURIComponent(id)}` : ''}?page=${encodeURIComponent(page)}&pageSize=20`;
  const initial = await publicSeed<SeriesData>(path);
  if (initial.status === 404) notFound();
  return <main className="app-page public-page" id="main-content"><Suspense fallback={<Loading />}><SeriesList id={id} initial={initial} initialPath={path} /></Suspense></main>;
}
