export type CarryType = 'base' | 'consumable' | 'worn';
export type Priority = 'common' | 'optional' | 'other';
export type GearCategory = '背负' | '睡眠' | '炊具' | '衣物' | '电子' | '雨具' | '水粮' | '杂物';

export interface GearItem {
  id: string;
  name: string;
  weight: number | null;
  category: GearCategory;
  carryType: CarryType;
  priority: Priority;
  note?: string;
  archived?: boolean;
  updatedAt: number;
}

export interface GearKit {
  id: string;
  name: string;
  note?: string;
  items: { gearId: string; quantity: number }[];
  updatedAt: number;
}

export interface PlanEntry {
  gearId: string;
  quantity: number;
  checked: boolean;
  overrideCarryType?: CarryType;
}

export interface PackingPlan {
  id: string;
  name: string;
  note?: string;
  entries: PlanEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface AppSnapshot {
  schemaVersion: 1;
  exportedAt: number;
  gears: GearItem[];
  kits: GearKit[];
  plans: PackingPlan[];
}
