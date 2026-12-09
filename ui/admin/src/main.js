import './style.css';
import { createHttpApi } from './api.js';
import { createDemoApi } from './demo.js';
import { contentsPage } from './contents.js';
import { editorPage } from './editor.js';
import { managementPage } from './management.js';
import { button, confirm, errorBox, esc, icon, input, label, loading } from './ui.js';

const app = document.querySelector('#app');
const mode = new URLSearchParams(location.search).get('mode');
const demo = mode === 'demo' || (mode !== 'live' && import.meta.env.DEV);
const publicSite = import.meta.env.VITE_PUBLIC_SITE_URL || (import.meta.env.PROD ? '../' : '');
const api = demo ? createDemoApi(localStorage) : createHttpApi();
const groups = [
  ['创作', [['contents', '内容管理', 'file'], ['schedules', '发布计划', 'clock'], ['trash', '回收站', 'trash']]],
  ['管理', [['organization', '分类与标签', 'tags'], ['series', '系列专题', 'series'], ['media', '媒体库', 'image']]],
  ['站点', [['profile', '个人资料', 'user'], ['settings', '网站设置', 'settings']]],
  ['维护', [['audit', '操作记录', 'audit'], ['maintenance', '备份与导出', 'backup'], ['account', '账号安全', 'shield']]]
];
const entries = groups.flatMap(group => group[1]);
let session;
let cleanup;
let navigationGuard;
let activeHash;
let renderStamp = 0;

function render() {
  const stamp = ++renderStamp;
  const parts = location.hash.slice(1).split('/').filter(Boolean);
  const view = parts[0] || 'contents';
  activeHash = location.hash;
  cleanup?.();
  cleanup = undefined;
  navigationGuard = undefined;

  if (session === undefined) {
    app.innerHTML = `<div class="login-wrap"><div class="glass login">${loading()}</div></div>`;
    return;
  }
  if (!session) {
    login();
    return;
  }
  const navKey = view === 'edit' ? 'contents' : view;
  const current = entries.find(([key]) => key === navKey) || entries[0];
  const safeName = session.administrator?.username || '管理员';
  const navigation = groups.map(([group, links]) => `<section class="nav-group"><h2>${group}</h2>
     ${links.map(([id, name, glyph]) => `<a href="#/${id}" ${current[0] === id ? 'aria-current="page"' : ''}>${icon(glyph, 17)}<span>${name}</span></a>`).join('')}</section>`).join('');

  app.innerHTML = `<a class="skip-link" href="#workspace">跳到主内容</a>
    <div class="workspace glass">
      <aside class="sidebar" id="sidebar"><a href="#/contents" class="brand"><span class="brand-mark">${icon('layers', 20)}</span><span>博客管理<small>写作工作台</small></span></a>
        <nav aria-label="后台导航">${navigation}</nav>
        <div class="sidebar-footer"><div class="identity"><span class="avatar">${icon('user', 17)}</span><div><strong>${esc(safeName)}</strong><small>管理员</small></div></div>
            ${button('', 'id="logout" aria-label="退出后台" title="退出后台"', 'exit', 'quiet icon-button')}</div>
      </aside>
      <div class="main-shell"><div class="window-bar">
         ${button('', 'id="toggle-nav" aria-label="导航菜单" aria-expanded="false" aria-controls="sidebar"', 'menu', 'quiet icon-button nav-toggle')}
         <div class="breadcrumbs"><span>博客管理</span>${icon('right', 13)}<span>${current[1]}</span>${view === 'edit' ? `${icon('right', 13)}<span>编辑</span>` : ''}</div>
         <div class="window-actions">${demo ? '<span class="demo-label">演示模式</span>' : ''}
           ${demo ? `<a class="visit" href="?mode=live" aria-label="连接真实后台">${icon('lock', 15)}<span>真实登录</span></a>` :
             publicSite ? `<a class="visit" href="${esc(publicSite)}" target="_blank" rel="noopener" aria-label="访问博客">${icon('globe', 15)}<span>访问博客</span></a>` : ''}
         </div>
       </div><main class="main" id="workspace" tabindex="-1">${loading()}</main></div>
    </div>`;
  const container = document.querySelector('.main');
  app.querySelector('.skip-link').onclick = event => { event.preventDefault(); container.focus(); };
  const navToggle = app.querySelector('#toggle-nav');
  navToggle.onclick = () => {
    const open = app.querySelector('.workspace').classList.toggle('nav-open');
    navToggle.setAttribute('aria-expanded', String(open));
  };
  app.querySelector('#logout').onclick = () => confirm('退出后台', '退出会清除当前浏览器里的编辑暂存。', '退出后台', async () => {
    await api('/session', { method: 'DELETE' });
    clearDrafts();
    session = null;
    render();
  });
  app.querySelectorAll('.sidebar a').forEach(link => {
    link.onclick = () => {
      if (link.hash === location.hash) {
        app.querySelector('.workspace').classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    };
  });
  const context = {
    api, demo, container,
    logout: () => { clearDrafts(); session = null; render(); },
    current: () => stamp === renderStamp,
    setCleanup: value => { if (stamp === renderStamp) cleanup = value; else value(); },
    setGuard: value => { if (stamp === renderStamp) navigationGuard = value; }
  };
  const display = view === 'edit' ? () => editorPage(context, decodeURIComponent(parts[1] || ''))
    : current[0] === 'contents' ? () => contentsPage(context)
      : () => managementPage(context, current[0]);
  Promise.resolve().then(display).catch(error => {
    if (context.current()) {
      container.innerHTML = `${errorBox(error)}${button('重新载入', 'data-retry', 'backup')}`;
      container.querySelector('[data-retry]').onclick = render;
    }
  });
}

function clearDrafts() {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(`my-blog-admin:draft:${demo ? 'demo' : 'live'}:`)) localStorage.removeItem(key);
  }
}

