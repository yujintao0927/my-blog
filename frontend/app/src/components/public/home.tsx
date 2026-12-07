'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePublicResource as useResource, usePublicSelection, type PublicSeed } from '@/lib/public-resource';
import { cardTitle, contentUrl, publicDate, publicImage, type PublicProfile, type PublicSite } from '@/lib/public';
import type { PublicCard } from '@/lib/types';
import { safeUrl } from '@/lib/safe-url';
import { Empty, Loading, Notice } from '@/components/ui';
import { PublicImage } from './image';

export function Home({initial}: {initial: {site: PublicSeed<PublicSite>; profile: PublicSeed<PublicProfile>; featured: PublicSeed<{items: PublicCard[]}>; selection: PublicSeed<{items: PublicCard[]}> & {ids: string[]}}}) {
  const site = useResource<PublicSite>('/site', initial.site); const profile = useResource<PublicProfile>('/profile', initial.profile);
  const featured = useResource<{items: PublicCard[]}>('/contents?featured=true&sort=featuredOrder&page=1&pageSize=100', initial.featured);
  const sections = site.data?.homeSections?.filter(section => section.enabled) || [];
  const selection = usePublicSelection([...new Set(sections.flatMap(section => section.items.map(item => item.id)))], initial.selection);
  const [page, setPage] = useState(0); const [projectIndex, setProjectIndex] = useState(0);
  const [view, setView] = useState('概览');
  const cards = sections.filter(section => section.id !== 'projects').flatMap(section => {
    const selected = section.items.flatMap(item => {const card = selection.data?.items.find(card => card.id === item.id); return card ? [card] : [];});
    if (section.id !== 'featured') return selected;
    const ordered = (featured.data?.items || []).filter(card => selected.some(item => item.id === card.id));
    return [...ordered, ...selected.filter(card => !ordered.some(item => item.id === card.id))];
  });
  const currentPage = Math.min(page, Math.max(0, cards.length - 1));
  const article = cards[currentPage];
  const projectSection = site.data?.homeSections?.find(section => section.id === 'projects' && section.enabled);
  const configuredIds = projectSection?.items.map(item => item.id) || [];
  const selectedProjects = configuredIds.map(id => selection.data?.items.find(item => item.id === id)).filter((item): item is PublicCard => Boolean(item));
  const project = selectedProjects[Math.min(projectIndex, Math.max(0, selectedProjects.length - 1))];
  const selectedState = site.error || site.loading ? site : selection;
  const notebookState = selectedState.error || selectedState.loading ? selectedState : sections.some(section => section.id === 'featured') ? featured : selectedState;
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
      {state(notebookState, !cards.length)}{article && <div className="paper-content"><div className="paper-meta"><time>{publicDate(article.publishedAt)}</time><span>{article.category?.name}</span></div><h2><Link prefetch={false} href={contentUrl(article)}>{cardTitle(article)}</Link></h2>{article.summary && <p>{article.summary}</p>}<Link prefetch={false} className="text-link paper-read" href={contentUrl(article)}>展开这一页{article.locked && ' · 需密码'}</Link></div>}
      <div className="paper-pager"><button aria-label="笔记本上一页" disabled={!cards.length || currentPage <= 0} onClick={() => setPage(currentPage - 1)}>上一页</button><span aria-live="polite">{cards.length ? currentPage + 1 : 0} / {cards.length}</span><button aria-label="笔记本下一页" disabled={currentPage >= cards.length - 1} onClick={() => setPage(currentPage + 1)}>下一页</button></div>
    </section>
    <section className="recent-index" aria-label="精选索引"><h2>最近在写</h2>{cards.slice(0, 3).map((card, index) => <button key={`${card.id}-${index}`} aria-pressed={currentPage === index} className={currentPage === index ? 'selected' : ''} onClick={() => setPage(index)}><time>{publicDate(card.publishedAt).slice(5)}</time><span>{cardTitle(card)}</span></button>)}<Link href="/articles">全部文章</Link></section>
    <Link href={project ? contentUrl(project) : '/projects'} prefetch={false} className="project-note"><span>最近在做</span><strong>{project ? cardTitle(project) : '项目作品'}</strong><small>打开项目手记</small></Link>
    <section className="laptop" aria-label="项目预览"><div className="screen-header"><span>{project ? cardTitle(project) : '项目作品'}</span></div><div className="screen-body"><nav aria-label="项目视角">{['概览', '设计', '进展'].map(item => <button key={item} aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}<Link href="/projects" className="screen-open">全部作品</Link></nav><div className="project-body compact">
      {state(selectedState, !project)}{project && <><h2>{cardTitle(project)}</h2>{view === '概览' && <>{project.summary && <p>{project.summary}</p>}<Link prefetch={false} href={contentUrl(project)}>阅读项目{project.locked && ' · 需密码'}</Link></>}{view === '设计' && <>{publicImage(project.cover) ? <PublicImage src={publicImage(project.cover)!} alt={`${cardTitle(project)}的封面`} /> : <p>完整设计说明请打开项目阅读。</p>}</>}{view === '进展' && <><p>发布于 {publicDate(project.publishedAt)}{project.updatedAt && ` · 更新于 ${publicDate(project.updatedAt)}`}</p><p>具体进展以项目公开说明为准。</p>{selectedProjects.length > 1 && selectedProjects.map((item, index) => <button key={item.id} aria-pressed={index === projectIndex} onClick={() => setProjectIndex(index)}>{cardTitle(item)}</button>)}</>}</>}
    </div></div></section>
    <footer className="desk-footer"><Link href="/contents">搜索与归档</Link><Link href="/series">系列专题</Link><a href="/rss.xml">RSS</a><Link href="/about">关于</Link></footer>
  </main>;
}
