'use client';
import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {api} from '@/lib/api';
import type {EditableContent} from '@/lib/types';
import {contentPath, saveCopy} from './contracts';
import {SaveController} from './save-controller';

export function useEditor(initial: EditableContent) {
  const initialRef = useRef(initial); initialRef.current = initial;
  const [controller, setController] = useState<SaveController>();
  useEffect(() => {
    let storage: Storage;
    try {storage = window.localStorage;} catch {
      const unavailable = () => {throw new Error('浏览器存储不可用');};
      storage = {length: 0, key: () => null, clear: unavailable, getItem: unavailable, setItem: unavailable, removeItem: unavailable};
    }
    const current = new SaveController(initialRef.current, {
      load: async () => (await api<EditableContent>(contentPath(initial.id))).data,
      save: (copy, revision) => saveCopy(initial.id, copy, revision),
    }, storage);
    setController(current);
    return () => current.dispose();
  }, [initial.id]);
  const view = useSyncExternalStore(controller?.subscribe ?? (() => () => {}), controller?.getSnapshot ?? (() => undefined), () => undefined);
  useEffect(() => {
    const online = () => {void controller?.reconnect();};
    window.addEventListener('online', online);
    return () => {window.removeEventListener('online', online);};
  }, [controller]);
  return {controller, view};
}

export function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = '';};
    const click = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor || anchor.getAttribute('target') === '_blank' || anchor.hasAttribute('download')) return;
      const destination = new URL(anchor.getAttribute('href')!, location.href);
      if (destination.href === location.href || (destination.pathname === location.pathname && destination.search === location.search && destination.hash)) return;
      if (!window.confirm('仍有未保存文字或未完成上传，确定离开？文件需要重新选择。')) {event.preventDefault(); event.stopPropagation();}
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    return () => {window.removeEventListener('beforeunload', unload); document.removeEventListener('click', click, true);};
  }, [dirty]);
}
