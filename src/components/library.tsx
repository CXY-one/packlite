import { useState } from 'react';
import { Archive, ArchiveRestore, Backpack, ChevronRight, Layers3, Plus, SearchX, Trash2 } from 'lucide-react';
import type { Workspace } from '../db';
import { CARRY_LABEL, findGear, PRIORITY_LABEL, sortGear } from '../packing';
import { CARRY_TYPES, CATEGORIES, isWeight, PRIORITIES } from '../snapshot';
import type { AppSnapshot, CarryType, GearCategory, GearItem, GearKit, Priority } from '../types';
import { KitEditor, KitRow } from './kits';
import { ActionForm, CarryBadge, CategoryIcon, ConfirmDialog, Dialog, Empty, formText, SearchField, Weight, type RunAction } from './ui';

type Editor = { kind: 'gear'; item?: GearItem } | { kind: 'kit'; item?: GearKit }
  | { kind: 'deleteGear'; item: GearItem } | { kind: 'deleteKit'; item: GearKit };

export function Library({ workspace, data, run }: { workspace: Workspace; data: AppSnapshot; run: RunAction }) {
  const [view, setView] = useState<'gear' | 'kit'>('gear');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GearCategory | 'all'>('all');
  const [priority, setPriority] = useState<Priority | 'all'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const close = () => setEditor(null);
  const gearView = view === 'gear';
  const gearMap = new Map(data.gears.map((item) => [item.id, item]));
  const visible = findGear(data.gears, query).filter((item) => (showArchived || !item.archived)
    && (category === 'all' || item.category === category) && (priority === 'all' || item.priority === priority)).sort(sortGear);
  const deletedGear = editor?.kind === 'deleteGear' ? editor.item : null;
  const linkedPlans = deletedGear ? data.plans.filter((plan) => plan.entries.some((entry) => entry.gearId === deletedGear.id)).length : 0;
  const linkedKits = deletedGear ? data.kits.filter((kit) => kit.items.some((entry) => entry.gearId === deletedGear.id)).length : 0;
  return <>
    <header className="page-heading">
      <div><h1>装备库</h1><p>{data.gears.filter((item) => !item.archived).length} 件装备 · {data.kits.length} 个套装</p></div>
      <button className="button primary" onClick={() => setEditor({ kind: view })}><Plus size={18} />{gearView ? '新增装备' : '新增套装'}</button>
    </header>
    <div className="segmented" aria-label="装备库视图">
      <button aria-pressed={gearView} onClick={() => setView('gear')}><Backpack size={16} />单品管理</button>
      <button aria-pressed={!gearView} onClick={() => setView('kit')}><Layers3 size={16} />套装管理</button>
    </div>
    {gearView ? <>
      <div className="library-filters">
        <SearchField value={query} onChange={setQuery} />
        <div className="chips" aria-label="装备分类">
          <button aria-pressed={category === 'all'} onClick={() => setCategory('all')}>全部分类</button>
          {CATEGORIES.map((value) => <button key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>{value}</button>)}
        </div>
        <div className="filter-line">
          <label className="inline-label">常用度
            <select value={priority} onChange={(event) => setPriority(event.target.value as Priority | 'all')}>
              <option value="all">全部</option>
              {PRIORITIES.map((value) => <option key={value} value={value}>{PRIORITY_LABEL[value]}</option>)}
            </select>
          </label>
          <label className="switch-label"><input type="checkbox" role="switch" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />显示已归档</label>
        </div>
      </div>
      {visible.length ? <ul className="card list-card">
        {visible.map((item) => <li key={item.id}>
          <button type="button" className="gear-row" aria-label={`编辑${item.name}${item.archived ? '，已归档' : ''}`} onClick={() => setEditor({ kind: 'gear', item })}>
            <CategoryIcon category={item.category} />
            <span className="item-text"><strong>{item.name}</strong>{item.note && <small>{item.note}</small>}{item.archived && <small>已归档</small>}</span>
            <span className="item-weight"><Weight gear={item} /><CarryBadge type={item.carryType} /></span>
            <ChevronRight size={16} className="subtle" aria-hidden="true" />
          </button>
        </li>)}
      </ul> : <Empty icon={data.gears.length ? SearchX : Backpack} title={data.gears.length ? '找不到匹配的装备' : '装备库还是空的'}
        description={data.gears.length ? '试试调整搜索或筛选条件。' : '添加背包、睡袋和其他随身装备。'} />}
    </> : data.kits.length ? <ul className="card list-card">
      {[...data.kits].sort((a, b) => b.updatedAt - a.updatedAt).map((kit) => <li key={kit.id}>
        <KitRow kit={kit} gears={gearMap} onClick={() => setEditor({ kind: 'kit', item: kit })} />
      </li>)}
    </ul> : <Empty icon={Layers3} title="还没有套装" description="把经常一起带的装备组合起来，打包时一次加入。" />}

    {editor?.kind === 'gear' && <GearEditor gear={editor.item} onClose={close} onSave={(value) => workspace.saveGear(value, Boolean(editor.item))}
      onArchive={async (value) => {
        if (await run(() => workspace.archiveGear(value.id, !value.archived), value.archived ? '已取消归档' : '装备已归档')) close();
      }} onDelete={(item) => setEditor({ kind: 'deleteGear', item })} />}
    {editor?.kind === 'kit' && <KitEditor kit={editor.item} gears={data.gears} onClose={close}
      onSave={(value) => workspace.saveKit(value, Boolean(editor.item))} onDelete={(item) => setEditor({ kind: 'deleteKit', item })} />}
    {deletedGear && <ConfirmDialog title="删除装备" label="删除装备" danger onClose={close} submit={() => workspace.deleteGear(deletedGear.id)}>
      <p>将永久删除「{deletedGear.name}」。{(linkedPlans > 0 || linkedKits > 0) && `它也将从关联的 ${linkedPlans} 个方案和 ${linkedKits} 个套装中移除。`}</p>
    </ConfirmDialog>}
    {editor?.kind === 'deleteKit' && <ConfirmDialog title="删除套装" label="删除套装" danger onClose={close} submit={() => workspace.deleteKit(editor.item.id)}>
      <p>将永久删除「{editor.item.name}」套装。</p>
    </ConfirmDialog>}
  </>;
}

