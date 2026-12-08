import { CATEGORIES } from './snapshot';
import type { CarryType, GearCategory, GearItem, PackingPlan, PlanEntry, Priority } from './types';

export const CATEGORY_COLOR: Record<GearCategory, string> = {
  背负: '#3b7153', 睡眠: '#7773a5', 炊具: '#bd734e', 衣物: '#9a674f',
  电子: '#54818f', 雨具: '#809649', 水粮: '#b5883f', 杂物: '#697879',
};

export const CARRY_LABEL: Record<CarryType, string> = { base: '基础背负', consumable: '消耗品', worn: '穿戴手持' };
export const PRIORITY_LABEL: Record<Priority, string> = { common: '常用', optional: '可选', other: '其他' };

export function formatWeight(weight: number, grams = false) {
  return !grams && weight >= 1000 ? `${(weight / 1000).toFixed(2)} kg` : `${Number(weight.toFixed(2))} g`;
}

export function sortGear(a: GearItem, b: GearItem) {
  const priority = { common: 0, optional: 1, other: 2 };
  return priority[a.priority] - priority[b.priority] || a.name.localeCompare(b.name, 'zh-CN');
}

export function findGear(gears: GearItem[], query: string) {
  const text = query.trim().toLocaleLowerCase();
  return gears.filter((gear) => `${gear.name} ${gear.note ?? ''}`.toLocaleLowerCase().includes(text));
}

export function entryWeight(items: { gearId: string; quantity: number }[], gears: Map<string, GearItem>) {
  return items.reduce((total, item) => total + (gears.get(item.gearId)?.weight ?? 0) * item.quantity, 0);
}

export function getPlanStats(entries: PlanEntry[], gears: Map<string, GearItem>) {
  const categories = Object.fromEntries(CATEGORIES.map((category) => [category, 0])) as Record<GearCategory, number>;
  const carry: Record<CarryType, number> = { base: 0, consumable: 0, worn: 0 };
  let total = 0;
  let quantity = 0;
  let checked = 0;
  let unknown = 0;
  for (const entry of entries) {
    const gear = gears.get(entry.gearId);
    quantity += entry.quantity;
    if (entry.checked) checked += entry.quantity;
    if (gear?.weight == null) {
      unknown += entry.quantity;
      continue;
    }
    const weight = gear.weight * entry.quantity;
    total += weight;
    carry[entry.overrideCarryType ?? gear.carryType] += weight;
    categories[gear.category] += weight;
  }
  return { total, quantity, checked, unknown, categories, carry };
}

export function planAsText(plan: PackingPlan, gears: Map<string, GearItem>, grams: boolean) {
  const stats = getPlanStats(plan.entries, gears);
  const lines = [plan.name, ...(plan.note ? [plan.note] : [])];
  for (const category of CATEGORIES) {
    const entries = plan.entries.filter((entry) => gears.get(entry.gearId)?.category === category);
    if (!entries.length) continue;
    lines.push('', `【${category}】`);
    for (const entry of entries) {
      const gear = gears.get(entry.gearId)!;
      const name = gear.note ? `${gear.name}（${gear.note}）` : gear.name;
      const weight = gear.weight === null ? '待称重' : formatWeight(gear.weight * entry.quantity, grams);
      lines.push(`${name} × ${entry.quantity} · ${weight} · ${CARRY_LABEL[entry.overrideCarryType ?? gear.carryType]}`);
    }
  }
  lines.push('', `共 ${stats.quantity} 件 · 总重 ${formatWeight(stats.total, grams)}`,
    `基础背负 ${formatWeight(stats.carry.base, grams)} · 消耗品 ${formatWeight(stats.carry.consumable, grams)} · 穿戴手持 ${formatWeight(stats.carry.worn, grams)}`);
  if (stats.unknown) lines.push(`含 ${stats.unknown} 件待称重`);
  return lines.join('\n');
}
