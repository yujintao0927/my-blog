'use client';
import { usePublicResource as useResource, type PublicSeed } from '@/lib/public-resource';
import { PublicImage } from './image';
import { safeUrl } from '@/lib/safe-url';
import { publicImage, type PublicProfile } from '@/lib/public';
import { Empty, Loading, Notice, PageHeading } from '@/components/ui';
export function About({initial}: {initial: PublicSeed<PublicProfile>}) {
  const resource = useResource<PublicProfile>('/profile', initial); const profile = resource.data;
  return <><PageHeading title="关于" />{resource.loading ? <Loading /> : resource.error ? <Notice error={resource.error} retry={resource.reload} /> : profile && <>
    {publicImage(profile.avatar) && <PublicImage className="public-avatar" src={publicImage(profile.avatar)!} alt={`${profile.nickname || '作者'}的头像`} />}
    {profile.nickname && <h2>{profile.nickname}</h2>}{profile.bio && <p className="public-bio">{profile.bio}</p>}{profile.location && <p>{profile.location}</p>}
    {profile.contacts?.map((contact, index) => {const url = safeUrl(contact.value, true); return <p key={index}>{contact.label} {url ? <a href={url} rel="noopener noreferrer">{contact.value}</a> : contact.value}</p>;})}
    {profile.socialLinks?.map((item, index) => {const url = safeUrl(item.value, true); return <p key={index}>{url ? <a href={url} rel="noopener noreferrer" target="_blank">{item.label}</a> : <>{item.label} {item.value}</>}</p>;})}
    {profile.experiences?.map((item, index) => <section key={index}><h2>{{education: '教育经历', internship: '实习经历', work: '工作经历'}[item.type]}</h2>{item.organization && <p>{item.organization}</p>}{(item.startDate || item.endDate) && <p>{item.startDate} {item.endDate && `— ${item.endDate}`}</p>}{item.description && <p>{item.description}</p>}</section>)}
    {profile.resumeDownloadEnabled && <p><a href="/api/v1/resume/download">下载 PDF 简历</a></p>}
    {!profile.nickname && !profile.bio && !profile.location && !profile.contacts?.length && !profile.socialLinks?.length && !profile.experiences?.length && !profile.resumeDownloadEnabled && <Empty>暂未提供公开资料。</Empty>}
  </>}</>;
}
