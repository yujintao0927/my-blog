import { bindSave, orderedPicker } from './management.js';
import { loadMediaOptions, mountMediaPicker } from './media-upload.js';
import { area, button, check, collect, dialog, esc, input, label, opts, toast, withPublicConfirmation } from './ui.js';

const experienceTypes = { education: '教育', internship: '实习', work: '工作' };
const modules = { projects: '项目作品', articles: '长文章', notes: '短记录', featured: '首页精选' };
const moduleTypes = { projects: 'project', articles: 'article', notes: 'note' };
const select = (name, title, data, value) => label(title, `<select name="${name}">${opts(data, value || '')}</select>`);
const column = (title, content) => `<section class="surface pane stack"><h2>${title}</h2>${content}</section>`;
const get = (container, name) => container.querySelector(`[name="${name}"]`);

export async function profilePage({ api, page, current, container }) {
  const [response, mediaOptions, profileFields] = await Promise.all([
    api('/profile'),
    loadMediaOptions(api),
    import('./profile-fields.js')
  ]);
  if (!current()) return;
  const { contactEditor, experienceDate, mountLocation, mountSiteIcons, parseExperience, socialEditor, socialRow } = profileFields;
  const profile = response.data;
  const fields = profile.fields || {};
  const visibility = profile.visibility || {};
  const basicFields = { nickname: '昵称', bio: '简介' };
  const publicField = (name, title) => check('visible-' + name, '在前台公开' + title, visibility[name]);
  page(`<div class="profile-page stack"><div class="panes">
    ${column('基本资料', '<section class="profile-avatar-section"><h3>头像</h3><div data-profile-upload="avatar"></div>' +
      publicField('avatar', '头像') + '</section>' + Object.entries(basicFields).map(([name, title]) => `<div>
      ${label(title, name === 'bio' ? area(name, fields[name], 'rows="4"') : input(name, fields[name]))}
      ${publicField(name, title)}</div>`).join('') + '<div data-location></div>' + publicField('location', '所在地'))}
    <div class="stack">
      ${column('简历', '<div data-profile-upload="resume"></div>' +
        check('resume-download', '允许访客下载简历', profile.resume?.downloadEnabled))}
      ${column('联系方式', check('visible-contacts', '公开可见的联系方式', visibility.contacts) + '<div data-contacts></div>')}
      ${column('社交链接', check('visible-socialLinks', '公开可见的社交链接', visibility.socialLinks) + '<div data-social></div>')}
    </div>
    </div>${column('经历', check('visible-experiences', '公开可见的经历', visibility.experiences) + '<div data-experiences></div>')}
    <div data-error></div><div>${button('保存个人资料', 'data-save-profile', 'check', 'primary')}</div></div>`);
  const location = mountLocation(container.querySelector('[data-location]'), fields.location);
  const avatar = mountMediaPicker(container.querySelector('[data-profile-upload=avatar]'),
    { api, ...mediaOptions, value: fields.avatar, name: 'avatar', title: '已选头像', avatar: true });
  const resume = mountMediaPicker(container.querySelector('[data-profile-upload=resume]'),
    { api, ...mediaOptions, value: profile.resume?.mediaId, name: 'resume', title: '已选简历', pdf: true });
  const contacts = editRows(container.querySelector('[data-contacts]'), fields.contacts, '添加联系方式',
    item => `<div class="profile-contact-row"><strong>${esc(item.label)}</strong><small>${esc(item.value)}</small></div>`, contactEditor);
  const social = editRows(container.querySelector('[data-social]'), fields.socialLinks, '添加社交链接', socialRow, socialEditor, mountSiteIcons);
  const experience = editRows(container.querySelector('[data-experiences]'), profile.experiences, '添加经历',
    item => `<strong>${esc([experienceTypes[item.type], item.organization, [item.startDate, item.endDate].filter(Boolean).join(' – ')].filter(Boolean).join(' · '))}</strong>`,
    (item, add) => ({
      title: add ? '添加经历' : '编辑经历',
      body: select('type', '经历类型', experienceTypes, item.type || 'education') +
        label('单位', input('organization', item.organization)) +
        `<div class="form-grid">${experienceDate('startDate', '开始时间', item.startDate)}
        ${experienceDate('endDate', '结束时间', item.endDate)}</div>` +
        label('说明', area('description', item.description, 'rows="3"')) + check('visible', '公开此经历', item.visible),
      onMount: form => form.querySelectorAll('input[type=date]').forEach(calendar => {
        calendar.onclick = () => {
          try { calendar.showPicker?.(); } catch { /* Keep the browser's default date control. */ }
        };
      }),
      parse: values => parseExperience(values, item)
    }));
  bindSave(container.querySelector('[data-save-profile]'), container.querySelector('[data-error]'), async () => {
    if (avatar.pending() || resume.pending()) throw new Error('请等待头像或简历上传完成后再保存。');
    const allVisibility = [...Object.keys(basicFields), 'location', 'avatar', 'contacts', 'socialLinks', 'experiences'];
    const body = {
      fields: { ...Object.fromEntries(Object.keys(basicFields).map(name => [name, get(container, name).value || null])),
        location: location() || null, avatar: avatar.value(), contacts: contacts(), socialLinks: social() },
      visibility: Object.fromEntries(allVisibility.map(name => [name, get(container, 'visible-' + name).checked])),
      experiences: experience(),
      resume: { mediaId: resume.value(), downloadEnabled: get(container, 'resume-download').checked }
    };
    if (body.resume.downloadEnabled && !body.resume.mediaId) throw new Error('请先选择一份 PDF 简历。');
    const result = await withPublicConfirmation(api, '/profile', { method: 'PATCH', revision: profile.revision, body });
    profile.revision = result.data.revision;
    toast('个人资料已保存');
  });
}

