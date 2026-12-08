import { expect, it } from 'vitest';
import { safeUrl } from './safe-url';
it('accepts safe internal, external and fragment links, and mail only when allowed', () => {
  for (const url of ['/articles?q=test', 'https://example.test/a', 'http://localhost:3000', '#章节-1']) expect(safeUrl(url)).toBe(url);
  expect(safeUrl('mailto:fixture@example.test')).toBeUndefined();
  expect(safeUrl('mailto:fixture@example.test', true)).toBe('mailto:fixture@example.test');
});
it('rejects dangerous schemes, ambiguous hosts, embedded credentials and control characters', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,bad', '//other.test', '/\\other.test',
    'https://name:password@example.test', 'https://example.test\n/path', undefined, {}]) expect(safeUrl(url)).toBeUndefined();
});
