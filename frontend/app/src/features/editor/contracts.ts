import {api, ApiError} from '@/lib/api';
import type {EditableContent, Project, WorkingCopy} from '@/lib/types';

export type Collection<T> = {items: T[]};
export type SaveResult = Partial<EditableContent> & {revision: string; workingCopy: WorkingCopy};
export type Preview = {bodyMarkdown?: string; project?: Project; validation?: {message?: string}[]; missingMediaIds?: string[]};
export const contentPath = (id: string) => `/admin/contents/${encodeURIComponent(id)}`;
export const mutationKey = () => crypto.randomUUID();
export async function saveCopy(id: string, copy: WorkingCopy, revision: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {return (await api<SaveResult>(contentPath(id), {method: 'PATCH', body: {workingCopy: copy}, revision, signal: controller.signal})).data;}
  finally {clearTimeout(timer);}
}
export function publicMedia(error: unknown): {id: string; reasons: string[]}[] {
  if (!(error instanceof ApiError) || error.status !== 409 || error.code !== 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED') return [];
  const media = error.fields.media;
  if (Array.isArray(media)) return media.flatMap(item => {
    if (!item || typeof item.id !== 'string') return [];
    const reasons = Array.isArray(item.publicReasons) ? item.publicReasons.map((reason: {role?: string; contentId?: string}) => [reason.role, reason.contentId].filter(Boolean).join(' / ')).filter(Boolean) : [];
    return reasons.length ? [{id: item.id, reasons}] : [];
  });
  return [];
}
export function beijingInput(value?: string) {
  if (!value) return '';
  const time = Date.parse(value);
  return Number.isNaN(time) ? '' : new Date(time + 8 * 3600000).toISOString().slice(0, 16);
}
export function beijingDate(value: string) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) throw new Error('请填写有效的北京时间。');
  const result = `${value.length === 16 ? value + ':00' : value}+08:00`;
  if (Number.isNaN(Date.parse(result))) throw new Error('请填写有效的北京时间。');
  return result;
}
export function dateLabel(value?: string) {
  if (!value) return '未设置';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('zh-CN', {timeZone: 'Asia/Shanghai', hour12: false}) + '（北京时间）';
}
export const statusLabels: Record<string, string> = {draft: '草稿', published: '已发布', withdrawn: '已撤下', trashed: '回收站', pending: '待执行', needs_confirmation: '修改后待确认', running: '执行中', succeeded: '已成功', failed: '失败', cancelled: '已取消'};
