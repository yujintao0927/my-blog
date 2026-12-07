'use client';
import {useEffect, useId, useState} from 'react';
import type {ContentType, NamedItem, Project, WorkingCopy} from '@/lib/types';
import {useResource} from '@/lib/use-resource';
import {Notice} from '@/components/ui';
import {beijingDate, beijingInput} from './contracts';

const parseStack = (text: string) => text.split(/[,，]/).map(value => value.trim()).filter(Boolean);

export function CopyFields({type, copy, change, everPublished, onValidityChange}: {type: ContentType; copy: WorkingCopy; change: (copy: WorkingCopy) => void; everPublished: boolean; onValidityChange?: (valid: boolean) => void}) {
  const categories = useResource<{items: NamedItem[]; revision?: string}>('/admin/categories');
  const tags = useResource<{items: NamedItem[]; revision?: string}>('/admin/tags');
  const [dateInput, setDateInput] = useState(() => beijingInput(copy.publishedAt));
  const [dateError, setDateError] = useState('');
  const dateErrorId = useId();
  const [techInput, setTechInput] = useState(() => copy.project?.techStack?.join(', ') ?? '');
  const stackKey = JSON.stringify(copy.project?.techStack ?? []);
  useEffect(() => {
    setTechInput(current => JSON.stringify(parseStack(current)) === stackKey ? current : (copy.project?.techStack?.join(', ') ?? ''));
  }, [stackKey]);
  useEffect(() => {setDateInput(beijingInput(copy.publishedAt)); setDateError(''); onValidityChange?.(true);}, [copy.publishedAt, onValidityChange]);
  const categoriesUnavailable = categories.loading || categories.error !== undefined || !categories.data;
  const tagsUnavailable = tags.loading || tags.error !== undefined || !tags.data;
  const field = (name: keyof WorkingCopy, value: unknown) => change({...copy, [name]: value});
  const project = (name: keyof Project, value: unknown) => field('project', {...copy.project, [name]: value});
  return <>
    <label className="editor-field">{type === 'project' ? '项目名称' : type === 'note' ? '标题（可不填）' : '标题'}
      <input value={type === 'project' ? copy.project?.name ?? '' : copy.title ?? ''} onChange={event => type === 'project' ? project('name', event.target.value) : field('title', event.target.value)} /></label>
    {type === 'note' && <p className="muted">短记录可以只有文字、图片或链接，无需标题或封面。</p>}
    {type === 'project' && <section className="editor-project"><label className="editor-field">一句话介绍<input value={copy.project?.oneLineIntro ?? ''} onChange={event => project('oneLineIntro', event.target.value)} /></label>
      <p className="muted">是否公开摘要由下方开关控制，项目详情随正文访问权限保护。</p>
      {(['backgroundMarkdown', 'responsibilityMarkdown', 'resultMarkdown'] as const).map((key, index) => <label className="editor-field" key={key}>{['项目背景（Markdown）', '个人职责（Markdown）', '成果（Markdown）'][index]}<textarea value={copy.project?.[key] ?? ''} onChange={event => project(key, event.target.value)} /></label>)}
      <div className="editor-grid">
        <label className="editor-field">技术栈（逗号分隔）<input value={techInput} onChange={event => {setTechInput(event.target.value); project('techStack', parseStack(event.target.value));}} /></label>
        <label className="editor-field">项目时间（可选）<input value={copy.project?.projectPeriod ?? ''} onChange={event => project('projectPeriod', event.target.value)} /></label>
        <label className="editor-field">源码链接（可选）<input type="url" value={copy.project?.sourceUrl ?? ''} onChange={event => project('sourceUrl', event.target.value)} /></label>
        <label className="editor-field">演示链接（可选）<input type="url" value={copy.project?.demoUrl ?? ''} onChange={event => project('demoUrl', event.target.value)} /></label>
      </div></section>}
    <details><summary>摘要、封面、分类、标签与发布信息（可选）</summary><div className="editor-grid">
      <label className="editor-field full">人工摘要<textarea value={copy.summary ?? ''} onChange={event => field('summary', event.target.value)} /></label>
      <label className="editor-check full"><input type="checkbox" checked={copy.summaryPublic ?? false} onChange={event => field('summaryPublic', event.target.checked)} />公开人工摘要（密码内容也可见）</label>
      <label className="editor-field">封面媒体 ID<input value={copy.coverMediaId ?? ''} onChange={event => field('coverMediaId', event.target.value || null)} /><span className="muted">从媒体库复制 ID；封面始终公开。</span></label>
      <label className="editor-field">分类<select value={copy.categoryId ?? ''} disabled={categoriesUnavailable} onChange={event => field('categoryId', event.target.value || null)}><option value="">不分类</option>{copy.categoryId && !categories.data?.items.some(item => item.id === copy.categoryId) && <option value={copy.categoryId}>当前分类：{copy.categoryId}</option>}{categories.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <div className="full">{categories.loading && <p role="status">正在加载分类…</p>}{categories.data?.items.length === 0 && !categories.loading && <p>暂无可用分类。</p>}{categories.error !== undefined && <Notice error={categories.error} retry={categories.reload} />}{tags.error !== undefined && <Notice error={tags.error} retry={tags.reload} />}
        {(categoriesUnavailable || tagsUnavailable) && <p role="status">分类或标签尚未加载成功，原有关联会保留。可保存其他内容；请重试后修改分类和标签。当前已选标签：{copy.tagIds?.join('、') || '无'}。</p>}
        <fieldset disabled={tagsUnavailable}><legend>标签（可多选）</legend><div className="editor-tags">{tags.data?.items.map(item => <label key={item.id}><input type="checkbox" checked={copy.tagIds?.includes(item.id) ?? false} onChange={event => field('tagIds', event.target.checked ? [...(copy.tagIds ?? []), item.id] : copy.tagIds?.filter(id => id !== item.id))} />{item.name}</label>)}</div>{tags.loading && <p role="status">正在加载标签…</p>}{tags.data?.items.length === 0 && !tags.loading && <p>暂无可用标签。</p>}</fieldset></div>
      {!everPublished && <label className="editor-field">首次发布地址建议<input value={copy.slug ?? ''} onChange={event => field('slug', event.target.value)} /><span className="muted">留空时由服务器生成稳定地址。</span></label>}
      <label className="editor-field">发布日期（北京时间，可补录）<input type="datetime-local" value={dateInput} aria-invalid={Boolean(dateError)} aria-describedby={dateError ? dateErrorId : undefined} onChange={event => {
        const value = event.currentTarget.value;
        setDateInput(value);
        let date: string | undefined;
        try {
          if (event.currentTarget.validity.badInput) throw new Error('请填写有效的北京时间。');
          date = beijingDate(value);
        } catch {setDateError('请填写有效的北京时间。'); onValidityChange?.(false); return;}
        setDateError(''); onValidityChange?.(true); field('publishedAt', date);
      }} /><span className="muted">留空保留服务器原日期；首次发布留空由服务器确定。真实创建时间不会改变。</span>{dateError && <span id={dateErrorId} role="alert" className="field-error">{dateError}</span>}</label>
      <label className="editor-check"><input type="checkbox" checked={copy.showUpdatedAt ?? false} onChange={event => field('showUpdatedAt', event.target.checked)} />公开正文更新时间</label>
    </div></details>
  </>;
}
