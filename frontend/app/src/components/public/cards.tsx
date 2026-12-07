import Link from 'next/link';
import type { PublicCard } from '@/lib/types';
import { typeLabels } from '@/lib/types';
import { cardTitle, contentUrl, publicImage, publicDate } from '@/lib/public';
import { PublicImage } from './image';
export function Card({card, context}: {card: PublicCard; context?: string}) {
  const image = publicImage(card.cover);
  return <article className="public-card">
    {image && <PublicImage src={image} alt={`${cardTitle(card)}的封面`} />}
    <div><p className="muted">{typeLabels[card.type]} · <time dateTime={card.publishedAt}>{publicDate(card.publishedAt)}</time>{card.locked && ' · 需密码'}</p>
      <h2><Link prefetch={false} href={`${contentUrl(card)}${context ? `?seriesId=${encodeURIComponent(context)}` : ''}`}>{cardTitle(card)}</Link></h2>
      {card.summary && <p>{card.summary}</p>}
      <p className="muted">{[card.category?.name, ...(Array.isArray(card.tags) ? card.tags : []).map(tag => tag.name)].filter(Boolean).join(' / ')}</p>
    </div>
  </article>;
}
