import { useCascaderAreaData } from '@vant/area-data';
import { siBilibili, siGithub, siInstagram, siSinaweibo, siTiktok, siX, siXiaohongshu, siYoutube, siZhihu } from 'simple-icons';
import { button, check, esc, icon, input, label, opts } from './ui.js';

const provinces = useCascaderAreaData();
const otherLocation = 'other';
const locationText = nodes => [...new Set(nodes.filter(Boolean).map(node => node.text))].join(' / ');
const normalizedLocation = text => text.replace(/[\s/／›>]+/g, '');

function locationPath(value) {
  const normalized = normalizedLocation(value);
  if (!normalized) return [];
  const matches = nodes => normalizedLocation(locationText(nodes)) === normalized;
  for (const province of provinces) {
    if (matches([province])) return [province.value];
    for (const city of province.children || []) {
      if (matches([province, city])) return [province.value, city.value];
      const district = city.children?.find(item => matches([province, city, item]));
      if (district) return [province.value, city.value, district.value];
    }
  }
  return [otherLocation];
}

export function mountLocation(node, value = '') {
  const [initialProvince, initialCity, initialDistrict] = locationPath(value || '');
  const levels = [['province', '省份', '请选择省份'], ['city', '城市', '请选择城市'], ['district', '区县', '请选择区县']];
  node.innerHTML = `<fieldset class="profile-location"><legend>所在地</legend><div class="location-grid">
    ${levels.map(([name, title]) => label(title, `<select name="${name}"></select>`)).join('')}</div>
    <div data-custom-location hidden>${label('地区名称', input('other-location', initialProvince === otherLocation ? value : '', 'maxlength="200"'))}</div>
  </fieldset>`;
  const [province, city, district] = levels.map(([name]) => node.querySelector(`[name="${name}"]`));
  const custom = node.querySelector('[data-custom-location]');
  function options(select, placeholder, items, value, tail = '') {
    select.innerHTML = `<option value="">${placeholder}</option>` +
      opts(Object.fromEntries(items.map(item => [item.value, item.text])), value) + tail;
    select.value = value || '';
  }
  function currentProvince() { return provinces.find(item => item.value === province.value); }
  function currentCity() { return currentProvince()?.children?.find(item => item.value === city.value); }
  function drawCities(value) {
    const items = currentProvince()?.children || [];
    options(city, '请选择城市', items, value);
    city.disabled = !items.length;
    custom.hidden = province.value !== otherLocation;
  }
  function drawDistricts(value) {
    const items = currentCity()?.children || [];
    options(district, '请选择区县', items, value);
    district.disabled = !items.length;
  }
  options(province, '请选择省份', provinces, initialProvince, '<option value="other">其他地区</option>');
  drawCities(initialCity);
  drawDistricts(initialDistrict);
  province.onchange = () => { drawCities(); drawDistricts(); };
  city.onchange = () => drawDistricts();
  return () => {
    if (province.value === otherLocation) return custom.querySelector('input').value.trim();
    const selectedDistrict = currentCity()?.children?.find(item => item.value === district.value);
    return locationText([currentProvince(), currentCity(), selectedDistrict]);
  };
}

const contactTypes = {
  phone: { label: '电话', field: '电话号码', inputType: 'tel', hint: '手机或座机号码', aliases: ['电话', '手机', '手机号', '电话号码', 'phone', 'tel'] },
  email: { label: '邮箱', field: '电子邮箱', inputType: 'email', hint: 'name@example.com', aliases: ['邮箱', '电子邮箱', '电子邮件', 'email', 'e-mail'] },
  wechat: { label: '微信', field: '微信号', inputType: 'text', hint: '微信号', aliases: ['微信', '微信号', 'wechat'] },
  qq: { label: 'QQ', field: 'QQ 号', inputType: 'text', hint: 'QQ 账号', aliases: ['qq', 'qq号', 'qq 号'] },
  other: { label: '其他', field: '联系方式', inputType: 'text', hint: '', aliases: [] }
};

export function contactEditor(item, add) {
  const typeNames = Object.fromEntries(Object.entries(contactTypes).map(([id, type]) => [id, type.label]));
  return {
    title: add ? '添加联系方式' : '编辑联系方式',
    body: `<div class="stack" data-contact-inputs></div>${add ? button('再添加一项', 'data-add-contact-input', 'plus', 'quiet') : ''}`,
    onMount(form) {
      const group = form.querySelector('[data-contact-inputs]');
      function append(contact) {
        const known = Object.entries(contactTypes).find(([, type]) => type.aliases.includes(contact.label?.trim().toLowerCase()));
        const row = document.createElement('fieldset');
        row.className = 'contact-input-row stack';
        row.innerHTML = `<div class="section-actions">
          ${label('联系方式类型', `<select name="kind">${opts(typeNames, known?.[0] || (contact.label ? 'other' : 'phone'))}</select>`)}
          ${add ? button('', 'data-remove-contact-input aria-label="移除此项"', 'x', 'quiet icon-button') : ''}</div>
          <div data-contact-value></div>${check('visible', '公开此项', contact.visible)}`;
        const selector = row.querySelector('[name=kind]');
        const fields = row.querySelector('[data-contact-value]');
        row.dataset.originalKind = known?.[0] || '';
        row.dataset.originalLabel = contact.label || '';
        function draw(value, customName) {
          const type = contactTypes[selector.value];
          fields.innerHTML = (selector.value === 'other' ? label('联系方式名称', input('custom-name', customName, 'required maxlength="120"')) : '') +
            label(type.field, input('value', value, `type="${type.inputType}" required maxlength="2000" placeholder="${esc(type.hint)}"`));
        }
        draw(contact.value, known ? '' : contact.label);
        selector.onchange = () => draw(fields.querySelector('[name=value]').value, '');
        group.append(row);
        const remove = row.querySelector('[data-remove-contact-input]');
        if (remove) remove.onclick = () => { row.remove(); updateRemove(); };
        updateRemove();
        return row;
      }
      function updateRemove() {
        group.querySelectorAll('[data-remove-contact-input]').forEach(control => {
          control.disabled = group.children.length === 1;
        });
      }
      append(item);
      const addInput = form.querySelector('[data-add-contact-input]');
      if (addInput) addInput.onclick = () => append({}).querySelector('select').focus();
    },
    parse(_, form) {
      return [...form.querySelectorAll('.contact-input-row')].map(row => {
        const kind = row.querySelector('[name=kind]').value;
        const label = kind === 'other' ? row.querySelector('[name=custom-name]').value.trim() :
          kind === row.dataset.originalKind ? row.dataset.originalLabel : contactTypes[kind].label;
        const value = row.querySelector('[name=value]').value.trim();
        if (!label || !value) throw new Error('请填写该项联系方式。');
        return { label, value, visible: row.querySelector('[name=visible]').checked };
      });
    }
  };
}