export async function settingsPage({ api, page, current, container }) {
  const [response, images, entries] = await Promise.all([api('/site'), loadMediaOptions(api, 'image'), collect(api, '/contents')]);
  if (!current()) return;
  const site = response.data;
  const sections = (site.homeSections || []).map(section => ({ ...section }));
  page(`<div class="stack"><div class="panes">
    ${column('站点信息', label('网站名称', input('name', site.name)) +
      label('网站简介', area('description', site.description, 'rows="3"')) +
      '<fieldset><legend>网站图标</legend><div data-site-icon-picker></div></fieldset>' +
      '<fieldset><legend>默认分享图片</legend><div data-site-share-picker></div></fieldset>' +
      check('showReadCount', '在前台显示累计阅读次数', site.showReadCount))}
    ${column('导航入口', '<div data-navigation></div>')}</div>
    ${column('首页展示顺序', '<div data-modules></div>')}
    <div data-error></div><div>${button('保存网站设置', 'data-site-save', 'check', 'primary')}</div></div>`);
  const iconPicker = mountMediaPicker(container.querySelector('[data-site-icon-picker]'),
    { api, ...images, value: site.iconMediaId, name: 'iconMediaId', title: '已选网站图标' });
  const sharePicker = mountMediaPicker(container.querySelector('[data-site-share-picker]'),
    { api, ...images, value: site.shareImageMediaId, name: 'shareImageMediaId', title: '已选分享图片' });
  const navigation = editRows(container.querySelector('[data-navigation]'), site.navigation, '添加导航入口',
    item => `<strong>${esc(item.label + ' · ' + item.url)}</strong>`, (item, add) => ({
      title: add ? '添加导航入口' : '编辑导航入口',
      body: label('显示名称', input('label', item.label, 'required')) + label('链接地址', input('url', item.url, 'required placeholder="/articles 或 https://…"')),
      parse: values => Object.fromEntries(values)
    }));
  const moduleNode = container.querySelector('[data-modules]');
  function drawModules() {
    moduleNode.innerHTML = `<div class="stack">
      ${sections.map((section, index) => `<fieldset><legend>${esc(modules[section.id] || section.id)}</legend>
      <div class="section-actions">
        ${check('enabled-' + section.id, '在首页展示', section.enabled)}
        ${rowControls(index, sections.length, false)}
      </div><div data-module="${esc(section.id)}"></div></fieldset>`).join('') || '<p class="hint">尚未配置首页模块。</p>'}
      <div class="order-row"><select aria-label="选择首页模块" data-module-choice><option value="">选择首页模块</option>
        ${opts(Object.fromEntries(Object.entries(modules).filter(([id]) => !sections.some(section => section.id === id))))}</select>${button('添加模块', 'data-add-module', 'plus')}</div></div>`;
    for (const section of sections) {
      const row = [...moduleNode.querySelectorAll('[data-module]')].find(node => node.dataset.module === section.id);
      get(moduleNode, 'enabled-' + section.id).onchange = event => { section.enabled = event.target.checked; };
      if (section.id === 'featured') {
        row.innerHTML = '<a href="#/organization">在分类与标签页编辑精选内容和顺序</a>';
        continue;
      }
      const picker = orderedPicker(row, section.contentIds || [], entries.filter(item => item.type === moduleTypes[section.id]));
      Object.defineProperty(section, 'selection', { value: picker, configurable: true });
    }
    function remember() {
      sections.forEach(section => { section.contentIds = section.selection?.() || []; });
    }
    wireRowControls(moduleNode, sections, () => { remember(); drawModules(); });
    moduleNode.querySelector('[data-add-module]').onclick = () => {
      const id = moduleNode.querySelector('[data-module-choice]').value;
      if (!id) return;
      remember(); sections.push({ id, enabled: true, contentIds: [] }); drawModules();
    };
  }
  drawModules();
  bindSave(container.querySelector('[data-site-save]'), container.querySelector('[data-error]'), async () => {
    if (iconPicker.pending() || sharePicker.pending()) throw new Error('请等待图片上传完成后再保存。');
    const body = {
      name: get(container, 'name').value, description: get(container, 'description').value,
      iconMediaId: iconPicker.value(), shareImageMediaId: sharePicker.value(),
      showReadCount: get(container, 'showReadCount').checked, navigation: navigation(),
      homeSections: sections.map(section => ({ id: section.id, enabled: section.enabled, contentIds: section.selection?.() || [] }))
    };
    const result = await withPublicConfirmation(api, '/site', { method: 'PATCH', revision: site.revision, body });
    site.revision = result.data.revision;
    toast('网站设置已保存');
  });
}

