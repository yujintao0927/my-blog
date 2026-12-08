export const DRAFT_PREFIX = 'my-blog:editing:';
export function clearLocalDrafts() {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(DRAFT_PREFIX)) localStorage.removeItem(key);
    }
  } catch { /* Logout still revokes the server session if browser storage is unavailable. */ }
}
