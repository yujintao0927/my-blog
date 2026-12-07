'use client';
import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/api';
export function Notice({error, children, retry}: {error?: unknown; children?: ReactNode; retry?: () => void}) {
  return <div className={error ? 'notice error' : 'notice'} role={error ? 'alert' : 'status'}>
    {error ? errorMessage(error) : children}{retry && <button type="button" onClick={retry}>重试</button>}
  </div>;
}
export function Loading() { return <Notice>正在加载…</Notice>; }
export function Empty({children = '暂时没有内容。'}: {children?: ReactNode}) { return <Notice>{children}</Notice>; }
export function PageHeading({title, children}: {title: string; children?: ReactNode}) {
  return <header className="page-heading"><h1>{title}</h1>{children}</header>;
}
export function Pagination({page, size, total, onChange}: {page: number; size: number; total: number; onChange: (page: number) => void}) {
  return <nav className="pagination" aria-label="分页"><button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>上一页</button>
    <span>{page} / {Math.max(1, Math.ceil(total / size))}</span><button type="button" disabled={page * size >= total} onClick={() => onChange(page + 1)}>下一页</button></nav>;
}
