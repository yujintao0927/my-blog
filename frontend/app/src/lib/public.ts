import type { Media, NamedItem, PublicCard } from './types';
import { safeUrl } from './safe-url';
import type { PublicProfile, PublicSite } from './site-profile-contracts';
export type { PublicProfile, PublicSite } from './site-profile-contracts';

export type PublicSeries = {id: string; name: string; slug?: string; cover?: Media; intro?: string};
export type PublicMetadata = PublicCard & {series?: PublicSeries[]};
export type PublicNavigation = {previous?: PublicCard; next?: PublicCard; related?: PublicCard[]};
export function cardTitle(card: Pick<PublicCard, 'title' | 'type'>) {
  return card.title || (card.type === 'note' ? '查看短记录' : card.type === 'project' ? '查看项目' : '查看文章');
}
export function contentUrl(card: Pick<PublicCard, 'slug'>) {return `/c/${encodeURIComponent(card.slug)}`;}
export function canonicalPath(value: string, siteOrigin?: string) {
  if (!safeUrl(value)) return;
  let path = value;
  if (/^https?:\/\//i.test(value)) {
    if (!siteOrigin || !safeUrl(siteOrigin)) return;
    try {
      const target = new URL(value); const site = new URL(siteOrigin);
      if (!['http:', 'https:'].includes(site.protocol) || site.username || site.password ||
        target.origin !== site.origin || target.username || target.password || target.search || target.hash) return;
      path = target.pathname;
    } catch {return;}
  }
  return /^\/c\/[^/?#\\\s]+$/.test(path) ? path : undefined;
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
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' ? value : undefined;
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
function image(value: unknown): Media | undefined {const item = record(value); return text(item.id) ? {id: String(item.id), url: safeUrl(item.url)} : undefined;}
export function profileProjection(value: unknown): PublicProfile {
  const item = record(value);
  const contacts = (value: unknown) => array(value).flatMap(value => {const entry = record(value); return text(entry.label) && text(entry.value) ? [{label: String(entry.label), value: String(entry.value)}] : [];});
  return {nickname: text(item.nickname), bio: text(item.bio), location: text(item.location), avatar: image(item.avatar),
    contacts: contacts(item.contacts), socialLinks: contacts(item.socialLinks), resumeDownloadEnabled: item.resumeDownloadEnabled === true,
    experiences: array(item.experiences).flatMap(value => {const entry = record(value); return ['education', 'internship', 'work'].includes(String(entry.type)) ? [{type: entry.type as 'education' | 'internship' | 'work', startDate: text(entry.startDate), endDate: text(entry.endDate), organization: text(entry.organization), description: text(entry.description)}] : [];})};
}
export function siteProjection(value: unknown): PublicSite {
  const item = record(value);
  return {name: text(item.name), description: text(item.description), icon: image(item.icon), shareImage: image(item.shareImage), showReadCount: item.showReadCount === true,
    navigation: array(item.navigation).flatMap(value => {const entry = record(value); const url = safeUrl(entry.url); return text(entry.label) && url ? [{label: String(entry.label), url}] : [];}),
    homeSections: array(item.homeSections).flatMap(value => {const entry = record(value); return text(entry.id) ? [{id: String(entry.id), enabled: entry.enabled === true,
      items: entry.enabled === true ? array(entry.items).filter(value => {const card = record(value); return typeof card.id === 'string' && typeof card.slug === 'string' && ['article', 'note', 'project'].includes(String(card.type));}).map(value => publicCard(value as PublicCard)) : []}] : [];})};
}
export function normalizePublicData<T>(path: string, data: T): T {
  if (path === '/profile') return profileProjection(data) as T;
  if (path === '/site') return siteProjection(data) as T;
  if (/^\/contents(?:\?|$)/.test(path)) return {items: array(record(data).items).map(value => publicCard(value as PublicCard))} as T;
  if (/^\/contents\/[^/?]+(?:\?|$)/.test(path)) return publicMetadata(data as PublicMetadata) as T;
  return data;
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
