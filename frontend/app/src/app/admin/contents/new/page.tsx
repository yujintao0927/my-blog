'use client';
import {useEffect, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {api} from '@/lib/api';
import {typeLabels, type ContentType, type EditableContent} from '@/lib/types';
import {Notice, PageHeading} from '@/components/ui';
import {mutationKey} from '@/features/editor/contracts';
export default function NewContentPage() {
  const [type, setType] = useState<ContentType>('article');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const request = useRef<{type: ContentType; key: string} | undefined>(undefined);
  const router = useRouter();
  useEffect(() => {const value = new URLSearchParams(location.search).get('type'); if (value === 'article' || value === 'note' || value === 'project') setType(value);}, []);
  async function create() {
    setBusy(true); setError(undefined);
    if (!request.current) request.current = {type, key: mutationKey()};
    try {const result = await api<EditableContent>('/admin/contents', {method: 'POST', body: {type: request.current.type}, idempotencyKey: request.current.key}); router.replace(`/admin/contents/${encodeURIComponent(result.data.id)}/edit`);}
    catch (reason) {setError(reason); setBusy(false);}
  }
  return <div><PageHeading title="新建内容"><Link href="/admin/contents">返回内容列表</Link></PageHeading><p>先选择类型创建草稿，内容不会自动公开。</p>{error !== undefined && <Notice error={error} />}<form className="form-stack" onSubmit={event => {event.preventDefault(); void create();}}><label>内容类型<select disabled={busy || Boolean(request.current)} value={type} onChange={event => setType(event.target.value as ContentType)}>{Object.entries(typeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><button className="primary" type="submit" disabled={busy}>{busy ? '正在创建…' : request.current ? '核对同一创建请求' : '创建草稿'}</button></form><p className="muted">创建请求异常时保留同一请求标识，避免重复新建。</p></div>;
}
