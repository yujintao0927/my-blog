import { planLabels, types } from './api.js';
import { profilePage, settingsPage } from './settings.js';
import { badge, button, check, collect, confirm, dialog, empty, entryRoute, errorBox, esc, getTitle, icon, input, label, loading, opts, pageHead,
  pagination, pathId, sizeText, textDate, timeValue, toast, typeOptions, withPublicConfirmation } from './ui.js';

const labels = {
  schedules: ['发布计划', '查看定时发布状态、失败原因并重试。'],
  trash: ['回收站', '删除的内容保留 30 天，恢复后进入草稿。'],
  organization: ['分类与标签', '维护分类、标签、首页精选和各类型置顶顺序。'],
  series: ['系列专题', '将文章、记录和项目编排成可以连续阅读的专题。'],
  media: ['媒体库', '上传、复用媒体并查看文件引用。'],
  profile: ['个人资料', '维护公开资料、经历及简历。'],
  settings: ['网站设置', '维护站点信息、导航与首页展示。'],
  audit: ['操作记录', '查看发布、撤下、删除、恢复和密码变更等记录。'],
  maintenance: ['备份与导出', '查看自动备份，恢复数据，或导出 Markdown 和关联文件。'],
  account: ['账号安全', '修改当前管理员密码。']
};
const auditActions = { publish: '发布', withdraw: '撤下', trash: '移入回收站', restore: '恢复备份', purge: '彻底删除', access: '访问设置变更',
  'admin.password_changed': '管理员改密', 'content.create': '新建草稿', 'content.publish': '发布', 'content.withdraw': '撤下',
  'content.trash': '移入回收站', 'content.restore': '恢复内容', 'content.purge': '彻底删除', 'content.access': '访问设置变更',
  'content.schedule': '设置发布计划', 'content.schedule.cancel': '取消发布计划', 'content.schedule.failed': '定时发布失败',
  'content.schedule.retry': '重试发布计划', 'content.version': '手动存版', 'content.version.restore': '恢复历史版本',
  'content.links': '修改稳定地址', 'backup.restore': '恢复备份' };
const backupScope = { contents: '内容', siteSettings: '网站设置', uploads: '上传文件', profile: '个人资料', database: '数据库' };
const operationStates = { pending: '等待执行', running: '执行中', succeeded: '已完成', failed: '失败' };
const titleLink = (item, id = item.id) => `<a href="${entryRoute(id)}">${esc(item.title || getTitle(item))}</a>`;

export async function managementPage(context, section) {
  const { container, current } = context;
  const [title, text] = labels[section];
  const page = (content, action) => {
    if (current()) container.innerHTML = pageHead(title, text, action) + content;
  };
  const views = { schedules, trash, organization, series, media, profile: profilePage, settings: settingsPage,
    audit, maintenance, account };
  await views[section]({ ...context, page });
}

