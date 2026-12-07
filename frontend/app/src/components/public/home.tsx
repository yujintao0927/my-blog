'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { usePublicResource, type PublicSeed } from '@/lib/public-resource';
import { cardTitle, contentUrl, publicDate, publicImage, type PublicProfile, type PublicSite } from '@/lib/public';
import type { PublicHomeSection } from '@/lib/site-profile-contracts';
import type { PublicCard } from '@/lib/types';
import { safeUrl } from '@/lib/safe-url';
import { Empty, Loading, Notice } from '@/components/ui';
import { PublicImage } from './image';

type ModuleId = 'articles' | 'notes' | 'projects' | 'featured';
type HomeInitial = {
  site?: PublicSeed<PublicSite>; profile?: PublicSeed<PublicProfile>;
  featured?: PublicSeed<{items: PublicCard[]}>;
  // Existing server pages may supply this seed; public section items are authoritative here.
  selection?: PublicSeed<{items: PublicCard[]}> & {ids: string[]};
};
const modules: Record<ModuleId, {title: string; url: string; link: string}> = {
  articles: {title: '文章', url: '/articles', link: '全部文章'},
  notes: {title: '短记录', url: '/notes', link: '全部短记录'},
  projects: {title: '项目作品', url: '/projects', link: '全部作品'},
  featured: {title: '精选内容', url: '/contents', link: '内容目录'},
};
function isModule(value: string): value is ModuleId {return Object.hasOwn(modules, value);}
function ModuleFrame({id, children}: {id: ModuleId; children: ReactNode}) {
  const module = modules[id];
  return <section className={`home-module home-module-${id}`} data-home-section={id} aria-labelledby={`home-${id}-title`}>
    <header className="home-module-heading"><h2 id={`home-${id}-title`}>{module.title}</h2><Link href={module.url}>{module.link}</Link></header>
    {children}
  </section>;
}
function ContentModule({items, type}: {items: PublicCard[]; type: 'article' | 'note'}) {
  const cards = items.filter(card => card.type === type);
  if (!cards.length) return <Empty>暂时没有公开内容。</Empty>;
  return <ul className="home-content-list">{cards.map(card => <li key={card.id}>
    <p className="home-card-meta"><time dateTime={card.publishedAt}>{publicDate(card.publishedAt)}</time>{card.locked && <span>需密码</span>}</p>
    <h3><Link prefetch={false} href={contentUrl(card)}>{cardTitle(card)}</Link></h3>
    {card.summary && <p className="home-card-summary">{card.summary}</p>}
    {publicImage(card.cover) && <PublicImage src={publicImage(card.cover)!} alt={`${cardTitle(card)}的封面`} />}
  </li>)}</ul>;
}
function FeaturedModule({initial}: {initial?: PublicSeed<{items: PublicCard[]}>}) {
  const resource = usePublicResource<{items: PublicCard[]}>('/contents?featured=true&sort=featuredOrder&page=1&pageSize=100', initial);
  const [page, setPage] = useState(0);
  const cards = resource.data?.items || [];
  const currentPage = Math.min(page, Math.max(0, cards.length - 1));
  const card = cards[currentPage];
  if (resource.loading) return <Loading />;
  if (resource.error) return <Notice error={resource.error} retry={resource.reload} />;
  if (!card) return <Empty>暂时没有精选内容。</Empty>;
  const photo = cards.find(item => publicImage(item.cover));
  return <>
    <section className="home-notebook" aria-label="精选笔记本">
      <div className="paper-meta"><time dateTime={card.publishedAt}>{publicDate(card.publishedAt)}</time><span>{card.category?.name}</span>{card.locked && <span>需密码</span>}</div>
      <div className="home-paper-copy" key={card.id}><h3><Link prefetch={false} href={contentUrl(card)}>{cardTitle(card)}</Link></h3>
        {card.summary && <p>{card.summary}</p>}
        <Link prefetch={false} className="home-reading-link" href={contentUrl(card)}>展开这一页</Link>
      </div>
      <nav className="home-pager" aria-label="笔记本翻页">
        <button aria-label="笔记本上一页" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>上一页</button>
        <span aria-live="polite">{currentPage + 1} / {cards.length}</span>
        <button aria-label="笔记本下一页" disabled={currentPage === cards.length - 1} onClick={() => setPage(currentPage + 1)}>下一页</button>
      </nav>
    </section>
    <nav className="recent-index" aria-label="最近精选索引"><h3>最近精选</h3>{cards.slice(0, 3).map((item, index) => <button key={item.id} aria-pressed={currentPage === index} className={currentPage === index ? 'selected' : ''} onClick={() => setPage(index)}><time dateTime={item.publishedAt}>{publicDate(item.publishedAt).slice(5)}</time><span>{cardTitle(item)}</span></button>)}</nav>
    {photo && <Link prefetch={false} className="home-photo-entry" href={contentUrl(photo)}><PublicImage src={publicImage(photo.cover)!} alt={`${cardTitle(photo)}的公开封面`} /><span>内容中的影像 · 打开这篇内容</span></Link>}
  </>;
}
function ProjectsModule({items}: {items: PublicCard[]}) {
  const [index, setIndex] = useState(0); const [view, setView] = useState('概览');
  const projects = items.filter(card => card.type === 'project');
  const currentIndex = Math.min(index, Math.max(0, projects.length - 1));
  const project = projects[currentIndex];
  if (!project) return <Empty>暂时没有公开项目。</Empty>;
  return <>
    <Link className="home-project-note" prefetch={false} href={contentUrl(project)}><span>最近在做</span><span>打开项目手记</span></Link>
    <section className="home-project-screen" aria-label="项目预览">
      <nav className="home-project-tabs" aria-label="项目视角">{['概览', '设计', '进展'].map(tab => <button key={tab} aria-pressed={view === tab} onClick={() => setView(tab)}>{tab}</button>)}</nav>
      <div className="home-project-body"><h3>{cardTitle(project)}</h3>
        {view === '概览' && (project.summary ? <p>{project.summary}</p> : <p className="muted">暂无公开简介。</p>)}
        {view === '设计' && (publicImage(project.cover) ? <PublicImage src={publicImage(project.cover)!} alt={`${cardTitle(project)}的封面`} /> : <p>完整设计说明请打开项目阅读。</p>)}
        {view === '进展' && <><p>发布于 {publicDate(project.publishedAt)}{project.updatedAt && ` · 更新于 ${publicDate(project.updatedAt)}`}</p><p className="muted">具体进展以项目公开说明为准。</p>
          {projects.length > 1 && <div className="home-project-switcher" aria-label="选择项目">{projects.map((item, itemIndex) => <button key={item.id} aria-pressed={currentIndex === itemIndex} onClick={() => setIndex(itemIndex)}>{cardTitle(item)}</button>)}</div>}
        </>}
        <Link className="home-reading-link" prefetch={false} href={contentUrl(project)}>阅读项目{project.locked && ' · 需密码'}</Link>
      </div>
    </section>
  </>;
}
export function Home({initial}: {initial: HomeInitial}) {
  const site = usePublicResource<PublicSite>('/site', initial.site);
  const profile = usePublicResource<PublicProfile>('/profile', initial.profile);
  const knownSite = site.data || initial.site?.data;
  const seen = new Set<string>();
  const sections = (knownSite?.homeSections || []).filter(section => {
    if (!isModule(section.id) || !section.enabled || seen.has(section.id)) return false;
    seen.add(section.id); return true;
  });
  function body(section: PublicHomeSection) {
    if (site.loading) return <Loading />;
    if (site.error) return <Notice error={site.error} retry={site.reload} />;
    const items = Array.isArray(section.items) ? section.items : [];
    switch (section.id) {
      case 'articles': return <ContentModule items={items} type="article" />;
      case 'notes': return <ContentModule items={items} type="note" />;
      case 'projects': return <ProjectsModule items={items} />;
      case 'featured': return <FeaturedModule initial={initial.featured} />;
    }
  }
  return <main className="public-home home-desk" id="main-content">
    <div className="home-scene" aria-hidden="true"><img src="/assets/desk-scene.png" alt="" width={1487} height={1058} fetchPriority="high" /></div>
    <div className="home-shell">
      <header className="home-masthead"><Link className="home-brand" href="/">{site.data?.name || '我的桌面'}<span aria-hidden="true">.</span></Link>
        <nav aria-label="主导航">{site.data?.navigation?.length ? site.data.navigation.map((item, index) => {const url = safeUrl(item.url); return url ? <a key={index} href={url}>{item.label}</a> : null;}) : <><Link href="/articles">文章</Link><Link href="/notes">短记录</Link><Link href="/projects">作品</Link><Link href="/about">关于</Link></>}</nav>
      </header>
      <section className="home-intro"><h1>{profile.data?.nickname || site.data?.name || '我的桌面'}</h1>{profile.data?.bio && <p>{profile.data.bio}</p>}{site.data?.description && <p className="home-site-description">{site.data.description}</p>}
        {profile.loading ? <Loading /> : profile.error ? <Notice error={profile.error} retry={profile.reload} /> : null}
      </section>
      <div className="home-modules">
        {!sections.length && (site.loading ? <Loading /> : site.error ? <Notice error={site.error} retry={site.reload} /> : <Empty>暂时没有启用的首页内容。</Empty>)}
        {sections.map(section => <ModuleFrame key={section.id} id={section.id as ModuleId}>{body(section)}</ModuleFrame>)}
      </div>
      <footer className="home-footer"><Link href="/contents">搜索与归档</Link><Link href="/series">系列专题</Link><a href="/rss.xml">RSS</a><Link href="/about">关于</Link></footer>
    </div>
  </main>;
}
