import { useLayoutEffect, useState } from 'react';
import { Copy, Ellipsis, Map as MapIcon, MapPin, Pencil, Plus, Route, Trash2 } from 'lucide-react';
import type { Workspace } from '../db';
import { formatWeight, getPlanStats } from '../packing';
import type { AppSnapshot, PackingPlan } from '../types';
import { PlanDetail } from './plan-detail';
import { ActionForm, ConfirmDialog, Dialog, Empty, formText, type RunAction } from './ui';

type Panel = { kind: 'create' } | { kind: 'edit' | 'actions' | 'delete'; plan: PackingPlan };

export function Plans({ workspace, data, run, loadExample, openLibrary }: {
  workspace: Workspace; data: AppSnapshot; run: RunAction; loadExample: () => void; openLibrary: () => void;
}) {
  const [id, setId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const current = data.plans.find((plan) => plan.id === id);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [current?.id]);
  const gears = new Map(data.gears.map((item) => [item.id, item]));
  const close = () => setPanel(null);
  async function duplicate(plan: PackingPlan) {
    const next = crypto.randomUUID();
    if (await run(() => workspace.duplicatePlan(plan.id, next), '已复制方案')) {
      close();
      setId(next);
    }
  }
  return <>
    {current ? <PlanDetail key={current.id} plan={current} gears={gears} kits={data.kits} workspace={workspace} run={run}
      onBack={() => setId(null)} onActions={() => setPanel({ kind: 'actions', plan: current })} openLibrary={openLibrary} /> : <>
      <header className="page-heading">
        <div><h1>打包方案</h1><p>{data.plans.length} 个行程方案</p></div>
        <button className="button primary" onClick={() => setPanel({ kind: 'create' })}><Plus size={18} />新建方案</button>
      </header>
      {data.plans.length ? <div className="plans-grid">
        {[...data.plans].sort((a, b) => b.updatedAt - a.updatedAt).map((plan) => {
          const stats = getPlanStats(plan.entries, gears);
          return <article className="plan-card" key={plan.id}>
            <button className="plan-open" aria-label={`打开方案 ${plan.name}`} onClick={() => setId(plan.id)}>
              <span className="plan-mark" aria-hidden="true"><Route size={22} strokeWidth={1.8} /></span>
              <span className="plan-card-title">{plan.name}</span>
              {plan.note && <span className="plan-card-note"><MapPin size={14} aria-hidden="true" />{plan.note}</span>}
              <span className="plan-metrics">
                <span><small>总重</small><strong className="numeric">{formatWeight(stats.total)}</strong></span>
                <span><small>基础背负</small><strong className="numeric">{formatWeight(stats.carry.base)}</strong></span>
                <span><small>件数</small><strong className="numeric">{stats.quantity}</strong></span>
              </span>
              {stats.unknown > 0 && <span className="badge unknown">含 {stats.unknown} 件待称重</span>}
            </button>
            <button className="icon-button plan-more" aria-label={`${plan.name}方案操作`} onClick={() => setPanel({ kind: 'actions', plan })}><Ellipsis size={20} /></button>
          </article>;
        })}
      </div> : <Empty icon={MapIcon} title="还没有打包方案" description="为下一次行程挑选装备，出发前按清单装包。">
        {!data.gears.length && !data.kits.length && <button className="button secondary" onClick={loadExample}>载入示例方案</button>}
      </Empty>}
    </>}
    {(panel?.kind === 'create' || panel?.kind === 'edit') && <PlanEditor key={panel.kind} plan={panel.kind === 'edit' ? panel.plan : undefined} onClose={close}
      save={async (name, note) => {
        if (panel.kind === 'edit') {
          await workspace.updatePlan(panel.plan.id, (plan) => { plan.name = name; plan.note = note; });
        } else {
          const now = Date.now();
          const planId = crypto.randomUUID();
          await workspace.createPlan({ id: planId, name, note, entries: [], createdAt: now, updatedAt: now });
          setId(planId);
        }
      }} />}
    {panel?.kind === 'actions' && <Dialog title={panel.plan.name} onClose={close}>
      <div className="action-list">
        <button onClick={() => setPanel({ kind: 'edit', plan: panel.plan })}><Pencil size={18} />编辑名称和备注</button>
        <button onClick={() => void duplicate(panel.plan)}><Copy size={18} />复制方案</button>
        <button className="destructive" onClick={() => setPanel({ kind: 'delete', plan: panel.plan })}><Trash2 size={18} />删除方案</button>
      </div>
    </Dialog>}
    {panel?.kind === 'delete' && <ConfirmDialog title="删除方案" label="删除方案" onClose={close} danger submit={async () => {
      await workspace.deletePlan(panel.plan.id);
      if (id === panel.plan.id) setId(null);
    }}><p>将永久删除「{panel.plan.name}」及该方案的装包记录。</p></ConfirmDialog>}
  </>;
}

function PlanEditor({ plan, onClose, save }: {
  plan?: PackingPlan; onClose: () => void; save: (name: string, note?: string) => Promise<unknown>;
}) {
  return <Dialog title={plan ? '编辑方案' : '新建方案'} onClose={onClose}>
    <ActionForm onClose={onClose} label={plan ? '保存' : '创建方案'} submit={(data) => {
      const name = formText(data, 'name');
      if (!name) throw new Error('请输入方案名称。');
      return save(name, formText(data, 'note') || undefined);
    }}>
      <label>方案名称<input name="name" defaultValue={plan?.name} placeholder="例如：周末山野过夜" required maxLength={120} /></label>
      <label>路线备注<textarea name="note" defaultValue={plan?.note} placeholder="路线、天数、预计气温等" rows={3} maxLength={1000} /></label>
    </ActionForm>
  </Dialog>;
}
