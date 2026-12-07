'use client';
import { useState } from 'react';
export function PublicImage({src, alt, className = ''}: {src: string; alt: string; className?: string}) {
  const [failed, setFailed] = useState(false);
  return <span className={`public-image ${className}`}>{failed ? <span role="img" aria-label={alt || '图片暂不可用'}>图片暂不可用</span> : <img src={src} alt={alt} width={640} height={400} loading="lazy" onError={() => setFailed(true)} />}</span>;
}
