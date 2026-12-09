import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Backpack, CookingPot, Droplets, Flashlight, Minus, Package, Plus, Search, Shirt, Tent, Umbrella, X, type LucideIcon } from 'lucide-react';
import { CARRY_LABEL, CATEGORY_COLOR, formatWeight } from '../packing';
import { MAX_QUANTITY } from '../snapshot';
import type { CarryType, GearCategory, GearItem } from '../types';

export type RunAction = (action: () => Promise<unknown>, success?: string) => Promise<boolean>;

export function Dialog({ title, children, onClose, busy = false }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="sheet" aria-label={title} onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="sheet-heading">
      <h2>{title}</h2>
      <button className="icon-button" type="button" aria-label="关闭弹窗" onClick={onClose} disabled={busy}><X size={20} /></button>
    </div>
    <div className="sheet-body">{children}</div>
  </dialog>;
}

export function ActionForm({ children, submit, onClose, label = '保存', danger = false, disabled = false }: {
  children?: ReactNode;
  submit: (data: FormData) => Promise<unknown>;
  onClose: () => void;
  label?: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || disabled) return;
    const data = new FormData(event.currentTarget);
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await submit(data);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败，请重试。');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return <form onSubmit={send} className="form-stack">
    <fieldset disabled={busy} className="form-stack">{children}</fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="sheet-actions">
      <button type="button" className="button secondary" onClick={onClose} disabled={busy}>取消</button>
      <button type="submit" className={`button ${danger ? 'danger' : 'primary'}`} disabled={busy || disabled}>{busy ? '处理中…' : label}</button>
    </div>
  </form>;
}

export function ConfirmDialog({ title, children, onClose, submit, label = '确认', danger = false }: {
  title: string; children: ReactNode; onClose: () => void; submit: () => Promise<unknown>; label?: string; danger?: boolean;
}) {
  return <Dialog title={title} onClose={onClose}>
    <ActionForm submit={submit} onClose={onClose} label={label} danger={danger}>
      <div className="muted form-stack">{children}</div>
    </ActionForm>
  </Dialog>;
}

export function Empty({ icon: Icon, title, description, children }: {
  icon: LucideIcon; title: string; description?: string; children?: ReactNode;
}) {
  return <div className="empty-state">
    <span className="empty-icon" aria-hidden="true"><Icon size={25} strokeWidth={1.7} /></span>
    <h2>{title}</h2>
    {description && <p>{description}</p>}
    {children && <div className="empty-actions">{children}</div>}
  </div>;
}

export function SearchField({ value, onChange, placeholder = '搜索名称或备注' }: {
  value: string; onChange: (value: string) => void; placeholder?: string;
}) {
  return <div className="search-field">
    <Search size={19} aria-hidden="true" />
    <input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
    {value && <button type="button" className="icon-button" aria-label="清除搜索" onClick={() => onChange('')}><X size={17} /></button>}
  </div>;
}

const categoryIcons: Record<GearCategory, LucideIcon> = {
  背负: Backpack, 睡眠: Tent, 炊具: CookingPot, 衣物: Shirt,
  电子: Flashlight, 雨具: Umbrella, 水粮: Droplets, 杂物: Package,
};

export function CategoryIcon({ category }: { category: GearCategory }) {
  const Icon = categoryIcons[category];
  return <span className="category-icon" style={{ color: CATEGORY_COLOR[category] }} aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>;
}

export function Weight({ gear, quantity = 1, grams = false }: { gear: GearItem; quantity?: number; grams?: boolean }) {
  return gear.weight === null ? <span className="badge unknown">待称重</span> : <span className="numeric">{formatWeight(gear.weight * quantity, grams)}</span>;
}

export function CarryBadge({ type }: { type: CarryType }) {
  return <span className={`badge carry-${type}`}>{CARRY_LABEL[type]}</span>;
}

export function Quantity({ name, value, onChange }: {
  name: string; value: number; onChange: (delta: number) => void;
}) {
  return <div className="quantity" aria-label={`${name}数量`}>
    <button type="button" aria-label={`减少${name}数量`} disabled={value <= 1} onClick={() => onChange(-1)}><Minus size={15} /></button>
    <span className="numeric">{value}</span>
    <button type="button" aria-label={`增加${name}数量`} disabled={value >= MAX_QUANTITY} onClick={() => onChange(1)}><Plus size={15} /></button>
  </div>;
}

export const formText = (data: FormData, key: string) => String(data.get(key) ?? '').trim();
