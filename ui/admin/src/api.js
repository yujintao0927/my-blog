export class ApiError extends Error {
  constructor(message, status, code, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}

export function createHttpApi() {
  let csrf;
  return async (path, { method = 'GET', body, revision, download = false, idempotencyKey } = {}) => {
    const headers = new Headers();
    if (csrf && method !== 'GET') headers.set('X-CSRF-Token', csrf);
    if (revision != null) headers.set('If-Match', JSON.stringify(revision));
    if (method === 'POST') headers.set('Idempotency-Key', idempotencyKey ?? crypto.randomUUID());
    const multipart = body instanceof FormData;
    if (body !== undefined && !multipart) headers.set('Content-Type', 'application/json');
    const response = await fetch('/api/v1/admin' + path, {
      method, headers, credentials: 'same-origin', cache: 'no-store',
      body: body === undefined || multipart ? body : JSON.stringify(body)
    });
    if (response.status === 204) return { data: null };
    if (response.ok && download) return { data: await response.blob() };
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || !('data' in result)) {
      if (response.status === 401 && path !== '/session') {
        window.dispatchEvent(new Event('admin-session-expired'));
      }
      throw new ApiError(result?.error?.message || '未能连接到后台 API，请检查服务地址。', response.status,
        result?.error?.code, result?.error?.fields);
    }
    if (path === '/session') csrf = result.data?.csrfToken;
    return result;
  };
}

export const types = { article: '长文章', note: '短记录', project: '项目作品' };
export const statusLabels = { draft: '草稿', published: '已发布', withdrawn: '已撤下', trashed: '回收站' };
export const planLabels = { pending: '待发布', needs_confirmation: '待重新确认', running: '执行中', succeeded: '已完成', failed: '失败', cancelled: '已取消' };
