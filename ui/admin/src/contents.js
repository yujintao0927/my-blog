import { types, planLabels } from './api.js';
import { badge, button, dialog, empty, entryRoute, errorBox, esc, icon, input, label, loading, opts, pageHead, pagination, pathId, route, textDate, typeIcon } from './ui.js';

const tabs = { '': '全部内容', ...types };
const states = { '': '所有状态', published: '已发布', draft: '草稿', withdrawn: '已撤下' };
const artworkKeys = new Set(['paper', 'street', 'rain', 'lilac', 'peach', 'blue', 'mint', 'violet']);
const streetImage = new URL('../../assets/landscape-settled.webp', import.meta.url).href;

export async function contentsPage({ api, container, current, setCleanup }) {
  const filters = { type: '', status: '', q: '', year: '', categoryId: '', scheduleStatus: '', page: 1 };
  const [categories, tags] = await Promise.all([api('/categories'), api('/tags')]);
  if (!current()) return;
  const categoryNames = Object.fromEntries(categories.data.items.map(item => [item.id, item.name]));
  const tagNames = Object.fromEntries(tags.data.items.map(item => [item.id, item.name]));
  let tagIds = [];
  let request = 0;
  let timer;
  container.innerHTML = `${pageHead('内容管理', '管理长文章、短记录与项目作品。', button('新建内容', 'id="create-content"', 'plus', 'primary'))}
    <section class="surface content-card" aria-label="内容列表">
      <div class="list-top">
        <div class="segments type-segments" role="group" aria-label="内容类型">${Object.entries(tabs).map(([key, title]) =>
          `<button type="button" data-type="${key}" aria-pressed="${key === ''}">${esc(title)}</button>`).join('')}</div>
        <div class="list-tools"><label class="search">${icon('search', 17)}<input type="search" aria-label="搜索标题、类型或标签" placeholder="搜索标题、类型或标签"><kbd>⌘ K</kbd></label>
          <select class="status-select" aria-label="发布状态">${opts(states, '')}</select>${button('', 'id="filter" aria-label="更多筛选" title="更多筛选"', 'filter', 'icon-button')}</div>
      </div><div class="active-filters" hidden></div><div id="content-results">${loading()}</div>
    </section>`;
  const results = container.querySelector('#content-results');
  const activeFilters = container.querySelector('.active-filters');
  const search = container.querySelector('input[type=search]');
  if (!/Mac|iPhone|iPad/.test(navigator.platform)) container.querySelector('kbd').textContent = 'Ctrl K';
  const shortcuts = event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog').open) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  };
  window.addEventListener('keydown', shortcuts);
  setCleanup(() => { clearTimeout(timer); window.removeEventListener('keydown', shortcuts); });
  container.querySelector('#create-content').onclick = () => newContent(api);
  container.querySelectorAll('[data-type]').forEach(control => control.onclick = () => {
    filters.type = control.dataset.type;
    container.querySelectorAll('[data-type]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === control)));
    refresh();
  });
  search.oninput = () => {
    clearTimeout(timer);
    filters.q = search.value;
    timer = setTimeout(refresh, 230);
  };
  container.querySelector('.status-select').onchange = event => { filters.status = event.target.value; refresh(); };
  container.querySelector('#filter').onclick = () => dialog('筛选内容',
    `<div class="form-grid">${label('年份', input('year', filters.year, 'inputmode="numeric" pattern="[0-9]{4}" placeholder="例如 2026"'))}
    ${label('分类', `<select name="categoryId">${opts({ '': '全部分类', ...categoryNames }, filters.categoryId)}</select>`)}
    ${label('发布计划', `<select name="scheduleStatus">${opts({ '': '全部计划', ...planLabels }, filters.scheduleStatus)}</select>`)}</div>
    <fieldset><legend>标签</legend><div class="check-grid">${Object.entries(tagNames).map(([id, name]) =>
      `<label class="check"><input type="checkbox" name="tags" value="${esc(id)}" ${tagIds.includes(id) ? 'checked' : ''}>${esc(name)}</label>`).join('') || '暂无标签'}</div></fieldset>`,
    { submit: '应用筛选', onSubmit: values => {
      for (const field of ['year', 'categoryId', 'scheduleStatus']) filters[field] = values.get(field);
      tagIds = values.getAll('tags');
      refresh();
    } });

  function refresh() {
    filters.page = 1;
    load();
  }
  async function load() {
    const id = ++request;
    const summary = [filters.year, categoryNames[filters.categoryId], planLabels[filters.scheduleStatus], ...tagIds.map(key => tagNames[key])].filter(Boolean);
    activeFilters.hidden = !summary.length;
    if (summary.length) {
      activeFilters.innerHTML = summary.map(value => `<span>${esc(value)}</span>`).join('') + button('清除筛选', 'data-clear', 'x', 'quiet');
      activeFilters.querySelector('[data-clear]').onclick = () => {
        Object.assign(filters, { year: '', categoryId: '', scheduleStatus: '' });
        tagIds = [];
        refresh();
      };
    }
    const query = new URLSearchParams({ pageSize: '10' });
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    for (const tag of tagIds) query.append('tagIds', tag);
    try {
      const response = await api('/contents?' + query);
      if (id !== request || !current()) return;
      const rows = await Promise.all((response.data.items || []).map(async summary => {
        if (summary.accessMode !== undefined && (summary.updatedAt || summary.savedAt || summary.createdAt)) return summary;
        try {
          const { data } = await api('/contents/' + pathId(summary.id));
          return { ...summary, ...data };
        } catch { return summary; }
      }));
      if (id !== request || !current()) return;
      results.innerHTML = (rows.length ? table(rows, categoryNames, tagNames) :
        empty('没有符合条件的内容', '调整搜索词或筛选条件。', 'search')) + pagination(response.page);
      results.querySelectorAll('[data-page]').forEach(control => control.onclick = () => {
        filters.page = Number(control.dataset.page);
        load();
      });
    } catch (error) {
      if (id !== request || !current()) return;
      results.innerHTML = `${errorBox(error)}${button('重试', 'data-retry', 'backup')}`;
      results.querySelector('[data-retry]').onclick = load;
    }
  }
  await load();
}

function table(rows, categories, tags) {
  return `<table class="content-table"><thead><tr><th scope="col">标题</th><th scope="col">发布状态</th><th scope="col">访问</th><th scope="col">更新时间</th><th scope="col">阅读</th></tr></thead><tbody>${rows.map(item => {
    const tagIds = item.tagIds || item.workingCopy?.tagIds || item.tags?.map(tag => tag.id) || [];
    const categoryId = item.categoryId || item.workingCopy?.categoryId || item.category?.id;
    const meta = [types[item.type], categories[categoryId], ...tagIds.map(id => tags[id])].filter(Boolean).filter((value, index, all) => all.indexOf(value) === index);
    const title = item.title || item.workingCopy?.project?.name || item.workingCopy?.title || '无标题';
    const artwork = artworkKeys.has(item.artwork) ? item.artwork : { article: 'paper', note: 'rain', project: 'blue' }[item.type] || 'paper';
    const cover = !item.artwork && item.workingCopy?.coverMediaId ? `/api/v1/media/${pathId(item.workingCopy.coverMediaId)}/file?variant=thumbnail` : '';
    const schedule = item.schedule?.status;
    const planned = item.status !== 'published' && ['pending', 'running', 'needs_confirmation', 'failed'].includes(schedule);
    return `<tr><td><a class="entry" href="${entryRoute(item.id)}"><span class="thumb ${artwork}">${artwork === 'street' || cover ? `<img src="${artwork === 'street' ? streetImage : cover}" alt="">` : icon(typeIcon[item.type], 21)}</span><span class="entry-title"><strong>${esc(title)}</strong><small>${esc(meta.join(' · '))}</small></span></a></td>
      <td>${planned ? badge(schedule, planLabels[schedule]) : badge(item.status)}${item.hasUnpublishedChanges && item.status === 'published' ? '<small class="change-hint">有未发布修改</small>' : ''}</td>
      <td>${item.accessMode ? `<span class="access">${icon(item.accessMode === 'password' ? 'lock' : 'globe', 15)}${item.accessMode === 'password' ? '密码' : '公开'}</span>` : '—'}</td>
      <td class="date-cell">${esc(textDate(item.updatedAt || item.savedAt || item.publishedAt || item.createdAt))}</td>
      <td class="count-cell"><span>${item.status === 'published' || item.readCount > 0 ? esc(item.readCount ?? 0) : '—'}</span><a href="${entryRoute(item.id)}" aria-label="编辑 ${esc(title)}">${icon('right', 15)}</a></td></tr>`;
  }).join('')}</tbody></table>`;
}

function newContent(api) {
  dialog('新建内容', `<div class="type-picker">${Object.entries(types).map(([type, title], index) => {
    const descriptions = { article: '用于完整的写作与长篇阅读', note: '随手记下一段文字、图片或链接', project: '介绍项目背景、职责和成果' };
    return `<label><input type="radio" name="type" value="${type}" ${index ? '' : 'checked'}><span>${icon(typeIcon[type], 21)}</span><div><strong>${title}</strong><small>${descriptions[type]}</small></div></label>`;
  }).join('')}</div>`, {
    submit: '创建草稿', onSubmit: async values => {
      const result = await api('/contents', { method: 'POST', body: { type: values.get('type') } });
      route(entryRoute(result.data.id).slice(1));
    }
  });
}
