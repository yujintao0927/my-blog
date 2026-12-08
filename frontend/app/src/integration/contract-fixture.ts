// One isolated contract fixture shared by actual admin and public consumers.
// These projection bridges simulate the documented backend response, not backend authorization.
import type { AdminProfile, AdminSite, PublicProfile, PublicSite } from '@/lib/site-profile-contracts';
import type { Media, PublicCard } from '@/lib/types';

function card(id: string, type: PublicCard['type'], title: string): PublicCard {
  return {id, type, title, slug: id, url: `/c/${id}`, tags: [], publishedAt: '2026-12-07T18:00:00Z', accessMode: 'public', locked: false};
}
export const contentFixture = {
  p1: {card: card('p1', 'project', '第一个测试项目'), status: 'published'},
  p2: {card: card('p2', 'project', '第二个测试项目'), status: 'published'},
  draft: {card: card('draft-private', 'project', '不可公开草稿'), status: 'draft'},
  withdrawn: {card: card('withdrawn-private', 'project', '不可公开撤下项'), status: 'withdrawn'},
  trashed: {card: card('trashed-private', 'project', '不可公开回收站项'), status: 'trashed'},
  n1: {card: card('n1', 'note', '关闭分区中的记录'), status: 'published'},
  a1: {card: card('a1', 'article', '同 fixture 的公开文章'), status: 'published'},
} as const;
export const adminSiteFixture: AdminSite = {
  revision: 'site-r1', name: '契约测试桌面', description: '同一份保存数据贯穿两侧消费者', navigation: [], showReadCount: false,
  homeSections: [{id: 'projects', enabled: true, contentIds: ['p2', 'draft', 'p1', 'withdrawn', 'trashed']},
    {id: 'notes', enabled: false, contentIds: ['n1']},
    {id: 'articles', enabled: true, contentIds: ['a1']},
    {id: 'featured', enabled: false, contentIds: []}],
};
export const adminProfileFixture: AdminProfile = {
  revision: 'profile-r1', fields: {avatar: 'avatar-test', nickname: '测试昵称', bio: '同 fixture 公开简介', location: '隐藏所在地',
    contacts: [{label: '公开联系二', value: 'second@example.test', visible: true}, {label: '隐藏联系', value: 'hidden@example.test', visible: false}, {label: '公开联系一', value: 'first@example.test', visible: true}],
    socialLinks: [{label: '测试主页', value: 'https://example.test/profile', visible: true}, {label: '隐藏主页', value: 'https://private.example.test', visible: false}]},
  visibility: {avatar: true, nickname: true, bio: true, location: false, contacts: true, socialLinks: true},
  experiences: [{type: 'work', startDate: '2024-01', endDate: '2026-12', organization: '测试单位', description: '公开工作', visible: true},
    {type: 'internship', organization: '隐藏实习', visible: false},
    {type: 'education', startDate: '2018-09', endDate: '2022-06', organization: '测试学校', visible: true}],
  resume: {mediaId: 'resume-test', downloadEnabled: true},
};
export const fixtureMedia: Record<string, Media> = {'avatar-test': {id: 'avatar-test', url: '/api/v1/media/avatar-test/file'}};
export function projectSavedSiteForFixture(saved: Omit<AdminSite, 'revision'>): PublicSite {
  return {name: saved.name, description: saved.description, navigation: saved.navigation, showReadCount: saved.showReadCount,
    homeSections: saved.homeSections.map(section => ({id: section.id, enabled: section.enabled,
      items: section.enabled ? section.contentIds.flatMap(id => {
        const entry = contentFixture[id as keyof typeof contentFixture];
        return entry?.status === 'published' ? [entry.card] : [];
      }) : []}))};
}
export function projectSavedProfileForFixture(saved: Omit<AdminProfile, 'revision'>): PublicProfile {
  const {fields, visibility} = saved;
  return {
    ...(visibility.avatar && fields.avatar ? {avatar: fixtureMedia[fields.avatar]} : {}),
    ...(visibility.nickname ? {nickname: fields.nickname} : {}), ...(visibility.bio ? {bio: fields.bio} : {}),
    ...(visibility.location ? {location: fields.location} : {}),
    ...(visibility.contacts ? {contacts: fields.contacts?.filter(item => item.visible).map(({label, value}) => ({label, value}))} : {}),
    ...(visibility.socialLinks ? {socialLinks: fields.socialLinks?.filter(item => item.visible).map(({label, value}) => ({label, value}))} : {}),
    experiences: saved.experiences.filter(item => item.visible).map(({visible: _visible, ...item}) => item),
    resumeDownloadEnabled: saved.resume.downloadEnabled && Boolean(saved.resume.mediaId),
  };
}
