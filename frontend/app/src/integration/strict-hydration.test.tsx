import React, { StrictMode } from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { Markdown } from '@/components/markdown';
import { Reader } from '@/components/public/reader';
import type { ReadableContent } from '@/lib/types';
afterEach(() => {cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks();});

it('preserves distinct automatic block prefixes across SSR and hydration', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const element = <StrictMode><Markdown text={'## 同名标题\n\n[跳转](#同名标题)'} /><Markdown text={'## 同名标题\n\n[跳转](#同名标题)'} /></StrictMode>;
  const container = document.createElement('div'); container.innerHTML = renderToString(element); document.body.append(container);
  const ids = [...container.querySelectorAll('h2')].map(node => node.id);
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(() => {root = hydrateRoot(container, element);});
    expect(new Set(ids).size).toBe(2);
    expect([...container.querySelectorAll('h2')].map(node => node.id)).toEqual(ids);
    expect([...container.querySelectorAll('a')].map(node => decodeURI(node.getAttribute('href')!))).toEqual(ids.map(id => `#${id}`));
    expect(errors.mock.calls).toHaveLength(0);
  } finally {await act(() => root?.unmount()); container.remove();}
});

it('keeps formatted and repeated heading IDs deterministic under StrictMode hydration', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const element = <StrictMode><Markdown idPrefix="strict" text={'## **加粗** 与 `代码`\n\n## **加粗** 与 `代码`'} /></StrictMode>;
  const container = document.createElement('div'); container.innerHTML = renderToString(element); document.body.append(container);
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(() => {root = hydrateRoot(container, element);});
    expect([...container.querySelectorAll('h2')].map(node => node.id)).toEqual(['strict-加粗-与-代码', 'strict-加粗-与-代码-1']);
    expect(errors.mock.calls.some(call => /hydrat/i.test(call.join(' ')))).toBe(false);
  } finally {await act(() => root?.unmount()); container.remove();}
});
it('does not abort the sole opened-body read count during StrictMode effect verification', async () => {
  const counted = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    if (input.endsWith('/reads')) {
      await Promise.resolve();
      if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      counted(); return Response.json({data: {counted: true}});
    }
    return Response.json({data: {related: []}});
  }));
  const body: ReadableContent = {id: 'strict-c1', type: 'article', slug: 'strict-c1', url: '/c/strict-c1', title: '严格模式测试',
    tags: [], publishedAt: '2026-12-08T00:00:00+08:00', accessMode: 'public', locked: false, bodyMarkdown: '已打开正文'};
  render(<StrictMode><Reader metadata={body} body={body} /></StrictMode>);
  await waitFor(() => expect(counted).toHaveBeenCalledOnce());
});
