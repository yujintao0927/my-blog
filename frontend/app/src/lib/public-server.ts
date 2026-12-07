import type { Metadata } from 'next';
import { serverApi, ServerApiError } from './server-api';
import type { ReadableContent } from './types';
import { canonicalPath, publicImage, publicMetadata, type PublicMetadata } from './public';
import type { PublicSeed } from './public-resource';

export async function publicSeed<T>(path: string): Promise<PublicSeed<T>> {
  try {return await serverApi<T>(path);} catch (error) {
    return {error: '内容服务暂不可用，请稍后重试。', status: error instanceof ServerApiError ? error.status : 503};
  }
}

export async function resolvePublic(slug: string) {
  const {data} = await serverApi<{contentId: string; canonicalUrl: string; redirected: boolean}>(`/links/resolve?slug=${encodeURIComponent(slug)}`);
  const path = canonicalPath(data.canonicalUrl);
  if (!path) throw new ServerApiError(502, '内容地址响应不正确');
  return {...data, canonicalUrl: path};
}
export async function publicDetail(id: string) {
  const {data} = await serverApi<PublicMetadata>(`/contents/${encodeURIComponent(id)}`);
  const metadata = publicMetadata(data);
  let body: ReadableContent | undefined;
  let bodyError: string | undefined;
  if (!metadata.locked) {
    try {body = (await serverApi<ReadableContent>(`/contents/${encodeURIComponent(id)}/body`)).data;}
    catch (error) {
      if (error instanceof ServerApiError && error.status === 403) metadata.locked = true;
      else if (error instanceof ServerApiError && error.status === 404) throw error;
      else bodyError = '正文暂时无法加载，请重试。';
    }
  }
  return {metadata, body, bodyError};
}
export function contentMetadata(card: PublicMetadata, path: string): Metadata {
  const candidate = publicImage(card.cover);
  const origin = process.env.SITE_ORIGIN;
  let image: string | undefined;
  try {if (candidate && (/^https?:\/\//.test(candidate) || origin)) image = new URL(candidate, origin).href;} catch { /* Omit invalid share images. */ }
  return {title: card.title || '短记录', description: card.summary || null,
    alternates: {canonical: path}, openGraph: {title: card.title || '短记录',
      description: card.summary, url: path, images: image ? [image] : []}};
}
