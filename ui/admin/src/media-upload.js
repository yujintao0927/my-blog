import { button, collect, errorBox, esc, icon, label, opts, pathId, sizeText, validateUpload } from './ui.js';

const pending = new Map();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function loadMediaOptions(api, kind = '') {
  let policy;
  return collect(api, '/media' + (kind ? '?kind=' + kind : ''), response => {
    policy = response.uploadPolicy || response.data.uploadPolicy;
  }).then(media => ({ media, policy }));
}

export async function uploadMedia(api, file, { description, policy } = {}) {
  if (!policy) {
    const listing = await api('/media?pageSize=1');
    policy = listing.uploadPolicy || listing.data.uploadPolicy;
  }
  validateUpload(file, policy);
  const digest = await fingerprint(await file.arrayBuffer());
  const kind = file.type.startsWith('image/') ? 'image' : file.type === 'application/pdf' ? 'attachment' : '';
  const key = 'my-blog-admin:media:' + digest;
  async function uploadOrReuse() {
    const { media } = await loadMediaOptions(api, kind);
    const candidates = media.filter(item => item.status === 'ready' && item.size === file.size && (!file.type || item.mime === file.type))
      .sort((a, b) => Number(a.visibility === 'public') - Number(b.visibility === 'public'));
    for (const item of candidates) {
      const original = item.url?.startsWith('data:') ? item.url : `/api/v1/media/${pathId(item.id)}/file?variant=original`;
      const response = await fetch(original, { cache: 'no-store' });
      if (response.status === 404) continue;
      if (!response.ok) throw new Error('无法核对已有原文件，请稍后重试。');
      if (await fingerprint(await response.arrayBuffer()) === digest) return { item, reused: true };
    }
    const body = new FormData();
    body.set('file', file);
    if (description) body.set('description', description);
    let item = (await api('/media', { method: 'POST', body })).data;
    for (let attempt = 0; item.status === 'processing' && attempt < 30; attempt += 1) {
      await delay(1000);
      item = (await api('/media/' + pathId(item.id))).data;
    }
    if (item.status !== 'ready') throw new Error(item.lastError || '文件尚未处理完成，请稍后从媒体库查看。');
    return { item: { name: file.name, mime: file.type, ...item }, reused: false };
  }
  if (navigator.locks?.request) return navigator.locks.request(key, uploadOrReuse);
  const task = (pending.get(key) || Promise.resolve()).catch(() => {}).then(uploadOrReuse);
  pending.set(key, task);
  try { return await task; }
  finally { if (pending.get(key) === task) pending.delete(key); }
}

async function fingerprint(bytes) {
  const result = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(result, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function mountMediaPicker(node, { api, media, policy, value, name, title, pdf = false, avatar = false }) {
  const compatible = mime => pdf ? mime === 'application/pdf' : !!mime?.startsWith('image/');
  const allowed = (policy?.allowedTypes || policy?.allowedMimeTypes || []).filter(compatible);
  const max = (pdf ? policy?.maxPdfBytes : policy?.maxImageBytes) || policy?.maxBytes;
  node.innerHTML = `<div class="profile-dropzone" data-drop-area>
    <span class="drop-symbol">${icon(pdf ? 'file' : 'image', 23)}</span>
    <div><strong>拖拽${pdf ? ' PDF ' : '图片'}到这里</strong>
      <small>${max ? '单文件上限 ' + sizeText(max) : (pdf ? 'PDF 文件' : '图片文件')}</small></div>
    ${button(pdf ? '选择 PDF' : '选择图片', 'data-choose-upload', 'upload')}</div>
    <input type="file" class="file-input" data-upload-input accept="${esc((allowed.length ? allowed : [pdf ? 'application/pdf' : 'image/*']).join(','))}">
    <div class="profile-upload-feedback" role="status"></div><div data-upload-error></div>
    <div class="profile-media-selected">${avatar ? '<div class="profile-avatar" data-avatar-preview></div>' : ''}
      ${label(title, `<select name="${name}"></select>`)}</div>`;
  const picker = node.querySelector('select');
  const fileInput = node.querySelector('[data-upload-input]');
  const uploadButton = node.querySelector('[data-choose-upload]');
  const dropArea = node.querySelector('[data-drop-area]');
  const status = node.querySelector('[role=status]');
  const errorNode = node.querySelector('[data-upload-error]');
  let busy = false;
  function drawAvatar() {
    if (!avatar) return;
    const preview = node.querySelector('[data-avatar-preview]');
    const item = media.find(item => item.id === picker.value);
    const url = item?.url || item?.variants?.find(variant => variant.name === 'thumbnail')?.url;
    preview.innerHTML = url ? `<img src="${esc(url)}" alt="已选头像">` : icon('user', 22);
  }
  function render(selected) {
    const choices = Object.fromEntries(media.filter(item => item.status === 'ready' && compatible(item.mime)).map(item => [item.id, item.name]));
    picker.innerHTML = opts({ '': '未选择文件', ...(selected && !choices[selected] ? { [selected]: '当前文件' } : {}), ...choices }, selected || '');
    drawAvatar();
  }
  async function upload(files) {
    if (busy || !files.length) return;
    errorNode.innerHTML = '';
    status.textContent = '';
    try {
      if (files.length !== 1) throw new Error('每次请选择一个文件。');
      const file = files[0];
      if (!compatible(file.type)) throw new Error(pdf ? '请上传 PDF 简历。' : '请上传图片文件。');
      busy = true;
      uploadButton.disabled = true;
      picker.disabled = true;
      status.textContent = '正在检查并上传 ' + file.name;
      const { item, reused } = await uploadMedia(api, file, { policy });
      if (!media.some(existing => existing.id === item.id)) media.unshift(item);
      render(item.id);
      status.textContent = (reused ? '已复用 ' : '已上传 ') + item.name;
    } catch (error) {
      status.textContent = '';
      errorNode.innerHTML = errorBox(error);
    } finally {
      busy = false;
      uploadButton.disabled = false;
      picker.disabled = false;
    }
  }
  uploadButton.onclick = () => fileInput.click();
  fileInput.onchange = () => { upload([...fileInput.files]); fileInput.value = ''; };
  dropArea.ondragover = event => {
    if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); dropArea.classList.add('drop-active'); }
  };
  dropArea.ondragleave = event => { if (!dropArea.contains(event.relatedTarget)) dropArea.classList.remove('drop-active'); };
  dropArea.ondrop = event => { event.preventDefault(); dropArea.classList.remove('drop-active'); upload([...event.dataTransfer.files]); };
  picker.onfocus = () => render(picker.value);
  picker.onchange = () => { status.textContent = ''; drawAvatar(); };
  render(value);
  return { pending: () => busy, value: () => picker.value || null };
}
