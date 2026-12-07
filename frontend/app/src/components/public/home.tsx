'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePublicResource as useResource, type PublicSeed } from '@/lib/public-resource';
import { cardTitle, contentUrl, publicDate, publicImage, type PublicProfile, type PublicSite } from '@/lib/public';
import type { PublicCard } from '@/lib/types';
import { safeUrl } from '@/lib/safe-url';
import { Empty, Loading, Notice } from '@/components/ui';
import { PublicImage } from './image';

export function Home({initial}: {initial: {site: PublicSeed<PublicSite>; profile: PublicSeed<PublicProfile>; featured: PublicSeed<{items: PublicCard[]}>; projects: PublicSeed<{items: PublicCard[]}>}}) {
  const site = useResource<PublicSite>('/site', initial.site); const profile = useResource<PublicProfile>('/profile', initial.profile);
  const featured = useResource<{items: PublicCard[]}>('/contents?featured=true&sort=featuredOrder&page=1&pageSize=100', initial.featured);
  const projects = useResource<{items: PublicCard[]}>('/contents?type=project&page=1&pageSize=100', initial.projects);
  const [page, setPage] = useState(0); const [projectIndex, setProjectIndex] = useState(0);
  const [view, setView] = useState('概览');
  const cards = featured.data?.items || []; const article = cards[Math.min(page, Math.max(0, cards.length - 1))];
  const projectSection = site.data?.homeSections?.find(section => ['projects', 'project'].includes(section.type || section.kind || ''));
  const configuredIds = projectSection?.contentIds || projectSection?.items?.map(item => item.id) || [];
  const selectedProjects = configuredIds.map(id => projects.data?.items.find(item => item.id === id)).filter((item): item is PublicCard => Boolean(item));
  const project = selectedProjects[Math.min(projectIndex, Math.max(0, selectedProjects.length - 1))];
  const photoContent = cards.find(card => card.cover);
  function state(resource: {loading: boolean; error: unknown; reload: () => void}, empty: boolean) {
    return resource.loading ? <Loading /> : resource.error ? <Notice error={resource.error} retry={resource.reload} /> : empty ? <Empty /> : null;
  }
  return <main className="desktop public-home" id="main-content">
    <div className="scene" aria-hidden="true"><img src="/assets/desk-scene.png" alt="" fetchPriority="high" /></div>
    <header className="site-header"><Link href="/" className="wordmark">{site.data?.name || '我的桌面'}<span className="brand-dot">.</span></Link>
      <nav aria-label="主导航">{site.data?.navigation?.length ? site.data.navigation.map((item, index) => {const url = safeUrl(item.url); return url ? <a key={index} href={url}>{item.label}</a> : null;}) : <><Link href="/articles">文章</Link><Link href="/notes">短记录</Link><Link href="/projects">作品</Link><Link href="/about">关于</Link></>}</nav>
    </header>
    <section className="intro"><h1>{profile.data?.nickname || site.data?.name || '我的桌面'}</h1>{profile.data?.bio && <p>{profile.data.bio}</p>}{state(profile, false)}{state(site, false)}</section>
    {photoContent && <Link prefetch={false} className="photo-entry" href={contentUrl(photoContent)} aria-label={`查看内容中的影像：${cardTitle(photoContent)}`}><span>内容中的影像<span className="photo-hint">打开这篇内容</span></span></Link>}
    <p className="nameplate">{site.data?.description}</p><span className="notebook-tab">精选内容</span>
    <section className="notebook" id="notebook" aria-label="精选笔记本">
      {state(featured, !cards.length)}{article && <div className="paper-content"><div className="paper-meta"><time>{article.publishedAt.slice(0, 10)}</time><span>{article.category?.name}</span></div><h2><Link prefetch={false} href={contentUrl(article)}>{cardTitle(article)}</Link></h2>{article.summary && <p>{article.summary}</p>}<Link prefetch={false} className="text-link paper-read" href={contentUrl(article)}>展开这一页{article.locked && ' · 需密码'}</Link></div>}
      <div className="paper-pager"><button aria-label="笔记本上一页" disabled={!cards.length || page <= 0} onClick={() => setPage(page - 1)}>上一页</button><span aria-live="polite">{cards.length ? page + 1 : 0} / {cards.length}</span><button aria-label="笔记本下一页" disabled={page >= cards.length - 1} onClick={() => setPage(page + 1)}>下一页</button></div>
    </section>
    <section className="recent-index" aria-label="精选索引"><h2>最近在写</h2>{cards.slice(0, 3).map((card, index) => <button key={card.id} aria-pressed={page === index} className={page === index ? 'selected' : ''} onClick={() => setPage(index)}><time>{card.publishedAt.slice(5, 10)}</time><span>{cardTitle(card)}</span></button>)}<Link href="/articles">全部文章</Link></section>
    <Link href={project ? contentUrl(project) : '/projects'} prefetch={false} className="project-note"><span>最近在做</span><strong>{project ? cardTitle(project) : '项目作品'}</strong><small>打开项目手记</small></Link>
    <section className="laptop" aria-label="项目预览"><div className="screen-header"><span>{project ? cardTitle(project) : '项目作品'}</span></div><div className="screen-body"><nav aria-label="项目视角">{['概览', '设计', '进展'].map(item => <button key={item} aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}<Link href="/projects" className="screen-open">全部作品</Link></nav><div className="project-body compact">
      {state(projects, !project)}{project && <><h2>{cardTitle(project)}</h2>{view === '概览' && <>{project.summary && <p>{project.summary}</p>}<Link prefetch={false} href={contentUrl(project)}>阅读项目{project.locked && ' · 需密码'}</Link></>}{view === '设计' && <>{publicImage(project.cover) ? <PublicImage src={publicImage(project.cover)!} alt={`${cardTitle(project)}的封面`} /> : <p>完整设计说明请打开项目阅读。</p>}</>}{view === '进展' && <><p>发布于 {publicDate(project.publishedAt)}{project.updatedAt && ` · 更新于 ${publicDate(project.updatedAt)}`}</p><p>具体进展以项目公开说明为准。</p>{selectedProjects.length > 1 && selectedProjects.map((item, index) => <button key={item.id} aria-pressed={index === projectIndex} onClick={() => setProjectIndex(index)}>{cardTitle(item)}</button>)}</>}</>}
    </div></div></section>
    <footer className="desk-footer"><Link href="/contents">搜索与归档</Link><Link href="/series">系列专题</Link><a href="/rss.xml">RSS</a><Link href="/about">关于</Link></footer>
  </main>;
}
