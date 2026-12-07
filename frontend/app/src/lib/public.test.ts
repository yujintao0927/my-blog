import { describe, expect, it } from 'vitest';
import { canonicalPath, cardTitle, filtersFrom, publicDate, publicImage, publicMetadata } from './public';
import type { PublicMetadata } from './public';
export const lockedCard: PublicMetadata = {id: 'c1', type: 'note', slug: 'one', url: '/c/one', tags: [],
  publishedAt: '2026-12-07T20:00:00Z', accessMode: 'password', locked: true};
describe('public boundaries', () => {
  it('keeps untitled notes neutral and displays dates in Shanghai', () => {
    expect(cardTitle(lockedCard)).toBe('查看短记录'); expect(publicDate(lockedCard.publishedAt)).toBe('2026-12-08');
  });
  it.each(['//evil.test/c/x', 'javascript:alert(1)', '/admin', '/c/x?password=secret', '/c/x#bad', '/c/\\evil'])('rejects malformed canonical %s', value => expect(canonicalPath(value)).toBeUndefined());
  it('accepts stable local canonical only and safe public images', () => {
    expect(canonicalPath('/c/hello')).toBe('/c/hello'); expect(publicImage({id: 'x', url: 'data:image/svg+xml,bad'})).toBeUndefined();
  });
  it('preserves intersection filters and repeated tags without local body search', () => {
    const result = filtersFrom(new URLSearchParams('q= hello &tagIds=a&tagIds=b&tagIds=a&year=2026&page=2'), 'note');
    expect(result.invalid).toBe(false); expect(result.params.getAll('tagIds')).toEqual(['a', 'b']);
    expect(result.params.get('q')).toBe('hello'); expect(result.params.get('type')).toBe('note');
    expect(result.params.get('sort')).toBe('pinnedOrder'); expect(result.page).toBe(2);
  });
  it.each(['page=0', 'page=-1', 'page=NaN', 'year=xx', 'type=draft', `q=${'x'.repeat(101)}`])('rejects invalid filter %s', input => expect(filtersFrom(new URLSearchParams(input)).invalid).toBe(true));
  it('does not project body, draft or credential fields into metadata', () => {
    const value = publicMetadata({...lockedCard, bodyMarkdown: 'SECRET', workingCopy: {title: 'PRIVATE'}, revision: 'r1'} as PublicMetadata);
    expect(JSON.stringify(value)).not.toMatch(/SECRET|PRIVATE|workingCopy|revision/);
  });
});