function tabular(headers, rows, page) {
  return `${rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr>${headers.map(title => `<th scope="col">${title}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(cells => `<tr>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` :
    empty('暂无记录')}${pagination(page)}`;
}

function attachPages(container, load) {
  container.querySelectorAll('[data-page]').forEach(control => control.onclick = () => load(Number(control.dataset.page)));
}

async function paged({ api, current, container, page }, config) {
  page(`<section class="surface"><div class="pane">${config.filters || ''}</div><div data-rows>${loading()}</div></section>`, config.action);
  if (!current()) return;
  const results = container.querySelector('[data-rows]');
  const filterForm = container.querySelector('[data-filter]');
  let stamp = 0;
  async function load(number = 1) {
    const counter = ++stamp;
    const query = new URLSearchParams({ page: String(number), pageSize: '15' });
    if (filterForm) {
      for (const [key, value] of new FormData(filterForm)) if (value) query.set(key, key === 'from' || key === 'to' ? timeValue(value) : value);
    }
    try {
      const response = await api(config.path + '?' + query);
      if (!current() || counter !== stamp) return;
      if (config.prepare) await config.prepare(response);
      if (!current() || counter !== stamp) return;
      results.innerHTML = config.body(response);
      attachPages(results, load);
      config.bind?.(results, response, load);
    } catch (error) {
      if (!current() || counter !== stamp) return;
      results.innerHTML = `<div class="pane">${errorBox(error)}${button('重试', 'data-retry', 'backup')}</div>`;
      results.querySelector('[data-retry]').onclick = () => load(number);
    }
  }
  if (filterForm) filterForm.onsubmit = event => { event.preventDefault(); load(); };
  config.init?.(container, load);
  await load();
}

const selectFilter = (name, labelText, options) => label(labelText, `<select name="${name}">${opts(options, '')}</select>`);
const filters = content => `<form class="toolbar" data-filter>${content}<button class="button" type="submit">筛选</button></form>`;
const actionButtons = (...actions) => `<div class="row-actions">${actions.join('')}</div>`;

async function schedules(context) {
  const { api, demo } = context;
  await paged(context, {
    path: '/schedules',
    prepare: ({ data }) => Promise.all(data.items.map(async item => {
      if (item.title || item.contentTitle) return;
      try {
        const response = await api('/contents/' + pathId(item.contentId));
        item.title = getTitle(response.data);
      } catch (error) {
        if (error.status === 404) return;
        throw error;
      }
    })),
    filters: filters(selectFilter('status', '计划状态', { '': '全部', ...planLabels })),
    body: ({ data, page }) => tabular(['内容', '计划时间（北京时间）', '状态', '尝试次数', '操作'], data.items.map(item => [
      titleLink({ title: item.title || item.contentTitle || item.contentId }, item.contentId), textDate(item.publishAt, true),
      badge(item.status, planLabels[item.status]) + (item.lastError ? `<small class="change-hint">${esc(typeof item.lastError === 'string' ? item.lastError : item.lastError.message || item.lastError.code)}</small>` : ''),
      esc(item.attempts ?? 0),
      actionButtons(`<a class="button" href="${entryRoute(item.contentId)}">编辑计划</a>`, item.status === 'failed'
        ? button('重试', `data-retry-plan="${esc(item.contentId)}"`, 'backup') : '')
    ]), page),
    bind: (node, response, refresh) => node.querySelectorAll('[data-retry-plan]').forEach(control => control.onclick = () =>
      dialog('重试计划', `<p>${demo ? '将把演示计划重新标记为待执行。' : '服务端将按当前保存的版本重新校验并重试。'}</p>`, {
        submit: '重试计划', onSubmit: async () => {
          const path = '/contents/' + pathId(control.dataset.retryPlan);
          const { data } = await api(path);
          await withPublicConfirmation(api, path + '/schedule/retry', { method: 'POST', revision: data.revision, body: { revision: data.revision } });
          toast('重试请求已受理');
          refresh();
        }
      }))
  });
}

async function trash(context) {
  const { api } = context;
  await paged(context, {
    path: '/trash', filters: filters(selectFilter('type', '内容类型', { '': '全部', ...types })),
    body: ({ data, page }) => tabular(['标题', '类型', '删除时间', '到期时间', '操作'], data.items.map(item => [
      esc(getTitle(item)), esc(types[item.type]), textDate(item.deletedAt, true), textDate(item.purgeAt, true),
      actionButtons(button('恢复', `data-restore="${esc(item.id)}"`, 'backup'), button('彻底删除', `data-purge="${esc(item.id)}"`, 'trash', 'quiet'))
    ]), page),
    bind: (node, response, refresh) => {
      node.querySelectorAll('[data-restore]').forEach(control => control.onclick = () => {
        const item = response.data.items.find(entry => entry.id === control.dataset.restore);
        dialog('恢复内容', `<p>「${esc(getTitle(item))}」将恢复为草稿。</p>`, {
          submit: '恢复草稿', onSubmit: async () => {
            await api('/trash/' + pathId(item.id) + '/restore', { method: 'POST', body: {}, revision: item.revision });
            toast('已恢复为草稿'); refresh();
          }
        });
      });
      node.querySelectorAll('[data-purge]').forEach(control => control.onclick = () => {
        const item = response.data.items.find(entry => entry.id === control.dataset.purge);
        dialog('彻底删除', `<p>此操作永久删除「${esc(getTitle(item))}」。</p>${check('confirm', '我确认彻底删除此内容', false)}`, {
          submit: '彻底删除', danger: true, onSubmit: async values => {
            if (!values.has('confirm')) throw new Error('请确认彻底删除。');
            await api('/trash/' + pathId(item.id), { method: 'DELETE', body: { confirmation: { contentId: item.id } }, revision: item.revision });
            toast('内容已彻底删除'); refresh();
          }
        });
      });
    }
  });
}

async function organization(context) {
  const { api, container, page, current } = context;
  const [categories, tags, currentCuration, items] = await Promise.all([api('/categories'), api('/tags'), api('/curation'), collect(api, '/contents')]);
  if (!current()) return;
  const tables = { categories: ['分类', categories.data.items], tags: ['标签', tags.data.items] };
  const curation = currentCuration.data;
  const sections = { featured: ['首页精选', curation.featuredIds || [], items],
    ...Object.fromEntries(Object.keys(types).map(type => [type, [types[type] + '置顶', curation.pinnedByType?.[type] || [], items.filter(item => item.type === type)]])) };
  page(`<div class="stack"><div class="panes">${Object.entries(tables).map(([resource, [name, entries]]) =>
    `<section class="surface pane stack"><header class="section-actions"><h2>${name}</h2>${button('新建' + name, `data-create="${resource}"`, 'plus')}</header>
      ${entries.length ? `<ul class="simple-list">${entries.map(item =>
        `<li><div><strong>${esc(item.name)}</strong><br><small>${esc(item.referenceCount ?? 0)} 条引用</small></div>
          ${actionButtons(button('编辑', `data-edit="${resource}" data-id="${esc(item.id)}"`, null, 'quiet'),
            button('', `data-delete="${resource}" data-id="${esc(item.id)}" aria-label="删除${esc(item.name)}"`, 'trash', 'quiet icon-button'))}</li>`).join('')}</ul>` :
        empty('暂无' + name, '', 'tags')}</section>`).join('')}</div>
    <section class="surface pane stack"><h2>精选与置顶</h2><p class="hint">已发布内容按设定顺序在前台展示。</p>
      <div class="panes">${Object.entries(sections).map(([id, [name]]) => `<section class="stack"><h3>${name}</h3><div data-order="${id}"></div></section>`).join('')}</div>
      <div>${button('保存精选与置顶', 'data-save-curation', 'check', 'primary')}</div><div data-error></div>
    </section></div>`);
  const reload = () => organization(context);
  function openTaxonomy(resource, item) {
    const name = tables[resource][0];
    dialog((item ? '编辑' : '新建') + name, `${label('名称', input('name', item?.name, 'required'))}${label('地址名称', input('slug', item?.slug, 'placeholder="留空时自动生成"'))}`, {
      onSubmit: async values => {
        const data = Object.fromEntries(values);
        if (!data.slug) delete data.slug;
        await api('/' + resource + (item ? '/' + pathId(item.id) : ''), { method: item ? 'PATCH' : 'POST', body: data, revision: item?.revision });
        toast(name + '已保存'); await reload();
      }
    });
  }
  container.querySelectorAll('[data-create]').forEach(control => control.onclick = () => openTaxonomy(control.dataset.create));
  container.querySelectorAll('[data-edit]').forEach(control => control.onclick = () => openTaxonomy(control.dataset.edit,
    tables[control.dataset.edit][1].find(entry => entry.id === control.dataset.id)));
  container.querySelectorAll('[data-delete]').forEach(control => control.onclick = () => {
    const item = tables[control.dataset.delete][1].find(entry => entry.id === control.dataset.id);
    confirm('删除' + item.name, '已被内容引用的分类或标签需要先解除引用。', '删除', async () => {
      await api('/' + control.dataset.delete + '/' + pathId(item.id), { method: 'DELETE', revision: item.revision });
      toast('已删除'); await reload();
    });
  });
  const lists = Object.fromEntries(Object.entries(sections).map(([id, [, values, options]]) =>
    [id, orderedPicker(container.querySelector(`[data-order=${id}]`), values, options)]));
  bindSave(container.querySelector('[data-save-curation]'), container.querySelector('[data-error]'), async () => {
    const result = await api('/curation', { method: 'PUT', revision: curation.revision,
      body: { featuredIds: lists.featured(), pinnedByType: Object.fromEntries(Object.keys(types).map(key => [key, lists[key]()])) } });
    curation.revision = result.data.revision;
    toast('精选与置顶已保存');
  });
}

export function orderedPicker(node, selected, options) {
  const values = [...selected];
  const names = Object.fromEntries(options.map(item => [item.id, getTitle(item)]));
  function render() {
    node.innerHTML = `<div class="stack"><ul class="simple-list">${values.map((id, index) => `<li>
      <div><strong>${esc(names[id] || id)}</strong>${options.find(item => item.id === id)?.status === 'draft' ? '<small> · 草稿</small>' : ''}</div>
      <div class="row-actions">${button('', `data-up="${index}" aria-label="上移" ${index === 0 ? 'disabled' : ''}`, 'up', 'quiet icon-button')}
      ${button('', `data-down="${index}" aria-label="下移" ${index === values.length - 1 ? 'disabled' : ''}`, 'down', 'quiet icon-button')}
      ${button('', `data-remove-order="${index}" aria-label="移除"`, 'x', 'quiet icon-button')}</div></li>`).join('') || '<li><small>尚未添加内容</small></li>'}</ul>
      <div class="order-row"><select data-choice aria-label="选择内容"><option value="">选择内容</option>
        ${opts(Object.fromEntries(Object.entries(names).filter(([id]) => !values.includes(id))))}</select>${button('添加', 'data-add-order', 'plus')}</div></div>`;
    node.querySelectorAll('[data-up], [data-down], [data-remove-order]').forEach(control => control.onclick = () => {
      const index = Number(control.dataset.up ?? control.dataset.down ?? control.dataset.removeOrder);
      if (control.dataset.removeOrder !== undefined) values.splice(index, 1);
      else {
        const next = index + (control.dataset.up !== undefined ? -1 : 1);
        [values[index], values[next]] = [values[next], values[index]];
      }
      render();
    });
    node.querySelector('[data-add-order]').onclick = () => {
      const value = node.querySelector('[data-choice]').value;
      if (value) { values.push(value); render(); }
    };
  }
  render();
  return () => [...values];
}

export function bindSave(control, errorNode, task) {
  control.onclick = async () => {
    control.disabled = true; errorNode.innerHTML = '';
    try { await task(); } catch (error) { errorNode.innerHTML = errorBox(error); }
    finally { control.disabled = false; }
  };
}

async function series(context) {
  const { api } = context;
  async function editSeries(item, refresh) {
    const [details, contents, images] = await Promise.all([item ? api('/series/' + pathId(item.id)) : null,
      collect(api, '/contents'), collect(api, '/media?kind=image')]);
    let entry = details?.data;
    const cover = entry?.cover?.id || entry?.coverMediaId;
    let members;
    dialog(entry ? '编辑系列专题' : '新建系列专题', `${label('名称', input('name', entry?.name, 'required'))}
      ${entry ? label('地址名称', input('slug', entry.slug)) : ''}
      ${label('简介', `<textarea name="intro" rows="3">${esc(entry?.intro)}</textarea>`)}
      ${label('封面', `<select name="coverMediaId">${opts({ '': '无封面', ...mediaNames(images, cover) }, cover || '')}</select>`)}
      ${check('visible', '在前台展示专题', entry?.visible ?? false)}
      <fieldset><legend>专题目录</legend><div data-members></div></fieldset>`, {
      onMount: form => { members = orderedPicker(form.querySelector('[data-members]'), (entry?.members || []).map(member => member.contentId || member), contents); },
      onSubmit: async values => {
        const name = values.get('name');
        const body = { name, intro: values.get('intro'), visible: values.has('visible'), coverMediaId: values.get('coverMediaId') || null };
        if (values.get('slug')) body.slug = values.get('slug');
        const result = await withPublicConfirmation(api, '/series' + (entry ? '/' + pathId(entry.id) : ''),
          { method: entry ? 'PATCH' : 'POST', body, revision: entry?.revision });
        entry = result.data;
        const picked = members();
        if (picked.length || entry?.members?.length) {
          await api('/series/' + pathId(entry.id) + '/members', { method: 'PUT', revision: entry.revision, body: { contentIds: picked } });
        }
        toast('专题已保存'); refresh();
      }
    });
  }
  await paged(context, {
    path: '/series', action: button('新建专题', 'data-new-series', 'plus', 'primary'),
    body: ({ data, page }) => tabular(['专题', '展示状态', '操作'], data.items.map(item => [
      `<strong>${esc(item.name)}</strong>`, item.visible ? badge('published', '展示') : badge('withdrawn', '隐藏'),
      actionButtons(button('编辑', `data-edit-series="${esc(item.id)}"`, 'pencil'), button('删除', `data-delete-series="${esc(item.id)}"`, 'trash', 'quiet'))
    ]), page),
    init: (container, refresh) => {
      const control = container.querySelector('[data-new-series]');
      control.onclick = () => tryDialog(() => editSeries(undefined, refresh));
    },
    bind: (node, response, refresh) => {
      node.querySelectorAll('[data-edit-series]').forEach(control => control.onclick = () =>
        tryDialog(() => editSeries(response.data.items.find(entry => entry.id === control.dataset.editSeries), refresh)));
      node.querySelectorAll('[data-delete-series]').forEach(control => control.onclick = () => {
        const item = response.data.items.find(entry => entry.id === control.dataset.deleteSeries);
        confirm('删除专题', '删除此专题会解除成员关联，文章、短记录和项目会保留。', '删除专题', async () => {
          await api('/series/' + pathId(item.id), { method: 'DELETE', revision: item.revision });
          toast('专题已删除'); refresh();
        });
      });
    }
  });
}

export const mediaNames = (media, value) => ({ ...(value ? { [value]: '当前文件' } : {}), ...Object.fromEntries(
  media.filter(item => item.status === 'ready').map(item => [item.id, item.name])) });

async function tryDialog(task) {
  try { await task(); }
  catch (error) { dialog('操作失败', errorBox(error)); }
}

function mediaFile(item) {
  return item.url || item.variants?.find(variant => variant.name === 'original')?.url ||
    '/api/v1/media/' + pathId(item.id) + '/file';
}

function mediaThumbnail(item) {
  return item.variants?.find(variant => variant.name === 'thumbnail')?.url || mediaFile(item);
}

function validateUpload(file, policy) {
  const allowed = policy?.allowedTypes || policy?.allowedMimeTypes;
  if (file.type.startsWith('video/')) throw new Error('视频请使用外部链接。');
  if (file.type && allowed?.length && !allowed.includes(file.type)) throw new Error('文件类型超出后端的上传范围。');
  const maxSize = (file.type === 'application/pdf' ? policy?.maxPdfBytes : policy?.maxImageBytes) || policy?.maxBytes;
  if (maxSize && file.size > maxSize) throw new Error('此类文件的大小上限为 ' + sizeText(maxSize) + '。');
}

async function media(context) {
  const { api } = context;
  let policy;
  async function openFile(item, refresh) {
    const { data } = await api('/media/' + pathId(item.id));
    const file = { ...item, ...data };
    dialog(file.name || '媒体详情', `<div class="section-actions"><span>${esc(file.mime)} · ${sizeText(file.size)}</span>
      <a class="button" href="${esc(mediaFile(file))}" target="_blank" rel="noopener">查看文件</a></div>
      ${label('文件说明', input('description', file.description))}
      <h3>引用与公开用途</h3>${(file.references?.length || file.publicReasons?.length) ? `<ul class="simple-list">${[...(file.references || []), ...(file.publicReasons || [])].map(ref =>
        `<li><span>${esc([ref.role, ref.versionKind].filter(Boolean).join(' · '))}</span><span>${ref.contentId ? titleLink({ title: ref.contentId }, ref.contentId) : esc(ref.seriesId || '')}</span></li>`).join('')}</ul>` : '<p class="hint">暂无引用</p>'}
      ${file.lastError ? errorBox(new Error(file.lastError)) : ''}
      ${button('删除文件', 'data-delete-media', 'trash', 'quiet')}`, {
      onMount: form => { form.querySelector('[data-delete-media]').onclick = () => dialog('删除媒体',
        `<p>引用此文件的历史版本可能出现文件缺失。请先处理仍在使用的引用。</p>${check('confirm', '我确认删除此文件', false)}`,
        { submit: '删除文件', danger: true, onSubmit: async values => {
          if (!values.has('confirm')) throw new Error('请确认删除文件。');
          await api('/media/' + pathId(file.id), { method: 'DELETE', revision: file.revision,
            body: { confirmation: { mediaId: file.id }, confirmReferenced: true } });
          toast('媒体已删除'); refresh();
        } }); },
      onSubmit: async values => {
        await api('/media/' + pathId(file.id), { method: 'PATCH', revision: file.revision, body: { description: values.get('description') } });
        toast('说明已保存'); refresh();
      }
    });
  }
  await paged(context, {
    path: '/media', action: button('上传文件', 'data-upload-media disabled', 'upload', 'primary'),
    filters: filters(label('文件名或说明', input('q', '', 'type="search"')) + selectFilter('kind', '文件类型', { '': '全部', image: '图片', attachment: '附件' })),
    body: ({ data, page, uploadPolicy }) => {
      policy = uploadPolicy || data.uploadPolicy;
      context.container.querySelector('[data-upload-media]').disabled = false;
      return (data.items.length ? `<div class="pane media-grid">${data.items.map(item => `<button class="media-item" data-media-id="${esc(item.id)}">
        <span class="media-view">${item.mime?.startsWith('image/') && item.status === 'ready' ?
          `<img alt="" loading="lazy" src="${esc(mediaThumbnail(item))}">` : icon('file', 28)}</span>
        <strong>${esc(item.name)}</strong><small>${sizeText(item.size)} · ${esc(({ processing: '处理中', failed: '处理失败' })[item.status] ||
          (item.visibility === 'public' ? '公开' : '非公开'))}</small></button>`).join('')}</div>` : empty('媒体库为空', '上传图片或附件后，可以在编辑器中复用。', 'image')) + pagination(page);
    },
    init: (container, refresh) => container.querySelector('[data-upload-media]').onclick = () => dialog('上传媒体',
      `${label('选择文件', `<input name="file" type="file" required accept="${esc((policy?.allowedTypes || policy?.allowedMimeTypes || ['image/*', 'application/pdf']).join(','))}">`)}
      ${label('文件说明', input('description', ''))}<p class="hint">${policy?.maxImageBytes && policy?.maxPdfBytes ?
        '图片上限 ' + sizeText(policy.maxImageBytes) + '，PDF 上限 ' + sizeText(policy.maxPdfBytes) :
        policy?.maxBytes ? '单个文件上限 ' + sizeText(policy.maxBytes) : '支持图片和附件。'}</p>`, {
        submit: '上传文件', onSubmit: async values => {
          validateUpload(values.get('file'), policy);
          const response = await api('/media', { method: 'POST', body: values });
          toast(response.data.status === 'processing' ? '文件已上传，正在处理' : '文件已上传'); refresh();
        }
      }),
    bind: (node, response, refresh) => node.querySelectorAll('[data-media-id]').forEach(control => control.onclick = () =>
      tryDialog(() => openFile(response.data.items.find(entry => entry.id === control.dataset.mediaId), refresh)))
  });
}

async function audit(context) {
  await paged(context, {
    path: '/audit-logs', filters: filters(label('操作类型', input('action', '', 'placeholder="按操作标识筛选"')) +
      label('内容 ID', input('contentId', '')) +
      label('开始（北京时间）', input('from', '', 'type="datetime-local"')) + label('结束（北京时间）', input('to', '', 'type="datetime-local"'))),
    body: ({ data, page }) => tabular(['时间（北京时间）', '操作', '对象', '结果'], data.items.map(item => [
      textDate(item.occurredAt, true), esc(auditActions[item.action] || item.action), esc(item.targetId || '—'),
      badge(item.result === 'success' || item.result === 'succeeded' ? 'succeeded' : 'failed',
        ['success', 'succeeded'].includes(item.result) ? '成功' : '失败')
    ]), page)
  });
}

async function maintenance(context) {
  const { api, current, container, demo } = context;
  const operationKey = 'my-blog-admin:operation:' + (demo ? 'demo' : 'live');
  let operationId = sessionStorage.getItem(operationKey);
  let operationRequest = 0;
  await paged(context, {
    path: '/backups',
    action: button('导出内容', 'data-export', 'download', 'primary'),
    filters: `<div class="stack"><div class="section-actions"><p class="hint">每日自动备份 · 保留最近 7 天与最近 4 周</p><div class="toolbar">${button('刷新', 'data-refresh', 'backup')}</div></div><div data-operation hidden></div></div>`,
    body: ({ data, page }) => `<div class="pane backup-summary">
      <span class="hint">${data.lastSuccessAt ? '最近成功备份 ' + textDate(data.lastSuccessAt, true) : '尚无成功备份记录。'}</span>
      ${data.lastFailure ? errorBox(new Error(data.lastFailure.message || data.lastFailure.lastError || '最近一次备份失败。')) : ''}</div>
      ${tabular(['备份时间（北京时间）', '范围', '状态', '大小', '操作'], data.items.map(item => [
        textDate(item.createdAt, true), esc((Array.isArray(item.scope) ? item.scope : Object.keys(item.scope || {})).map(key => backupScope[key] || key).join('、') || '—'),
        badge(item.status, operationStates[item.status]), sizeText(item.size),
        item.status === 'succeeded' ? button('恢复', `data-restore-backup="${esc(item.id)}"`, 'backup') : ''
      ]), page)}`,
    init: (root, refresh) => {
      root.querySelector('[data-refresh]').onclick = () => { refresh(); if (operationId) showOperation(operationId); };
      if (operationId) showOperation(operationId);
      root.querySelector('[data-export]').onclick = () => tryDialog(async () => {
        const entries = await collect(api, '/contents');
        dialog('导出内容', `<p>导出 Markdown、元信息和关联媒体。</p>
          <fieldset><legend>按内容类型导出</legend><div class="check-grid">${Object.entries(types).map(([id, title]) =>
            `<label class="check"><input type="checkbox" name="types" value="${id}">${esc(title)}</label>`).join('')}</div></fieldset>
          ${label('或选择具体内容', `<select name="entry" multiple size="5">${opts(Object.fromEntries(entries.map(item => [item.id, getTitle(item)])))}</select>`)}`,
        { submit: '开始导出', onSubmit: async values => {
          const types = values.getAll('types');
          const contentIds = values.getAll('entry');
          if (!types.length && !contentIds.length) throw new Error('请选择导出范围。');
          if (types.length && contentIds.length) throw new Error('请选择按类型导出，或只选择具体内容。');
          const result = await api('/exports', { method: 'POST', body: { ...(types.length ? { types } : { contentIds }), includeMedia: true } });
          startOperation(result.data.operationId);
        } });
      });
    },
    bind: (node, response, refresh) => node.querySelectorAll('[data-restore-backup]').forEach(control => control.onclick = () => {
      const id = control.dataset.restoreBackup;
      dialog('验证备份恢复', `<p>${demo ? '演示恢复会把当前浏览器的示例库还原到初始状态。当前密码一栏可输入任意演示文字。' : '请验证管理员密码，随后核对将被覆盖的数据范围。'}</p>
        ${label('当前密码', '<input type="password" name="password" required autocomplete="current-password">')}`, {
        submit: '校验备份', onSubmit: async values => {
          const result = await api('/backups/' + pathId(id) + '/restore-check', { method: 'POST', body: { currentPassword: values.get('password') } });
          const data = result.data;
          const scope = (Array.isArray(data.scope) ? data.scope : Object.keys(data.scope || {})).map(key => backupScope[key] || key);
          dialog('确认覆盖数据', `<p>覆盖范围：${esc(scope.join('、') || '以服务端校验结果为准')}</p>
          <ul>${(data.warnings || []).map(warning => `<li>${esc(warning)}</li>`).join('')}</ul>
            ${check('overwrite', '我确认覆盖当前数据', false)}`, { submit: '开始恢复', danger: true, onSubmit: async confirmation => {
            if (!confirmation.has('overwrite')) throw new Error('请确认覆盖当前数据。');
            const response = await api('/backups/' + pathId(id) + '/restore', { method: 'POST', revision: data.currentDataRevision,
              body: { confirmationToken: data.confirmationToken, confirmOverwrite: true } });
            startOperation(response.data.operationId);
            refresh();
          } });
          return false;
        }
      });
    })
  });
  function startOperation(id) {
    operationId = id;
    sessionStorage.setItem(operationKey, id);
    showOperation(id);
  }
  async function showOperation(id) {
    const node = container.querySelector('[data-operation]');
    if (!node || !id) return;
    const request = ++operationRequest;
    const isCurrent = () => current() && request === operationRequest && operationId === id;
    node.hidden = false;
    node.innerHTML = '<div class="info">请求已受理，正在查询执行结果。</div>';
    try {
      let item;
      for (let attempt = 0; isCurrent() && attempt < 40; attempt += 1) {
        item = (await api('/operations/' + pathId(id))).data;
        if (!['pending', 'running'].includes(item.status)) break;
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      if (!isCurrent()) return;
      node.innerHTML = `<div class="info section-actions"><span>${item.kind === 'restore' ? '备份恢复' : '内容导出'}：${esc(operationStates[item.status] || item.status)}
        ${item.lastError ? ' · ' + esc(typeof item.lastError === 'string' ? item.lastError : item.lastError.message || item.lastError.code) : ''}</span>
        ${item.downloadAvailable && item.status === 'succeeded' ? button('下载 ZIP', 'data-download', 'download') : ''}</div>
        ${item.missingMediaIds?.length ? `<p class="hint">导出缺少文件：${esc(item.missingMediaIds.join('、'))}</p>` : ''}`;
      const download = node.querySelector('[data-download]');
      if (download) {
        const errors = document.createElement('div');
        node.append(errors);
        bindSave(download, errors, async () => {
          const result = await api('/exports/' + pathId(id) + '/download', { download: true });
          const href = URL.createObjectURL(result.data);
          const link = document.createElement('a');
          link.href = href;
          link.download = 'blog-export.zip';
          link.click();
          setTimeout(() => URL.revokeObjectURL(href), 1000);
        });
      }
    } catch (error) {
      if (!isCurrent()) return;
      node.innerHTML = errorBox(error);
      if (error.status === 404) {
        operationId = null;
        sessionStorage.removeItem(operationKey);
      }
    }
  }
}

async function account({ api, container, logout, page, demo }) {
  page(`<form class="surface pane stack account-form">
    <h2>修改密码</h2><p class="hint">修改后需要重新登录。${demo ? '演示模式仅预览改密流程。' : ''}</p>
    ${label('当前密码', '<input type="password" name="currentPassword" required autocomplete="current-password">')}
    ${label('新密码', '<input type="password" name="newPassword" required autocomplete="new-password">')}
    ${label('再次输入新密码', '<input type="password" name="confirmation" required autocomplete="new-password">')}
    <div data-error></div><div><button class="button primary" type="submit">修改密码</button></div></form>`);
  const form = container.querySelector('form');
  form.onsubmit = async event => {
    event.preventDefault();
    const values = new FormData(form);
    const control = form.querySelector('[type=submit]');
    control.disabled = true;
    try {
      if (values.get('newPassword') !== values.get('confirmation')) throw new Error('两次输入的新密码不一致。');
      const response = await api('/password', { method: 'PUT', body: { currentPassword: values.get('currentPassword'), newPassword: values.get('newPassword') } });
      if (response.data?.sessionsRevoked) { logout(); toast('密码已更新，请重新登录'); }
    } catch (error) { form.querySelector('[data-error]').innerHTML = errorBox(error); }
    finally { control.disabled = false; }
  };
}
