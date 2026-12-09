import Dexie, { type Table } from 'dexie';
import { isQuantity } from '../snapshot';
import type { AppSnapshot, GearItem, GearKit, PackingPlan, PlanEntry } from '../types';

const GUEST = 'guest';

type Row<T> = T & { scope: string };
type ScopedKey = [scope: string, id: string];

export interface SyncMeta {
  scope: string;
  revision: number;
  syncedRevision: number;
  version: number;
  cloudUpdatedAt: number | null;
  snapshotUpdatedAt?: number;
}

export interface WorkspaceState {
  data: AppSnapshot;
  meta: SyncMeta;
}

export const isDirty = (meta: SyncMeta) => meta.revision !== meta.syncedRevision;
export const hasData = (data: AppSnapshot) => data.gears.length + data.kits.length + data.plans.length > 0;

class PackDatabase extends Dexie {
  gears!: Table<Row<GearItem>, ScopedKey>;
  kits!: Table<Row<GearKit>, ScopedKey>;
  plans!: Table<Row<PackingPlan>, ScopedKey>;
  meta!: Table<SyncMeta, string>;

  constructor() {
    super('packlite');
    this.version(1).stores({
      gears: '[scope+id], scope',
      kits: '[scope+id], scope',
      plans: '[scope+id], scope',
      meta: 'scope',
    });
  }
}

const db = new PackDatabase();
const tables = [db.gears, db.kits, db.plans, db.meta];

function unscoped<T>(rows: Row<T>[]): T[] {
  return rows.map(({ scope: _, ...row }) => row as T);
}

function sameMeta(current: SyncMeta, prior: SyncMeta) {
  return current.revision === prior.revision && current.syncedRevision === prior.syncedRevision
    && current.version === prior.version;
}

export class Workspace {
  private readonly scope: string;

  constructor(userId?: string) {
    this.scope = userId ? `account:${userId}` : GUEST;
  }

  private async readMeta(): Promise<SyncMeta> {
    return (await db.meta.get(this.scope)) ?? {
      scope: this.scope, revision: 0, syncedRevision: 0, version: 0, cloudUpdatedAt: null,
    };
  }

  private async readData(exportedAt = 0): Promise<AppSnapshot> {
    const [gears, kits, plans] = await Promise.all([
      db.gears.where('scope').equals(this.scope).toArray(),
      db.kits.where('scope').equals(this.scope).toArray(),
      db.plans.where('scope').equals(this.scope).toArray(),
    ]);
    return { schemaVersion: 1, exportedAt, gears: unscoped(gears), kits: unscoped(kits), plans: unscoped(plans) };
  }

  read(): Promise<WorkspaceState> {
    return db.transaction('r', tables, async () => {
      const meta = await this.readMeta();
      const data = await this.readData(meta.snapshotUpdatedAt ?? meta.cloudUpdatedAt ?? 0);
      return { data, meta };
    });
  }

  private write(operation: () => Promise<unknown>) {
    return db.transaction('rw', tables, async () => {
      await operation();
      const meta = await this.readMeta();
      await db.meta.put({ ...meta, revision: meta.revision + 1, snapshotUpdatedAt: Date.now() });
    });
  }

  private async replaceData(data: Pick<AppSnapshot, 'gears' | 'kits' | 'plans'>) {
    await db.gears.where('scope').equals(this.scope).delete();
    await db.kits.where('scope').equals(this.scope).delete();
    await db.plans.where('scope').equals(this.scope).delete();
    await db.gears.bulkAdd(data.gears.map((gear) => ({ ...gear, scope: this.scope })));
    await db.kits.bulkAdd(data.kits.map((kit) => ({ ...kit, scope: this.scope })));
    await db.plans.bulkAdd(data.plans.map((plan) => ({ ...plan, scope: this.scope })));
  }

  replace(data: AppSnapshot) {
    return this.write(() => this.replaceData(data));
  }

  addSample(data: AppSnapshot) {
    return this.write(async () => {
      if (hasData(await this.readData())) throw new Error('当前已有数据，可新建装备或导入自己的表格。');
      await this.replaceData(data);
    });
  }

  importGear(items: GearItem[]) {
    return this.write(() => db.gears.bulkAdd(items.map((gear) => ({ ...gear, scope: this.scope }))));
  }

  saveGear(gear: GearItem, isEditing: boolean) {
    return this.write(async () => {
      if (isEditing && !await db.gears.get([this.scope, gear.id])) throw new Error('该装备已被移除。');
      await db.gears.put({ ...gear, scope: this.scope, updatedAt: Date.now() });
    });
  }

  archiveGear(id: string, archived: boolean) {
    return this.write(async () => {
      if (!await db.gears.update([this.scope, id], { archived, updatedAt: Date.now() })) {
        throw new Error('该装备已被移除。');
      }
    });
  }

  deleteGear(id: string) {
    return this.write(async () => {
      const updatedAt = Date.now();
      await db.kits.where('scope').equals(this.scope).filter((kit) => kit.items.some((item) => item.gearId === id))
        .modify((kit) => { kit.items = kit.items.filter((item) => item.gearId !== id); kit.updatedAt = updatedAt; });
      await db.plans.where('scope').equals(this.scope).filter((plan) => plan.entries.some((entry) => entry.gearId === id))
        .modify((plan) => { plan.entries = plan.entries.filter((entry) => entry.gearId !== id); plan.updatedAt = updatedAt; });
      await db.gears.delete([this.scope, id]);
    });
  }

