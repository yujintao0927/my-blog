import React, {useState} from 'react';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {api} from '@/lib/api';
import type {WorkingCopy} from '@/lib/types';
import {CopyFields} from './fields';

vi.mock('@/lib/api', async importOriginal => ({...await importOriginal<typeof import('@/lib/api')>(), api: vi.fn()}));
const request = vi.mocked(api);
beforeEach(() => {request.mockReset(); request.mockResolvedValue({data: {items: [], revision: 'r1'}});});
afterEach(cleanup);

it('keeps the last typed technology stack on blur and filters empty entries before saving', () => {
  const change = vi.fn();
  render(<CopyFields type="project" copy={{project: {techStack: ['old']}}} change={change} everPublished={false} />);
  const input = screen.getByLabelText('技术栈（逗号分隔）');
  fireEvent.change(input, {target: {value: 'React, , TypeScript,,'}});
  fireEvent.blur(input);
  expect(change).toHaveBeenLastCalledWith({project: {techStack: ['React', 'TypeScript']}});
});

it('allows typing a separator without removing it from the technology input', () => {
  function Harness() {
    const [copy, setCopy] = useState<WorkingCopy>({project: {techStack: ['React']}});
    return <CopyFields type="project" copy={copy} change={setCopy} everPublished={false} />;
  }
  render(<Harness />);
  const input = screen.getByLabelText('技术栈（逗号分隔）') as HTMLInputElement;
  fireEvent.change(input, {target: {value: 'React,'}});
  expect(input.value).toBe('React,');
  fireEvent.change(input, {target: {value: 'React, TypeScript'}});
  fireEvent.blur(input);
  expect(input.value).toBe('React, TypeScript');
});

it('reports partially entered Beijing dates locally and does not emit an invalid working copy', () => {
  const change = vi.fn();
  render(<CopyFields type="note" copy={{publishedAt: '2026-12-09T10:00:00+08:00'}} change={change} everPublished={false} />);
  const input = screen.getByLabelText(/发布日期（北京时间，可补录）/) as HTMLInputElement;
  Object.defineProperty(input, 'validity', {configurable: true, value: {badInput: true}});
  fireEvent.change(input, {target: {value: '2026-12-09T10:01'}});
  expect(screen.getByRole('alert').textContent).toContain('请填写有效的北京时间');
  expect(change).not.toHaveBeenCalled();
  expect(input.getAttribute('aria-invalid')).toBe('true');
});

it('catches invalid date conversion and allows a corrected value without an unhandled event error', () => {
  const change = vi.fn();
  render(<CopyFields type="note" copy={{}} change={change} everPublished={false} />);
  const input = screen.getByLabelText(/发布日期（北京时间，可补录）/) as HTMLInputElement;
  // Deliver an invalid wall-clock value directly to exercise the validation boundary
  // even where the browser's datetime widget would sanitize it before dispatch.
  input.type = 'text';
  fireEvent.change(input, {target: {value: '2026-02-30T10:15'}});
  expect(screen.getByRole('alert').textContent).toContain('请填写有效的北京时间');
  expect(change).not.toHaveBeenCalled();
  fireEvent.change(input, {target: {value: '2026-02-28T10:15'}});
  expect(change).toHaveBeenLastCalledWith({publishedAt: '2026-02-28T10:15:00+08:00'});
  expect(input.getAttribute('aria-invalid')).toBe('false');
});

it('disables unavailable organization controls and preserves selected IDs when saving other text after request failures', async () => {
  request.mockRejectedValue(new Error('组织列表不可用'));
  const change = vi.fn();
  render(<CopyFields type="note" copy={{title: 'old', categoryId: 'cat-existing', tagIds: ['tag-existing']}} change={change} everPublished={false} />);
  await waitFor(() => expect(screen.getAllByText('组织列表不可用')).toHaveLength(2));
  expect(screen.getByRole('combobox', {name: /分类/}).matches(':disabled')).toBe(true);
  expect((screen.getByRole('group', {name: '标签（可多选）'}) as HTMLFieldSetElement).disabled).toBe(true);
  expect(screen.getByText(/原有关联会保留/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('标题（可不填）'), {target: {value: 'new title'}});
  expect(change).toHaveBeenLastCalledWith({title: 'new title', categoryId: 'cat-existing', tagIds: ['tag-existing']});
});

it('shows loading and empty organization states without treating collection envelopes as arrays', async () => {
  let resolve!: (value: {data: {items: []; revision: string}}) => void;
  const response = new Promise<{data: {items: []; revision: string}}>(done => {resolve = done;});
  request.mockReturnValue(response);
  render(<CopyFields type="note" copy={{}} change={vi.fn()} everPublished={false} />);
  expect(screen.getByText('正在加载分类…')).toBeTruthy();
  expect(screen.getByRole('combobox', {name: /分类/}).matches(':disabled')).toBe(true);
  resolve({data: {items: [], revision: 'r1'}});
  expect(await screen.findByText('暂无可用分类。')).toBeTruthy();
  expect(await screen.findByText('暂无可用标签。')).toBeTruthy();
});
