'use client';
import {useRef, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {api, ApiError} from '@/lib/api';
import type {EditableContent, WorkingCopy} from '@/lib/types';
import {typeLabels} from '@/lib/types';
import {useResource} from '@/lib/use-resource';
import {Empty, Loading, Notice, PageHeading} from '@/components/ui';
import {Markdown} from '@/components/markdown';
import {contentPath, dateLabel, mutationKey, publicMedia, statusLabels, beijingDate, type Preview} from './contracts';
import {useEditor, useLeaveWarning} from './use-editor';
import {CopyFields} from './fields';
import {UploadQueue, uploadsReady, useUploads} from './uploads';
import './editor.css';

export function CopyPreview({copy, id}: {copy: WorkingCopy; id: string}) {
  return <><Markdown text={copy.bodyMarkdown ?? ''} contentId={id} />{copy.project && <>
    <h2>{copy.project.name}</h2><p>{copy.project.oneLineIntro}</p>
    {(['backgroundMarkdown', 'responsibilityMarkdown', 'resultMarkdown'] as const).map((key, index) => copy.project?.[key] && <section key={key}><h3>{['项目背景', '个人职责', '成果'][index]}</h3><Markdown text={copy.project[key]!} contentId={id} /></section>)}
    <p>{copy.project.techStack?.filter(Boolean).join(' / ')}</p><p>{copy.project.projectPeriod}</p>
    <Markdown text={[copy.project.sourceUrl ? `[源码](${copy.project.sourceUrl})` : '', copy.project.demoUrl ? `[演示](${copy.project.demoUrl})` : ''].join('\n\n')} contentId={id} />
  </>}</>;
}
type Action = 'publish' | 'preview' | 'withdraw' | 'delete' | 'access' | 'schedule' | 'cancelSchedule' | 'retrySchedule' | 'version' | 'links';
type FrozenMutation = Readonly<{action: Exclude<Action, 'preview'>; path: string; readPath: string; method: string; body?: Record<string, unknown>; revision: string; idempotencyKey: string}>;
type Pending = {request: FrozenMutation; media: ReturnType<typeof publicMedia>};
const saveLabels = {saved: '已保存', dirty: '尚未保存', saving: '正在保存…', offline: '网络中断，文字已暂存', conflict: '版本冲突，已暂停保存', uncertain: '保存结果待核对', error: '保存失败', expired: '登录已过期，恢复稿已保留'};

export function ContentEditor({initial}: {initial: EditableContent}) {
  const {controller, view} = useEditor(initial);
  if (!controller || !view) return <Loading />;
  return <EditorSession key={initial.id} controller={controller} view={view} />;
}
function EditorSession({controller, view}: {controller: NonNullable<ReturnType<typeof useEditor>['controller']>; view: NonNullable<ReturnType<typeof useEditor>['view']>}) {
  const router = useRouter();
  const [mode, setMode] = useState<'edit' | 'preview' | 'split'>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [message, setMessage] = useState('');
  const [unknownResult, setUnknownResult] = useState(false);
  const [copyUnknown, setCopyUnknown] = useState(false);
  const [fieldsValid, setFieldsValid] = useState(true);
  const [pending, setPending] = useState<Pending>();
  const [savedPreview, setSavedPreview] = useState<Preview>();
  const [password, setPassword] = useState('');
  const [accessMode, setAccessMode] = useState<'public' | 'password'>(view.content.accessMode);
  const [previouslyPublic, setPreviouslyPublic] = useState(false);
  const [publishAt, setPublishAt] = useState('');
  const [slug, setSlug] = useState('');
  const [deleted, setDeleted] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const {content, copy, status} = view;
  const queue = useUploads(text => {
    const current = controller.view.copy;
    const body = current.bodyMarkdown ?? '';
    const position = editor.current?.selectionStart ?? body.length;
    controller.change({...current, bodyMarkdown: body.slice(0, position) + '\n' + text + '\n' + body.slice(position)});
  });
  const unfinished = !uploadsReady(queue.items);
  useLeaveWarning(view.dirty || Boolean(view.recovery) || unfinished || !fieldsValid);
  const blocked = busy || unknownResult || Boolean(pending) || Boolean(view.recovery) || status === 'expired' || deleted;
  const links = useResource<{canonicalSlug: string; aliases: string[]; revision: string}>(content.liveVersion || content.status === 'published' ? contentPath(content.id) + '/links' : null);
  async function refreshResult() {
    if (controller.view.dirty && !confirm('读取服务器状态将替换当前未保存文字，确认已复制或另存后继续？')) return;
    setBusy(true); setError(undefined);
    try {await controller.loadLatest(); setUnknownResult(false); links.reload(); setMessage('已读取服务器当前状态，请核对后继续操作。');}
    catch (reason) {setError(reason);} finally {setBusy(false);}
  }
  async function act(action: Action, extra: Record<string, unknown> = {}, confirmation?: {request: FrozenMutation; mediaIds: string[]}) {
    setBusy(true); setError(undefined); setMessage(''); setPending(undefined);
    let writing = false;
    let frozen = confirmation?.request;
    try {
      if (!frozen) {
        if (!fieldsValid) throw new Error('请先修正发布日期的字段错误，再执行此操作。其他有效文字可继续保存。');
        if (!await controller.flush()) throw new Error('请先处理保存状态或恢复稿，再执行此操作。');
        if (unfinished) throw new Error('还有上传或处理未完成（含失败项），请等待就绪或取消失败上传，再执行此操作。');
        const current = controller.view.content;
        const path = contentPath(current.id);
        const revision = current.revision;
        const mutation = {revision, idempotencyKey: mutationKey()};
        if (action === 'preview') {
          setSavedPreview((await api<Preview>(path + '/preview', {method: 'POST', body: {revision}, ...mutation})).data);
          setMode(currentMode => currentMode === 'split' ? 'split' : 'preview');
          setMessage('已加载管理员保存版预览，不计阅读。'); return;
        }
        let suffix = '', method = 'POST', body: Record<string, unknown> | undefined;
        switch (action) {
          case 'publish': suffix = '/publish'; body = {revision, publishedAt: controller.view.copy.publishedAt ?? current.liveVersion?.publishedAt, showUpdatedAt: controller.view.copy.showUpdatedAt}; break;
          case 'withdraw': suffix = '/withdraw'; break;
          case 'delete': method = 'DELETE'; break;
          case 'access': suffix = '/access'; method = 'PUT'; body = {...extra}; break;
          case 'schedule': suffix = '/schedule'; method = 'PUT'; body = {revision, ...extra}; break;
          case 'cancelSchedule': suffix = '/schedule'; method = 'DELETE'; break;
          case 'retrySchedule': suffix = '/schedule/retry'; body = {revision}; break;
          case 'version': suffix = '/versions'; body = {revision}; break;
          case 'links': suffix = '/links'; method = 'PUT'; body = extra; break;
        }
        // Snapshot the complete JSON request once. Confirmation never flushes,
        // rebuilds the request or reads newer editing/access fields.
        frozen = Object.freeze({action, path: path + suffix, readPath: path, method,
          body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)) as Record<string, unknown>, ...mutation});
      }
      writing = true;
      await api(frozen.path, {method: frozen.method, revision: frozen.revision, idempotencyKey: frozen.idempotencyKey,
        body: confirmation ? {...frozen.body, confirmPublicMediaIds: [...confirmation.mediaIds]} : frozen.body});
      if (frozen.action === 'delete') {setDeleted(true); setMessage('已移入回收站，媒体文件保留。'); return;}
      if (frozen.action === 'access') setPassword('');
      const latest = (await api<EditableContent>(frozen.readPath)).data;
      if (controller.view.dirty) {
        // Retain a newer local snapshot even if an internal edit bypassed the
        // disabled controls; adopting a server response must not discard it.
        controller.freeze(new Error('操作已完成，但检测到较新的本地编辑；文字已保留，请加载最新版或另存草稿后继续。'));
      } else controller.accept(latest);
      links.reload();
      setMessage(frozen.action === 'retrySchedule' ? '重试请求已受理，请刷新计划查看服务器执行结果。' : frozen.action === 'publish' ? '服务器已确认发布，请核对当前状态。' : frozen.action === 'version' ? '已手动保存历史版本，服务器最多保留最近 30 版。' : '操作完成，已刷新服务器状态。');
    } catch (reason) {
      setError(reason);
      const media = publicMedia(reason);
      if (media.length && frozen) setPending({request: frozen, media});
      else if (writing && (!(reason instanceof ApiError) || reason.status >= 500)) setUnknownResult(true);
      else if (reason instanceof ApiError && reason.status === 409) {
        if (reason.code === 'VERSION_CONFLICT') controller.freeze(reason);
        setMessage(reason.code === 'PUBLIC_MEDIA_CONFIRMATION_REQUIRED' ? '未取得完整媒体公开原因，不能确认放行，请刷新后核对。' : '状态或版本冲突，请保留当前编辑并刷新核对，禁止直接覆盖。');
      }
    } finally {setBusy(false);}
  }
  async function copyDraft() {
    setBusy(true); setError(undefined);
    try {
      const result = await api<EditableContent>('/admin/contents', {method: 'POST', body: {type: content.type, workingCopy: controller.view.copy}, idempotencyKey: mutationKey()});
      controller.discardRecovery();
      controller.markCopied();
      // Creation succeeded with the current copy; this explicit route transition does not discard it.
      router.push(`/admin/contents/${encodeURIComponent(result.data.id)}/edit`);
    } catch (reason) {setError(reason); if (!(reason instanceof ApiError) || reason.status >= 500) {setUnknownResult(true); setCopyUnknown(true);}}
    finally {setBusy(false);}
  }
  return <div className="authoring"><PageHeading title={`编辑${typeLabels[content.type]}`}><Link href="/admin/contents">内容列表</Link></PageHeading>
    <div className="editor-meta"><span>{statusLabels[content.status]}</span><span>{content.accessMode === 'password' ? '密码访问' : '公开访问'}</span><span>真实创建：{dateLabel(content.createdAt)}</span><span>线上发布日期：{dateLabel(content.liveVersion?.publishedAt)}</span></div>
    <p role="status" aria-live="polite">{saveLabels[status]}{content.status === 'published' && (content.hasUnpublishedChanges || view.dirty) ? ' · 修改尚未发布，访客继续看到原版本' : ''}</p>
    {view.storageError && <Notice>{view.storageError}</Notice>}
    {view.error !== undefined && <Notice error={view.error} />}{error !== undefined && <Notice error={error} />}
    {error instanceof ApiError && error.status === 422 && <ul role="alert">{Object.entries(error.fields).filter(([key]) => !/password|token/i.test(key)).map(([key, value]) => <li key={key}>{key}：{typeof value === 'string' ? value : '请检查此字段'}</li>)}</ul>}
    {message && <Notice>{message}</Notice>}
    {unknownResult && <Notice>操作结果尚不明确，请先核对服务器状态，勿重复写入。{copyUnknown ? <><p>另存草稿的响应丢失，请在内容列表核对；本页已暂停新建，原恢复稿继续保留。</p><Link href="/admin/contents">前往内容列表核对</Link></> : <button type="button" disabled={busy} onClick={() => void refreshResult()}>核对服务器状态</button>}</Notice>}
    {view.recovery && <section className="editor-recovery"><h2>发现浏览器恢复稿</h2><p>恢复稿只包含文字和编辑字段，附件需重新选择。选择恢复不会立即覆盖远端。</p><div className="actions"><button type="button" onClick={() => void controller.restoreRecovery()}>恢复本地文字</button><button type="button" onClick={() => {if (confirm('确认放弃浏览器恢复稿，继续使用服务器版本？')) controller.discardRecovery();}}>使用服务器版本</button></div></section>}
    {status === 'conflict' && <section className="editor-recovery"><h2>内容已在其他页面变化</h2><p>自动保存已暂停，不会自动合并。可继续整理本地文字后另存。</p><div className="actions"><button type="button" disabled={busy} onClick={() => {if (confirm('加载最新版将替换当前本地文字，确定继续？')) void refreshResult();}}>加载最新版（替换本地）</button><button type="button" disabled={busy || unfinished} onClick={() => void copyDraft()}>将当前文字另存新草稿</button></div></section>}
    {pending && <section className="editor-recovery" role="alert"><h2>确认媒体公开边界</h2><p>这些文件将公开或已经被公开引用，不能承诺逐篇密码保护；此前传播的副本无法收回。</p><p>确认期间编辑和上传已锁定，仅重放上次已保存版本的请求。若要改稿，请先取消确认。</p><ul>{pending.media.map(item => <li key={item.id}>{item.id}{item.reasons.length > 0 && `：${item.reasons.join('；')}`}</li>)}</ul><button type="button" disabled={busy} onClick={() => void act(pending.request.action, {}, {request: pending.request, mediaIds: pending.media.map(item => item.id)})}>我已了解，确认这些媒体并重新提交</button><button type="button" onClick={() => setPending(undefined)}>取消</button></section>}
    {deleted ? <Link href="/admin/trash">打开回收站</Link> : <>
    <fieldset disabled={blocked} className="editor-paper"><legend>编辑内容</legend><CopyFields type={content.type} copy={copy} change={next => controller.change(next)} everPublished={Boolean(content.liveVersion) || content.status === 'published'} onValidityChange={setFieldsValid} />
      <div className="editor-toolbar" role="group" aria-label="编辑视图"><button type="button" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>编辑</button><button type="button" aria-pressed={mode === 'preview'} onClick={() => {setMode('preview'); void act('preview');}}>预览</button><button className="split-button" type="button" aria-pressed={mode === 'split'} onClick={() => {setMode('split'); void act('preview');}}>左右对照</button></div>
      <div className={`editor-columns ${mode === 'split' ? 'split' : ''}`}>
        {mode !== 'preview' && <label className="editor-field">{content.type === 'project' ? '补充正文（Markdown，可不填）' : '正文（Markdown）'}<textarea ref={editor} className="editor-body" value={copy.bodyMarkdown ?? ''} onChange={event => controller.change({...copy, bodyMarkdown: event.target.value})} onPaste={event => {const files = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/')); if (files.length) {event.preventDefault(); queue.add(files);}}} onDragOver={event => event.preventDefault()} onDrop={event => {event.preventDefault(); queue.add(event.dataTransfer.files);}} /></label>}
        {mode !== 'edit' && <div className="editor-preview" aria-label="管理员保存版预览"><p className="muted">仅显示上次请求的服务器已保存版；继续编辑后请刷新保存版预览，不计阅读。</p>{savedPreview ? <><CopyPreview copy={{bodyMarkdown: savedPreview.bodyMarkdown, project: savedPreview.project}} id={content.id} />{savedPreview.validation?.map((item, index) => <p key={index}>{item.message ?? '请检查发布字段'}</p>)}{Boolean(savedPreview.missingMediaIds?.length) && <Notice>缺失媒体：{savedPreview.missingMediaIds!.join('、')}</Notice>}</> : <Notice>{busy ? '正在保存并取得管理员预览…' : '请先保存并取得管理员预览。'}</Notice>}</div>}
      </div><UploadQueue queue={queue} disabled={blocked} />
    </fieldset>
    <div className="editor-actions"><button type="button" disabled={blocked || status === 'conflict'} onClick={() => void controller.flush()}>保存修改稿</button><button type="button" disabled={blocked || status === 'conflict' || unfinished} onClick={() => void act('preview')}>预览已保存版</button><button className="primary" type="button" disabled={blocked || status === 'conflict' || unfinished} onClick={() => {if (confirm(content.status === 'published' ? '确认将当前修改稿更新发布？' : '确认发布当前内容？')) void act('publish');}}>{content.status === 'published' ? '更新发布' : '立即发布'}</button><button type="button" disabled={blocked || status === 'conflict'} onClick={() => void act('version')}>手动存为历史版本</button><Link href={`/admin/contents/${encodeURIComponent(content.id)}/history`}>历史版本</Link></div>
    <details><summary>访问密码（单独保存，不进入自动保存和浏览器暂存）</summary><form onSubmit={event => {event.preventDefault(); void act('access', {mode: accessMode, ...(accessMode === 'password' ? {password, confirmPreviouslyPublic: previouslyPublic} : {})});}}><fieldset disabled={blocked || status === 'conflict'}><legend>访问设置，保存后立即生效</legend><label className="editor-field">访问方式<select value={accessMode} onChange={event => setAccessMode(event.target.value as 'public' | 'password')}><option value="public">公开</option><option value="password">密码访问</option></select></label>{accessMode === 'password' && <><label className="editor-field">{content.hasPassword ? '新密码（修改密码）' : '设置密码'}<input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required /></label><label className="editor-check"><input type="checkbox" checked={previouslyPublic} onChange={event => setPreviouslyPublic(event.target.checked)} />我了解此前已公开、下载或传播的内容无法收回</label></>}<button type="submit">{accessMode === 'public' && content.hasPassword ? '移除密码，恢复公开访问' : '保存访问设置'}</button></fieldset></form></details>
    <details><summary>定时发布（北京时间）{content.schedule ? `：${statusLabels[content.schedule.status] ?? content.schedule.status}` : ''}</summary><p className="muted">按当前接口草案，计划仅提供给未发布或已撤下内容。服务器负责执行；修改待发布稿后需重新确认目标版本。</p>{content.schedule && <Notice>计划时间：{dateLabel(content.schedule.publishAt)}；状态：{statusLabels[content.schedule.status] ?? content.schedule.status}{content.schedule.lastError && `；${content.schedule.lastError}`}</Notice>}<fieldset disabled={blocked || status === 'conflict'}><legend>计划操作</legend><label className="editor-field">计划时间（北京时间）<input type="datetime-local" value={publishAt} onChange={event => setPublishAt(event.target.value)} /></label><button type="button" disabled={!publishAt || unfinished || content.status === 'published'} onClick={() => {try {void act('schedule', {publishAt: beijingDate(publishAt)});} catch (reason) {setError(reason);}}}>{content.schedule ? '重新确认 / 修改计划' : '创建计划'}</button>{content.schedule && <button type="button" onClick={() => {if (confirm('确认取消发布计划？')) void act('cancelSchedule');}}>取消计划</button>}{content.schedule?.status === 'failed' && <button type="button" disabled={unfinished} onClick={() => void act('retrySchedule')}>请求重试（受理后查看结果）</button>}</fieldset></details>
    {(content.liveVersion || content.status === 'published') && <details><summary>稳定地址（独立生效，旧址保留跳转）</summary>{links.loading && <Loading />}{links.error !== undefined && <Notice error={links.error} retry={links.reload} />}{links.data && <><p className="editor-link">当前地址：/c/{links.data.canonicalSlug}</p><p className="muted">旧地址：{links.data.aliases.join('、') || '暂无'}</p><form onSubmit={event => {event.preventDefault(); if (confirm('确认立即修改稳定地址并保留旧址跳转？')) void act('links', {slug});}}><label className="editor-field">新地址<input value={slug} required onChange={event => setSlug(event.target.value)} disabled={blocked} /></label><button disabled={blocked || status === 'conflict'} type="submit">修改稳定地址</button></form></>}</details>}
    <div className="actions">{content.status === 'published' && <button className="danger" type="button" disabled={blocked} onClick={() => {if (confirm('撤下后将从公开页面移除，确定撤下？')) void act('withdraw');}}>撤下</button>}<button className="danger" type="button" disabled={blocked} onClick={() => {if (confirm('确认移入回收站并立即下线？保留 30 天，媒体文件不会删除。')) void act('delete');}}>移入回收站</button></div>
    </>}
  </div>;
}

export function EditorRoute({id}: {id: string}) {
  const resource = useResource<EditableContent>(contentPath(id));
  if (resource.loading) return <Loading />;
  if (resource.error !== undefined) return <Notice error={resource.error} retry={resource.reload} />;
  if (!resource.data) return <Empty />;
  if (resource.data.status === 'trashed') return <Notice>内容已在回收站，请先恢复草稿。<Link href="/admin/trash">打开回收站</Link></Notice>;
  return <ContentEditor key={id} initial={resource.data} />;
}
