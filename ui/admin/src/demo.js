import { zipSync, strToU8 } from 'fflate';
import { ApiError, types } from './api.js';
import { seed } from './fixtures.js';

const policy = { allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'], maxBytes: 1024 * 1024 };
const storageKey = 'my-blog-admin:demo:v1';
const now = () => new Date().toISOString();
const fail = (message, status = 422, code) => { throw new ApiError(message, status, code); };
const paginate = (items, query) => {
  const number = Math.max(1, Number(query.get('page')) || 1);
  const size = Number(query.get('pageSize')) || 20;
  return { data: { items: items.slice((number - 1) * size, number * size) }, page: { number, size, total: items.length } };
};
const check = (item, revision) => {
  if (!item) fail('这条记录已不存在。', 404);
  if (item.revision !== revision) fail('已有更新，请重新加载最新版本。', 409, 'VERSION_CONFLICT');
};
const bump = item => { item.revision = String(Number(item.revision) + 1); };
const titleOf = item => item.workingCopy.project?.name || item.workingCopy.title || '';
const legacyAuditCodes = { publish: 'content.publish', withdraw: 'content.withdraw', trash: 'content.trash',
  access: 'content.access', versions: 'content.version.restore' };

export function createDemoApi(storage) {
  let data = seed();
  const tokens = new Map();
  let signedIn = true;
  return async (path, options = {}) => {
    try { data = JSON.parse(storage?.getItem(storageKey) || 'null') ?? data; } catch { /* Keep the in-memory state. */ }
    const { method = 'GET', body = {}, revision } = options;
    const url = new URL(path, 'http://demo.local');
    const query = url.searchParams;
    const [resource, id, action, target, operation] = url.pathname.slice(1).split('/').map(decodeURIComponent);
    const respond = value => ({ data: value });
    const read = () => {
      if (resource === 'session') {
        if (!signedIn) fail('请登录。', 401);
        return respond({ administrator: { username: '站主' } });
      }
      if (resource === 'contents' || resource === 'trash') {
        const item = data.contents.find(entry => entry.id === id && entry.status !== 'trashed');
        if (id && !item) fail('内容已不存在。', 404);
        if (action === 'links') return respond({ ...item.links, revision: item.revision });
        if (action === 'versions') {
          if (!target) return paginate(item.versions, query);
          return respond(item.versions.find(version => version.id === target) ?? fail('版本已不存在。', 404));
        }
        if (item) return respond(item);
        const q = query.get('q')?.trim().toLowerCase();
        const tags = query.getAll('tagIds');
        const items = data.contents
          .filter(entry => (entry.status === 'trashed') === (resource === 'trash'))
          .filter(entry => !query.get('type') || entry.type === query.get('type'))
          .filter(entry => !query.get('status') || entry.status === query.get('status'))
          .filter(entry => !query.get('scheduleStatus') || entry.schedule?.status === query.get('scheduleStatus'))
          .filter(entry => !query.get('categoryId') || entry.workingCopy.categoryId === query.get('categoryId'))
          .filter(entry => !query.get('year') || (entry.publishedAt || entry.createdAt)?.slice(0, 4) === query.get('year'))
          .filter(entry => tags.every(tagId => entry.workingCopy.tagIds?.includes(tagId)))
          .filter(entry => !q || [titleOf(entry), types[entry.type], ...data.tags.filter(tag => entry.workingCopy.tagIds?.includes(tag.id)).map(tag => tag.name)]
            .some(text => text.toLowerCase().includes(q)))
          .map(entry => ({ ...entry, title: titleOf(entry), categoryId: entry.workingCopy.categoryId, tagIds: entry.workingCopy.tagIds }));
        return paginate(items, query);
      }
      if (resource === 'schedules') {
        return paginate(data.contents.filter(item => item.schedule && (!query.get('status') || item.schedule.status === query.get('status')))
          .map(item => ({ ...item.schedule, title: titleOf(item) })), query);
      }
      if (['profile', 'site', 'curation'].includes(resource)) return respond(data[resource]);
      if (resource === 'categories' || resource === 'tags') {
        return respond({ items: data[resource].map(item => ({ ...item, referenceCount: data.contents.filter(entry =>
          resource === 'categories' ? entry.workingCopy.categoryId === item.id : entry.workingCopy.tagIds?.includes(item.id)).length })) });
      }
      if (resource === 'series') {
        if (!id) return paginate(data.series, query);
        const item = data.series.find(entry => entry.id === id);
        if (!item) fail('专题已不存在。', 404);
        return respond(item);
      }
      if (resource === 'media') {
        if (id) return respond(data.media.find(item => item.id === id) ?? fail('文件已不存在。', 404));
        const q = query.get('q')?.toLowerCase();
        const kind = query.get('kind');
        const list = paginate(data.media
          .filter(item => !kind || (kind === 'image') === item.mime.startsWith('image/'))
          .filter(item => !q || [item.name, item.description].some(value => value?.toLowerCase().includes(q))), query);
        list.data.uploadPolicy = policy;
        return list;
      }
      if (resource === 'audit-logs') return paginate(data.audit.map(item => ({ ...item, action: legacyAuditCodes[item.action] || item.action })).filter(item =>
        (!query.get('action') || item.action === query.get('action')) &&
        (!query.get('contentId') || item.targetId === query.get('contentId')) &&
        (!query.get('from') || item.occurredAt >= query.get('from')) &&
        (!query.get('to') || item.occurredAt <= query.get('to'))), query);
      if (resource === 'backups') {
        const result = paginate(data.backups, query);
        result.data.lastSuccessAt = data.backups.find(item => item.status === 'succeeded')?.createdAt ?? null;
        return result;
      }
      if (resource === 'operations') {
        const item = data.operations.find(entry => entry.id === id);
        if (item) return respond(item);
      }
      if (resource === 'exports' && action === 'download') {
        const item = data.operations.find(entry => entry.id === id && entry.kind === 'export');
        if (!item) fail('导出包已不存在。', 404);
        const files = {};
        const chosen = data.contents.filter(entry => item.contentIds?.includes(entry.id) || item.types?.includes(entry.type));
        for (const entry of chosen) {
          files[`${entry.id}.md`] = strToU8(entry.workingCopy.bodyMarkdown || '');
          files[`${entry.id}.json`] = strToU8(JSON.stringify({ id: entry.id, status: entry.status, type: entry.type, ...entry.workingCopy }, null, 2));
        }
        const serialized = JSON.stringify(chosen.map(entry => entry.workingCopy));
        for (const media of data.media.filter(entry => serialized.includes(entry.id))) {
          const bytes = atob(media.url.split(',')[1]);
          files[`media/${media.id}-${media.name.replace(/[\\/]/g, '_')}`] = Uint8Array.from(bytes, character => character.charCodeAt(0));
        }
        return respond(new Blob([zipSync(files)], { type: 'application/zip' }));
      }
      fail('未找到此接口。', 404);
    };

    const writeContent = () => {
      if (!id && resource === 'contents' && method === 'POST') {
        if (!types[body.type]) fail('请选择内容类型。');
        const item = { id: crypto.randomUUID(), type: body.type, status: 'draft', revision: '1', createdAt: now(),
          workingCopy: { bodyMarkdown: '', tagIds: [], ...body.workingCopy }, artwork: 'blue',
          accessMode: 'public', readCount: 0, liveVersion: null, versions: [], links: { canonicalSlug: '', aliases: [] } };
        data.contents.unshift(item);
        return respond(item);
      }
      const item = data.contents.find(entry => entry.id === id && (entry.status === 'trashed') === (resource === 'trash'));
      check(item, revision);
      if (action === 'preview') return respond({ ...item.workingCopy, media: data.media });
      if (resource === 'trash') {
        if (action === 'restore') {
          Object.assign(item, { status: 'draft', liveVersion: null, schedule: null, deletedAt: null, purgeAt: null });
        } else {
          if (body.confirmation?.contentId !== id) fail('删除确认与内容不匹配。');
          data.contents = data.contents.filter(entry => entry !== item);
          return respond(null);
        }
      } else if (!action && method === 'PATCH') {
        item.workingCopy = { ...item.workingCopy, ...body.workingCopy };
        item.updatedAt = now();
        item.hasUnpublishedChanges = item.status === 'published';
        if (item.schedule?.status === 'pending') item.schedule.status = 'needs_confirmation';
      } else if (!action && method === 'DELETE') {
        Object.assign(item, { status: 'trashed', schedule: null, deletedAt: now(), purgeAt: new Date(Date.now() + 30 * 86400000).toISOString() });
      } else if (action === 'publish' || (action === 'schedule' && method !== 'DELETE')) {
        if (item.type !== 'note' && !titleOf(item).trim()) fail('请填写标题或项目名称。');
        if (!item.workingCopy.bodyMarkdown?.trim() && !item.workingCopy.project?.oneLineIntro) fail('请先填写内容。');
        if (action === 'publish') {
          if (['pending', 'running', 'needs_confirmation'].includes(item.schedule?.status)) fail('请先取消当前发布计划。', 409);
          item.publishedAt = body.publishedAt || item.publishedAt || now();
          item.liveVersion = { ...structuredClone(item.workingCopy), publishedAt: item.publishedAt };
          item.links.canonicalSlug ||= item.workingCopy.slug || item.id;
          Object.assign(item, { status: 'published', hasUnpublishedChanges: false, schedule: null });
          saveVersion(item, 'publish');
        } else {
          const publishAt = target === 'retry' ? now() : body.publishAt;
          if (target !== 'retry' && !(Date.parse(publishAt) > Date.now())) fail('请选择将来的发布时间。');
          item.schedule = { id: item.schedule?.id || crypto.randomUUID(), contentId: id, status: 'pending', publishAt, timeZone: 'Asia/Shanghai', attempts: item.schedule?.attempts || 0 };
        }
      } else if (action === 'schedule' && method === 'DELETE') {
        item.schedule = null;
      } else if (action === 'withdraw') {
        Object.assign(item, { status: 'withdrawn', schedule: null });
      } else if (action === 'access') {
        if (body.mode === 'password' && !body.password) fail('请输入内容密码。');
        item.accessMode = body.mode;
        item.hasPassword = body.mode === 'password';
        if (item.schedule?.status === 'pending') item.schedule.status = 'needs_confirmation';
      } else if (action === 'versions') {
        if (operation === 'restore') {
          const version = item.versions.find(entry => entry.id === target);
          if (!version) fail('版本已不存在。', 404);
          if (item.schedule) fail('请先取消发布计划。', 409);
          item.workingCopy = structuredClone(version.snapshot);
          item.hasUnpublishedChanges = item.status === 'published';
        } else saveVersion(item, 'manual');
      } else if (action === 'links') {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug)) fail('请输入由小写字母、数字和连字符组成的地址。');
        if (data.contents.some(entry => entry.id !== id && [entry.links.canonicalSlug, ...entry.links.aliases].includes(body.slug))) fail('此地址已被使用。', 409);
        if (item.links.canonicalSlug !== body.slug) {
          if (item.links.canonicalSlug) item.links.aliases.push(item.links.canonicalSlug);
          item.links.canonicalSlug = body.slug;
          item.links.aliases = item.links.aliases.filter(alias => alias !== body.slug);
        }
      } else fail('不支持此操作。', 405);
      if (['publish', 'withdraw', 'access'].includes(action) || method === 'DELETE' || operation === 'restore' || (resource === 'trash' && action === 'restore')) {
        data.audit.unshift({ id: crypto.randomUUID(), action: action || 'trash', targetId: item.id, occurredAt: now(), result: 'success' });
      }
      bump(item);
      return respond(action === 'links' ? { ...item.links, revision: item.revision } : item);
    };

    const write = async () => {
      if (resource === 'session') {
        signedIn = method === 'POST';
        return signedIn ? read() : respond(null);
      }
      if (resource === 'password') {
        if (!body.currentPassword || !body.newPassword) fail('请填写当前密码和新密码。');
        signedIn = false;
        return respond({ sessionsRevoked: true });
      }
      if (resource === 'contents' || resource === 'trash') return writeContent();
      if (['profile', 'site', 'curation'].includes(resource)) {
        check(data[resource], revision);
        Object.assign(data[resource], body);
        bump(data[resource]);
        return respond(data[resource]);
      }
      if (['categories', 'tags', 'series', 'media'].includes(resource)) {
        const collection = data[resource];
        let item = collection.find(entry => entry.id === id);
        if (id) check(item, revision);
        if (method === 'DELETE') {
          if (resource === 'categories' && data.contents.some(entry => entry.workingCopy.categoryId === id)) fail('此分类仍有内容引用。', 409);
          if (resource === 'tags' && data.contents.some(entry => entry.workingCopy.tagIds?.includes(id))) fail('此标签仍有内容引用。', 409);
          if (resource === 'media' && data.contents.some(entry => JSON.stringify(entry.workingCopy).includes(id))) fail('该文件仍被内容引用。', 409);
          data[resource] = collection.filter(entry => entry !== item);
          return respond(null);
        }
        let input = body;
        if (resource === 'media' && method === 'POST') {
          const file = body.get('file');
          if (!policy.allowedMimeTypes.includes(file?.type) || file.size > policy.maxBytes) fail('文件格式或大小超出演示上传限制。');
          const url = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
          input = { name: file.name, description: body.get('description'), url, status: 'ready', visibility: 'private',
            mime: file.type, size: file.size, references: [], publicReasons: [] };
        } else if (action === 'members') {
          input = { members: body.contentIds };
        } else if ('name' in body && !body.name.trim()) fail('请输入名称。');
        if (!item) {
          item = { id: crypto.randomUUID(), revision: '0' };
          collection.unshift(item);
        }
        Object.assign(item, input);
        bump(item);
        return respond(item);
      }
      if (resource === 'backups' && action === 'restore-check') {
        if (!body.currentPassword) fail('请填写当前密码。');
        const backup = data.backups.find(entry => entry.id === id);
        if (!backup) fail('备份已不存在。', 404);
        const confirmationToken = crypto.randomUUID();
        tokens.set(confirmationToken, id);
        return respond({ scope: backup.scope, warnings: ['将恢复初始演示数据。'], confirmationToken, currentDataRevision: 'demo' });
      }
      if (resource === 'backups' && action === 'restore') {
        if (!body.confirmOverwrite || revision !== 'demo' || tokens.get(body.confirmationToken) !== id) fail('恢复确认已失效。');
        tokens.delete(body.confirmationToken);
        data = seed();
        const item = { id: crypto.randomUUID(), kind: 'restore', status: 'succeeded' };
        data.operations = [item];
        return respond({ operationId: item.id, status: 'pending' });
      }
      if (resource === 'exports') {
        if (!body.types?.length && !body.contentIds?.length) fail('请选择导出范围。');
        const item = { id: crypto.randomUUID(), kind: 'export', status: 'succeeded', downloadAvailable: true, types: body.types, contentIds: body.contentIds };
        data.operations.unshift(item);
        return respond({ operationId: item.id, status: 'pending' });
      }
      fail('未找到此接口。', 404);
    };
    if (resource !== 'session' && !signedIn) fail('请登录。', 401);
    const previous = storage && method !== 'GET' ? structuredClone(data) : null;
    const result = method === 'GET' ? read() : await write();
    if (previous) {
      try { storage.setItem(storageKey, JSON.stringify(data)); }
      catch { data = previous; fail('浏览器存储空间不足，请释放空间后重试。'); }
    }
    return structuredClone(result);
  };
}

function saveVersion(item, reason) {
  item.versions.unshift({ id: crypto.randomUUID(), createdAt: now(), reason, title: titleOf(item), snapshot: structuredClone(item.workingCopy) });
  item.versions.length = Math.min(item.versions.length, 30);
}
