'use client';
import { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { safeUrl } from '@/lib/safe-url';

export function mediaUrl(value: string, contentId?: string) {
  if (value.startsWith('media:')) {
    const id = value.slice(6);
    if (!/^[\w-]+$/.test(id)) return '';
    return `/api/v1/media/${encodeURIComponent(id)}/file${contentId ? `?contentId=${encodeURIComponent(contentId)}` : ''}`;
  }
  return safeUrl(value, true) ?? '';
}
export function headingId(text: string) {return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');}
export function Markdown({text, contentId}: {text: string; contentId?: string}) {
  const [photo, setPhoto] = useState<{src: string; alt: string}>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  function closePhoto() {setPhoto(undefined); trigger.current?.focus();}
  const anchors = new Map<string, number>();
  function titleId(text: string) {
    const base = headingId(text) || 'section';
    const count = anchors.get(base) ?? 0;
    anchors.set(base, count + 1);
    return count ? `${base}-${count}` : base;
  }
  return <div className="prose markdown">
    <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, {detect: false}]]}
      urlTransform={(url, key) => key === 'src' && url.startsWith('#') ? '' : mediaUrl(url, contentId)} components={{
        a: ({href, children}) => href ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
        img: ({src, alt}) => typeof src === 'string' && src ? <button type="button" className="markdown-image" aria-label={`放大图片：${alt || '正文图片'}`} onClick={event => {trigger.current = event.currentTarget; setPhoto({src, alt: alt ?? ''});}}>
          <img src={src} alt={alt ?? ''} loading="lazy" onError={event => {event.currentTarget.alt = '图片暂不可用';}} /></button> : <span>图片地址不可用</span>,
        h1: ({children}) => <h2 id={titleId(String(children))}>{children}</h2>,
        h2: ({children}) => <h2 id={titleId(String(children))}>{children}</h2>,
        h3: ({children}) => <h3 id={titleId(String(children))}>{children}</h3>,
      }}>{text}</ReactMarkdown>
    {photo && <dialog ref={node => {if (node && !node.open) node.showModal();}} className="dialog" onClose={closePhoto} onCancel={closePhoto}>
      <button type="button" autoFocus onClick={closePhoto}>关闭图片</button><img src={photo.src} alt={photo.alt} />
    </dialog>}
  </div>;
}
