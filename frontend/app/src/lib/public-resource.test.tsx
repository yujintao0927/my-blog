import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { usePublicResource } from './public-resource';
afterEach(() => {cleanup(); vi.unstubAllGlobals();});
function json(title: string) {return new Response(JSON.stringify({data: {items: [{id: 'c1', type: 'note', slug: 'one', title, tags: [], publishedAt: '2026-12-07', accessMode: 'public', locked: false}]}}), {headers: {'Content-Type': 'application/json'}});}
it('uses server seed without loading flicker or duplicate hydration request', () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  const {result} = renderHook(() => usePublicResource('/site', {data: {name: 'Saved name'}}));
  expect(result.current.data).toEqual({name: 'Saved name'}); expect(result.current.loading).toBe(false); expect(fetcher).not.toHaveBeenCalled();
});
it('aborts old filter request and ignores a delayed stale response', async () => {
  const pending: {signal?: AbortSignal; resolve: (value: Response) => void}[] = [];
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>(resolve => pending.push({signal: init.signal as AbortSignal, resolve}))));
  const {result, rerender} = renderHook(({path}) => usePublicResource<{items: {title: string}[]}>(path), {initialProps: {path: '/contents?q=old'}});
  rerender({path: '/contents?q=new'}); expect(pending[0].signal?.aborted).toBe(true);
  await act(async () => pending[1].resolve(json('new'))); await waitFor(() => expect(result.current.data?.items[0].title).toBe('new'));
  await act(async () => pending[0].resolve(json('old'))); expect(result.current.data?.items[0].title).toBe('new');
});
it('retries a failed SSR seed and binds errors to their request path', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json('recovered')));
  const {result} = renderHook(() => usePublicResource<{items: {title: string}[]}>('/contents', {error: 'unavailable'}));
  expect(result.current.error?.message).toBe('unavailable');
  act(() => result.current.reload()); await waitFor(() => expect(result.current.data?.items[0].title).toBe('recovered'));
});
