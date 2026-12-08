import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPublicCopy, damagedCopy } from './public-copy-check';

describe('public Chinese copy integrity', () => {
  it.each([
    "const title = 'DAMAGED';",
    'const title = "DAMAGED";',
    'const view = <nav aria-label="DAMAGED">DAMAGED</nav>;',
    'const alt = `${name || "DAMAGED"}DAMAGED`;',
    'const title = `DAMAGED`;',
  ])('rejects corrupted string, JSX or template copy: %s', source => {
    const corrupted = source.replaceAll('DAMAGED', String.fromCharCode(63).repeat(3));
    expect(damagedCopy(corrupted, 'fixture.tsx').length).toBeGreaterThan(0);
  });
  it('distinguishes nullish and optional operators from damaged copy', () => {
    expect(damagedCopy("const title = profile?.nickname ?? '关于'; const path = '/contents?q=文章';")).toEqual([]);
    expect(damagedCopy('const path = `/articles${next.size ? `?${next}` : ""}`;')).toEqual([]);
  });
  it('scans every public product source as strict UTF-8', () => {
    const result = checkPublicCopy();
    expect(result.files).toBeGreaterThan(20); expect(result.failures).toEqual([]);
  });
  const expected: Record<string, string[]> = {
    'app/(public)/layout.tsx': ['站点导航', '桌面', '文章', '短记录', '项目', '归档', '专题', '关于'],
    'app/(public)/error.tsx': ['内容暂时无法加载', '内容服务暂不可用，请稍后重试。'],
    'app/(public)/page.tsx': ['桌面'],
    'app/(public)/about/page.tsx': ['关于'],
    'app/(public)/articles/page.tsx': ['长文章'],
    'app/(public)/notes/page.tsx': ['短记录'],
    'app/(public)/projects/page.tsx': ['项目作品'],
    'app/(public)/contents/page.tsx': ['搜索与归档'],
    'app/(public)/series/page.tsx': ['系列专题'],
    'app/(public)/series/[id]/page.tsx': ['系列专题'],
    'app/(public)/c/[slug]/page.tsx': ['内容'],
    'components/public/about.tsx': ['作者', '的头像'],
    'components/public/series.tsx': ['专题', '的封面'],
  };
  it.each(Object.entries(expected))('retains approved Chinese UI copy in %s', (path, words) => {
    const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', path), 'utf8');
    for (const word of words) expect(source, `${path}: ${word}`).toContain(word);
  });
});
