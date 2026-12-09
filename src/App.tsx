import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Archive, Check, Cloud, CloudOff, Route, WifiOff } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DataPage } from './components/data';
import { Library } from './components/library';
import { Plans } from './components/plans';
import { Dialog, type RunAction } from './components/ui';
import { Workspace } from './db';
import { sampleSnapshot } from './sample';
import { isSessionEvent, loadSession, saveSession, type Session } from './sync/api';
import { SyncEngine, type SyncState } from './sync/engine';

const tabs = [
  { id: 'plans', label: '打包方案', icon: Route },
  { id: 'library', label: '装备库', icon: Archive },
  { id: 'data', label: '同步与数据', icon: Cloud },
] as const;
type Tab = typeof tabs[number]['id'];

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [tab, setTab] = useState<Tab>('plans');
  useEffect(() => {
    function update(event: StorageEvent) {
      if (isSessionEvent(event)) setSession(loadSession());
    }
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  const changeSession = (value: Session | null) => {
    saveSession(value);
    setSession(value);
  };
  return <StorageBoundary>
    <Application key={session?.user.id ?? 'guest'} tab={tab} setTab={setTab} session={session} changeSession={changeSession} />
  </StorageBoundary>;
}

function Application({ tab, setTab, session, changeSession }: {
  tab: Tab; setTab: (tab: Tab) => void; session: Session | null; changeSession: (value: Session | null) => void;
}) {
  const workspace = useMemo(() => new Workspace(session?.user.id), [session?.user.id]);
  const local = useLiveQuery(() => workspace.read(), [workspace]);
  const [sync, setSync] = useState<SyncState>({ status: 'pending' });
  const [online, setOnline] = useState(() => navigator.onLine);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);
  const engine = useRef<SyncEngine | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>();
  const run = useCallback<RunAction>(async (action, success) => {
    function notify(message: string, error: boolean) {
      clearTimeout(noticeTimer.current);
      setNotice({ message, error });
      noticeTimer.current = setTimeout(() => setNotice(null), error ? 6200 : 3300);
    }
    try {
      await action();
      if (success) notify(success, false);
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : '操作失败，请重试。', true);
      return false;
    }
  }, []);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  useEffect(() => {
    const reconnect = () => { setOnline(true); engine.current?.online(); };
    const disconnect = () => { setOnline(false); engine.current?.offline(); };
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', disconnect);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', disconnect);
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    const current = new SyncEngine(workspace, session, setSync);
    engine.current = current;
    void current.run();
    return () => {
      current.stop();
      engine.current = null;
    };
  }, [workspace, session]);
  useEffect(() => {
    if (local) engine.current?.observe(local.meta);
  }, [local, session]);
  useEffect(() => {
    if (sync.conflict) setConflictOpen(true);
  }, [sync.conflict]);

  const navigate = (next: Tab) => { window.scrollTo(0, 0); setTab(next); };
  const example = () => void run(() => workspace.addSample(sampleSnapshot()), '已载入示例装备和方案');
  const connection = !online ? '离线使用' : session ? '账号已登录' : '本机模式';
  return <>
    <header className="app-header">
      <div className="app-header-inner">
        <a href="/" className="brand" onClick={(event) => { event.preventDefault(); navigate('plans'); }}>
          <img src="/icons/packlite.svg" alt="" width="38" height="38" />
          <span><strong>轻装算重</strong><small>PackLite</small></span>
        </a>
        <button className="connection" type="button" onClick={() => navigate('data')} aria-label={`${connection}，查看同步与数据`}>
          {!online ? <WifiOff size={15} /> : session ? <Cloud size={15} /> : <span className="connection-dot" />}{connection}
        </button>
      </div>
    </header>
    <main className="page" id="main-content">
      {!local ? <p className="loading" role="status">正在读取本机数据…</p>
        : tab === 'plans' ? <Plans workspace={workspace} data={local.data} run={run} loadExample={example} openLibrary={() => navigate('library')} />
        : tab === 'library' ? <Library workspace={workspace} data={local.data} run={run} />
        : <DataPage workspace={workspace} local={local} session={session} sync={sync} online={online} run={run}
          loadExample={example} signIn={changeSession} signOut={() => void run(async () => changeSession(null))}
          syncNow={() => void engine.current?.run()} openConflict={() => setConflictOpen(true)} />}
    </main>
    <nav className="bottom-nav" aria-label="主导航"><div>
      {tabs.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => navigate(id)}>
        <span><Icon size={21} strokeWidth={tab === id ? 2.25 : 1.75} /></span>{label}
      </button>)}
    </div></nav>
    {notice && <div className={`toast ${notice.error ? 'toast-error' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {!notice.error && <Check size={17} />}{notice.message}
    </div>}
    {conflictOpen && sync.conflict && <Dialog title="同步冲突" busy={sync.status === 'syncing'} onClose={() => setConflictOpen(false)}>
      <div className="form-stack">
        <p className="muted">云端已更新至版本 {sync.conflict.version}，请选一份数据继续同步。</p>
        {sync.status === 'pending' && <p className="muted" role="status">{online ? '等待自动重试同步。' : '联网后会自动重试同步。'}</p>}
        {sync.message && <p className="form-error" role="alert">{sync.message}</p>}
        <div className="conflict-actions">
          <button className="button secondary" disabled={sync.status === 'syncing'} onClick={() => void engine.current?.run('cloud')}><Cloud size={18} />保留云端（覆盖本地）</button>
          <button className="button primary" disabled={sync.status === 'syncing'} onClick={() => void engine.current?.run('local')}><CloudOff size={18} />以本地为准（覆盖云端）</button>
        </div>
      </div>
    </Dialog>}
  </>;
}

class StorageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (this.state.failed) return <main className="page"><div className="empty-state">
      <h1>暂时无法读取本机数据</h1><p>检查浏览器是否允许本站存储数据，然后重新加载。</p>
      <button className="button primary" onClick={() => window.location.reload()}>重新加载</button>
    </div></main>;
    return this.props.children;
  }
}
