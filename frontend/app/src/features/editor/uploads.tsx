'use client';
import {useEffect, useRef, useState} from 'react';
import {api, errorMessage} from '@/lib/api';

export type UploadItem = {key: string; file: File; status: 'uploading' | 'processing' | 'ready' | 'failed'; mediaId?: string; error?: string};
type MediaResult = {id: string; status: 'processing' | 'ready' | 'failed'; lastError?: string};
export const uploadsReady = (items: Pick<UploadItem, 'status'>[]) => items.every(item => item.status === 'ready');

export function useUploads(insert: (text: string) => void) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const mounted = useRef(true);
  const controllers = useRef(new Map<string, AbortController>());
  const inserter = useRef(insert); inserter.current = insert;
  useEffect(() => {mounted.current = true; return () => {mounted.current = false; controllers.current.forEach(controller => controller.abort());};}, []);
  function update(key: string, patch: Partial<UploadItem>) {if (mounted.current) setItems(current => current.map(item => item.key === key ? {...item, ...patch} : item));}
  async function run(item: UploadItem) {
    const controller = new AbortController(); controllers.current.set(item.key, controller);
    let timedOut = false;
    const deadline = setTimeout(() => {timedOut = true; controller.abort();}, 180000);
    update(item.key, {status: item.mediaId ? 'processing' : 'uploading', error: undefined});
    try {
      let media: MediaResult;
      if (item.mediaId) media = (await api<MediaResult>(`/admin/media/${encodeURIComponent(item.mediaId)}`, {signal: controller.signal})).data;
      else {
        const body = new FormData(); body.append('file', item.file);
        media = (await api<MediaResult>('/admin/media', {method: 'POST', body, signal: controller.signal, idempotencyKey: item.key})).data;
        update(item.key, {mediaId: media.id});
      }
      while (media.status === 'processing') {
        update(item.key, {status: 'processing'});
        await new Promise<void>((resolve, reject) => {
          const abort = () => {clearTimeout(timer); reject(new DOMException('已取消', 'AbortError'));};
          const timer = setTimeout(() => {controller.signal.removeEventListener('abort', abort); resolve();}, 1500);
          controller.signal.addEventListener('abort', abort, {once: true});
        });
        media = (await api<MediaResult>(`/admin/media/${encodeURIComponent(media.id)}`, {signal: controller.signal})).data;
      }
      if (media.status !== 'ready') throw new Error(media.lastError || '媒体处理失败，请在媒体库检查后重新选择文件。');
      if (controller.signal.aborted || !mounted.current) return;
      update(item.key, {status: 'ready', mediaId: media.id});
      const label = item.file.name.replace(/[\[\]\\\r\n]/g, '');
      inserter.current(`${item.file.type.startsWith('image/') ? '!' : ''}[${label}](media:${media.id})`);
    } catch (error) {
      if (timedOut) update(item.key, {status: 'failed', error: '上传或处理超过 3 分钟，请检查网络或媒体库，再重试或取消。'});
      else if (!controller.signal.aborted) update(item.key, {status: 'failed', error: errorMessage(error)});
    }
    finally {clearTimeout(deadline); controllers.current.delete(item.key);}
  }
  function add(files: FileList | File[]) {
    for (const file of Array.from(files)) {
      const item: UploadItem = {key: crypto.randomUUID(), file, status: 'uploading'};
      if (file.type.startsWith('video/') || /\.(mp4|mov|avi|webm|mkv|m4v|mpeg|mpg|wmv|flv|3gp)$/i.test(file.name)) {
        setItems(current => [...current, {...item, status: 'failed', error: '不支持视频上传，请在正文使用安全的外部视频链接。'}]);
      } else {setItems(current => [...current, item]); void run(item);}
    }
  }
  function remove(item: UploadItem) {controllers.current.get(item.key)?.abort(); setItems(current => current.filter(candidate => candidate.key !== item.key));}
  return {items, add, retry: run, remove};
}
export function UploadQueue({queue, disabled}: {queue: ReturnType<typeof useUploads>; disabled: boolean}) {
  return <section className="editor-uploads" aria-label="媒体上传">
    <label className="editor-file">选择图片或附件<input type="file" multiple disabled={disabled} onChange={event => {if (event.target.files) queue.add(event.target.files); event.target.value = '';}} /></label>
    <p className="muted">可粘贴、拖入或选择图片。文件格式和大小由服务器校验；不支持视频上传。外部视频可使用 video 语言的代码围栏，内填 https 链接，由共享阅读器安全加载；本站密码不能保护外部视频直链。</p>
    {queue.items.length > 0 && <ul className="item-list">{queue.items.map(item => <li key={item.key}>
      <strong>{item.file.name}</strong> <span role="status">{({uploading: '正在上传', processing: '服务器处理中', ready: '已就绪并插入', failed: '上传未完成'})[item.status]}</span>
      {['uploading', 'processing'].includes(item.status) && <progress aria-label={`${item.file.name} ${item.status === 'uploading' ? '上传进度' : '处理进度'}`} />}
      {item.error && <p role="alert">{item.error}</p>}
      <div className="actions">{item.status === 'failed' && <button type="button" disabled={disabled || item.error?.startsWith('不支持视频')} onClick={() => void queue.retry(item)}>重试</button>}
      {item.status !== 'ready' && <button type="button" disabled={disabled} onClick={() => queue.remove(item)}>取消此上传</button>}</div>
    </li>)}</ul>}
  </section>;
}
