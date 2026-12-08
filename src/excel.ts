import { isWeight } from './snapshot';
import type { CarryType, GearCategory, GearItem, Priority } from './types';

const categoryMatchers: [GearCategory, RegExp][] = [
  ['雨具', /雨衣|雨裤|雨伞|雨披|雨罩/],
  ['睡眠', /睡袋|睡垫|枕|地席|帐篷|内帐|外帐|地钉|营钉|天幕|垫子|睡眠/],
  ['背负', /背包|腰包|胸包|登山包|随身包/],
  ['炊具', /锅|炉|餐具|筷|勺|杯|气罐|燃料|挡风板/],
  ['衣物', /衣|裤|袜|鞋|帽|手套|头巾|羽绒|护膝/],
  ['电子', /充电|电池|头灯|营灯|手电|相机|手机|线缆|数据线|GPS|导航/i],
  ['水粮', /水|粮|食品|饼|面包|米|巧克力|能量棒|牛肉|饮料|茶|咖啡/],
];

function infer(name: string): { category: GearCategory; carryType: CarryType } {
  const category = categoryMatchers.find(([, pattern]) => pattern.test(name))?.[0] ?? '杂物';
  if (/徒步鞋|登山鞋|越野鞋|登山杖|徒步杖|穿戴|手持/.test(name)) return { category, carryType: 'worn' };
  if ((category === '水粮' && !/水壶|水瓶|水袋|滤水|净水|水桶/.test(name))
      || (category === '炊具' && /气罐|燃料/.test(name))) return { category, carryType: 'consumable' };
  return { category, carryType: 'base' };
}

const priorityBySheet = new Map<string, Priority>([['常用', 'common'], ['可选', 'optional'], ['其他', 'other']]);
const nameHeaders = ['物品', '名称', '装备'];
const weightHeaders = ['质量/g', '重量/g', '质量(g)', '重量(g)', '质量', '重量'];
const normalizeHeader = (cell: unknown) => String(cell ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

function parseWeight(cell: unknown): number | null {
  if (cell == null || (typeof cell === 'string' && !cell.trim())) return null;
  if (typeof cell === 'number' && isWeight(cell)) return cell;
  if (typeof cell === 'string') {
    const match = /^(\d+(?:\.\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\.\d+)\s*(kg|g|千克|克)?$/i.exec(cell.normalize('NFKC').trim());
    if (match) {
      const weight = Number(match[1].replace(/,/g, '')) * (/kg|千克/i.test(match[2] ?? '') ? 1000 : 1);
      if (isWeight(weight)) return weight;
    }
  }
  throw new Error('质量应为非负数字，可留空表示待称重。');
}

export async function readExcel(file: File) {
  const { read, utils } = await import('xlsx');
  const book = read(await file.arrayBuffer(), { type: 'array', dense: true });
  const gears: GearItem[] = [];
  const warnings: string[] = [];
  let matchedSheets = 0;
  for (const name of book.SheetNames) {
    const sheet = book.Sheets[name];
    if (!sheet['!ref']) continue;
    const range = utils.decode_range(sheet['!ref']);
    const rows = utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null });
    const headerRow = rows.findIndex((row) => {
      const headers = row.map(normalizeHeader);
      return headers.some((cell) => nameHeaders.includes(cell)) && headers.some((cell) => weightHeaders.includes(cell));
    });
    if (headerRow < 0) {
      if (rows.some((row) => row.some((cell) => cell !== null))) warnings.push(`「${name}」未找到物品和质量表头。`);
      continue;
    }
    matchedSheets += 1;
    const headers = rows[headerRow].map(normalizeHeader);
    const nameColumn = headers.findIndex((cell) => nameHeaders.includes(cell));
    const weightColumn = headers.findIndex((cell) => weightHeaders.includes(cell));
    const noteColumn = headers.indexOf('备注');
    const priority = priorityBySheet.get(name.trim()) ?? 'other';
    for (let index = headerRow + 1; index < rows.length; index += 1) {
      const row = rows[index];
      const item = String(row[nameColumn] ?? '').trim();
      if (!item || /^(小计|合计|总计|总重|总质量)[:：]?$/.test(item)) continue;
      try {
        const weight = parseWeight(row[weightColumn]);
        const note = String(row[noteColumn] ?? '').trim() || undefined;
        gears.push({ id: crypto.randomUUID(), name: item, weight, note, priority, ...infer(item), updatedAt: Date.now() });
      } catch {
        warnings.push(`「${name}」第 ${range.s.r + index + 1} 行「${item}」的质量无效。`);
      }
    }
  }
  if (!matchedSheets) throw new Error('找不到「物品」和「质量/g」表头，请检查工作表。');
  if (!gears.length) throw new Error(`未识别到可导入的装备。${warnings[0] ?? ''}`);
  return { gears, warnings, matchedSheets };
}
