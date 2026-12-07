import { useEffect, useRef, useState } from 'react';
import { articles, gallery, projectTabs } from './content.js';

function Modal({ title, kind, onClose, children }) {
  const ref = useRef(null);
  const returnFocus = useRef(document.activeElement);
  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = returnFocus.current;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);
  return <dialog ref={ref} className={`dialog dialog-${kind}`} aria-labelledby="dialog-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) {
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    } }}>
    <div className="dialog-top"><span id="dialog-title">{title}</span><button autoFocus onClick={onClose} className="close-button">关闭 <kbd>esc</kbd></button></div>
    {children}
  </dialog>;
}

function ArticleIndex({ onRead }) {
  const [category, setCategory] = useState('全部');
  const [search, setSearch] = useState('');
  const result = articles.filter((article) => (category === '全部' || article.category === category)
    && `${article.title} ${article.intro}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="index-content">
    <p className="eyebrow">慢慢积累的文字</p><h2>翻翻我的笔记本。</h2>
    <div className="index-tools"><div className="filters" aria-label="文章分类">{['全部', '生活', '技术', '随记'].map((item) =>
      <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div>
      <label className="search-label"><span className="sr-only">搜索文章</span><input type="search" placeholder="找一篇文章…" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
    <p className="result-count" role="status">{result.length} 篇文字</p>
    <div className="article-index">{result.map((article) => <button className="article-row" key={article.id} onClick={() => onRead(article.id)}>
      <span className="row-meta">{article.date}<span>{article.category}</span></span>
      <span><strong>{article.title}</strong><span className="row-intro">{article.intro}</span></span><span className="row-read">阅读</span>
    </button>)}</div>
    {result.length === 0 && <div className="empty-state"><h3>这一页暂时是空白。</h3><p>换个关键词，或看看全部文章。</p><button onClick={() => { setSearch(''); setCategory('全部'); }}>查看全部文章</button></div>}
  </div>;
}

function Reader({ id, onRead, onIndex }) {
  const index = Math.max(0, articles.findIndex((article) => article.id === id));
  const article = articles[index];
  return <article className="reader">
    <button className="back-link" onClick={onIndex}>返回文章目录</button>
    <div className="reading-meta"><span>{article.category}</span><time>{article.date}</time><span>约 {article.minutes} 分钟</span></div>
    <h1>{article.title}</h1><p className="reader-intro">{article.intro}</p>
    {article.image && <figure><img src={article.image} alt="梧桐树下的江边步道，远处是朦胧的城市天际线" /><figcaption>走慢一点，也会看见新的风景。</figcaption></figure>}
    <div className="prose">{article.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
    <div className="article-end">写到这里，先去过生活。</div>
    <nav className="reader-navigation" aria-label="文章翻阅">
      <button disabled={index === 0} onClick={() => onRead(articles[index - 1].id)}>上一篇{index > 0 && <strong>{articles[index - 1].title}</strong>}</button>
      <button disabled={index === articles.length - 1} onClick={() => onRead(articles[index + 1].id)}>下一篇{index < articles.length - 1 && <strong>{articles[index + 1].title}</strong>}</button>
    </nav><p className="sample-note">文字与影像为页面设计示例。</p>
  </article>;
}

function ProjectBody({ tab, compact = false }) {
  return <div className={compact ? 'project-body compact' : 'project-body'}>
    {tab === '概览' && <><p className="eyebrow">一个正在成形的个人项目</p><h2>一个自己的<br />写作空间。</h2><p>把想法写下来，把喜欢的东西留下来。<br />从一张桌面出发，连接代码和生活。</p>
      <img className="project-image" src="/assets/riverside.png" alt="博客内的生活影像示例：江边散步" />
      {!compact && <p>这是这次个人博客的设计探索。希望阅读像翻一本笔记本一样自然，作品像桌面上正在进行的事情一样，随时可以打开看看。</p>}</>}
    {tab === '设计' && <><p className="eyebrow">从物件出发</p><h2>一张桌面，<br />几种表达。</h2><p>纸质笔记本装下文章，电脑呈现作品，照片留下生活的片刻。</p><dl className="design-details"><div><dt>材质</dt><dd>纸张、陶瓷与磨砂金属</dd></div><div><dt>色彩</dt><dd>石墨蓝、雾灰、柔和纸色</dd></div><div><dt>字体</dt><dd>系统字体，清晰而克制</dd></div></dl></>}
    {tab === '进展' && <><p className="eyebrow">一步一步来</p><h2>先把体验<br />做好。</h2><ol className="project-progress"><li><span>已完成</span><strong>方向探索与视觉调整</strong></li><li className="current"><span>当前</span><strong>交互页面审核</strong></li><li><span>审核通过后</span><strong>进入后端开发</strong></li></ol><p>当前页面用示例内容呈现浏览体验。</p></>}
  </div>;
}

function Gallery({ index, onChange }) {
  const photo = gallery[index];
  useEffect(() => {
    function onKey(event) {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        onChange((index + (event.key === 'ArrowRight' ? 1 : gallery.length - 1)) % gallery.length);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, onChange]);
  return <div className="gallery-content"><figure><img src={photo.src} alt={photo.title} /><figcaption><h2>{photo.title}</h2><p>{photo.caption}</p></figcaption></figure>
    <div className="gallery-controls"><button onClick={() => onChange((index + gallery.length - 1) % gallery.length)}>上一张</button><span aria-live="polite">{index + 1} / {gallery.length}</span><button onClick={() => onChange((index + 1) % gallery.length)}>下一张</button></div>
  </div>;
}

export function App() {
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState('概览');
  const [panel, setPanel] = useState(null);
  const [photo, setPhoto] = useState(0);
  const article = articles[page];
  const close = () => setPanel(null);
  const read = (id) => setPanel({ type: 'reader', id });
  const title = { articles: '我的笔记本', reader: '阅读时间', projects: '桌面上的作品', gallery: '生活的切片', about: '关于这张桌面' }[panel?.type];
  useEffect(() => {
    if (panel) {
      document.querySelector('.dialog')?.scrollTo({ top: 0, behavior: 'instant' });
      document.querySelector('.close-button')?.focus({ preventScroll: true });
    }
  }, [panel]);
  return <>
    <a className="skip-link" href="#notebook">跳到文章</a>
    <main className="desktop" id="desktop">
      <div className="scene" aria-hidden="true"><img src="/assets/desk-scene.png" alt="" fetchPriority="high" /></div>
      <header className="site-header"><a href="#desktop" className="wordmark" onClick={close}>我的桌面<span className="brand-dot" aria-hidden="true">.</span></a>
        <nav aria-label="主导航"><button onClick={() => setPanel({ type: 'articles' })}>文章</button><button onClick={() => setPanel({ type: 'projects' })}>作品</button><button onClick={() => setPanel({ type: 'about' })}>关于</button></nav>
      </header>
      <section className="intro" aria-labelledby="intro-title"><h1 id="intro-title">写一点，<br />做一点。</h1><p>软件工程大四在读。<br className="mobile-break" />在代码与生活之间，留下自己的记录。</p></section>
      <button className="photo-entry" aria-label="翻看生活照片" onClick={() => { setPhoto(0); setPanel({ type: 'gallery' }); }}><span>生活的切片<span className="photo-hint">点击翻看</span></span></button>
      <p className="nameplate">这里的内容，可以慢慢翻。</p>
      <span className="notebook-tab" aria-hidden="true">最近在写</span>
      <section className="notebook" id="notebook" aria-labelledby="notebook-title">
        <div className="paper-content" key={article.id}><div className="paper-meta"><time>{article.date}</time><span>{article.category}</span></div>
          <h2 id="notebook-title"><button onClick={() => read(article.id)}>{article.title}</button></h2>
          <p>{article.intro}</p><p className="paper-extra">{article.paragraphs.at(-1)}</p>
          <button className="text-link paper-read" onClick={() => read(article.id)}>展开这一页</button>
        </div>
        <div className="paper-pager"><button aria-label="笔记本上一页" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button><span aria-live="polite">{page + 1} / {articles.length}</span><button aria-label="笔记本下一页" disabled={page === articles.length - 1} onClick={() => setPage(page + 1)}>下一页</button></div>
      </section>
      <section className="recent-index" aria-label="最近的文章"><h2>最近的文章</h2>{articles.map((item, index) => <button key={item.id} className={index === page ? 'selected' : ''} aria-pressed={index === page} onClick={() => setPage(index)}><time>{item.date.slice(5).replace('.', '/')}</time><span>{item.title}</span></button>)}</section>
      <button className="project-note" onClick={() => setPanel({ type: 'projects' })}><span>最近在做</span><strong>一个自己的写作空间</strong><small>打开项目手记</small></button>
      <section className="laptop" aria-label="项目预览"><div className="screen-header"><span>我的博客</span><span>项目手记</span></div><div className="screen-body"><nav aria-label="项目视角">{projectTabs.map((item) => <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}<button className="screen-open" onClick={() => setPanel({ type: 'projects' })}>展开项目</button></nav><ProjectBody tab={tab} compact /></div></section>
      <footer className="desk-footer"><span>文字与影像为设计示例</span><button onClick={() => setPanel({ type: 'about' })}>认识一下桌面的主人</button></footer>
    </main>
    {panel && <Modal kind={panel.type} title={title} onClose={close}>
      {panel.type === 'articles' && <ArticleIndex onRead={read} />}
      {panel.type === 'reader' && <Reader id={panel.id} onRead={read} onIndex={() => setPanel({ type: 'articles' })} />}
      {panel.type === 'projects' && <div className="project-detail"><div className="project-detail-header"><span>个人博客 / 示例项目</span><div className="filters" aria-label="项目详情分类">{projectTabs.map((item) => <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div></div><ProjectBody tab={tab} /><button className="back-link" onClick={() => setPanel({ type: 'articles' })}>去读一篇文章</button></div>}
      {panel.type === 'gallery' && <Gallery index={photo} onChange={setPhoto} />}
      {panel.type === 'about' && <section className="about-content"><p className="eyebrow">你好，很高兴在这里遇见你。</p><h2>桌面不大，<br />装得下喜欢的事。</h2><p>我是一名软件工程专业的大四学生。喜欢把想法做出来，也喜欢在日常里留意一些微小的事情。</p><p>这张桌面上，有正在写的文章、正在做的项目，也有路上偶然拍下的画面。你可以随意翻翻，不用急着看完。</p><div className="about-links"><button onClick={() => setPanel({ type: 'articles' })}>翻翻笔记本</button><button onClick={() => setPanel({ type: 'projects' })}>看看正在做的事</button></div><p className="sample-note">个人介绍为示例文案，待替换为正式资料。</p></section>}
    </Modal>}
  </>;
}
