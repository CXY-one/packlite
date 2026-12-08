import { useState } from 'react';
import { ChevronRight, Layers3, Trash2 } from 'lucide-react';
import { entryWeight, findGear, formatWeight, sortGear } from '../packing';
import { isQuantity } from '../snapshot';
import type { GearItem, GearKit } from '../types';
import { ActionForm, CategoryIcon, Dialog, formText, Quantity, SearchField, Weight } from './ui';

export function KitRow({ kit, gears, onClick }: { kit: GearKit; gears: Map<string, GearItem>; onClick: () => void }) {
  const unknown = kit.items.some((item) => gears.get(item.gearId)?.weight == null);
  return <button type="button" className="gear-row" onClick={onClick}>
    <span aria-hidden="true" className="category-icon"><Layers3 size={19} /></span>
    <span className="item-text"><strong>{kit.name}</strong><small>{kit.note || `${kit.items.reduce((total, item) => total + item.quantity, 0)} 件装备`}</small></span>
    <span className="item-weight"><span className="numeric">{formatWeight(entryWeight(kit.items, gears))}</span>{unknown && <span className="badge unknown">含待称重</span>}</span>
    <ChevronRight size={16} className="subtle" aria-hidden="true" />
  </button>;
}

export function KitEditor({ kit, gears, onClose, onSave, onDelete }: {
  kit?: GearKit; gears: GearItem[]; onClose: () => void; onSave: (kit: GearKit) => Promise<unknown>; onDelete: (kit: GearKit) => void;
}) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState(() => new Map(kit?.items.map(({ gearId, quantity }) => [gearId, quantity])));
  const entries = [...items].map(([gearId, quantity]) => ({ gearId, quantity }));
  const gearMap = new Map(gears.map((gear) => [gear.id, gear]));
  const visible = findGear(gears.filter((gear) => !gear.archived || items.has(gear.id)), query).sort(sortGear);
  function setQuantity(id: string, quantity: number) {
    setItems((current) => {
      const next = new Map(current);
      if (isQuantity(quantity)) next.set(id, quantity);
      else if (quantity === 0) next.delete(id);
      return next;
    });
  }
  return <Dialog title={kit ? '编辑套装' : '新增套装'} onClose={onClose}>
    <ActionForm onClose={onClose} submit={async (data) => {
      const name = formText(data, 'name');
      if (!name) throw new Error('请输入套装名称。');
      if (!entries.length) throw new Error('请选择至少一件装备。');
      await onSave({ id: kit?.id ?? crypto.randomUUID(), name, note: formText(data, 'note') || undefined, items: entries, updatedAt: Date.now() });
    }}>
      <label>套装名称<input name="name" defaultValue={kit?.name} placeholder="例如：炊具套装" required maxLength={120} /></label>
      <label>备注<input name="note" defaultValue={kit?.note} placeholder="可选" maxLength={500} /></label>
      <div className="selection-summary"><strong>选择装备</strong><span>{entries.length} 种 · {formatWeight(entryWeight(entries, gearMap))}
        {entries.some(({ gearId }) => gearMap.get(gearId)?.weight == null) && ' · 含待称重'}</span></div>
      <SearchField value={query} onChange={setQuery} />
      {visible.length ? <ul className="selection-list">{visible.map((gear) => {
        const quantity = items.get(gear.id) ?? 0;
        return <li key={gear.id} className="selection-row">
          <label>
            <input type="checkbox" aria-label={gear.name} checked={quantity > 0} onChange={(event) => setQuantity(gear.id, event.target.checked ? 1 : 0)} />
            <CategoryIcon category={gear.category} />
            <span className="item-text"><strong>{gear.name}</strong>{gear.note && <small>{gear.note}</small>}</span>
          </label>
          {quantity > 0 ? <Quantity name={gear.name} value={quantity} onChange={(delta) => setQuantity(gear.id, quantity + delta)} /> : <Weight gear={gear} />}
        </li>;
      })}</ul> : <p className="muted">{gears.length ? '没有匹配的装备。' : '先在单品管理中添加装备。'}</p>}
    </ActionForm>
    {kit && <div className="sheet-options"><button className="button text destructive" onClick={() => onDelete(kit)}><Trash2 size={17} />删除套装</button></div>}
  </Dialog>;
}