function login(issue) {
  app.innerHTML = `<div class="login-wrap"><section class="login glass"><span class="brand-mark">${icon('layers', 24)}</span>
    <h1>登录博客后台</h1>${demo ? '<p>进入本机演示工作台。</p>' : ''}
    <form>${demo ? '' : label('用户名', input('username', '', 'required autocomplete="username"')) +
      label('密码', '<input name="password" type="password" required autocomplete="current-password">')}
      <div data-message>${issue ? errorBox(issue) : ''}</div>
      <button class="button primary" type="submit">${demo ? '进入演示' : '登录'}</button>
    </form>
    <a class="login-switch" href="${demo ? '?mode=live' : '?mode=demo'}">${demo ? '连接真实后台' : '查看演示'}</a></section></div>`;
  const form = app.querySelector('form');
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('button');
    submit.disabled = true;
    try {
      const result = await api('/session', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      session = result.data;
      render();
    } catch (error) {
      form.querySelector('[data-message]').innerHTML = errorBox(error);
    } finally { submit.disabled = false; }
  };
}

function navigate() {
  if (location.hash === activeHash) return;
  if (navigationGuard?.() && !window.confirm('还有未保存的编辑或正在上传的文件。确定离开吗？')) {
    history.replaceState(null, '', activeHash || location.pathname + location.search);
    return;
  }
  closeDialogs();
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', navigate);
window.addEventListener('admin-navigate', navigate);
window.addEventListener('beforeunload', event => {
  if (navigationGuard?.()) {
    event.preventDefault();
    event.returnValue = '';
  }
});
function closeDialogs() {
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
}
window.addEventListener('admin-session-expired', () => { closeDialogs(); session = null; render(); });
render();
api('/session').then(result => { session = result.data; render(); }).catch(error => {
  session = null;
  if (error.status === 401) render();
  else login(error);
});
