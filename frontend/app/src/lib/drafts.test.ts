import { afterEach, expect, it, vi } from 'vitest';
import { clearLocalDrafts, DRAFT_PREFIX } from './drafts';
afterEach(() => {localStorage.clear(); vi.restoreAllMocks();});
it('removes all and only editing recovery keys', () => {
  localStorage.setItem(`${DRAFT_PREFIX}c1`, 'one'); localStorage.setItem('unrelated', 'preserve');
  localStorage.setItem(`${DRAFT_PREFIX}new`, 'two'); clearLocalDrafts();
  expect(localStorage.length).toBe(1); expect(localStorage.getItem('unrelated')).toBe('preserve');
});
it('does not prevent server logout when browser storage is inaccessible', () => {
  vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {throw new DOMException('Unavailable', 'SecurityError');});
  localStorage.setItem(`${DRAFT_PREFIX}c1`, 'one');
  expect(() => clearLocalDrafts()).not.toThrow();
});
