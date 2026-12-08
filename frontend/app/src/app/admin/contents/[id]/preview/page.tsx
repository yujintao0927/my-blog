'use client';
import {useEffect, useState} from 'react';
import {useParams} from 'next/navigation';
import Link from 'next/link';
import {api} from '@/lib/api';
import type {EditableContent} from '@/lib/types';
import {Empty, Loading, Notice, PageHeading} from '@/components/ui';
import {contentPath, mutationKey, type Preview} from '@/features/editor/contracts';
import {CopyPreview} from '@/features/editor/content-editor';
export default function PreviewPage() {
  const {id} = useParams<{id: string}>();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setPreview(undefined); setError(undefined); setLoading(true);
    (async () => {
      const content = (await api<EditableContent>(contentPath(id), {signal: controller.signal})).data;
      const result = await api<Preview>(contentPath(id) + '/preview', {method: 'POST', body: {revision: content.revision}, revision: content.revision, idempotencyKey: mutationKey(), signal: controller.signal});
      if (!controller.signal.aborted) setPreview(result.data);
    })().catch(reason => {if (!controller.signal.aborted) setError(reason);}).finally(() => {if (!controller.signal.aborted) setLoading(false);});
    return () => controller.abort();
  }, [id, tick]);
  return <div className="authoring"><PageHeading title="管理员保存版预览"><Link href={`/admin/contents/${encodeURIComponent(id)}/edit`}>返回编辑器</Link></PageHeading><p>仅预览服务器已保存 revision，不是公开预览链接，不计阅读。</p>{loading && <Loading />}{error !== undefined && <Notice error={error} retry={() => setTick(value => value + 1)} />}{preview ? <section className="editor-paper"><CopyPreview copy={{bodyMarkdown: preview.bodyMarkdown, project: preview.project}} id={id} />{preview.validation?.map((item, index) => <Notice key={index}>{item.message ?? '请核对发布校验'}</Notice>)}{Boolean(preview.missingMediaIds?.length) && <Notice>缺失媒体：{preview.missingMediaIds!.join('、')}</Notice>}</section> : !loading && error === undefined ? <Empty /> : null}</div>;
}
