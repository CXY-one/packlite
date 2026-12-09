import { useRef, useState, type ChangeEvent } from 'react';
import { ChevronRight, Cloud, CloudOff, Database, Download, FileJson, FileSpreadsheet, FlaskConical, LogOut, RefreshCw } from 'lucide-react';
import { hasData, type Workspace, type WorkspaceState } from '../db';
import { readExcel } from '../excel';
import { formatWeight, PRIORITY_LABEL } from '../packing';
import { parseSnapshot } from '../snapshot';
import { authenticate, type Session } from '../sync/api';
import type { SyncState } from '../sync/engine';
import type { AppSnapshot } from '../types';
import { Turnstile } from './turnstile';
import { ActionForm, ConfirmDialog, Dialog, formText, type RunAction } from './ui';

const statusLabels: Record<SyncState['status'], string> = {
  pending: '待同步', syncing: '同步中', synced: '已同步', conflict: '存在同步冲突', expired: '登录已过期', error: '同步失败',
};
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

type Import = { kind: 'json'; data: AppSnapshot } | { kind: 'xlsx'; data: Awaited<ReturnType<typeof readExcel>> };
type AuthMode = 'login' | 'register';
const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim();

export function DataPage({ workspace, local, session, sync, online, run, loadExample, signIn, signOut, syncNow, openConflict }: {
  workspace: Workspace; local: WorkspaceState; session: Session | null; sync: SyncState; online: boolean;
  run: RunAction; loadExample: () => void; signIn: (session: Session) => void; signOut: () => void;
  syncNow: () => void; openConflict: () => void;
}) {
  const [mode, setMode] = useState<AuthMode | null>(null);
  const [pending, setPending] = useState<Import | null>(null);
  const [reading, setReading] = useState(false);
  const jsonInput = useRef<HTMLInputElement>(null);
  const xlsxInput = useRef<HTMLInputElement>(null);
  const cloudUpdated = local.meta.cloudUpdatedAt;
  const status = !online && sync.status === 'pending' ? '离线待同步' : statusLabels[sync.status];
  const closeImport = () => setPending(null);
  async function handleFile(event: ChangeEvent<HTMLInputElement>, kind: Import['kind']) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setReading(true);
    try {
      await run(async () => {
        if (kind === 'json') {
          let raw: unknown;
          try { raw = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
          catch { throw new Error('该文件不是有效的 JSON 备份。'); }
          setPending({ kind, data: parseSnapshot(raw) });
        } else {
          if (!/\.xlsx$/i.test(file.name)) throw new Error('请选择 .xlsx 工作簿。');
          setPending({ kind, data: await readExcel(file) });
        }
      });
    } finally {
      setReading(false);
    }
  }
  async function download() {
    const { data } = await workspace.read();
    const exportedAt = Date.now();
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...data, exportedAt }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `packlite-${new Date(exportedAt).toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <>
    <header className="page-heading"><div><h1>同步与数据</h1></div></header>
    <section className="card data-card" aria-label="云同步账号">
      <div className="data-heading">
        <span className="category-icon">{online ? <Cloud size={22} /> : <CloudOff size={22} />}</span>
        <div><h2>{session ? session.user.username : '云同步账号'}</h2><p>{session ? '云同步' : '当前为纯本地模式，数据保存在本机浏览器中。'}</p></div>
        {session && <span className={`badge sync-status ${sync.status === 'conflict' || sync.status === 'expired' ? 'unknown' : ''}`} role="status">{status}</span>}
      </div>
      {session ? <>
        <dl className="account-meta"><div><dt>云端版本</dt><dd className="numeric">{sync.conflict?.version ?? local.meta.version}</dd></div>
          <div><dt>最近同步</dt><dd>{cloudUpdated ? dateFormat.format(cloudUpdated) : '尚无记录'}</dd></div></dl>
        {sync.message && <p className="sync-message muted">{sync.message}</p>}
        <div className="data-actions">
          {sync.status === 'expired' ? <button className="button primary" onClick={() => setMode('login')}>重新登录</button>
            : sync.conflict ? <button className="button primary" onClick={openConflict}>处理同步冲突</button>
            : <button className="button primary" disabled={!online || sync.status === 'syncing'} onClick={syncNow}><RefreshCw size={17} />立即同步</button>}
          <button className="button secondary" onClick={signOut}><LogOut size={17} />退出登录</button>
        </div>
      </> : <div className="data-actions"><button className="button primary" onClick={() => setMode('login')}>登录</button>
        <button className="button secondary" onClick={() => setMode('register')}>注册</button></div>}
    </section>
    <section className="data-section" aria-label="本地数据管理">
      <div className="section-heading"><h2>本地数据</h2><span className="muted data-count"><Database size={15} />{local.data.gears.length} 件装备 · {local.data.kits.length} 个套装 · {local.data.plans.length} 个方案</span></div>
      <div className="card data-list">
        <DataAction icon={Download} title="导出 JSON 备份" note="下载装备、套装与打包方案" onClick={() => void run(download)} />
        <DataAction icon={FileJson} title="导入 JSON 备份" note="用备份恢复当前数据" disabled={reading} onClick={() => jsonInput.current?.click()} />
        <DataAction icon={FileSpreadsheet} title="导入 Excel" note="从 .xlsx 工作簿批量添加装备" disabled={reading} onClick={() => xlsxInput.current?.click()} />
        {!hasData(local.data) && <DataAction icon={FlaskConical} title="载入轻量示例装备" note="体验装备、套装与打包方案" onClick={loadExample} />}
      </div>
      <input hidden type="file" accept=".json,application/json" ref={jsonInput} onChange={(event) => void handleFile(event, 'json')} />
      <input hidden type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ref={xlsxInput} onChange={(event) => void handleFile(event, 'xlsx')} />
    </section>
    {mode && <Dialog title={mode === 'login' ? '登录云同步' : '注册云同步账号'} onClose={() => setMode(null)}>
      <AccountForm key={mode} mode={mode} username={session?.user.username} online={online} signIn={signIn} onClose={() => setMode(null)} />
    </Dialog>}
    {pending?.kind === 'json' && <ConfirmDialog title="恢复 JSON 备份" onClose={closeImport} label="覆盖并恢复" danger
      submit={() => run(() => workspace.replace(pending.data), '已恢复备份').then((ok) => { if (!ok) throw new Error('无法写入本地备份。'); })}>
      <p>备份包含 {pending.data.gears.length} 件装备、{pending.data.kits.length} 个套装和 {pending.data.plans.length} 个方案。恢复后将覆盖当前数据。</p>
      {session && <p>恢复内容会在联网时同步到此账号。</p>}
    </ConfirmDialog>}
    {pending?.kind === 'xlsx' && <ConfirmDialog title="确认导入 Excel" onClose={closeImport} label={`导入 ${pending.data.gears.length} 件`}
      submit={() => run(() => workspace.importGear(pending.data.gears), `已导入 ${pending.data.gears.length} 件装备`)
        .then((ok) => { if (!ok) throw new Error('无法导入装备。'); })}>
      <p>从 {pending.data.matchedSheets} 个工作表识别到 {pending.data.gears.length} 件装备，其中 {pending.data.gears.filter((gear) => gear.weight === null).length} 件待称重。</p>
      <ul className="preview-list">{pending.data.gears.slice(0, 5).map((gear) => <li key={gear.id}><span>{gear.name}</span><span>{PRIORITY_LABEL[gear.priority]} · {gear.weight === null ? '待称重' : formatWeight(gear.weight, true)}</span></li>)}</ul>
      {pending.data.warnings.length > 0 && <details><summary>查看 {pending.data.warnings.length} 条导入提示</summary>
        <ul className="import-warnings">{pending.data.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
    </ConfirmDialog>}
  </>;
}

function AccountForm({ mode, username, online, signIn, onClose }: {
  mode: AuthMode; username?: string; online: boolean; signIn: (session: Session) => void; onClose: () => void;
}) {
  const [turnstileToken, setToken] = useState<string | null>(null);
  const [challenge, setChallenge] = useState(0);
  const registering = mode === 'register';

  return <ActionForm label={registering ? '注册' : '登录'} onClose={onClose}
    disabled={registering && (!turnstileToken || !online)} submit={async (data) => {
      try {
        signIn(await authenticate(mode, {
          username: formText(data, 'username'),
          password: String(data.get('password') ?? ''),
          ...(registering && { inviteCode: String(data.get('inviteCode') ?? ''), turnstileToken: turnstileToken ?? undefined }),
        }));
      } finally {
        if (registering) {
          setToken(null);
          setChallenge((value) => value + 1);
        }
      }
    }}>
    <label>用户名<input name="username" autoComplete="username" defaultValue={username} required minLength={3} maxLength={32} /></label>
    <label>密码<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} required minLength={8} maxLength={128} /></label>
    {registering && <>
      <label>邀请码<input name="inviteCode" type="password" autoComplete="off" maxLength={300} placeholder="启用邀请注册时填写" /></label>
      {turnstileSiteKey ? <Turnstile key={challenge} siteKey={turnstileSiteKey} onToken={setToken} />
        : <p className="form-error" role="status">人机验证尚未配置，暂时无法注册。</p>}
      {!online && <p className="muted" role="status">请联网后注册。</p>}
    </>}
    <p className="muted">{registering ? '新账号首次同步时，本机访客数据会移入该账号。' : '登录后会打开此账号在本机的装备库。'}</p>
  </ActionForm>;
}

function DataAction({ icon: Icon, title, note, disabled, onClick }: {
  icon: typeof Download; title: string; note: string; disabled?: boolean; onClick: () => void;
}) {
  return <button className="data-row" onClick={onClick} disabled={disabled}>
    <span className="category-icon" aria-hidden="true"><Icon size={18} /></span>
    <span className="item-text"><strong>{title}</strong><small>{note}</small></span><ChevronRight size={17} className="subtle" aria-hidden="true" />
  </button>;
}