function GearEditor({ gear, onClose, onSave, onArchive, onDelete }: {
  gear?: GearItem; onClose: () => void; onSave: (gear: GearItem) => Promise<unknown>;
  onArchive: (gear: GearItem) => Promise<void>; onDelete: (gear: GearItem) => void;
}) {
  return <Dialog title={gear ? '编辑装备' : '新增装备'} onClose={onClose}>
    <ActionForm onClose={onClose} submit={async (data) => {
      const name = formText(data, 'name');
      if (!name) throw new Error('请输入装备名称。');
      const grams = formText(data, 'weight');
      const weight = grams === '' ? null : Number(grams);
      if (weight !== null && !isWeight(weight)) throw new Error('请输入有效的非负重量。');
      await onSave({
        id: gear?.id ?? crypto.randomUUID(), name, weight, updatedAt: Date.now(), archived: gear?.archived,
        note: formText(data, 'note') || undefined, category: formText(data, 'category') as GearCategory,
        carryType: formText(data, 'carry') as CarryType, priority: formText(data, 'priority') as Priority,
      });
    }}>
      <label>装备名称<input name="name" defaultValue={gear?.name} placeholder="例如：羽绒睡袋" required maxLength={120} /></label>
      <div className="field-pair">
        <label>重量（g）<input name="weight" type="number" min="0" step="any" inputMode="decimal" defaultValue={gear?.weight ?? ''} placeholder="待称重可留空" /></label>
        <label>分类<select name="category" defaultValue={gear?.category ?? '杂物'}>{CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></label>
      </div>
      <div className="field-pair">
        <label>背负类型<select name="carry" defaultValue={gear?.carryType ?? 'base'}>{CARRY_TYPES.map((value) => <option key={value} value={value}>{CARRY_LABEL[value]}</option>)}</select></label>
        <label>常用度<select name="priority" defaultValue={gear?.priority ?? 'common'}>{PRIORITIES.map((value) => <option key={value} value={value}>{PRIORITY_LABEL[value]}</option>)}</select></label>
      </div>
      <label>备注 · 型号<input name="note" defaultValue={gear?.note} placeholder="品牌、型号或规格" maxLength={500} /></label>
    </ActionForm>
    {gear && <div className="sheet-options">
      <button type="button" className="button text" onClick={() => void onArchive(gear)}>{gear.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}{gear.archived ? '取消归档' : '归档装备'}</button>
      <button type="button" className="button text destructive" onClick={() => onDelete(gear)}><Trash2 size={17} />删除装备</button>
    </div>}
  </Dialog>;
}
