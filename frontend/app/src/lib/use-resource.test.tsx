import React from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useResource } from './use-resource';

afterEach(() => {cleanup(); vi.unstubAllGlobals();});
it('does not expose previous path data on the render that changes the path', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({data: {title: 'old'}}))
    .mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetcher);
  const observed: (string | undefined)[] = [];
  const hook = renderHook(({path}) => {
    const resource = useResource<{title: string}>(path); observed.push(resource.data?.title); return resource;
  }, {initialProps: {path: '/contents/old'}});
  await waitFor(() => expect(hook.result.current.data?.title).toBe('old'));
  observed.length = 0;
  act(() => hook.rerender({path: '/contents/new'}));
  expect(observed.every(value => value === undefined)).toBe(true);
});
it('does not flash previous errors or idle status when switching to a new resource', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({error: {message: '旧页面失败'}}, {status: 503}))
    .mockImplementationOnce(() => new Promise(() => {})));
  const observed: {error: unknown; loading: boolean}[] = [];
  const hook = renderHook(({path}) => {
    const result = useResource<{title: string}>(path); observed.push({error: result.error, loading: result.loading}); return result;
  }, {initialProps: {path: '/contents/old'}});
  await waitFor(() => expect(hook.result.current.error).toBeDefined());
  observed.length = 0;
  act(() => hook.rerender({path: '/contents/new'}));
  expect(observed.every(value => value.error === undefined && value.loading)).toBe(true);
});
