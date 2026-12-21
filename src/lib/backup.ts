import type {
  BackupFile,
  DataCollection,
  Profile,
  Settings,
} from '../types';
import { BACKUP_FORMAT, BACKUP_SCHEMA_VERSION, DATA_COLLECTIONS } from '../types';
import { getDB } from '../db/db';
import { defaultSettings } from './seed';
import { parseIntervals } from './schedule';

const STORE_TO_COLLECTION: Record<DataCollection, string> = {
  profile: 'profile',
  settings: 'settings',
  knowledge: 'knowledge',
  questions: 'questions',
  attempts: 'attempts',
  reviews: 'reviews',
  tasks: 'tasks',
  formulas: 'formulas',
  notes: 'notes',
  imageCards: 'imageCards',
  images: 'images',
  papers: 'papers',
  exams: 'exams',
  weekly: 'weekly',
  books: 'books',
  chat: 'chat',
};

export const COLLECTION_LABEL: Record<DataCollection, string> = {
  profile: '备考档案',
  settings: '设置（不含 API Key）',
  knowledge: '知识树',
  questions: '题目',
  attempts: '作答记录',
  reviews: '复习计划',
  tasks: '任务',
  formulas: '公式卡',
  notes: '笔记',
  imageCards: '图片解析卡',
  images: '图片（纸笔解答/拍照）',
  papers: '套卷',
  exams: '套卷作答记录',
  weekly: '周复盘',
  books: '教材索引（武忠祥基础篇 / 660）',
  chat: '书本定位对话记录',
};

// 导出完整备份：绝不包含 API Key（Key 只在内存 / 用户主动选择时存于 localStorage，且不在任何 store 中）
export async function exportBackup(options: { includeImages?: boolean } = {}): Promise<BackupFile> {
  const db = await getDB();
  const data: Partial<Record<DataCollection, unknown>> = {};
  for (const col of DATA_COLLECTIONS) {
    if (col === 'images' && !options.includeImages) continue;
    const store = STORE_TO_COLLECTION[col];
    if (col === 'profile') {
      const p = await db.get('profile', 'profile');
      if (p) data.profile = p;
      continue;
    }
    if (col === 'settings') {
      const s = await db.get('settings', 'settings');
      if (s) {
        // 再次防御：即使未来有人把 key 塞进 settings，也不导出
        const { apiKey: _apiKey, api_key: _api_key, ...safe } = s as Settings & { apiKey?: unknown; api_key?: unknown };
        data.settings = safe;
      }
      continue;
    }
    if (col === 'chat') {
      const rec = await db.get('chat', 'main');
      data.chat = rec ?? { messages: [] };
      continue;
    }
    const all = await db.getAll(store as never);
    data[col] = all;
  }
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: '数阶 · 数学一备考工作台',
    includesImages: !!options.includeImages,
    data,
  };
}

export function backupToJson(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

export function backupFilename(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `shujie-backup-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

export interface RestoreOptions {
  collections: DataCollection[];
  mode: 'replace' | 'merge';
  /** 是否用备份中的 profile/settings 覆盖本地 */
  overwriteProfile?: boolean;
  overwriteSettings?: boolean;
}

function collectionItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return [value];
  return [];
}

// 恢复/选择性导入。先全部校验再由调用方执行，失败不写入任何数据。
export async function restoreBackup(backup: BackupFile, options: RestoreOptions): Promise<{ imported: Record<string, number> }> {
  const db = await getDB();
  const imported: Record<string, number> = {};
  // 预检：确保所有选中集合的键完整，避免写入一半失败
  const plan: { store: string; items: Record<string, unknown>[] }[] = [];
  for (const col of options.collections) {
    const store = STORE_TO_COLLECTION[col];
    if (!store) continue;
    const raw = backup.data[col];
    if (raw === undefined) continue;
    if (col === 'profile' || col === 'settings') {
      if (!options.overwriteProfile && col === 'profile') continue;
      if (!options.overwriteSettings && col === 'settings') continue;
      const items = collectionItems(raw) as Record<string, unknown>[];
      for (const item of items) {
        if (!item || typeof item !== 'object') throw new Error(`${COLLECTION_LABEL[col]} 数据格式错误`);
        if (col === 'settings') {
          const { apiKey: _a, api_key: _b, ...safe } = item;
          plan.push({ store: 'settings', items: [normalizeImportedSettings(safe as unknown as Partial<Settings>) as unknown as Record<string, unknown>] });
        } else {
          plan.push({ store: 'profile', items: [item] });
        }
      }
      continue;
    }
    if (col === 'chat') {
      const messages = (raw as { messages?: unknown }).messages;
      if (!Array.isArray(messages)) throw new Error('书本定位对话记录格式错误（应为 {messages:[...]}）');
      plan.push({ store: 'chat', items: [{ id: 'main', messages }] });
      continue;
    }
    const items = raw as Record<string, unknown>[];
    if (!Array.isArray(items)) throw new Error(`${COLLECTION_LABEL[col]} 不是数组`);
    for (const it of items) {
      if (!it || typeof it !== 'object' || typeof (it as { id?: unknown }).id !== 'string') {
        throw new Error(`${COLLECTION_LABEL[col]} 中存在缺少 id 的记录`);
      }
    }
    plan.push({ store, items });
  }
  for (const step of plan) {
    if (options.mode === 'replace') {
      if (step.store !== 'profile' && step.store !== 'settings') await db.clear(step.store as never);
    }
    for (const item of step.items) {
      if (step.store === 'profile') await db.put('profile', item as unknown as Profile, 'profile');
      else if (step.store === 'settings') await db.put('settings', item as unknown as Settings, 'settings');
      else await db.put(step.store as never, item as never);
    }
    imported[step.store] = (imported[step.store] ?? 0) + step.items.length;
  }
  return { imported };
}

export function normalizeImportedSettings(raw: Partial<Settings> | undefined): Settings {
  const base = defaultSettings();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    ai: { ...base.ai, ...(raw.ai ?? {}) },
    intervals: { ...base.intervals, ...(raw.intervals ?? {}) },
    seeded: true,
  };
}

export { STORE_TO_COLLECTION };
