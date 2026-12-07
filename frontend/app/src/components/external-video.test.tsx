import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Markdown } from './markdown';
afterEach(cleanup);
it('embeds allowlisted external video only after the reader chooses to load it', () => {
  const view = render(<Markdown text={'```video\nhttps://www.youtube.com/watch?v=abcd1234xyz\n```'} />);
  expect(view.container.querySelector('iframe')).toBe(null);
  fireEvent.click(screen.getByRole('button', {name: '加载外部视频'}));
  const frame = screen.getByTitle('外部视频');
  expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/abcd1234xyz');
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-presentation');
});
it('does not embed unknown platforms or script URLs', () => {
  const view = render(<Markdown text={'```video\nhttps://untrusted.example/video/1\n```\n\n```video\njavascript:alert(1)\n```'} />);
  expect(view.container.querySelector('iframe')).toBe(null);
  expect(screen.queryByRole('button', {name: '加载外部视频'})).toBe(null);
  expect(view.container.querySelector('a')?.getAttribute('href')).toBe('https://untrusted.example/video/1');
  expect(view.container.innerHTML).not.toContain('href="javascript:');
});
