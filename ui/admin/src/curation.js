import { statusLabels, types } from './api.js';
import { badge, button, dialog, errorBox, esc, getTitle, icon, input, toast } from './ui.js';

const pinnedTypes = Object.keys(types);
const listLabels = { featured: '首页精选', pinned: '列表置顶' };
const clone = value => structuredClone(value);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function mountCuration(node, { api, current, setGuard, curation, items }) {
  const lookup = new Map(items.map(item => [item.id, item]));
  let saved = { featuredIds: curation.featuredIds || [],
    pinnedByType: Object.fromEntries(pinnedTypes.map(type => [type, curation.pinnedByType?.[type] || []])) };
  const drafts = clone(saved);
  let revision = curation.revision;
  let section = 'featured';
  let type = 'article';
  let busy = false;
  let error;
  const dirty = key => key === 'featured' ? !equal(drafts.featuredIds, saved.featuredIds) :
    !equal(drafts.pinnedByType, saved.pinnedByType);
  const selected = () => section === 'featured' ? drafts.featuredIds : drafts.pinnedByType[type];
  setGuard(() => busy || dirty('featured') || dirty('pinned'));

  function tabs(values, active, prefix, name) {
    return `<div class="segments" role="group" aria-label="${name}">${Object.entries(values).map(([id, label]) =>
      `<button type="button" data-${prefix}="${id}" aria-pressed="${id === active}" ${busy ? 'disabled' : ''}>${label}</button>`).join('')}</div>`;
  }

  function draw(focus) {
    const list = selected();
    const featured = section === 'featured';
    const title = listLabels[section];
    const changed = dirty(section);
    node.innerHTML = `<div class="curation-start">
      ${tabs(listLabels, section, 'curation-section', '展示位置')}
      <div class="hint" role="status">${busy ? '正在保存…' : changed ? '有未保存的修改' : '当前配置已保存'}</div>
    </div>
    <div class="curation-heading">
      <div><h3>${title}</h3><p class="hint">${featured ?
        '按顺序展示在首页的精选区。可混合添加文章、短记录和作品。' :
        '置顶内容按顺序出现在对应类型的列表顶部。'}</p></div>
      ${button('添加内容', 'data-curation-add' + (busy ? ' disabled' : ''), 'plus')}
    </div>
    ${featured ? '' : tabs(types, type, 'curation-type', '置顶内容类型')}
    ${list.length ? `<ol class="curation-list">${list.map((id, index) => renderRow(id, index, list.length)).join('')}</ol>` :
      `<div class="curation-empty"><strong>${featured ? '还没有首页精选' : '这个类型还没有置顶内容'}</strong>
        <p class="hint">添加内容后，可调整它们的展示顺序。</p></div>`}
    <footer class="curation-footer">
      <p class="hint">只展示已发布内容，顺序从上到下。${featured ? '首页开关见' : ''}
        ${featured ? '<a href="#/settings">网站设置</a>。' : ''}</p>
      ${button('保存' + title, 'data-curation-save' + (!changed || busy ? ' disabled' : ''), 'check', 'primary')}
    </footer><div data-curation-error>${error ? errorBox(error) : ''}</div>`;
    node.querySelectorAll('[data-curation-section]').forEach(control => control.onclick = () => {
      section = control.dataset.curationSection;
      error = undefined;
      draw(`[data-curation-section=${section}]`);
    });
    node.querySelectorAll('[data-curation-type]').forEach(control => control.onclick = () => {
      type = control.dataset.curationType;
      error = undefined;
      draw(`[data-curation-type=${type}]`);
    });
    node.querySelector('[data-curation-add]').onclick = openPicker;
    node.querySelector('[data-curation-save]').onclick = save;
    node.querySelectorAll('[data-curation-move]').forEach(control => control.onclick = () => {
      const index = Number(control.dataset.index);
      const direction = control.dataset.curationMove;
      if (direction === 'remove') list.splice(index, 1);
      else {
        const next = index + (direction === 'up' ? -1 : 1);
        [list[index], list[next]] = [list[next], list[index]];
        draw(`[data-index="${next}"][data-curation-move=${direction}]`);
        return;
      }
      draw('[data-curation-add]');
    });
    if (focus) {
      const control = node.querySelector(focus);
      if (control && !control.disabled) control.focus();
      else control?.closest('li')?.querySelector('button:not([disabled])')?.focus();
    }
  }

  function renderRow(id, index, count) {
    const item = lookup.get(id);
    const title = item ? getTitle(item) : '内容不可用';
    const meta = item ? esc(types[item.type] || '') : esc(id);
    const status = item ? badge(item.status, statusLabels[item.status]) : badge('failed', '需移除');
    return `<li><span class="curation-index">${index + 1}</span>
      <div class="curation-item"><strong>${esc(title)}</strong><small>${meta}</small></div>${status}
      <div class="row-actions">
      ${button('', `data-curation-move="up" data-index="${index}" aria-label="上移 ${esc(title)}" ${index === 0 || busy ? 'disabled' : ''}`, 'up', 'quiet icon-button')}
      ${button('', `data-curation-move="down" data-index="${index}" aria-label="下移 ${esc(title)}" ${index === count - 1 || busy ? 'disabled' : ''}`, 'down', 'quiet icon-button')}
      ${button('', `data-curation-move="remove" data-index="${index}" aria-label="移除 ${esc(title)}" ${busy ? 'disabled' : ''}`, 'x', 'quiet icon-button')}</div></li>`;
  }

  function openPicker() {
    const list = selected();
    const target = section === 'featured' ? '精选' : '置顶';
    const available = items.filter(item => !list.includes(item.id) && (section === 'featured' || item.type === type));
    const added = new Set();
    dialog('添加到' + target, `${input('q', '', 'type="search" aria-label="搜索标题" placeholder="搜索标题"')}
      <div class="curation-options" data-curation-options></div><small data-curation-count role="status">已选 0 项</small>`, {
      submit: '加入' + target,
      onMount(form) {
        const search = form.querySelector('[name=q]');
        const choices = form.querySelector('[data-curation-options]');
        const count = form.querySelector('[data-curation-count]');
        const submit = form.querySelector('[type=submit]');
        submit.disabled = true;
        function renderOptions() {
          const term = search.value.trim().toLowerCase();
          const matches = available.filter(item => getTitle(item).toLowerCase().includes(term));
          choices.innerHTML = matches.map(item => `<label class="curation-choice">
            <input type="checkbox" value="${esc(item.id)}" ${added.has(item.id) ? 'checked' : ''}>
            <strong>${esc(getTitle(item))}</strong><small>${esc(types[item.type])} · ${esc(statusLabels[item.status] || item.status)}</small></label>`).join('') ||
              '<p class="hint">没有可添加的匹配内容。</p>';
        }
        choices.onchange = event => {
          const { checked, value } = event.target;
          if (checked) added.add(value); else added.delete(value);
          count.textContent = '已选 ' + added.size + ' 项';
          submit.disabled = !added.size;
        };
        search.oninput = renderOptions;
        renderOptions();
      },
      onSubmit() {
        list.push(...added);
        error = undefined;
        draw();
      }
    });
  }

  async function save() {
    if (busy || !dirty(section)) return;
    const group = section;
    const retain = (stored, draft) => stored.filter(id => lookup.has(id) || draft.includes(id));
    const payload = clone({
      featuredIds: group === 'featured' ? drafts.featuredIds : retain(saved.featuredIds, drafts.featuredIds),
      pinnedByType: group === 'pinned' ? drafts.pinnedByType : Object.fromEntries(pinnedTypes.map(kind =>
        [kind, retain(saved.pinnedByType[kind], drafts.pinnedByType[kind])]))
    });
    const unavailable = [...payload.featuredIds, ...Object.values(payload.pinnedByType).flat()].some(id => !lookup.has(id));
    if (unavailable) {
      error = new Error('请先在首页精选和各类置顶中移除标记为「需移除」的内容，再保存。');
      draw();
      return;
    }
    busy = true;
    error = undefined;
    draw();
    try {
      const result = await api('/curation', { method: 'PUT', revision, body: payload });
      revision = result.data.revision;
      saved = payload;
      if (current()) toast(listLabels[group] + '已保存');
    } catch (issue) {
      error = issue;
    } finally {
      busy = false;
      if (current()) draw();
    }
  }
  draw();
}