  private async checkGearReferences(items: GearKit['items']) {
    const gears = await db.gears.bulkGet(items.map((item) => [this.scope, item.gearId]));
    if (gears.some((gear) => !gear)) throw new Error('有装备已被移除，请重新选择。');
  }

  saveKit(kit: GearKit, isEditing: boolean) {
    return this.write(async () => {
      if (isEditing && !await db.kits.get([this.scope, kit.id])) throw new Error('该套装已被移除。');
      await this.checkGearReferences(kit.items);
      await db.kits.put({ ...kit, scope: this.scope, updatedAt: Date.now() });
    });
  }

  deleteKit(id: string) {
    return this.write(() => db.kits.delete([this.scope, id]));
  }

  createPlan(plan: PackingPlan) {
    return this.write(() => db.plans.add({ ...plan, scope: this.scope }));
  }

  updatePlan(id: string, update: (plan: PackingPlan) => void) {
    return this.write(async () => {
      const plan = await db.plans.get([this.scope, id]);
      if (!plan) throw new Error('该方案已被移除。');
      update(plan);
      await this.checkGearReferences(plan.entries);
      await db.plans.put({ ...plan, updatedAt: Date.now() });
    });
  }

  deletePlan(id: string) {
    return this.write(() => db.plans.delete([this.scope, id]));
  }

  duplicatePlan(id: string, newId: string) {
    return this.write(async () => {
      const plan = await db.plans.get([this.scope, id]);
      if (!plan) throw new Error('该方案已被移除。');
      const now = Date.now();
      const selected = await db.plans.where('scope').equals(this.scope).toArray();
      const names = new Set(selected.map((value) => value.name));
      let name = `${plan.name} 副本`;
      for (let copy = 2; names.has(name); copy += 1) name = `${plan.name} 副本 ${copy}`;
      await db.plans.add({
        ...plan, id: newId, name, createdAt: now, updatedAt: now,
        entries: plan.entries.map((entry) => ({ ...entry, checked: false })),
      });
    });
  }

  private addEntries(entries: PlanEntry[], additions: GearKit['items']) {
    const result = new Map(entries.map((entry) => [entry.gearId, entry]));
    for (const { gearId, quantity } of additions) {
      const existing = result.get(gearId);
      const total = (existing?.quantity ?? 0) + quantity;
      if (!isQuantity(total)) throw new Error('单项装备数量超出范围。');
      result.set(gearId, { ...existing, gearId, quantity: total, checked: false });
    }
    return [...result.values()];
  }

  addPlanGear(id: string, gearIds: string[]) {
    return this.updatePlan(id, (plan) => {
      plan.entries = this.addEntries(plan.entries, gearIds.map((gearId) => ({ gearId, quantity: 1 })));
    });
  }

  addPlanKit(id: string, kitId: string) {
    return db.transaction('rw', tables, async () => {
      const kit = await db.kits.get([this.scope, kitId]);
      if (!kit || kit.items.length === 0) throw new Error('该套装没有可添加的装备。');
      await this.updatePlan(id, (plan) => { plan.entries = this.addEntries(plan.entries, kit.items); });
    });
  }

  // A new cloud account can take ownership of the guest data once, atomically.
  adoptGuestData() {
    const guest = new Workspace();
    return db.transaction('rw', tables, async () => {
      const meta = await this.readMeta();
      if (meta.version !== 0 || meta.revision !== 0 || this.scope === GUEST) return;
      const guestData = await guest.readData();
      if (!hasData(guestData)) return;
      await this.replaceData(guestData);
      await guest.replaceData({ gears: [], kits: [], plans: [] });
      const snapshotUpdatedAt = Date.now();
      await db.meta.put({ ...meta, revision: 1, snapshotUpdatedAt });
      const guestMeta = await guest.readMeta();
      await db.meta.put({ ...guestMeta, revision: guestMeta.revision + 1, snapshotUpdatedAt });
    });
  }

  applyCloud(data: AppSnapshot, version: number, cloudUpdatedAt: number | null, prior: SyncMeta) {
    return db.transaction('rw', tables, async () => {
      const current = await this.readMeta();
      if (!sameMeta(current, prior)) return false;
      await this.replaceData(data);
      const revision = current.revision + 1;
      await db.meta.put({ ...current, version, cloudUpdatedAt, revision, syncedRevision: revision, snapshotUpdatedAt: data.exportedAt });
      return true;
    });
  }

  acknowledgeUpload(prior: SyncMeta, version: number, cloudUpdatedAt: number) {
    return db.transaction('rw', db.meta, async () => {
      const current = await this.readMeta();
      if (current.version !== prior.version || current.syncedRevision !== prior.syncedRevision) return false;
      const snapshotUpdatedAt = current.snapshotUpdatedAt ?? prior.cloudUpdatedAt ?? 0;
      await db.meta.put({ ...current, version, cloudUpdatedAt, syncedRevision: prior.revision, snapshotUpdatedAt });
      return true;
    });
  }
}
