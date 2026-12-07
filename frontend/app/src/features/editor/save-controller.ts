import type { EditableContent, WorkingCopy } from '@/lib/types';
import { DRAFT_PREFIX } from '@/lib/drafts';

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'offline' | 'conflict' | 'uncertain' | 'error' | 'expired';
export type Recovery = { revision: string; workingCopy: WorkingCopy };
type Transport = {
  load: () => Promise<EditableContent>;
  save: (copy: WorkingCopy, revision: string) => Promise<Partial<EditableContent> & {revision: string}>;
};
export type SaveView = { content: EditableContent; copy: WorkingCopy; status: SaveStatus; dirty: boolean; error?: unknown; recovery?: Recovery; storageError?: string };
// Only editing fields enter browser recovery; passwords, credentials and File objects never do.
export function editingFields(copy: WorkingCopy): WorkingCopy {
  const keys = ['title', 'coverMediaId', 'categoryId', 'tagIds', 'summary', 'summaryPublic', 'bodyMarkdown', 'slug', 'publishedAt', 'showUpdatedAt'] as const;
  const clean: WorkingCopy = {};
  for (const key of keys) if (copy[key] !== undefined) Object.assign(clean, {[key]: copy[key]});
  if (copy.project) {
    clean.project = {};
    for (const key of ['name', 'oneLineIntro', 'backgroundMarkdown', 'responsibilityMarkdown', 'resultMarkdown', 'techStack', 'projectPeriod', 'sourceUrl', 'demoUrl'] as const) {
      if (copy.project[key] !== undefined) Object.assign(clean.project, {[key]: copy.project[key]});
    }
  }
  return JSON.parse(JSON.stringify(clean)) as WorkingCopy;
}
const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = Object.keys(a).sort(), right = Object.keys(b).sort();
  return left.length === right.length && left.every((key, index) => key === right[index] && equal((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
};
export class SaveController {
  view: SaveView;
  readonly key: string;
  private timer?: ReturnType<typeof setTimeout>;
  private active?: Promise<boolean>;
  private listeners = new Set<() => void>();
  private disposed = false;
  private generation = 0;
  private lastInput = 0;
  private reconcile = false;
  private sent?: {copy: WorkingCopy; revision: string; generation: number};
  private storedSnapshot?: string;
  constructor(content: EditableContent, private transport: Transport, private storage: Storage, private online: () => boolean = () => navigator.onLine) {
    this.key = DRAFT_PREFIX + content.id;
    this.view = {content, copy: editingFields(content.workingCopy), status: 'saved', dirty: false};
    try {
      const raw = storage.getItem(this.key);
      if (raw) {
        const candidate = JSON.parse(raw) as Recovery;
        if (typeof candidate.revision === 'string' && candidate.workingCopy && typeof candidate.workingCopy === 'object') {
          this.storedSnapshot = raw;
          this.view.recovery = {revision: candidate.revision, workingCopy: editingFields(candidate.workingCopy)};
        }
      }
    } catch { this.view.storageError = '无法读取浏览器恢复稿，请保持页面打开并复制重要文字。'; }
  }
  subscribe = (listener: () => void) => {this.listeners.add(listener); return () => {this.listeners.delete(listener);};};
  getSnapshot = () => this.view;
  private emit(patch: Partial<SaveView>) {this.view = {...this.view, ...patch}; if (!this.disposed) this.listeners.forEach(listener => listener());}
  private persist() {
    try {
      const raw = JSON.stringify({revision: this.view.content.revision, snapshotId: crypto.randomUUID(), workingCopy: editingFields(this.view.copy)});
      this.storage.setItem(this.key, raw); this.storedSnapshot = raw;
    }
    catch {this.emit({storageError: '浏览器暂存失败，请保持页面打开并复制重要文字。'});}
  }
  private clearMatching(copy: WorkingCopy) {
    try {
      const raw = this.storage.getItem(this.key);
      if (raw && raw === this.storedSnapshot && equal((JSON.parse(raw) as Recovery).workingCopy, copy)) {this.storage.removeItem(this.key); this.storedSnapshot = undefined;}
    } catch {this.emit({storageError: '无法清理已保存的浏览器恢复稿。'});}
  }
  change(copy: WorkingCopy) {
    if (this.disposed || this.view.recovery || this.view.status === 'expired') return;
    this.generation++; this.lastInput = Date.now();
    this.emit({copy: editingFields(copy), dirty: true, status: this.view.status === 'conflict' ? 'conflict' : 'dirty'});
    this.persist(); this.schedule();
  }
  private schedule() {
    clearTimeout(this.timer);
    if (this.disposed || this.view.status === 'conflict' || this.view.status === 'expired') return;
    this.timer = setTimeout(() => {void this.save();}, Math.max(0, 3000 - (Date.now() - this.lastInput)));
  }
  async restoreRecovery() {
    const recovery = this.view.recovery;
    if (!recovery) return;
    this.emit({recovery: undefined});
    this.change(recovery.workingCopy);
    if (recovery.revision !== this.view.content.revision) {clearTimeout(this.timer); this.emit({status: 'conflict'});}
  }
  discardRecovery() {
    if (this.view.recovery) this.clearMatching(this.view.recovery.workingCopy);
    this.emit({recovery: undefined});
  }
  markCopied() {this.clearMatching(this.view.copy); this.emit({dirty: false, status: 'saved'});}
  freeze(error: unknown) {clearTimeout(this.timer); this.emit({status: 'conflict', error});}
  async loadLatest() {
    clearTimeout(this.timer);
    if (this.active) await this.active;
    clearTimeout(this.timer);
    const latest = await this.transport.load();
    this.clearMatching(this.view.copy);
    if (this.view.recovery) this.clearMatching(this.view.recovery.workingCopy);
    this.reconcile = false; this.sent = undefined;
    this.emit({content: latest, copy: editingFields(latest.workingCopy), dirty: false, recovery: undefined, error: undefined, status: 'saved'});
  }
  // Lifecycle mutations return a new revision. They must run after flush, with editor input locked.
  accept(content: EditableContent) {
    this.clearMatching(this.view.copy);
    this.emit({content, copy: editingFields(content.workingCopy), status: 'saved', dirty: false});
  }
  async reconnect() {this.reconcile = true; return this.save();}
  async save(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.active) {await this.active; return this.view.dirty ? this.save() : this.view.status === 'saved';}
    if (this.disposed || this.view.recovery || ['conflict', 'expired'].includes(this.view.status)) return false;
    if (!this.view.dirty && !this.reconcile) return true;
    if (!this.online()) {this.reconcile = true; this.emit({status: 'offline'}); return false;}
    this.active = this.perform();
    try {return await this.active;} finally {this.active = undefined;}
  }
  private async perform(): Promise<boolean> {
    try {
      if (this.reconcile) {
        const remote = await this.transport.load();
        if (this.disposed) return false;
        if (remote.revision !== this.view.content.revision) {
          if (this.sent && equal(editingFields(remote.workingCopy), this.sent.copy)) {
            const clean = this.generation === this.sent.generation;
            this.emit({content: remote, dirty: !clean, status: clean ? 'saved' : 'dirty'});
            if (clean) this.clearMatching(this.sent.copy); else this.persist();
          } else {this.emit({status: 'conflict', error: new Error('远端版本已变化，已暂停保存。请选择加载最新版或另存草稿。')}); return false;}
        }
        this.reconcile = false; this.sent = undefined;
      }
      if (!this.view.dirty) return true;
      const snapshot = {copy: editingFields(this.view.copy), revision: this.view.content.revision, generation: this.generation};
      this.sent = snapshot;
      this.emit({status: 'saving', error: undefined});
      const saved = await this.transport.save(snapshot.copy, snapshot.revision);
      if (this.disposed) return false;
      const clean = this.generation === snapshot.generation;
      // A save never promotes workingCopy to liveVersion, nor overwrites newer local input.
      const savedCopy = {...snapshot.copy, ...saved.workingCopy,
        ...(saved.workingCopy?.project ? {project: {...snapshot.copy.project, ...saved.workingCopy.project}} : {})};
      const content = {...this.view.content, ...saved, workingCopy: savedCopy};
      this.emit({content, copy: clean ? editingFields(savedCopy) : this.view.copy, dirty: !clean, status: clean ? 'saved' : 'dirty'});
      if (clean) this.clearMatching(snapshot.copy); else {this.persist(); this.schedule();}
      this.sent = undefined;
      return clean;
    } catch (error) {
      const status = (error as {status?: number})?.status;
      if (status === 409) this.emit({status: 'conflict', error});
      else if (status === 401) this.emit({status: 'expired', error});
      else if (!status || status >= 500) {this.reconcile = true; this.emit({status: this.online() ? 'uncertain' : 'offline', error});}
      else this.emit({status: 'error', error});
      return false;
    }
  }
  async flush(): Promise<boolean> {
    while (!this.disposed) {
      const success = await this.save();
      if (!this.view.dirty) return success;
      if (this.view.status !== 'dirty') return false;
    }
    return false;
  }
  dispose() {this.disposed = true; clearTimeout(this.timer); this.listeners.clear();}
}
