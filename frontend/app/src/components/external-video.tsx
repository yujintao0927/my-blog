'use client';
import { useState } from 'react';
import { safeUrl } from '@/lib/safe-url';

export function embedUrl(source: string): string | undefined {
  let url: URL;
  try {url = new URL(source);} catch {return;}
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
  if (['www.youtube.com', 'youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(url.hostname)) {
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) : url.pathname.startsWith('/embed/') ? url.pathname.slice(7) : url.searchParams.get('v');
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (url.hostname === 'vimeo.com' && /^\/\d+$/.test(url.pathname)) return `https://player.vimeo.com/video${url.pathname}`;
  if (['www.bilibili.com', 'bilibili.com'].includes(url.hostname)) {
    const id = /^\/video\/(BV[A-Za-z0-9]+)\/?$/.exec(url.pathname)?.[1];
    if (id) return `https://player.bilibili.com/player.html?bvid=${id}&autoplay=0`;
  }
}
export function ExternalVideo({source}: {source: string}) {
  const [loaded, setLoaded] = useState(false);
  const embed = embedUrl(source);
  const external = safeUrl(source);
  if (!embed) return external?.startsWith('https://') || external?.startsWith('http://')
    ? <p><a href={external} target="_blank" rel="noopener noreferrer">在外部平台查看视频</a></p>
    : <p>视频地址不可用。</p>;
  return <figure className="external-video">
    {loaded ? <iframe src={embed} title="外部视频" loading="lazy" allowFullScreen referrerPolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin allow-presentation" />
      : <button type="button" onClick={() => setLoaded(true)}>加载外部视频</button>}
    <figcaption>视频由外部平台提供，其访问权限由该平台控制。</figcaption>
  </figure>;
}
