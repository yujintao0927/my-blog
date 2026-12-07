import { Suspense } from 'react';
import { ContentList } from '@/components/public/list';
import { Loading } from '@/components/ui';
import { filtersFrom } from '@/lib/public';
import { publicSeed } from '@/lib/public-server';
import type { PublicCard } from '@/lib/types';
export const metadata = {title: '搜索与归档'};
export default async function Page({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const input = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) for (const item of Array.isArray(value) ? value : value ? [value] : []) input.append(key, item);
  const filters = filtersFrom(input, undefined);
  const path = `/contents?${filters.params}`;
  const initial = filters.invalid ? undefined : await publicSeed<{items: PublicCard[]}>(path);
  return <main className="app-page public-page" id="main-content"><Suspense fallback={<Loading />}><ContentList title="搜索与归档" initial={initial} initialPath={path} /></Suspense></main>;
}
