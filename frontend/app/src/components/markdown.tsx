'use client';
import { Children, isValidElement, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { safeUrl } from '@/lib/safe-url';
import { ExternalVideo } from './external-video';

export function mediaUrl(value: string, contentId?: string) {
  if (value.startsWith('media:')) {
    const id = value.slice(6);
    if (!/^[\w-]+$/.test(id)) return '';
    return `/api/v1/media/${encodeURIComponent(id)}/file${contentId ? `?contentId=${encodeURIComponent(contentId)}` : ''}`;
  }
  return safeUrl(value, true) ?? '';
}
export function headingId(text: string) {return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');}
export function headingText(children: ReactNode): string {
  return Children.toArray(children).map(child => {
    if (typeof child === 'string' || typeof child === 'number') return String(child);
    return isValidElement<{children?: ReactNode}>(child) ? headingText(child.props.children) : '';
  }).join('');
}
function MarkdownImage({src, alt}: {src?: string | Blob; alt?: string}) {
  const [open, setOpen] = useState(false);
  const [failedSource, setFailedSource] = useState<string>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  function closePhoto() {setOpen(false); trigger.current?.focus();}
  if (typeof src !== 'string' || !src) return <span>图片地址不可用</span>;
  const failed = failedSource === src;
  return <span><button type="button" ref={trigger} className="markdown-image" aria-label={`${failed ? '重新加载图片' : '放大图片'}：${alt || '正文图片'}`} onClick={() => failed ? setFailedSource(undefined) : setOpen(true)}>
    {failed ? <span className="media-failure" role="img" aria-label={`${alt || '正文图片'}加载失败`}>图片暂不可用</span>
      : <img src={src} alt={alt ?? ''} loading="lazy" onError={() => setFailedSource(src)} />}</button>
    {open && createPortal(<dialog ref={node => {if (node && !node.open) node.showModal();}} className="dialog" onClose={closePhoto} onCancel={closePhoto} aria-label="查看正文图片">
      <button type="button" autoFocus onClick={closePhoto}>关闭图片</button><img src={src} alt={alt ?? ''} />
    </dialog>, document.body)}
  </span>;
}
export function Markdown({text, contentId}: {text: string; contentId?: string}) {
  const anchors = new Map<string, number>();
  function titleId(text: string) {
    const base = headingId(text) || 'section';
    const count = anchors.get(base) ?? 0;
    anchors.set(base, count + 1);
    return count ? `${base}-${count}` : base;
  }
  return <div className="prose markdown">
    <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, {detect: false, ignoreMissing: true}]]}
      urlTransform={(url, key) => key === 'src' && url.startsWith('#') ? '' : mediaUrl(url, contentId)} components={{
        a: ({href, children}) => href ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
        img: MarkdownImage,
        pre: ({children}) => {
          const child = Children.toArray(children)[0];
          return isValidElement<{className?: string; children?: ReactNode}>(child) && child.props.className?.split(' ').includes('language-video')
            ? <ExternalVideo source={headingText(child.props.children).trim()} /> : <pre>{children}</pre>;
        },
        h1: ({children}) => <h2 id={titleId(headingText(children))}>{children}</h2>,
        h2: ({children}) => <h2 id={titleId(headingText(children))}>{children}</h2>,
        h3: ({children}) => <h3 id={titleId(headingText(children))}>{children}</h3>,
      }}>{text}</ReactMarkdown>
  </div>;
}
