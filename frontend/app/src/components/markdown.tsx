'use client';
import { Children, isValidElement, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { safeUrl } from '@/lib/safe-url';
import { ExternalVideo } from './external-video';
import { headingId, rehypeHeadingIds } from '@/lib/markdown-headings';
export { headingId } from '@/lib/markdown-headings';

export function mediaUrl(value: string, contentId?: string) {
  if (value.startsWith('media:')) {
    const id = value.slice(6);
    if (!/^[\w-]+$/.test(id)) return '';
    return `/api/v1/media/${encodeURIComponent(id)}/file${contentId ? `?contentId=${encodeURIComponent(contentId)}` : ''}`;
  }
  return safeUrl(value, true) ?? '';
}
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
export function Markdown({text, contentId, idPrefix}: {text: string; contentId?: string; idPrefix?: string}) {
  const instanceId = useId();
  const prefix = headingId(idPrefix ?? `markdown-${instanceId}`) || 'markdown';
  return <div className="prose markdown">
    <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHeadingIds, {prefix}], [rehypeHighlight, {detect: false, ignoreMissing: true}]]}
      urlTransform={(url, key) => key === 'src' && url.startsWith('#') ? '' : mediaUrl(url, contentId)} components={{
        a: ({href, children}) => href ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
        img: MarkdownImage,
        pre: ({children}) => {
          const child = Children.toArray(children)[0];
          return isValidElement<{className?: string; children?: ReactNode}>(child) && child.props.className?.split(' ').includes('language-video')
            ? <ExternalVideo source={headingText(child.props.children).trim()} /> : <pre>{children}</pre>;
        },
        h1: ({children, node}) => <h2 id={typeof node?.properties?.id === 'string' ? node.properties.id : undefined}>{children}</h2>,
        h2: ({children, node}) => <h2 id={typeof node?.properties?.id === 'string' ? node.properties.id : undefined}>{children}</h2>,
        h3: ({children, node}) => <h3 id={typeof node?.properties?.id === 'string' ? node.properties.id : undefined}>{children}</h3>,
      }}>{text}</ReactMarkdown>
  </div>;
}
