import { icons } from './icons.js';
import { statusLabels, types } from './api.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

export const icon = (name, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.file}</svg>`;
export const typeIcon = { article: 'file', note: 'note', project: 'layers' };
export const selected = (left, right) => left === right ? 'selected' : '';
export const checked = value => value ? 'checked' : '';
export const opts = (values, value) => Object.entries(values).map(([id, name]) =>
  `<option value="${esc(id)}" ${selected(id, value)}>${esc(name)}</option>`).join('');
export const label = (title, control) => `<label class="field"><span>${esc(title)}</span>${control}</label>`;
export const input = (name, value, extra = '') => `<input name="${name}" value="${esc(value)}" ${extra}>`;
export const area = (name, value, extra = '') => `<textarea name="${name}" ${extra}>${esc(value)}</textarea>`;
export const check = (name, title, value) => `<label class="check"><input name="${name}" type="checkbox" ${checked(value)}><span>${esc(title)}</span></label>`;
export const button = (label, attributes = '', glyph, appearance = '') => `<button type="button" class="button ${appearance}" ${attributes}>${glyph ? icon(glyph, 16) : ''}${esc(label)}</button>`;
export const badge = (status, text = statusLabels[status]) => `<span class="status ${esc(status)}"><i></i>${esc(text || status)}</span>`;
export const textDate = (date, withTime = false) => {
  const value = new Date(date);
  if (!date || Number.isNaN(value.valueOf())) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {})
  }).format(value).replaceAll('/', '.');
};
export const timeInput = date => date && !Number.isNaN(Date.parse(date))
  ? new Date(Date.parse(date) + 8 * 3600000).toISOString().slice(0, 16) : '';
export const timeValue = date => date ? date.replace(/T(\d{2}:\d{2})$/, 'T$1:00') + '+08:00' : undefined;
export const getTitle = data => data?.title || data?.workingCopy?.project?.name || data?.workingCopy?.title || '无标题';
export const empty = (title, detail = '', glyph = 'file') => `<div class="empty"><span>${icon(glyph, 26)}</span><strong>${esc(title)}</strong>${detail ? `<p>${esc(detail)}</p>` : ''}</div>`;
export const loading = () => `<div class="loading" role="status"><span></span>正在载入…</div>`;
export const errorBox = error => `<div class="error" role="alert">${icon('alert', 16)}<span>${esc(error.message || '请求失败，请重试。')}</span></div>`;
export function route(path) {
  location.hash = path;
  window.dispatchEvent(new Event('admin-navigate'));
}
export const entryRoute = id => `#/edit/${encodeURIComponent(id)}`;
export const pathId = id => encodeURIComponent(id);
export const sizeText = size => size == null ? '—' : size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${(size / 1024).toFixed(0)} KB`;
export const typeOptions = value => opts(types, value);

export function validateUpload(file, policy) {
  const allowed = policy?.allowedTypes || policy?.allowedMimeTypes;
  if (file.type.startsWith('video/')) throw new Error('视频请使用外部链接。');
  if (file.type && allowed?.length && !allowed.includes(file.type)) throw new Error('文件类型超出后端的上传范围。');
  const maxSize = (file.type === 'application/pdf' ? policy?.maxPdfBytes : policy?.maxImageBytes) || policy?.maxBytes;
  if (maxSize && file.size > maxSize) throw new Error('此类文件的大小上限为 ' + sizeText(maxSize) + '。');
}

export function pageHead(title, subtitle = '', action = '') {
  return `<header class="page-head"><div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>${action}</header>`;
}

export function pagination(page) {
  if (!page) return '';
  const total = page.total ?? 0;
  const count = Math.max(1, Math.ceil(total / (page.size || 20)));
  const current = page.number || 1;
  return `<footer class="paging"><span>共 ${esc(total)} 项</span><div>
    ${button('上一页', `data-page="${current - 1}" ${current <= 1 ? 'disabled' : ''}`, 'left', 'quiet')}
    <span>${current} / ${count}</span>
    ${button('下一页', `data-page="${current + 1}" ${current >= count ? 'disabled' : ''}`, 'right', 'quiet right-icon')}
  </div></footer>`;
}

export function toast(message) {
  const node = document.querySelector('#toast');
  node.innerHTML = `${icon('check', 17)}<span>${esc(message)}</span>`;
  clearTimeout(toast.timer);
  node.classList.add('visible');
  toast.timer = setTimeout(() => node.classList.remove('visible'), 3000);
}

export function dialog(title, content, { submit = '保存', danger = false, onSubmit, onMount, node = document.querySelector('#dialog') } = {}) {
  node.innerHTML = `<form class="dialog-form"><header><h2 id="${node.id}-title">${esc(title)}</h2>${button('', 'data-close aria-label="关闭"', 'x', 'quiet icon-button')}</header>
    <div class="dialog-body">${content}<div data-dialog-error></div></div><footer>
      ${button(onSubmit ? '取消' : '关闭', 'data-close', null, 'quiet')}
      ${onSubmit ? `<button class="button ${danger ? 'danger' : 'primary'}" type="submit">${esc(submit)}</button>` : ''}
    </footer></form>`;
  node.querySelectorAll('[data-close]').forEach(control => control.onclick = () => node.close());
  const form = node.querySelector('form');
  if (!node.open) node.showModal();
  onMount?.(form);
  node.oncancel = event => { if (form.dataset.busy) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (!onSubmit || form.dataset.busy) return;
    const submitButton = form.querySelector('[type="submit"]');
    const values = new FormData(form);
    form.dataset.busy = 'true';
    submitButton.disabled = true;
    form.querySelectorAll('[data-close]').forEach(control => { control.disabled = true; });
    try {
      const result = await onSubmit(values, form);
      if (result !== false && form.isConnected) node.close();
    } catch (error) {
      form.querySelector('[data-dialog-error]').innerHTML = errorBox(error);
    } finally {
      submitButton.disabled = false;
      form.querySelectorAll('[data-close]').forEach(control => { control.disabled = false; });
      delete form.dataset.busy;
    }
  };
}

export function confirm(title, message, submit, onSubmit) {
  dialog(title, `<p>${esc(message)}</p>`, { submit, onSubmit, danger: true });
}

export function publicMediaConfirmation(error) {
  const media = error.fields?.media;
  const valid = reason => typeof reason === 'string' ? !!reason.trim() :
    typeof reason?.role === 'string' && !!reason.role.trim() &&
      (!('contentId' in reason) || (typeof reason.contentId === 'string' && !!reason.contentId.trim()));
  if (error.code !== 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED' || !Array.isArray(media) || !media.length ||
    new Set(media.map(item => item?.id)).size !== media.length ||
    media.some(item => typeof item?.id !== 'string' || !item.id.trim() || !Array.isArray(item.publicReasons) ||
      !item.publicReasons.length || !item.publicReasons.every(valid))) throw new Error('服务端未返回完整的文件公开用途，无法确认。');
  const roles = { cover: '封面', body: '正文', avatar: '头像', resume: '简历', shareImage: '分享图片', siteIcon: '站点图标' };
  const items = media.map(item => `<li><strong>${esc(item.id)}</strong><span>${esc(item.publicReasons.map(reason =>
    typeof reason === 'string' ? reason :
      [roles[reason.role] || reason.role, reason.contentId, reason.seriesId].filter(Boolean).join(' · ')).join('、'))}</span></li>`).join('');
  return new Promise((resolve, reject) => {
    const node = document.querySelector('#confirmation');
    dialog('确认文件公开', `<p>以下文件已公开或将在提交后公开。已传播的文件无法收回。</p><ul class="simple-list">${items}</ul>`, {
      node, submit: '确认公开', onSubmit: () => resolve(media.map(item => item.id))
    });
    node.addEventListener('close', () => reject(new Error('已取消公开确认。')), { once: true });
  });
}

export async function withPublicConfirmation(api, path, options) {
  const request = options.method === 'POST' ? { ...options, idempotencyKey: crypto.randomUUID() } : options;
  try { return await api(path, request); }
  catch (error) {
    if (error.code !== 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED') throw error;
    const ids = await publicMediaConfirmation(error);
    return api(path, { ...request, body: { ...request.body, confirmPublicMediaIds: ids } });
  }
}

export async function collect(api, path, onFirstPage) {
  const items = [];
  let page = 1;
  let total;
  do {
    const response = await api(`${path}${path.includes('?') ? '&' : '?'}page=${page}&pageSize=100`);
    if (page === 1) onFirstPage?.(response);
    const batch = response.data.items || [];
    items.push(...batch);
    total = batch.length ? response.page?.total : undefined;
    page += 1;
  } while (items.length < total);
  return items;
}
