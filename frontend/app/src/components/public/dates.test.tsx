import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { Card } from './cards';
import { Home } from './home';
import { Reader } from './reader';
import type { PublicMetadata } from '@/lib/public';

const content: PublicMetadata = {
  id: 'utc-note', type: 'note', slug: 'utc-note', url: '/c/utc-note', title: '跨时区记录', tags: [],
  publishedAt: '2026-12-07T20:00:00Z', updatedAt: '2026-12-08T20:00:00Z', accessMode: 'password', locked: true,
};
const project: PublicMetadata = {...content, id: 'utc-project', slug: 'utc-project', type: 'project', title: '跨时区项目'};
function initialHome() {
  return {
    site: {data: {homeSections: [
      {id: 'featured', enabled: true, items: [content]},
      {id: 'projects', enabled: true, items: [project]},
    ]}},
    profile: {data: {}}, featured: {data: {items: [content]}},
    selection: {ids: [content.id, project.id], data: {items: [content, project]}},
  };
}
function markup(node: React.ReactNode) {
  const container = document.createElement('div');
  container.innerHTML = renderToString(node);
  return container;
}
beforeEach(() => {vi.stubGlobal('fetch', vi.fn(() => {throw new Error('Seeded date rendering must not request an API');}));});
afterEach(() => {cleanup(); vi.unstubAllGlobals();});

describe('Shanghai dates across public components', () => {
  it('Card shows the Shanghai publication day while retaining the original machine-readable timestamp', () => {
    const time = markup(<Card card={content} />).querySelector('time');
    expect(time?.textContent).toBe('2026-12-08');
    expect(time?.getAttribute('datetime')).toBe(content.publishedAt);
  });
  it('Reader SSR uses Shanghai dates for publication and update', () => {
    const output = markup(<Reader metadata={content} />);
    expect(output.querySelector('time')?.textContent).toBe('2026-12-08');
    expect(output.textContent).toContain('更新 2026-12-09');
  });
  it('Home SSR uses Shanghai dates in both the notebook and the recent month/day index', () => {
    const output = markup(<Home initial={initialHome()} />);
    expect(output.querySelector('.paper-meta time')?.textContent).toBe('2026-12-08');
    expect(output.querySelector('.recent-index time')?.textContent).toBe('12-08');
  });
  it('Home project progress uses Shanghai publication and update days', () => {
    render(<Home initial={initialHome()} />);
    fireEvent.click(screen.getByRole('button', {name: '进展'}));
    expect(screen.getByText('发布于 2026-12-08 · 更新于 2026-12-09')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
