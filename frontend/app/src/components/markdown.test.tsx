import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { Markdown, mediaUrl } from './markdown';
afterEach(cleanup);
it('isolates duplicate headings and local anchor links across two Markdown blocks', () => {
  const text = '## 同名 **标题**\n\n[本块标题](#同名-标题)\n\n## 同名 **标题**';
  const {container} = render(<><Markdown text={text} /><Markdown text={text} /></>);
  const blocks = [...container.querySelectorAll('.markdown')];
  const ids = [...container.querySelectorAll('h2')].map(node => node.id);
  expect(new Set(ids).size).toBe(4);
  for (const block of blocks) expect(decodeURI(block.querySelector('a')!.getAttribute('href')!)).toBe(`#${block.querySelector('h2')!.id}`);
});
it('also avoids collisions with headings that already contain a numeric suffix', () => {
  const {container} = render(<Markdown text={'## 标题\n\n## 标题\n\n## 标题-1\n\n## 标题'} />);
  const ids = [...container.querySelectorAll('h2')].map(node => node.id);
  expect(new Set(ids).size).toBe(4);
});
it('renders body and anchor links in server HTML and strips unsafe links and raw HTML', () => {
  const html = renderToStaticMarkup(<Markdown idPrefix="body" text={'## 正文标题\n\nSSR 正文\n\n[目录](#正文标题)\n\n[危险](javascript:alert(1))\n\n<script>bad()</script>'} />);
  expect(html).toContain('SSR 正文'); expect(decodeURI(html)).toContain('href="#body-正文标题"');
  expect(html).not.toContain('javascript:'); expect(html).not.toContain('<script>');
});
it('resolves stable media ID with a content authorization context', () => {
  expect(mediaUrl('media:m_1', 'c_2')).toBe('/api/v1/media/m_1/file?contentId=c_2');
  expect(mediaUrl('media:../secret', 'c_2')).toBe('');
});
it('returns focus after image dialog closes', () => {
  HTMLDialogElement.prototype.showModal = vi.fn(function(this: HTMLDialogElement) {this.setAttribute('open', '');});
  render(<Markdown text="![配图](media:m_1)" contentId="c_1" />);
  const trigger = screen.getByRole('button', {name: '放大图片：配图'});
  fireEvent.click(trigger); fireEvent.click(screen.getByRole('button', {name: '关闭图片'}));
  expect(document.activeElement).toBe(trigger);
});
it('shows an accessible reserved placeholder and retry action for failed images', () => {
  render(<Markdown text="![不可用配图](media:missing)" />);
  fireEvent.error(screen.getByRole('img', {name: '不可用配图'}));
  expect(screen.getByText('图片暂不可用')).toBeDefined();
  fireEvent.click(screen.getByRole('button', {name: '重新加载图片：不可用配图'}));
  expect(screen.getByRole('img', {name: '不可用配图'})).toBeDefined();
});
it('extracts formatted heading text and disambiguates repeated headings', () => {
  const html = renderToStaticMarkup(<Markdown idPrefix="body" text={'## 标题 **加粗** 和 `代码`\n\n## 标题 **加粗** 和 `代码`'} />);
  expect(html).toContain('id="body-标题-加粗-和-代码"'); expect(html).toContain('id="body-标题-加粗-和-代码-1"');
  expect(html).not.toContain('[object');
});
it('highlights known code languages and keeps unknown languages readable', () => {
  const view = render(<Markdown text={'```js\nconst greeting = "hello";\n```\n\n```unknown-fixture-language\nplain text\n```'} />);
  expect(view.container.querySelector('.hljs-keyword')?.textContent).toBe('const');
  expect(view.container.querySelector('.hljs-string')?.textContent).toBe('"hello"');
  expect(screen.getByText('plain text')).toBeDefined();
});
it('hydrates image paragraphs without invalid dialog nesting and portals opened dialogs', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const rootElement = document.createElement('div');
  rootElement.innerHTML = renderToStaticMarkup(<Markdown text="![SSR图](media:m_2)" />);
  document.body.appendChild(rootElement);
  let root: ReturnType<typeof hydrateRoot>;
  await act(() => {root = hydrateRoot(rootElement, <Markdown text="![SSR图](media:m_2)" />);});
  fireEvent.click(screen.getByRole('button', {name: '放大图片：SSR图'}));
  expect(screen.getByRole('dialog').parentElement).toBe(document.body);
  expect(screen.getByRole('dialog').closest('p')).toBe(null);
  fireEvent.click(screen.getByRole('button', {name: '关闭图片'}));
  expect(screen.queryByRole('dialog')).toBe(null);
  expect(document.activeElement).toBe(screen.getByRole('button', {name: '放大图片：SSR图'}));
  expect(errors.mock.calls.some(call => /hydration|cannot be a descendant/i.test(call.join(' ')))).toBe(false);
  await act(() => root!.unmount()); rootElement.remove(); errors.mockRestore();
});
