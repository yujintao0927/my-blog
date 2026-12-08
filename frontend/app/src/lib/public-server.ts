import type { Metadata } from 'next';
import { serverApi, ServerApiError } from './server-api';
import type { ReadableContent } from './types';
import { canonicalPath, publicImage, publicMetadata, normalizePublicData, type PublicMetadata, type PublicSite } from './public';
import type { PublicSeed } from './public-resource';

export async function publicSeed<T>(path: string): Promise<PublicSeed<T>> {
  try {const result = await serverApi<T>(path); return {...result, data: normalizePublicData(path, result.data)};} catch (error) {
    return {error: '内容服务暂不可用，请稍后重试。', status: error instanceof ServerApiError ? error.status : 503};
  }
}

export async function resolvePublic(slug: string) {
  const {data} = await serverApi<{contentId: string; canonicalUrl: string; redirected: boolean}>(`/links/resolve?slug=${encodeURIComponent(slug)}`);
  const path = canonicalPath(data.canonicalUrl, process.env.SITE_ORIGIN);
  if (!path) throw new ServerApiError(502, '内容地址响应不正确');
  return {...data, canonicalUrl: path};
}
export async function publicDetail(id: string) {
  const {data} = await serverApi<PublicMetadata>(`/contents/${encodeURIComponent(id)}`);
  const metadata = publicMetadata(data);
  let body: ReadableContent | undefined;
  let bodyError: string | undefined;
  if (!metadata.locked) {
    try {
      const readable = (await serverApi<ReadableContent>(`/contents/${encodeURIComponent(id)}/body`)).data;
      if (readable.locked) metadata.locked = true;
      else {
        const project = readable.project;
        body = {...metadata, bodyMarkdown: readable.bodyMarkdown,
          media: readable.media?.map(item => ({id: item.id, url: item.url, mime: item.mime, description: item.description})),
          project: project ? {name: project.name, oneLineIntro: project.oneLineIntro, backgroundMarkdown: project.backgroundMarkdown,
            responsibilityMarkdown: project.responsibilityMarkdown, resultMarkdown: project.resultMarkdown, techStack: project.techStack,
            projectPeriod: project.projectPeriod, sourceUrl: project.sourceUrl, demoUrl: project.demoUrl} : undefined};
      }
    }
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
  let image: string | undefined; let url: string | undefined;
  try {
    const base = origin && /^https?:\/\//.test(origin) ? new URL(origin).origin : undefined;
    if (candidate && (/^https?:\/\//.test(candidate) || base)) image = new URL(candidate, base).href;
    if (base) url = new URL(path, base).href;
  } catch { /* Omit invalid share URLs. */ }
  return {title: card.title || '短记录', description: card.summary || null,
    alternates: {canonical: path}, openGraph: {title: card.title || '短记录',
      description: card.summary, url, images: image ? [image] : []}};
}
export function siteMetadata(site?: PublicSite): Metadata {
  const name = site?.name || '我的桌面';
  const share = site?.shareImage ? contentMetadata({cover: site.shareImage} as PublicMetadata, '/').openGraph : undefined;
  return {title: {default: name, template: `%s · ${name}`}, description: site?.description || null,
    icons: publicImage(site?.icon) ? {icon: publicImage(site?.icon)!} : undefined,
    openGraph: {title: name, description: site?.description, images: share && 'images' in share ? share.images : []}};
}
