import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {EditableContent} from '@/lib/types';
import {ApiError} from '@/lib/api';
import {SaveController} from './save-controller';

const initial = (): EditableContent => ({id: 'c1', type: 'article', revision: 'r1', status: 'draft', accessMode: 'public', hasPassword: false, hasUnpublishedChanges: false, workingCopy: {title: '保留标题', bodyMarkdown: 'old', tagIds: ['tag'], project: {name: '保留项目'}}});
function deferred<T>() {let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => {resolve = yes; reject = no;}); return {promise, resolve, reject};}
let controllers: SaveController[] = [];
function setup(content = initial(), online = () => true) {
  const load = vi.fn().mockResolvedValue(content);
  const save = vi.fn().mockImplementation(async copy => ({revision: 'r2', workingCopy: copy, hasUnpublishedChanges: true}));
  const controller = new SaveController(content, {load, save}, localStorage, online); controllers.push(controller);
  return {controller, load, save};
}
beforeEach(() => {localStorage.clear(); vi.useFakeTimers();});
afterEach(() => {controllers.forEach(controller => controller.dispose()); controllers = []; vi.useRealTimers();});

describe('serial autosave and recovery', () => {
  it('waits 3 seconds after the last input and sends the latest snapshot with revision', async () => {
    const {controller, save} = setup();
    controller.change({...controller.view.copy, bodyMarkdown: 'one'});
    await vi.advanceTimersByTimeAsync(2999); expect(save).not.toHaveBeenCalled();
    controller.change({...controller.view.copy, bodyMarkdown: 'two'});
    await vi.advanceTimersByTimeAsync(2999); expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({bodyMarkdown: 'two'}), 'r1');
    expect(controller.view.status).toBe('saved'); expect(localStorage.getItem(controller.key)).toBeNull();
  });
  it('does not overwrite newer typing or remove its snapshot when the first save resolves', async () => {
    const {controller, save} = setup();
    const pending = deferred<{revision: string; workingCopy: {bodyMarkdown: string}}>(); save.mockReturnValueOnce(pending.promise);
    controller.change({...controller.view.copy, bodyMarkdown: 'first'});
    await vi.advanceTimersByTimeAsync(3000); expect(save).toHaveBeenCalledTimes(1);
    controller.change({...controller.view.copy, bodyMarkdown: 'newer'});
    pending.resolve({revision: 'r2', workingCopy: {bodyMarkdown: 'first'}}); await Promise.resolve(); await Promise.resolve();
    expect(controller.view.copy.bodyMarkdown).toBe('newer'); expect(controller.view.dirty).toBe(true);
    expect(JSON.parse(localStorage.getItem(controller.key)!).workingCopy.bodyMarkdown).toBe('newer');
    expect(JSON.parse(localStorage.getItem(controller.key)!).revision).toBe('r2');
    await vi.advanceTimersByTimeAsync(3000);
    expect(save).toHaveBeenNthCalledWith(2, expect.objectContaining({bodyMarkdown: 'newer'}), 'r2');
    expect(localStorage.getItem(controller.key)).toBeNull();
  });
  it('coalesces input during an in-flight write without concurrent saves', async () => {
    const {controller, save} = setup(); const pending = deferred<{revision: string}>(); save.mockReturnValueOnce(pending.promise);
    controller.change({bodyMarkdown: 'a'}); const first = controller.save();
    controller.change({bodyMarkdown: 'b'}); controller.change({bodyMarkdown: 'c'});
    await vi.advanceTimersByTimeAsync(3000); expect(save).toHaveBeenCalledTimes(1);
    pending.resolve({revision: 'r2'}); await first; await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(2); expect(save.mock.calls[1][0].bodyMarkdown).toBe('c');
  });
  it('preserves title, optional fields and nested project values on partial or missing workingCopy responses', async () => {
    const {controller, save} = setup(); save.mockResolvedValueOnce({revision: 'r2', workingCopy: {bodyMarkdown: 'normalized'}});
    controller.change({...controller.view.copy, bodyMarkdown: 'new'}); await controller.flush();
    expect(controller.view.copy).toMatchObject({title: '保留标题', bodyMarkdown: 'normalized', tagIds: ['tag'], project: {name: '保留项目'}});
    save.mockResolvedValueOnce({revision: 'r3'}); controller.change({...controller.view.copy, summary: '摘要'}); await controller.flush();
    expect(controller.view.copy).toMatchObject({title: '保留标题', summary: '摘要', project: {name: '保留项目'}});
  });
  it('freezes on 409 and never overwrites remote even when text changes again', async () => {
    const {controller, save} = setup(); save.mockRejectedValue(new ApiError(409, 'VERSION_CONFLICT', '冲突'));
    controller.change({bodyMarkdown: 'unsaved'}); await controller.save();
    controller.change({bodyMarkdown: 'keep editing'}); await vi.advanceTimersByTimeAsync(9000); await controller.save();
    expect(save).toHaveBeenCalledTimes(1); expect(controller.view.status).toBe('conflict');
    expect(JSON.parse(localStorage.getItem(controller.key)!).workingCopy.bodyMarkdown).toBe('keep editing');
  });
  it('keeps an offline snapshot and checks remote revision before reconnect writes', async () => {
    let online = false; const {controller, load, save} = setup(initial(), () => online);
    controller.change({bodyMarkdown: 'offline'}); await controller.save(); expect(save).not.toHaveBeenCalled();
    online = true; await controller.reconnect();
    expect(load).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
    expect(load.mock.invocationCallOrder[0]).toBeLessThan(save.mock.invocationCallOrder[0]);
    expect(controller.view.status).toBe('saved');
  });
  it('does not retry reconnect when the remote revision advanced', async () => {
    let online = false; const {controller, load, save} = setup(initial(), () => online);
    controller.change({bodyMarkdown: 'offline'}); await controller.save(); online = true;
    load.mockResolvedValue({...initial(), revision: 'other'}); await controller.reconnect();
    expect(save).not.toHaveBeenCalled(); expect(controller.view.status).toBe('conflict'); expect(localStorage.getItem(controller.key)).not.toBeNull();
  });
  it('reconciles a timed-out save that committed without repeating the write', async () => {
    const {controller, save, load} = setup(); const copy = {...controller.view.copy, bodyMarkdown: 'committed'};
    save.mockRejectedValueOnce(new DOMException('timeout', 'AbortError'));
    controller.change(copy); await controller.save(); expect(controller.view.status).toBe('uncertain');
    load.mockResolvedValue({...initial(), revision: 'r2', workingCopy: copy}); await controller.save();
    expect(save).toHaveBeenCalledTimes(1); expect(controller.view.status).toBe('saved'); expect(localStorage.getItem(controller.key)).toBeNull();
  });
  it('reconciles timeout before retrying an uncommitted write', async () => {
    const {controller, save, load} = setup(); save.mockRejectedValueOnce(new TypeError('network'));
    controller.change({bodyMarkdown: 'retry safely'}); await controller.save(); await controller.save();
    expect(load).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(2);
    expect(load.mock.invocationCallOrder[0]).toBeLessThan(save.mock.invocationCallOrder[1]);
  });
  it('published editing only saves the working copy and preserves live version and true createdAt', async () => {
    const content = {...initial(), status: 'published' as const, liveVersion: {id: 'live1', publishedAt: '2020-01-01T00:00:00+08:00'}, createdAt: '2026-12-07T10:00:00+08:00'};
    const {controller, save} = setup(content);
    controller.change({...controller.view.copy, bodyMarkdown: 'not live'}); await controller.flush();
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({bodyMarkdown: 'not live'}), 'r1');
    expect(controller.view.content.liveVersion).toEqual(content.liveVersion); expect(controller.view.content.createdAt).toBe(content.createdAt);
    expect(controller.view.content.hasUnpublishedChanges).toBe(true);
  });
  it('offers recovery without automatically saving; an old baseline freezes on restore', async () => {
    localStorage.setItem('my-blog:editing:c1', JSON.stringify({revision: 'older', workingCopy: {bodyMarkdown: 'recovery', password: 'never', project: {name: 'project', token: 'never'}}}));
    const {controller, save} = setup(); expect(controller.view.recovery).toBeDefined();
    await vi.advanceTimersByTimeAsync(4000); expect(save).not.toHaveBeenCalled();
    await controller.restoreRecovery(); expect(controller.view.copy).toEqual({bodyMarkdown: 'recovery', project: {name: 'project'}});
    expect(controller.view.status).toBe('conflict'); expect(localStorage.getItem(controller.key)).not.toContain('never');
  });
  it('401 and unmount preserve recovery but do not recreate drafts after logout', async () => {
    const {controller, save} = setup(); const pending = deferred<{revision: string}>(); save.mockReturnValueOnce(pending.promise);
    controller.change({bodyMarkdown: 'keep'}); const writing = controller.save(); controller.change({bodyMarkdown: 'newest'});
    controller.dispose(); localStorage.clear(); pending.resolve({revision: 'r2'}); await writing;
    expect(localStorage.getItem(controller.key)).toBeNull();
    const next = setup(); next.save.mockRejectedValue(new ApiError(401, 'SESSION_EXPIRED', '过期'));
    next.controller.change({bodyMarkdown: 'retain for reauth'}); await next.controller.save();
    expect(next.controller.view.status).toBe('expired'); expect(localStorage.getItem(next.controller.key)).toContain('retain for reauth');
  });
  it('clears matching recovery on successful lifecycle accept and on copy', () => {
    const {controller} = setup(); controller.change({bodyMarkdown: 'saved by mutation'});
    controller.accept({...initial(), revision: 'r3', workingCopy: {bodyMarkdown: 'saved by mutation'}});
    expect(localStorage.getItem(controller.key)).toBeNull();
    controller.change({bodyMarkdown: 'copied'}); controller.markCopied(); expect(localStorage.getItem(controller.key)).toBeNull();
  });
  it('never clears a newer recovery snapshot written by another tab, even with identical text', async () => {
    const {controller, save} = setup(); const pending = deferred<{revision: string}>(); save.mockReturnValueOnce(pending.promise);
    controller.change({bodyMarkdown: 'same'}); const writing = controller.save();
    const newer = JSON.stringify({revision: 'r8', snapshotId: 'other-tab', workingCopy: {bodyMarkdown: 'same'}});
    localStorage.setItem(controller.key, newer); pending.resolve({revision: 'r2'}); await writing;
    expect(localStorage.getItem(controller.key)).toBe(newer);
  });
  it('loads the latest working copy after an explicit conflict resolution and clears only the replaced recovery', async () => {
    const {controller, load, save} = setup();
    controller.change({bodyMarkdown: 'local copy'}); controller.freeze(new ApiError(409, 'VERSION_CONFLICT', 'conflict'));
    load.mockResolvedValue({...initial(), revision: 'r7', workingCopy: {title: 'remote title', bodyMarkdown: 'remote latest'}});
    await controller.loadLatest();
    expect(controller.view.copy).toEqual({title: 'remote title', bodyMarkdown: 'remote latest'});
    expect(controller.view.content.revision).toBe('r7'); expect(controller.view.status).toBe('saved');
    expect(localStorage.getItem(controller.key)).toBeNull();
    expect(save).not.toHaveBeenCalled();
    controller.change({...controller.view.copy, bodyMarkdown: 'next change'}); await controller.flush();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({bodyMarkdown: 'next change'}), 'r7');
  });
});
