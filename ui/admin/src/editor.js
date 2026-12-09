import { planLabels, statusLabels, types } from './api.js';
import { renderMarkdown } from './markdown.js';
import { area, badge, button, check, confirm, dialog, empty, entryRoute, errorBox, esc, icon, input,
  label, opts, pagination, pathId, route, textDate, timeInput, timeValue, toast, withPublicConfirmation } from './ui.js';

const projectFields = { oneLineIntro: '一句话介绍', backgroundMarkdown: '背景', responsibilityMarkdown: '个人职责',
  resultMarkdown: '成果', techStack: '技术栈（逗号分隔）', projectPeriod: '项目时间', sourceUrl: '源码链接', demoUrl: '演示链接' };

export async function editorPage({ api, container, current, setGuard, setCleanup, demo }, id) {
  const path = '/contents/' + pathId(id);
  const [result, categories, tags] = await Promise.all([api(path), api('/categories'), api('/tags')]);
  if (!current()) return;
  let content = result.data;
  let working = structuredClone(content.workingCopy || {});
  const draftKey = `my-blog-admin:draft:${demo ? 'demo' : 'live'}:${id}`;
  let timer;
  let busy;
  let conflict = false;
  let dirty = false;
  let change = 0;
  let uploadCount = 0;
  let uploadErrors = 0;
  let status = '已保存';
  let savedMedia = [];
  let mode = 'edit';
  let recovery;
  let recoveryError;
  let active = true;
  let lifecycleBusy = false;
  try { recovery = JSON.parse(localStorage.getItem(draftKey) || 'null'); }
  catch { recoveryError = '无法读取浏览器暂存。'; }
  setGuard(() => dirty || !!recovery || uploadCount > 0);
  const reconnect = () => { if (dirty && !conflict) scheduleSave(0); };
  window.addEventListener('online', reconnect);
  setCleanup(() => { active = false; clearTimeout(timer); window.removeEventListener('online', reconnect); });

  function render() {
    const project = working.project || {};
    const titleLabel = content.type === 'project' ? '项目名称' : content.type === 'note' ? '标题（可选）' : '文章标题';
    const categoryOptions = { '': '无分类', ...Object.fromEntries(categories.data.items.map(item => [item.id, item.name])) };
    const tagOptions = Object.fromEntries(tags.data.items.map(item => [item.id, item.name]));
    container.innerHTML = `<div class="editor-view">
      <a class="back-link" href="#/contents">${icon('return', 15)}全部内容</a>
      <header class="page-head editor-head"><div><h1 id="entry-heading">${esc(displayTitle())}</h1>
      <div class="editor-meta"><span>${types[content.type]}</span><span data-editor-badges></span><span data-save-status role="status"></span></div></div>
      <div class="toolbar">
        ${button('保存', 'data-save', 'check')}${button('预览', 'data-preview', 'eye')}
        ${button('发布', 'data-publish', 'up', 'primary')}
      </div></header>
      <div data-editor-message>${recoveryError ? errorBox(new Error(recoveryError)) : ''}</div>
      <div data-recovery></div>
      <div class="editor-grid">
        <section class="surface editor-card" aria-label="Markdown 编辑器">
          <div class="editor-bar"><div class="segments" role="group" aria-label="编辑器视图">
            ${['edit', 'preview', 'split'].map((view, index) => `<button type="button" data-mode="${view}" aria-pressed="false">${['编辑', '预览', '左右对照'][index]}</button>`).join('')}
          </div><div class="toolbar">${button('上传', 'data-upload', 'upload', 'quiet')}${button('插入媒体', 'data-media', 'image', 'quiet')}</div></div>
          ${input('title', content.type === 'project' ? project.name : working.title, `class="title-input" aria-label="${titleLabel}" placeholder="${titleLabel}"`)}
          <div class="writing">
            ${area('body', working.bodyMarkdown, 'aria-label="Markdown 正文" placeholder="在这里写下正文…" class="markdown" spellcheck="false"')}
            <article class="reading" aria-label="Markdown 预览" hidden></article>
          </div><div class="editor-foot"><span class="hint" data-length></span><span class="hint">Markdown</span></div>
          <input class="file-input" type="file" multiple aria-label="选择媒体文件">
          <div data-upload-status></div>
        </section>
        <aside class="settings-side surface pane stack" aria-label="内容设置">
          <h2>内容设置</h2>
          ${label('分类', `<select name="category">${opts(categoryOptions, working.categoryId || '')}</select>`)}
          <fieldset><legend>标签</legend><div class="check-grid">${Object.entries(tagOptions).map(([key, title]) =>
            `<label class="check"><input type="checkbox" name="tag" value="${esc(key)}" ${working.tagIds?.includes(key) ? 'checked' : ''}>${esc(title)}</label>`).join('') || '<small>暂无标签</small>'}</div></fieldset>
          ${button('摘要与封面', 'data-metadata', 'image')}
          ${button('公开与密码', 'data-access', 'lock')}
          ${button('稳定链接', 'data-links', 'link')}
          ${button('定时发布', 'data-schedule', 'clock')}
          ${button('历史版本', 'data-history', 'backup')}
          ${button('更多操作', 'data-more', 'more')}
        </aside>
      </div>
      ${content.type === 'project' ? `<section class="surface pane stack project-panel"><h2>项目详情</h2><div class="form-grid">
        ${Object.entries(projectFields).map(([key, title]) => label(title,
          key.endsWith('Markdown') ? area('project-' + key, project[key], 'rows="3"') :
            input('project-' + key, Array.isArray(project[key]) ? project[key].join(', ') : project[key]))).join('')}
      </div></section>` : ''}
    </div>`;
    const title = container.querySelector('[name=title]');
    const body = container.querySelector('[name=body]');
    title.oninput = () => {
      if (content.type === 'project') {
        working.project = { ...working.project, name: title.value };
        if (working.title !== undefined) working.title = title.value;
      }
      else working.title = title.value;
      container.querySelector('#entry-heading').textContent = displayTitle();
      edited();
    };
    body.oninput = () => { working.bodyMarkdown = body.value; edited(); };
    container.querySelector('[name=category]').onchange = event => { working.categoryId = event.target.value || null; edited(); };
    container.querySelectorAll('[name=tag]').forEach(control => control.onchange = () => {
      working.tagIds = [...container.querySelectorAll('[name=tag]:checked')].map(item => item.value);
      edited();
    });
    container.querySelectorAll('[name^=project-]').forEach(control => control.oninput = () => {
      const key = control.name.slice(8);
      working.project = { ...working.project, [key]: key === 'techStack'
        ? control.value.split(/[,，]/).map(value => value.trim()).filter(Boolean) : control.value };
      edited();
    });
    for (const [selector, handler] of Object.entries({
      save: () => run(async () => { await flush(); toast('已保存'); }),
      preview: () => setMode('preview'), publish: publishDialog, metadata: metadataDialog, access: accessDialog,
      links: () => run(linkDialog), schedule: scheduleDialog, history: () => run(historyDialog), more: moreDialog,
      media: () => run(mediaDialog), upload: () => container.querySelector('.file-input').click()
    })) container.querySelector(`[data-${selector}]`).onclick = handler;
    container.querySelectorAll('button[data-mode]').forEach(control => control.onclick = () => setMode(control.dataset.mode));
    const fileInput = container.querySelector('.file-input');
    fileInput.onchange = () => { uploadFiles([...fileInput.files]); fileInput.value = ''; };
    const editor = container.querySelector('.editor-card');
    editor.ondragover = event => {
      if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); editor.classList.add('drop-active'); }
    };
    editor.ondragleave = event => { if (!editor.contains(event.relatedTarget)) editor.classList.remove('drop-active'); };
    editor.ondrop = event => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault(); editor.classList.remove('drop-active'); uploadFiles([...event.dataTransfer.files]);
    };
    body.onpaste = event => {
      const images = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
      if (images.length) { event.preventDefault(); uploadFiles(images); }
    };
    updateStatus();
    paintMode();
    if (recovery) showRecovery();
  }

  function displayTitle() {
    return working.project?.name || working.title || (content.type === 'note' ? '无标题短记录' : '未命名草稿');
  }
  function showRecovery() {
    const box = container.querySelector('[data-recovery]');
    box.innerHTML = `<div class="info section-actions"><span>当前浏览器有一份未保存的文字。</span><div class="toolbar">
      ${button('恢复编辑', 'data-recover', 'backup')}${button('丢弃暂存', 'data-discard', null, 'quiet')}</div></div>`;
    box.querySelector('[data-recover]').onclick = () => {
      const old = recovery;
      recovery = undefined;
      conflict = old.revision !== content.revision;
      working = old.working;
      edited();
      render();
      if (conflict) showConflict();
    };
    box.querySelector('[data-discard]').onclick = () => confirm('丢弃暂存', '本机未保存的文字将被移除。', '丢弃暂存', () => {
      clearStoredDraft(recovery);
      recovery = undefined;
      box.innerHTML = '';
    });
  }
  function updateStatus() {
    if (!active) return;
    const shown = container.querySelector('[data-editor-badges]');
    shown.innerHTML = badge(content.status, statusLabels[content.status]) + (content.schedule ? badge(content.schedule.status, planLabels[content.schedule.status]) : '') +
      ` <span class="access">${icon(content.accessMode === 'password' ? 'lock' : 'globe', 13)}${content.accessMode === 'password' ? '密码访问' : '公开访问'}</span>`;
    container.querySelector('[data-save-status]').textContent = status + (content.hasUnpublishedChanges && content.status === 'published' ? ' · 线上仍是上一版' : '');
    const publish = container.querySelector('[data-publish]');
    publish.lastChild.textContent = content.status === 'published' ? '更新发布' : '发布';
    publish.disabled = uploadCount > 0 || conflict || lifecycleBusy || !!recovery;
    container.querySelector('[data-length]').textContent = `${[...(working.bodyMarkdown || '')].length} 字符`;
  }
  function showConflict() {
    if (!active) return;
    const box = container.querySelector('[data-editor-message]');
    box.innerHTML = `<div class="info section-actions"><span>其他页面保存了新版本，当前稿件已保留。</span><div class="toolbar">
      ${button('加载最新版', 'data-load-latest')}${button('另存草稿', 'data-copy', 'plus')}</div></div>`;
    box.querySelector('[data-load-latest]').onclick = () => confirm('加载最新版', '当前未保存的编辑会被替换。', '加载最新版', async () => {
      const latest = await api(path);
      content = latest.data;
      working = structuredClone(content.workingCopy);
      dirty = false; conflict = false; status = '已保存';
      clearStoredDraft();
      render();
    });
    box.querySelector('[data-copy]').onclick = () => run(async () => {
      const result = await api('/contents', { method: 'POST', body: { type: content.type, workingCopy: working } });
      dirty = false; conflict = false;
      clearStoredDraft();
      route(entryRoute(result.data.id).slice(1));
    });
  }
  function edited() {
    dirty = true;
    change += 1;
    status = conflict ? '保存已暂停' : '尚未保存';
    try {
      storeDraft(content.revision);
      recovery = undefined;
      container.querySelector('[data-recovery]').textContent = '';
    } catch { status = '尚未保存 · 浏览器暂存失败'; }
    updateStatus();
    if (mode !== 'edit') drawPreview();
    if (!conflict) scheduleSave(3000);
  }
  function scheduleSave(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (active) save().catch(() => {}); }, ms);
  }
  async function save() {
    if (conflict || recovery) throw new Error('请先处理编辑冲突或本机暂存。');
    if (busy) return busy;
    if (!dirty) return;
    const snapshot = structuredClone(working);
    const savedChange = change;
    const baseRevision = content.revision;
    status = '保存中…';
    updateStatus();
    busy = api(path, { method: 'PATCH', body: { workingCopy: snapshot }, revision: baseRevision }).then(result => {
      content = { ...content, ...result.data };
      dirty = change !== savedChange;
      status = dirty ? '尚未保存' : '已保存';
      if (!dirty) clearStoredDraft();
      else if (readDraft()?.tab === tabId) {
        try { storeDraft(content.revision); } catch { /* Keep the last readable recovery copy. */ }
      }
      if (active) container.querySelector('[data-editor-message]').textContent = '';
      if (active && dirty) scheduleSave(0);
    }).catch(error => {
      conflict = error.code === 'VERSION_CONFLICT';
      status = conflict ? '保存已暂停' : navigator.onLine ? '保存失败' : '离线 · 已尝试在本机暂存';
      if (conflict) showConflict();
      else if (active) container.querySelector('[data-editor-message]').innerHTML = errorBox(error);
      throw error;
    }).finally(() => { busy = undefined; updateStatus(); });
    return busy;
  }
  function readDraft() {
    try { return JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { return null; }
  }
  function storeDraft(revision) {
    localStorage.setItem(draftKey, JSON.stringify({ revision, working, fingerprint: change, tab: tabId }));
  }
  function clearStoredDraft(expected) {
    const stored = readDraft();
    if (stored?.tab === tabId || (expected && JSON.stringify(stored) === JSON.stringify(expected))) {
      localStorage.removeItem(draftKey);
    }
  }
  async function flush() {
    clearTimeout(timer);
    if (conflict || recovery) throw new Error('请先处理编辑冲突或本机暂存。');
    if (busy) await busy;
    while (dirty) await save();
  }
  function paintMode() {
    const writing = container.querySelector('.writing');
    writing.dataset.mode = mode;
    writing.querySelector('textarea').hidden = mode === 'preview';
    writing.querySelector('.reading').hidden = mode === 'edit';
    container.querySelectorAll('button[data-mode]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.mode === mode)));
    if (mode !== 'edit') drawPreview();
  }
  function drawPreview() {
    const projectMarkdown = ['backgroundMarkdown', 'responsibilityMarkdown', 'resultMarkdown']
      .filter(key => working.project?.[key]).map(key => `## ${projectFields[key]}\n\n${working.project[key]}`).join('\n\n');
    const markdown = [working.bodyMarkdown, projectMarkdown].filter(Boolean).join('\n\n');
    renderMarkdown(container.querySelector('.reading'), markdown, savedMedia, id);
  }
  function setMode(view) {
    if (view === 'edit') { mode = view; paintMode(); return; }
    run(async () => {
      await flush();
      const result = await api(path + '/preview', { method: 'POST', revision: content.revision, body: { revision: content.revision } });
      if (!active) return;
      savedMedia = result.data.media || [];
      mode = view;
      paintMode();
    });
  }
  async function run(action) {
    try { await action(); }
    catch (error) {
      if (active && !conflict) container.querySelector('[data-editor-message]').innerHTML = errorBox(error);
    }
  }
  async function lifecycle(action, method, body) {
    if (lifecycleBusy) throw new Error('正在提交，请稍候。');
    lifecycleBusy = true;
    updateStatus();
    try {
      await flush();
      const revision = content.revision;
      const result = await withPublicConfirmation(api, path + action, { method, revision,
        ...(body ? { body: typeof body === 'function' ? body(revision) : body } : {}) });
      const updated = result.data;
      if (updated) content = { ...content, ...updated };
      if (['/publish', '/links', '/schedule', '/schedule/retry'].includes(action)) content = (await api(path)).data;
      updateStatus();
      return updated;
    } finally {
      lifecycleBusy = false;
      updateStatus();
    }
  }
  function publishDialog() {
    const updating = content.status === 'published';
    dialog(updating ? '更新发布' : '发布内容', `<p>${updating ? '发布后，访客会读到这次保存的内容。' : '发布后，内容将按当前访问设置对访客可见。'}</p>
      ${updating ? '' : label('发布日期（北京时间，可留空）', input('date', '', 'type="datetime-local"'))}
      ${check('showUpdatedAt', '在前台展示更新时间', working.showUpdatedAt)}`,
    { submit: updating ? '更新发布' : '发布', onSubmit: async values => {
      if (uploadCount || uploadErrors) throw new Error('请等待所有文件上传完成，或移除失败记录。');
      await lifecycle('/publish', 'POST', revision => ({
        revision, ...(values.get('date') ? { publishedAt: timeValue(values.get('date')) } : {}),
        showUpdatedAt: values.has('showUpdatedAt')
      }));
      toast(updating ? '已更新发布' : '已发布');
    } });
  }
  function metadataDialog() {
    dialog('摘要与封面', `${label('摘要', area('summary', working.summary, 'rows="4"'))}${check('summaryPublic', '允许公开已填写的摘要', working.summaryPublic)}
      ${label('封面', `<select name="cover" data-cover><option value="">无封面</option></select>`)}<p class="hint">封面随发布内容公开。受保护内容的摘要可单独设置。</p>`,
    { onMount: form => fillMediaSelect(form.querySelector('[data-cover]'), working.coverMediaId, 'image'),
      onSubmit: values => {
        Object.assign(working, { summary: values.get('summary'), summaryPublic: values.has('summaryPublic'), coverMediaId: values.get('cover') || null });
        edited();
      } });
  }
  function accessDialog() {
    dialog('公开与密码', `${label('访问方式', `<select name="mode">${opts({ public: '公开访问', password: '密码访问' }, content.accessMode)}</select>`)}
      ${label('新密码', '<input name="password" type="password" autocomplete="new-password">')}
      <p class="hint">访问设置与正文发布分别保存。改密会使旧解锁凭证失效；已经传播的内容无法收回。</p>
      ${check('prior', '我确认此前公开的内容可能已被保存', false)}`, {
      onSubmit: async values => {
        const accessMode = values.get('mode');
        if (accessMode === 'password' && !values.get('password')) throw new Error('请输入新密码。');
        await lifecycle('/access', 'PUT', { mode: accessMode, ...(accessMode === 'password' ? { password: values.get('password') } : {}),
          confirmPreviouslyPublic: values.has('prior') });
        toast('访问方式已更新');
      }
    });
  }
  async function linkDialog() {
    const result = await api(path + '/links');
    const links = result.data;
    dialog('稳定链接', `${label('地址名称', input('slug', links.canonicalSlug || working.slug, 'placeholder="my-post"'))}
      <p class="hint">${links.canonicalSlug ? '保存后旧地址将跳转到新地址。' : '首次发布时使用自定义地址，留空则自动生成。'}</p>
      ${links.aliases?.length ? `<p>旧地址：${esc(links.aliases.join('、'))}</p>` : ''}`, {
      onSubmit: async values => {
        const slug = values.get('slug').trim();
        if (links.canonicalSlug) await lifecycle('/links', 'PUT', { slug });
        else { working.slug = slug; edited(); await flush(); }
        toast('地址已保存');
      }
    });
  }
  function scheduleDialog() {
    if (content.status === 'published') {
      dialog('定时发布', '<p>可以为草稿与已撤下的内容设置发布计划。</p>');
      return;
    }
    const schedule = content.schedule;
    dialog('定时发布', `${schedule ? `<p>当前状态：${esc(planLabels[schedule.status] || schedule.status)}</p>` : ''}
      ${label('发布时间（北京时间）', input('time', timeInput(schedule?.publishAt), 'type="datetime-local" required'))}
      ${schedule ? button('取消当前计划', 'data-cancel-plan', 'x', 'quiet') : ''}`, {
      submit: '保存计划',
      onMount: form => {
        const cancel = form.querySelector('[data-cancel-plan]');
        if (cancel) cancel.onclick = () => confirm('取消定时发布', '取消后，内容会保留在当前状态。', '取消计划',
          async () => { await lifecycle('/schedule', 'DELETE'); toast('计划已取消'); });
      },
      onSubmit: async values => {
        if (uploadCount || uploadErrors) throw new Error('请先处理文件上传。');
        await lifecycle('/schedule', 'PUT', revision => ({ revision, publishAt: timeValue(values.get('time')) }));
        toast('发布计划已保存');
      }
    });
  }
  async function historyDialog(page = 1) {
    const response = await api(`${path}/versions?page=${page}&pageSize=10`);
    dialog('历史版本', `${response.data.items.length ? `<ul class="simple-list">${response.data.items.map(version =>
      `<li><div><strong>${esc(version.title || '无标题')}</strong><br><small>${esc(textDate(version.createdAt, true))}</small></div>
      ${button('查看', `data-version="${esc(version.id)}"`, 'eye', 'quiet')}</li>`).join('')}</ul>` :
      empty('暂无历史版本', '发布或手动存版后可在这里查看。', 'backup')}${pagination(response.page)}`, {
      submit: '保存当前版本',
      onMount: form => {
        form.querySelectorAll('[data-page]').forEach(control => control.onclick = () => run(() => historyDialog(Number(control.dataset.page))));
        form.querySelectorAll('[data-version]').forEach(control => control.onclick = () => run(async () => {
          const result = await api(path + '/versions/' + pathId(control.dataset.version));
          const version = result.data;
          dialog(version.title || '历史版本', `<div class="reading" data-version-markdown></div>
            ${version.missingMediaIds?.length ? `<p class="info">此版本有 ${version.missingMediaIds.length} 个文件缺失。</p>` : ''}
            <p class="hint">恢复会把此版本放回编辑区。需要重新发布才会更新线上内容。</p>`, {
            submit: '恢复到编辑区',
            onMount: nested => renderMarkdown(nested.querySelector('[data-version-markdown]'), version.snapshot?.bodyMarkdown, [], id),
            onSubmit: async () => {
              await lifecycle('/versions/' + pathId(control.dataset.version) + '/restore', 'POST', {});
              working = structuredClone(content.workingCopy);
              render();
              toast('已恢复到编辑区');
            }
          });
        }));
      },
      onSubmit: async () => {
        await lifecycle('/versions', 'POST', revision => ({ revision }));
        toast('历史版本已保存');
      }
    });
  }
  function moreDialog() {
    dialog('更多操作', `<div class="stack">${content.status === 'published' ? button('撤下内容', 'data-withdraw', 'globe') : ''}
      ${button('移入回收站', 'data-trash', 'trash')}</div>`, { onMount: form => {
      const withdraw = form.querySelector('[data-withdraw]');
      if (withdraw) withdraw.onclick = () => confirm('撤下内容', '撤下后，访客将无法访问这篇内容。', '撤下内容',
        async () => { await lifecycle('/withdraw', 'POST', {}); toast('内容已撤下'); });
      form.querySelector('[data-trash]').onclick = () => confirm('移入回收站', '内容将立即下线，可在 30 天内恢复；媒体文件会保留。', '移入回收站', async () => {
        await lifecycle('', 'DELETE');
        toast('已移入回收站');
        route('/contents');
      });
    } });
  }
  async function fillMediaSelect(select, value, kind) {
    if (value) select.insertAdjacentHTML('beforeend', `<option value="${esc(value)}" selected>当前封面</option>`);
    try {
      const response = await api('/media?kind=' + kind + '&pageSize=100');
      if (!select.isConnected) return;
      const choices = response.data.items.filter(item => item.status === 'ready' && item.mime?.startsWith('image/'));
      select.innerHTML = opts({ '': '无封面', ...(value ? { [value]: '当前封面' } : {}),
        ...Object.fromEntries(choices.map(item => [item.id, item.name])) }, value || '');
    } catch (error) {
      if (select.isConnected) select.insertAdjacentHTML('afterend', errorBox(error));
    }
  }
  async function mediaDialog(page = 1, q = '') {
    const response = await api('/media?' + new URLSearchParams({ page: String(page), q, pageSize: '10' }));
    const items = response.data.items.filter(item => item.status === 'ready');
    dialog('从媒体库插入', `${label('搜索文件', input('media-search', q, 'type="search"'))}
      ${items.length ? `<ul class="simple-list">${items.map(item =>
        `<li><strong>${esc(item.name)}</strong>${button('插入', `data-insert="${esc(item.id)}"`, 'plus')}</li>`).join('')}</ul>` :
        empty('没有可插入的媒体', '可以在编辑器上传文件。', 'image')}
      ${pagination(response.page)}`, {
      submit: '搜索',
      onMount: form => {
        form.querySelectorAll('[data-page]').forEach(control => control.onclick = () => run(() => mediaDialog(Number(control.dataset.page), q)));
        form.querySelectorAll('[data-insert]').forEach(control => control.onclick = () => {
          insertMedia(items.find(item => item.id === control.dataset.insert));
          document.querySelector('#dialog').close();
        });
      },
      onSubmit: async values => { await mediaDialog(1, values.get('media-search')); return false; }
    });
  }
  function insertMedia(file) {
    if (file.url) savedMedia.push(file);
    const name = file.name.replace(/[[\]\\\r\n]/g, '');
    const body = container.querySelector('[name=body]');
    const text = `\n${file.mime?.startsWith('image/') ? '!' : ''}[${name}](media:${file.id})\n`;
    const start = body.selectionStart;
    body.setRangeText(text, start, body.selectionEnd, 'end');
    working.bodyMarkdown = body.value;
    edited();
  }
  function uploadFiles(files) {
    for (const file of files) uploadFile(file);
  }
  async function uploadFile(file, row) {
    if (!active) return;
    if (row) row.remove();
    row = document.createElement('div');
    row.className = 'upload-row pane';
    row.innerHTML = `<span>${esc(file.name)}</span><small>正在上传</small><progress aria-label="上传中"></progress>`;
    container.querySelector('[data-upload-status]').append(row);
    uploadCount += 1;
    updateStatus();
    try {
      if (file.type.startsWith('video/')) throw new Error('视频请使用外部链接。');
      const form = new FormData();
      form.set('file', file);
      let media = (await api('/media', { method: 'POST', body: form })).data;
      for (let attempt = 0; active && media.status === 'processing' && attempt < 30; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        if (active) media = (await api('/media/' + pathId(media.id))).data;
      }
      if (!active) return;
      if (media.status !== 'ready') throw new Error(media.lastError || '文件尚未处理完成。');
      insertMedia({ name: file.name, mime: file.type, ...media });
      row.remove();
      toast('文件已插入正文');
    } catch (error) {
      if (!active) return;
      uploadErrors += 1;
      row.innerHTML = `<span>${esc(file.name)} · ${esc(error.message)}</span>
        <div class="toolbar">${button('重试', 'data-retry')}${button('移除', 'data-remove', 'x', 'quiet')}</div>`;
      row.querySelector('[data-retry]').onclick = () => { uploadErrors -= 1; uploadFile(file, row); };
      row.querySelector('[data-remove]').onclick = () => { uploadErrors -= 1; row.remove(); updateStatus(); };
    } finally {
      uploadCount -= 1;
      updateStatus();
    }
  }
  const tabId = crypto.randomUUID();
  render();
}
