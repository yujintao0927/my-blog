import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown, mediaUrl } from './markdown';
afterEach(cleanup);
it('renders body and anchor links in server HTML and strips unsafe links and raw HTML', () => {
  const html = renderToStaticMarkup(<Markdown text={'## 正文标题\n\nSSR 正文\n\n[目录](#正文标题)\n\n[危险](javascript:alert(1))\n\n<script>bad()</script>'} />);
  expect(html).toContain('SSR 正文'); expect(decodeURI(html)).toContain('href="#正文标题"');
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
