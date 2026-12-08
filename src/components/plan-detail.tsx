import { useState } from 'react';
import { ArrowLeft, Backpack, Check, ClipboardCheck, Copy, Ellipsis, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { Workspace } from '../db';
import { CARRY_LABEL, CATEGORY_COLOR, formatWeight, getPlanStats, planAsText } from '../packing';
import { CARRY_TYPES, CATEGORIES, isQuantity } from '../snapshot';
import type { CarryType, GearItem, GearKit, PackingPlan, PlanEntry } from '../types';
import { PlanPicker } from './plan-picker';
import { CarryBadge, CategoryIcon, Dialog, Empty, Quantity, Weight, type RunAction } from './ui';

type Stats = ReturnType<typeof getPlanStats>;

export function PlanDetail({ plan, gears, kits, workspace, run, onBack, onActions, openLibrary }: {
  plan: PackingPlan; gears: Map<string, GearItem>; kits: GearKit[]; workspace: Workspace; run: RunAction;
  onBack: () => void; onActions: () => void; openLibrary: () => void;
}) {
  const [checkMode, setCheckMode] = useState(false);
  const [grams, setGrams] = useState(false);
  const [add, setAdd] = useState(false);
  const [copyFallback, setCopyFallback] = useState('');
  const stats = getPlanStats(plan.entries, gears);
  const update = (change: (current: PackingPlan) => void) => run(() => workspace.updatePlan(plan.id, change));
  const changeEntry = (gearId: string, change: (entry: PlanEntry) => void) => update((current) => {
    const entry = current.entries.find((item) => item.gearId === gearId);
    if (!entry) throw new Error('该装备已从方案移除。');
    change(entry);
  });
  async function copy() {
    const text = planAsText(plan, gears, grams);
    try {
      await navigator.clipboard.writeText(text);
      await run(async () => {}, '文字清单已复制');
    } catch {
      setCopyFallback(text);
    }
  }
  return <>
    <button className="button text back-link" onClick={onBack}><ArrowLeft size={17} />返回方案</button>
    <header className="page-heading detail-heading">
      <div><h1>{plan.name}</h1>{plan.note && <p>{plan.note}</p>}</div>
      <div className="heading-actions">
        <button className="icon-button bordered" aria-label="复制文字清单" title="复制文字清单" onClick={() => void copy()}><Copy size={19} /></button>
        <button className="icon-button bordered" aria-label="方案操作" onClick={onActions}><Ellipsis size={20} /></button>
      </div>
    </header>
    <Statistics stats={stats} grams={grams} toggleGrams={() => setGrams(!grams)} />
    <CategoryBreakdown stats={stats} grams={grams} />
    <div className="segmented" aria-label="打包模式">
      <button aria-pressed={!checkMode} onClick={() => setCheckMode(false)}><SlidersHorizontal size={16} />编辑配重</button>
      <button aria-pressed={checkMode} onClick={() => setCheckMode(true)}><ClipboardCheck size={17} />装包查漏</button>
    </div>
    {checkMode ? <div className="check-progress card">
      <div><strong>已装 {stats.checked} / {stats.quantity} 件</strong>
        <button className="button text" disabled={!stats.checked} onClick={() => void update((current) => {
          for (const entry of current.entries) entry.checked = false;
        })}>重置全部勾选</button></div>
      <progress aria-label="装包进度" max={stats.quantity || 1} value={stats.checked} />
    </div> : <div className="section-heading"><h2>装备清单 <span>{stats.quantity} 件</span></h2>
      <button className="button primary" onClick={() => setAdd(true)}><Plus size={18} />添加装备</button></div>}
    {!stats.quantity && <Empty icon={checkMode ? ClipboardCheck : Backpack} title="还没有加入装备"
      description={checkMode ? '先回到编辑配重添加装备。' : '可从装备库选择单品，也可以整套加入。'} />}
    {CATEGORIES.map((category) => {
      const entries = plan.entries.filter((entry) => gears.get(entry.gearId)?.category === category);
      if (!entries.length) return null;
      return <section className="plan-group" key={category} aria-label={`${category}清单`}>
        <div className="group-heading"><h3><span style={{ backgroundColor: CATEGORY_COLOR[category] }} />{category}</h3>
          <span>{formatWeight(stats.categories[category], grams)}</span></div>
        <ul className="card list-card">{entries.map((entry) => {
          const gear = gears.get(entry.gearId)!;
          return <li key={entry.gearId}>
            {checkMode ? <button className={`check-row ${entry.checked ? 'checked' : ''}`} type="button" aria-label={`${gear.name}，${entry.quantity}件`}
              aria-pressed={entry.checked} onClick={() => void changeEntry(entry.gearId, (item) => { item.checked = !item.checked; })}>
              <span className="check-box" aria-hidden="true">{entry.checked && <Check size={16} strokeWidth={3} />}</span>
              <span className="item-text"><strong>{gear.name}</strong><small>{gear.note ? `${gear.note} · ` : ''}× {entry.quantity}</small></span>
              <span className="item-weight"><Weight gear={gear} quantity={entry.quantity} grams={grams} /><CarryBadge type={entry.overrideCarryType ?? gear.carryType} /></span>
            </button> : <div className="plan-entry">
              <CategoryIcon category={gear.category} />
              <div className="item-text"><strong>{gear.name}</strong>{gear.note && <small>{gear.note}</small>}
                <select className={`carry-select carry-${entry.overrideCarryType ?? gear.carryType}`} aria-label={`${gear.name}背负类型`}
                  value={entry.overrideCarryType ?? ''} onChange={(event) => {
                    const value = event.target.value as CarryType | '';
                    void changeEntry(entry.gearId, (item) => { item.overrideCarryType = value || undefined; });
                  }}>
                  <option value="">{CARRY_LABEL[gear.carryType]}（默认）</option>
                  {CARRY_TYPES.filter((type) => type !== gear.carryType || entry.overrideCarryType === type)
                    .map((type) => <option key={type} value={type}>{CARRY_LABEL[type]}</option>)}
                </select>
              </div>
              <div className="entry-controls">
                <Weight gear={gear} quantity={entry.quantity} grams={grams} />
                <Quantity name={gear.name} value={entry.quantity} onChange={(delta) => void changeEntry(entry.gearId, (item) => {
                  if (isQuantity(item.quantity + delta)) { item.quantity += delta; item.checked = false; }
                })} />
              </div>
              <button className="icon-button subtle" aria-label={`从方案移除${gear.name}`} onClick={() => void update((current) => {
                current.entries = current.entries.filter((item) => item.gearId !== entry.gearId);
              })}><Trash2 size={17} /></button>
            </div>}
          </li>;
        })}</ul>
      </section>;
    })}
    {add && <PlanPicker gears={gears} kits={kits} onClose={() => setAdd(false)} openLibrary={openLibrary}
      addGear={(ids) => workspace.addPlanGear(plan.id, ids)} addKit={(id) => workspace.addPlanKit(plan.id, id)} />}
    {copyFallback && <Dialog title="文字清单" onClose={() => setCopyFallback('')}>
      <label className="form-stack">长按或选中下方文字复制<textarea className="copy-text" rows={10} readOnly value={copyFallback} onFocus={(event) => event.target.select()} /></label>
    </Dialog>}
  </>;
}

function Statistics({ stats, grams, toggleGrams }: { stats: Stats; grams: boolean; toggleGrams: () => void }) {
  const [amount, unit] = formatWeight(stats.total, grams).split(' ');
  return <section className="weight-summary" aria-label="重量汇总">
    <div className="summary-top">
      <button className="summary-main" type="button" onClick={toggleGrams} aria-label={`总重 ${amount} ${unit}，切换重量单位`} aria-pressed={grams}>
        <span>总重</span><strong className="numeric">{amount} <small>{unit}</small></strong>
      </button>
      <span className="summary-count">{stats.quantity} 件装备{stats.unknown > 0 && <span className="badge unknown">含 {stats.unknown} 件待称重</span>}</span>
    </div>
    <div className="summary-metrics">{CARRY_TYPES.map((type) => <div key={type}><span>{CARRY_LABEL[type]}</span><strong className="numeric">{formatWeight(stats.carry[type], grams)}</strong></div>)}</div>
  </section>;
}

function CategoryBreakdown({ stats, grams }: { stats: Stats; grams: boolean }) {
  if (!stats.total) return null;
  const categories = CATEGORIES.filter((category) => stats.categories[category] > 0);
  return <section className="card breakdown" aria-label="分类重量占比">
    <h2>分类重量占比</h2>
    <div className="stacked-bar" aria-hidden="true">{categories.map((category) => <span key={category}
      style={{ flexGrow: stats.categories[category], backgroundColor: CATEGORY_COLOR[category] }} />)}</div>
    <ul className="weight-legend">{categories.map((category) => <li key={category} title={`${category} ${formatWeight(stats.categories[category], grams)}`}>
      <span style={{ backgroundColor: CATEGORY_COLOR[category] }} aria-hidden="true" />{category} <strong>{Math.round(stats.categories[category] / stats.total * 100)}%</strong>
    </li>)}</ul>
  </section>;
}