function rowControls(index, length, editable) {
  return `<div class="row-actions">
    ${editable ? button('编辑', `data-edit-row="${index}"`, null, 'quiet') : ''}
    ${button('', `data-up-row="${index}" aria-label="上移" ${index === 0 ? 'disabled' : ''}`, 'up', 'quiet icon-button')}
    ${button('', `data-down-row="${index}" aria-label="下移" ${index === length - 1 ? 'disabled' : ''}`, 'down', 'quiet icon-button')}
    ${button('', `data-remove-row="${index}" aria-label="移除"`, 'x', 'quiet icon-button')}</div>`;
}

function wireRowControls(node, rows, render) {
  node.querySelectorAll('[data-up-row], [data-down-row], [data-remove-row]').forEach(control => control.onclick = () => {
    const index = Number(control.dataset.upRow ?? control.dataset.downRow ?? control.dataset.removeRow);
    if (control.dataset.removeRow !== undefined) rows.splice(index, 1);
    else {
      const next = index + (control.dataset.upRow !== undefined ? -1 : 1);
      [rows[index], rows[next]] = [rows[next], rows[index]];
    }
    render();
  });
}

function editRows(node, inputRows, action, renderItem, editor, onRender) {
  const rows = [...(inputRows || [])];
  function render() {
    node.innerHTML = `<div class="stack">
      <ul class="simple-list">${rows.map((item, i) => `<li>${renderItem(item)}${rowControls(i, rows.length, true)}</li>`).join('') ||
        '<li><small>尚未填写</small></li>'}</ul>
      <div>${button(action, 'data-new-row', 'plus')}</div></div>`;
    wireRowControls(node, rows, render);
    node.querySelector('[data-new-row]').onclick = () => open(rows.length);
    node.querySelectorAll('[data-edit-row]').forEach(control => control.onclick = () => open(Number(control.dataset.editRow)));
    onRender?.(node);
  }
  function open(index) {
    const layout = editor(rows[index] || {}, index === rows.length);
    dialog(layout.title, layout.body, {
      onMount: layout.onMount,
      onSubmit: (values, form) => {
        const value = layout.parse(values, form);
        rows.splice(index, index === rows.length ? 0 : 1, ...[value].flat());
        render();
      }
    });
  }
  render();
  return () => structuredClone(rows);
}
