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
