import type { Media, NamedItem, PublicCard } from './types';
import { safeUrl } from './safe-url';

export type PublicSeries = {id: string; name: string; slug?: string; cover?: Media; intro?: string};
export type PublicMetadata = PublicCard & {series?: PublicSeries[]};
export type PublicProfile = {avatar?: Media; nickname?: string; bio?: string; location?: string;
  contacts?: {label?: string; value?: string; url?: string}[]; socialLinks?: {label: string; url: string}[];
  experiences?: {id?: string; title?: string; organization?: string; period?: string; description?: string}[];
  resumeDownloadEnabled?: boolean};
export type HomeSection = {type?: string; kind?: string; enabled?: boolean; contentIds?: string[]; items?: PublicCard[]};
export type PublicSite = {name?: string; description?: string; icon?: Media; shareImage?: Media;
  navigation?: {label: string; url: string}[]; homeSections?: HomeSection[]; showReadCount?: boolean};
export type PublicNavigation = {previous?: PublicCard; next?: PublicCard; related?: PublicCard[]};
export function cardTitle(card: Pick<PublicCard, 'title' | 'type'>) {
  return card.title || (card.type === 'note' ? '查看短记录' : card.type === 'project' ? '查看项目' : '查看文章');
}
export function contentUrl(card: Pick<PublicCard, 'slug'>) {return `/c/${encodeURIComponent(card.slug)}`;}
export function canonicalPath(value: string) {
  return /^\/c\/[^/?#\\\s]+$/.test(value) && safeUrl(value) ? value : undefined;
}
export function publicImage(media?: Media | null) {return safeUrl(media?.url);}
export function publicDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'}).format(date);
}
export function publicCard(value: PublicCard): PublicCard {
  return {id: value.id, type: value.type, typeName: value.typeName, slug: value.slug,
    url: contentUrl(value), title: value.title, cover: value.cover ? {id: value.cover.id, url: publicImage(value.cover)} : undefined,
    summary: value.summary, category: value.category ? {id: value.category.id, name: value.category.name} : undefined,
    tags: Array.isArray(value.tags) ? value.tags.map(tag => ({id: tag.id, name: tag.name})) : [],
    publishedAt: value.publishedAt, updatedAt: value.updatedAt, accessMode: value.accessMode,
    locked: value.locked, readCount: value.readCount};
}
export function publicMetadata(value: PublicMetadata): PublicMetadata {
  return {...publicCard(value), series: Array.isArray(value.series) ? value.series.map(series => ({id: series.id, name: series.name, slug: series.slug, cover: series.cover, intro: series.intro})) : []};
}
export function filtersFrom(params: URLSearchParams, type?: string) {
  const page = params.get('page') || '1';
  const year = params.get('year') || '';
  const selectedType = type || params.get('type') || '';
  const invalid = !/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page)) ||
    (year !== '' && !/^\d{4}$/.test(year)) ||
    (selectedType !== '' && !['article', 'note', 'project'].includes(selectedType)) || (params.get('q')?.trim().length ?? 0) > 100;
  const result = new URLSearchParams();
  if (selectedType) result.set('type', selectedType);
  for (const key of ['year', 'categoryId', 'q']) {const value = params.get(key)?.trim(); if (value) result.set(key, value);}
  for (const tag of [...new Set(params.getAll('tagIds').filter(Boolean))]) result.append('tagIds', tag);
  result.set('page', page); result.set('pageSize', '20');
  result.set('sort', selectedType ? 'pinnedOrder' : 'publishedAtDesc');
  return {invalid, params: result, page: Number(page)};
}
export type FilterOptions = {items: NamedItem[]};
