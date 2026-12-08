import React from 'react';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import ContentsPage from './page';

afterEach(() => {cleanup(); vi.unstubAllGlobals();});

it('renders category and tag collection envelopes and sends the selected filters to the contents endpoint', async () => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/api/v1/admin/categories') return Response.json({data: {items: [{id: 'cat1', name: '分类一'}], revision: 'categories-r1'}});
    if (url.pathname === '/api/v1/admin/tags') return Response.json({data: {items: [{id: 'tag1', name: '标签一'}], revision: 'tags-r1'}});
    if (url.pathname === '/api/v1/admin/contents') return Response.json({data: {items: []}, page: {number: 1, size: 20, total: 0}});
    throw new Error(`Unexpected test request: ${url.pathname}`);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ContentsPage />);
  const category = await screen.findByRole('option', {name: '分类一'}) as HTMLOptionElement;
  expect(category.value).toBe('cat1');
  const tag = await screen.findByRole('checkbox', {name: '标签一'});
  fireEvent.change(screen.getByRole('combobox', {name: '分类'}), {target: {value: 'cat1'}});
  fireEvent.click(tag);
  await waitFor(() => expect(fetcher.mock.calls.some(([input]) => {
    const url = new URL(String(input), 'http://localhost');
    return url.pathname === '/api/v1/admin/contents' && url.searchParams.get('categoryId') === 'cat1' && url.searchParams.getAll('tagIds').includes('tag1');
  })).toBe(true));
  expect(await screen.findByText('暂无匹配内容，可清空筛选或新建内容。')).toBeTruthy();
});
