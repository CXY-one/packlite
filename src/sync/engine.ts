import { ApiError, fetchCloud, sendCloud, type CloudSnapshot, type Session } from './api';
import { isDirty, type SyncMeta, type Workspace, type WorkspaceState } from '../db';

export interface SyncState {
  status: 'pending' | 'syncing' | 'synced' | 'conflict' | 'expired' | 'error';
  conflict?: CloudSnapshot;
  message?: string;
}

type Mode = 'pull' | 'push' | 'cloud' | 'local';

export class SyncEngine {
  private lifecycle = new AbortController();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private needsPull = true;
  private retryMs = 5000;
  private retryAt = 0;
  private retryLocal = false;
  private state: SyncState = { status: 'pending' };

  constructor(private workspace: Workspace, private session: Session, private publish: (state: SyncState) => void) {}

  private get signal() { return this.lifecycle.signal; }

  private update(next: SyncState) {
    this.state = next;
    if (!this.signal.aborted) this.publish(next);
  }

  private clearTimer() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private queue(ms: number, mode: Mode = 'push') {
    this.clearTimer();
    const delay = Math.max(ms, this.retryAt - performance.now());
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.run(mode);
    }, delay);
  }

  observe(meta: SyncMeta) {
    if (this.state.conflict && !isDirty(meta) && meta.version >= this.state.conflict.version) {
      this.retryLocal = false;
      this.clearTimer();
      this.update({ status: navigator.onLine ? 'synced' : 'pending' });
      return;
    }
    if (this.signal.aborted || this.state.conflict || this.state.status === 'expired' || !isDirty(meta)) return;
    if (!this.running) this.update({ status: 'pending' });
    if (navigator.onLine) this.queue(2000);
  }

  online = () => {
    if (this.retryLocal) void this.run('local');
    else if (!this.state.conflict && this.state.status !== 'expired') void this.run('pull');
  };

  offline = () => {
    this.clearTimer();
    if (!this.state.conflict && this.state.status !== 'expired') this.update({ status: 'pending' });
  };

  stop() {
    this.clearTimer();
    this.lifecycle.abort();
  }

  private async push(local: WorkspaceState, force = false) {
    this.signal.throwIfAborted();
    const result = await sendCloud(this.session.token, local.data, local.meta.version, force, this.signal);
    this.signal.throwIfAborted();
    if (result.conflict) {
      this.update({ status: 'conflict', conflict: result.conflict });
      return;
    }
    await this.workspace.acknowledgeUpload(local.meta, result.saved.version, result.saved.updatedAt);
  }

  private async acceptCloud(cloud: CloudSnapshot, local: WorkspaceState) {
    this.signal.throwIfAborted();
    return this.workspace.applyCloud(cloud.data ?? {
      schemaVersion: 1, exportedAt: Date.now(), gears: [], kits: [], plans: [],
    }, cloud.version, cloud.updatedAt, local.meta);
  }

  private async pull() {
    const cloud = await fetchCloud(this.session.token, this.signal);
    this.signal.throwIfAborted();
    if (cloud.version === 0) await this.workspace.adoptGuestData();
    this.needsPull = false;
    while (!this.signal.aborted) {
      const local = await this.workspace.read();
      const dirty = isDirty(local.meta);
      if (dirty && cloud.data && cloud.updatedAt !== null && JSON.stringify(cloud.data) === JSON.stringify(local.data)) {
        if (await this.workspace.acknowledgeUpload(local.meta, cloud.version, cloud.updatedAt)) return;
        continue;
      }
      if (cloud.version === local.meta.version) {
        if (dirty) await this.push(local);
        return;
      }
      if (dirty || cloud.version < local.meta.version) {
        this.update({ status: 'conflict', conflict: cloud });
        return;
      }
      if (await this.acceptCloud(cloud, local)) return;
    }
  }

  private async execute(mode: Mode) {
    this.signal.throwIfAborted();
    if (mode === 'cloud') {
      const latest = await fetchCloud(this.session.token, this.signal);
      const local = await this.workspace.read();
      if (!await this.acceptCloud(latest, local)) throw new Error('本地数据刚刚更新，请重新确认覆盖。');
      this.needsPull = false;
      this.update({ status: 'syncing' });
    } else if (mode === 'local') {
      await this.push(await this.workspace.read(), true);
      this.needsPull = false;
      if (this.state.status === 'syncing') this.update({ status: 'syncing' });
    } else if (mode === 'pull' || this.needsPull) {
      await this.pull();
    } else {
      const local = await this.workspace.read();
      if (isDirty(local.meta)) await this.push(local);
    }
  }

  async run(mode: Mode = 'pull') {
    if (this.running || this.signal.aborted) return;
    const resolving = mode === 'local' || mode === 'cloud';
    if (this.state.conflict && !resolving) return;
    if (!navigator.onLine) {
      this.update({ status: this.state.conflict ? 'conflict' : 'pending', conflict: this.state.conflict, message: '当前离线，联网后可同步。' });
      return;
    }
    if (mode !== 'cloud' && performance.now() < this.retryAt) {
      this.queue(0, mode);
      return;
    }
    const previousConflict = this.state.conflict;
    this.retryLocal = false;
    this.clearTimer();
    this.running = true;
    this.update({ status: 'syncing', conflict: previousConflict });
    try {
      if (navigator.locks) {
        await navigator.locks.request(`packlite:sync:${this.session.user.id}`, { signal: this.signal }, () => this.execute(mode));
      } else {
        await this.execute(mode);
      }
      if (this.signal.aborted || this.state.conflict) return;
      this.retryMs = 5000;
      const { meta } = await this.workspace.read();
      const dirty = isDirty(meta);
      this.update({ status: dirty || !navigator.onLine ? 'pending' : 'synced' });
      if (dirty && navigator.onLine && !this.timer && !this.signal.aborted) this.queue(2000);
    } catch (cause) {
      if (this.signal.aborted) return;
      const message = cause instanceof TypeError ? '无法连接云端，数据已保存在本机。'
        : cause instanceof Error ? cause.message : '云同步失败，请重试。';
      if (cause instanceof ApiError && cause.status === 401) {
        this.update({ status: 'expired', message: '登录已过期，请重新登录。' });
      } else if (cause instanceof ApiError && cause.status === 429 && mode !== 'cloud') {
        this.retryAt = performance.now() + (cause.retryAfterMs ?? 3000);
        this.retryLocal = mode === 'local';
        this.update({ status: 'pending', conflict: previousConflict });
        if (navigator.onLine) this.queue(0, mode);
      } else if (previousConflict) {
        this.update({ status: 'conflict', conflict: previousConflict, message });
      } else {
        const mayRetry = cause instanceof TypeError || (cause instanceof ApiError && (cause.status >= 500 || cause.status === 429));
        this.update({ status: mayRetry ? 'pending' : 'error', message });
        if (mayRetry && navigator.onLine) {
          this.queue(this.retryMs, mode);
          this.retryMs = Math.min(this.retryMs * 2, 60_000);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
