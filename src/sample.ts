import type { AppSnapshot, CarryType, GearCategory, GearItem, Priority } from './types';

export function sampleSnapshot(): AppSnapshot {
  const now = Date.now();
  const gear = (name: string, weight: number | null, category: GearCategory, carryType: CarryType,
    priority: Priority, note: string): GearItem => ({
    id: crypto.randomUUID(), name, weight, category, carryType, priority, note, updatedAt: now,
  });
  const pack = gear('45 L 徒步背包', 985, '背负', 'base', 'common', '含腰带和胸扣');
  const tent = gear('双人帐篷', 1120, '睡眠', 'base', 'common', '含地钉和风绳');
  const bag = gear('羽绒睡袋', 530, '睡眠', 'base', 'common', '舒适温标 5 ℃');
  const pad = gear('充气睡垫', 380, '睡眠', 'base', 'common', 'R 值 3.2');
  const stove = gear('分体炉头', 71, '炊具', 'base', 'optional', '含收纳袋');
  const pot = gear('钛锅', 112, '炊具', 'base', 'common', '750 mL，含锅盖');
  const jacket = gear('轻量羽绒服', 284, '衣物', 'base', 'optional', '营地保暖层');
  const light = gear('头灯', 57, '电子', 'base', 'common', '含电池');
  const rain = gear('防水雨衣', null, '雨具', 'base', 'other', '称重时连收纳袋');
  const water = gear('饮用水', 500, '水粮', 'consumable', 'common', '每份 500 mL');
  const food = gear('路餐', 420, '水粮', 'consumable', 'common', '含两天补给');
  const poles = gear('碳纤维登山杖', 205, '杂物', 'worn', 'optional', '单支重量');
  return {
    schemaVersion: 1,
    exportedAt: now,
    gears: [pack, tent, bag, pad, stove, pot, jacket, light, rain, water, food, poles],
    kits: [
      { id: crypto.randomUUID(), name: '过夜睡眠套装', note: '帐篷、睡袋和睡垫', updatedAt: now,
        items: [tent, bag, pad].map(({ id }) => ({ gearId: id, quantity: 1 })) },
      { id: crypto.randomUUID(), name: '单人炊具套装', note: '炉头和钛锅', updatedAt: now,
        items: [stove, pot].map(({ id }) => ({ gearId: id, quantity: 1 })) },
    ],
    plans: [{ id: crypto.randomUUID(), name: '周末山野过夜', note: '两天一夜 · 林间营地', createdAt: now, updatedAt: now,
      entries: [pack, tent, bag, pad, stove, pot, jacket, light, rain, water, food, poles].map((item) => ({
        gearId: item.id, quantity: item === water ? 3 : item === poles ? 2 : 1, checked: false,
      })) }],
  };
}