const socialPlatforms = {
  'github.com': ['GitHub', siGithub], 'bilibili.com': ['哔哩哔哩', siBilibili], 'douyin.com': ['抖音', siTiktok],
  'xiaohongshu.com': ['小红书', siXiaohongshu], 'weibo.com': ['微博', siSinaweibo], 'zhihu.com': ['知乎', siZhihu],
  'linkedin.com': ['LinkedIn'], 'instagram.com': ['Instagram', siInstagram], 'youtube.com': ['YouTube', siYoutube],
  'x.com': ['X', siX], 'twitter.com': ['X', siX]
};

function identifySite(value) {
  const raw = (value || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : 'https://' + raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname) return null;
    const host = url.hostname.replace(/^www\./, '');
    const platform = Object.keys(socialPlatforms).find(domain => host === domain || host.endsWith('.' + domain));
    const [label, brand] = socialPlatforms[platform] || [host];
    return { label, brand, url: url.href, icon: new URL('/favicon.ico', url.origin).href };
  } catch { return null; }
}

function siteIcon(site) {
  const fallback = site?.brand ? `<svg data-platform-icon width="16" height="16" viewBox="0 0 24 24"><path fill="#${site.brand.hex}" d="${site.brand.path}"/></svg>` : icon('globe', 16);
  return `<span class="profile-site-icon" aria-hidden="true">${fallback}${site?.icon ?
    `<img data-site-icon src="${esc(site.icon)}" referrerpolicy="no-referrer" alt="">` : ''}</span>`;
}

export function mountSiteIcons(node) {
  node.querySelectorAll('[data-site-icon]').forEach(img => {
    function reveal() { if (img.naturalWidth) img.classList.add('loaded'); }
    img.addEventListener('load', reveal, { once: true });
    if (img.complete) reveal();
  });
}

export function socialRow(item) {
  const site = identifySite(item.value);
  return `<div class="profile-social-row">${siteIcon(site)}<div><strong>${esc(site?.label || item.label)}</strong><small>${esc(item.value)}</small></div></div>`;
}

export function socialEditor(item, add) {
  return {
    title: add ? '添加社交链接' : '编辑社交链接',
    body: `${label('网址', input('url', item.value, 'required maxlength="2000" inputmode="url" placeholder="https://github.com/你的用户名"'))}
      <div data-site-preview aria-live="polite"></div>${check('visible', '公开此项', item.visible)}`,
    onMount(form) {
      const url = form.querySelector('[name=url]');
      const preview = form.querySelector('[data-site-preview]');
      function update() {
        const site = identifySite(url.value);
        preview.innerHTML = site ? `<div class="profile-social-row">${siteIcon(site)}<strong>${esc(site.label)}</strong></div>` : '';
        mountSiteIcons(preview);
      }
      url.addEventListener('change', update);
      update();
    },
    parse(values) {
      const site = identifySite(values.get('url'));
      if (!site || site.label.length > 120 || site.url.length > 2000) throw new Error('请输入有效的 HTTP 或 HTTPS 网址。');
      return { label: site.label, value: site.url, visible: values.has('visible') };
    }
  };
}

export function experienceDate(name, title, value) {
  const isMonth = /^\d{4}-\d{2}$/.test(value || '');
  return label(title, `${input(name, isMonth ? value + '-01' : value, 'type="date"')}
    ${isMonth ? `<small class="hint">原记录：${esc(value)}，可继续保留到月份。</small>` : ''}`);
}

export function parseExperience(values, item) {
  const result = Object.fromEntries([...values].filter(([key, value]) => key !== 'visible' && value));
  for (const key of ['startDate', 'endDate']) {
    if (/^\d{4}-\d{2}$/.test(item[key] || '') && result[key] === item[key] + '-01') result[key] = item[key];
  }
  const start = result.startDate?.padEnd(10, '-01');
  const end = result.endDate?.padEnd(10, '-01');
  if (start && end && end < start) throw new Error('结束时间须晚于或等于开始时间。');
  return { ...result, visible: values.has('visible') };
}
