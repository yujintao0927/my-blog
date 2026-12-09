const prose = [
  '把一些还没成形的想法写下来。在忙碌的项目之外，也给日常留一点位置。',
  '如果把网站做成一条可以慢慢走的街，会发生什么？',
  '路旁的灯照在格窗上，往前走还能听到远处的雨声。',
  '这版阅读页从行距和宽度开始，先让长文读起来舒服。'
];

export function seed() {
  const categories = [['随笔', 'essays'], ['设计', 'design'], ['开发', 'development']]
    .map(([name, slug], i) => ({ id: `cat${i + 1}`, name, slug, revision: '1' }));
  const tags = [['设计', 'design'], ['生活', 'life'], ['Markdown', 'markdown'], ['WebGL', 'webgl'], ['随手记', 'notes']]
    .map(([name, slug], i) => ({ id: `tag${i + 1}`, name, slug, revision: '1' }));
  const entries = [
    ['给日常留一点空白', 'article', 'published', '12-08', 'cat1', ['tag2'], 128, 'paper'],
    ['陶釉旧街', 'project', 'published', '12-07', 'cat3', ['tag1', 'tag4'], 96, 'street'],
    ['雨落在窗上的时候', 'note', 'draft', '12-06', 'cat1', ['tag5'], 0, 'rain'],
    ['设计一个适合长时间阅读的页面', 'article', 'draft', '12-05', 'cat2', ['tag1', 'tag3'], 0, 'lilac'],
    ['十一月末的几张照片', 'note', 'published', '12-03', 'cat1', ['tag2'], 37, 'peach'],
    ['个人博客 · 第一版', 'project', 'published', '12-01', 'cat3', ['tag4'], 74, 'blue'],
    ['搭建自己的 Markdown 工作台', 'article', 'draft', '11-29', 'cat3', ['tag3'], 0, 'mint'],
    ['夜色里的书桌', 'note', 'withdrawn', '11-25', 'cat1', ['tag5'], 12, 'violet'],
    ['旧版首页设计', 'project', 'trashed', '11-24', 'cat2', ['tag1'], 0, 'blue']
  ];
  const contents = entries.map(([title, type, status, date, categoryId, tagIds, readCount, artwork], index) => {
    const time = `2026-${date}T19:00:00+08:00`;
    const bodyMarkdown = `## ${title}\n\n${prose[index % prose.length]}\n\n- 记录想法\n- 整理之后再展开\n\n> 先把今天的灵感记下来。`;
    const workingCopy = { title, categoryId, tagIds, bodyMarkdown, summary: prose[index % prose.length], summaryPublic: false };
    if (type === 'project') workingCopy.project = { name: title, oneLineIntro: prose[index % prose.length], techStack: ['JavaScript'], projectPeriod: '2026 年' };
    const liveVersion = status === 'published' ? { ...workingCopy, publishedAt: time } : null;
    return {
      id: `c${index + 1}`, type, status, workingCopy, artwork,
      revision: '1', createdAt: time, updatedAt: time,
      publishedAt: liveVersion?.publishedAt, liveVersion, readCount,
      accessMode: index === 4 ? 'password' : 'public', hasPassword: index === 4,
      hasUnpublishedChanges: index === 1,
      schedule: index === 2 ? { id: 'schedule1', contentId: 'c3', status: 'pending', publishAt: '2026-12-10T20:00:00+08:00', timeZone: 'Asia/Shanghai', attempts: 0 } : null,
      deletedAt: status === 'trashed' ? time : undefined,
      purgeAt: status === 'trashed' ? '2026-12-24T19:00:00+08:00' : undefined,
      versions: liveVersion ? [{ id: `v${index + 1}`, title, reason: 'publish', createdAt: time, snapshot: liveVersion }] : [],
      links: { canonicalSlug: liveVersion ? ['notes-on-slowing-down', 'ceramic-street'][index] ?? `entry-${index + 1}` : '', aliases: [] }
    };
  });
  return {
    contents, categories, tags,
    series: [{ id: 'series1', name: '建站手记', intro: '做网站时留下的设计与开发记录。', visible: true, members: ['c2', 'c4'], revision: '1' }],
    media: [],
    curation: { revision: '1', featuredIds: ['c2', 'c1'], pinnedByType: { article: [], note: [], project: [] } },
    profile: { revision: '1', fields: { nickname: '', bio: '', location: '', contacts: [], socialLinks: [] }, visibility: {}, experiences: [], resume: { downloadEnabled: false } },
    site: { revision: '1', name: '个人博客', description: '文章、记录和作品。', navigation: [], homeSections: ['projects', 'articles', 'notes', 'featured'].map(id => ({ id, enabled: id !== 'featured', contentIds: id === 'projects' ? ['c2', 'c6'] : [] })), showReadCount: false, timeZone: 'Asia/Shanghai' },
    backups: [{ id: 'backup1', createdAt: '2026-12-09T03:00:00+08:00', status: 'succeeded', scope: ['contents', 'siteSettings', 'uploads'], size: 2816000, retentionClass: 'daily' }],
    audit: [{ id: 'audit1', action: 'publish', targetId: 'c1', occurredAt: contents[0].updatedAt, result: 'success' }],
    operations: []
  };
}
