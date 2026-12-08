import type { AppSnapshot, CarryType, GearCategory, GearItem, GearKit, PackingPlan, PlanEntry, Priority } from './types';

export const CATEGORIES = ['背负', '睡眠', '炊具', '衣物', '电子', '雨具', '水粮', '杂物'] as const satisfies readonly GearCategory[];
export const CARRY_TYPES = ['base', 'consumable', 'worn'] as const satisfies readonly CarryType[];
export const PRIORITIES = ['common', 'optional', 'other'] as const satisfies readonly Priority[];
export const MAX_QUANTITY = 1_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNote(value: unknown) {
  return value === undefined || typeof value === 'string';
}

function isTimestamp(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

export function isWeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}

export function isQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= MAX_QUANTITY;
}

function isCarryType(value: unknown): value is CarryType {
  return CARRY_TYPES.some((type) => type === value);
}

function isGear(value: unknown): value is GearItem {
  return isRecord(value) && isName(value.id) && isName(value.name)
    && (value.weight === null || isWeight(value.weight))
    && CATEGORIES.some((category) => category === value.category)
    && PRIORITIES.some((priority) => priority === value.priority)
    && isCarryType(value.carryType) && isNote(value.note)
    && (value.archived === undefined || typeof value.archived === 'boolean')
    && isTimestamp(value.updatedAt);
}

function isKitItem(value: unknown): value is GearKit['items'][number] {
  return isRecord(value) && isName(value.gearId) && isQuantity(value.quantity);
}

function isEntry(value: unknown): value is PlanEntry {
  return isRecord(value) && typeof value.checked === 'boolean'
    && (value.overrideCarryType === undefined || isCarryType(value.overrideCarryType)) && isKitItem(value);
}

function isKit(value: unknown): value is GearKit {
  return isRecord(value) && isName(value.id) && isName(value.name) && isNote(value.note)
    && Array.isArray(value.items) && value.items.every(isKitItem) && isTimestamp(value.updatedAt);
}

function isPlan(value: unknown): value is PackingPlan {
  return isRecord(value) && isName(value.id) && isName(value.name) && isNote(value.note)
    && Array.isArray(value.entries) && value.entries.every(isEntry) && isTimestamp(value.createdAt)
    && isTimestamp(value.updatedAt);
}

export function snapshotError(value: unknown): string | null {
  if (!isRecord(value) || value.schemaVersion !== 1) return '备份版本不受支持，需要 schemaVersion 为 1。';
  if (!isTimestamp(value.exportedAt)) return '备份导出时间无效。';
  if (!Array.isArray(value.gears) || !value.gears.every(isGear)) return '装备的名称、重量或分类等字段无效。';
  if (!Array.isArray(value.kits) || !value.kits.every(isKit)) return '套装字段或装备数量无效。';
  if (!Array.isArray(value.plans) || !value.plans.every(isPlan)) return '方案字段或装备数量无效。';

  const gearIds = new Set(value.gears.map((gear) => gear.id));
  const kitIds = new Set(value.kits.map((kit) => kit.id));
  const planIds = new Set(value.plans.map((plan) => plan.id));
  if (gearIds.size !== value.gears.length || kitIds.size !== value.kits.length || planIds.size !== value.plans.length) {
    return '备份中存在重复的装备、套装或方案编号。';
  }

  for (const entries of [...value.kits.map((kit) => kit.items), ...value.plans.map((plan) => plan.entries)]) {
    const ids = new Set(entries.map((entry) => entry.gearId));
    if (ids.size !== entries.length) return '同一套装或方案中存在重复装备。';
    if ([...ids].some((id) => !gearIds.has(id))) return '套装或方案引用了备份中不存在的装备。';
  }
  return null;
}

export function parseSnapshot(value: unknown): AppSnapshot {
  const error = snapshotError(value);
  if (error) throw new Error(error);
  return value as AppSnapshot;
}
