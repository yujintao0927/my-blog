import DOMPurify from 'dompurify';
import { marked } from 'marked';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/github.css';

export function renderMarkdown(target, markdown, media = [], contentId) {
  const withMedia = (markdown || '').replace(/\]\(media:([a-zA-Z0-9_-]+)\)/g, (reference, id) => {
    const file = media.find(item => item.id === id);
    const url = file?.url || `/api/v1/media/${encodeURIComponent(id)}/file?contentId=${encodeURIComponent(contentId || '')}`;
    return /^\S+$/.test(url) && !/[()<>]/.test(url) ? `](${url})` : reference;
  });
  target.replaceChildren(DOMPurify.sanitize(marked.parse(withMedia), {
    RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ['style', 'iframe', 'form', 'input', 'video', 'audio'], FORBID_ATTR: ['style', 'srcset']
  }));
  target.querySelectorAll('pre code').forEach(block => {
    if (block.classList.contains('language-video') && insertVideo(block)) return;
    const language = [...block.classList].find(name => name.startsWith('language-'))?.slice(9);
    if (language && hljs.getLanguage(language)) hljs.highlightElement(block);
  });
  target.querySelectorAll('a[href]').forEach(link => {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  });
}

function insertVideo(block) {
  let url;
  try { url = new URL(block.textContent.trim()); } catch { return false; }
  const valid = url.protocol === 'https:' && (
    (['www.youtube-nocookie.com', 'www.youtube.com'].includes(url.hostname) && /^\/embed\/[\w-]+$/.test(url.pathname)) ||
    (url.hostname === 'player.bilibili.com' && url.pathname === '/player.html') ||
    (url.hostname === 'player.vimeo.com' && /^\/video\/\d+$/.test(url.pathname))
  );
  if (!valid) return false;
  const load = document.createElement('button');
  load.type = 'button';
  load.className = 'button';
  load.textContent = '加载外部视频';
  load.onclick = () => {
    const frame = document.createElement('iframe');
    frame.title = '外部视频';
    frame.src = url.href;
    frame.referrerPolicy = 'no-referrer';
    frame.allowFullscreen = true;
    frame.sandbox = 'allow-scripts allow-same-origin allow-presentation';
    load.replaceWith(frame);
  };
  block.parentElement.replaceWith(load);
  return true;
}
