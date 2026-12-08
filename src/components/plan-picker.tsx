import { useState } from 'react';
import { Backpack, Layers3, Plus } from 'lucide-react';
import { findGear, sortGear } from '../packing';
import type { GearItem, GearKit } from '../types';
import { KitRow } from './kits';
import { ActionForm, CategoryIcon, Dialog, Empty, SearchField, Weight } from './ui';

export function PlanPicker({ gears, kits, onClose, openLibrary, addGear, addKit }: {
  gears: Map<string, GearItem>; kits: GearKit[]; onClose: () => void; openLibrary: () => void;
  addGear: (ids: string[]) => Promise<unknown>; addKit: (id: string) => Promise<unknown>;
}) {
  const [kind, setKind] = useState<'gear' | 'kit'>('gear');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [kitId, setKitId] = useState<string | null>(null);
  const gearList = findGear([...gears.values()].filter((gear) => !gear.archived), query).sort(sortGear);
  const kitList = kits.filter((kit) => kit.items.length && `${kit.name} ${kit.note ?? ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const singles = kind === 'gear';
  const chosenKit = kits.find((kit) => kit.id === kitId);
  const label = singles ? `添加${selected.size ? ` ${selected.size} 件` : ''}` : '加入套装';
  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  return <Dialog title="添加装备" onClose={onClose}>
    <div className="segmented picker-tabs" aria-label="添加装备类型">
      <button aria-pressed={singles} onClick={() => { setKind('gear'); setQuery(''); }}><Backpack size={16} />单品</button>
      <button aria-pressed={!singles} onClick={() => { setKind('kit'); setQuery(''); }}><Layers3 size={16} />套装</button>
    </div>
    <ActionForm onClose={onClose} label={label} disabled={singles ? !selected.size : !chosenKit} submit={() => {
      if (singles && selected.size) return addGear([...selected]);
      if (!singles && chosenKit) return addKit(chosenKit.id);
      throw new Error('请先选择要加入的装备。');
    }}>
      <SearchField value={query} onChange={setQuery} placeholder={singles ? '搜索名称或备注' : '搜索套装'} />
      {singles ? gearList.length ? <ul className="selection-list">{gearList.map((gear) => <li key={gear.id} className="selection-row">
        <label>
          <input type="checkbox" aria-label={gear.name} checked={selected.has(gear.id)} onChange={() => toggle(gear.id)} />
          <CategoryIcon category={gear.category} />
          <span className="item-text"><strong>{gear.name}</strong>{gear.note && <small>{gear.note}</small>}</span>
        </label>
        <Weight gear={gear} />
      </li>)}</ul> : <Empty icon={Backpack} title={query ? '没有匹配的装备' : '暂无可用装备'}>
        {!query && <button className="button secondary" type="button" onClick={openLibrary}><Plus size={16} />前往装备库</button>}
      </Empty> : kitList.length ? <ul className="card list-card selection-list">{kitList.map((kit) =>
        <li key={kit.id} className={kitId === kit.id ? 'selected-kit' : ''}><KitRow kit={kit} gears={gears} onClick={() => setKitId(kit.id)} /></li>)}</ul>
      : <Empty icon={Layers3} title={query ? '没有匹配的套装' : '还没有可用套装'} />}
    </ActionForm>
  </Dialog>;
}
