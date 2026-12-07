import { notFound, permanentRedirect } from 'next/navigation';
import { Reader } from '@/components/public/reader';
import { resolvePublic, publicDetail, contentMetadata } from '@/lib/public-server';
import { serverApi, ServerApiError } from '@/lib/server-api';
import type { PublicMetadata } from '@/lib/public';
export async function generateMetadata({params}: {params: Promise<{slug: string}>}) {
  try {const resolved = await resolvePublic((await params).slug); const card = await serverApi<PublicMetadata>(`/contents/${encodeURIComponent(resolved.contentId)}`); return contentMetadata(card.data, resolved.canonicalUrl);}
  catch {return {title: '内容', robots: {index: false, follow: false}};}
}
export default async function Page({params, searchParams}: {params: Promise<{slug: string}>; searchParams: Promise<{seriesId?: string}>}) {
  const {slug} = await params;
  let resolved;
  try {resolved = await resolvePublic(slug);} catch (error) {if (error instanceof ServerApiError && error.status === 404) notFound(); throw error;}
  if (resolved.redirected || resolved.canonicalUrl !== `/c/${encodeURIComponent(slug)}`) permanentRedirect(resolved.canonicalUrl);
  let detail;
  try {detail = await publicDetail(resolved.contentId);} catch (error) {if (error instanceof ServerApiError && error.status === 404) notFound(); throw error;}
  const {seriesId} = await searchParams;
  return <main className="app-page public-page" id="main-content"><Reader {...detail} seriesId={seriesId} /></main>;
}
