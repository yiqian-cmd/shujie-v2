import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  Attempt,
  BookChatMessage,
  BookRecord,
  ExamAttempt,
  FormulaCard,
  ImageCard,
  KnowledgeNode,
  Note,
  Paper,
  Profile,
  Question,
  ReviewItem,
  Settings,
  StoredImage,
  Task,
  WeeklyReview,
} from '../types';

export const DB_NAME = 'shujie-workbench';
export const DB_VERSION = 2;

export interface ShujieDB extends DBSchema {
  profile: { key: string; value: Profile };
  settings: { key: string; value: Settings };
  knowledge: { key: string; value: KnowledgeNode; indexes: { by_part: string; by_parent: string } };
  questions: { key: string; value: Question; indexes: { by_created: number; by_knowledge: string; by_source: string } };
  attempts: { key: string; value: Attempt; indexes: { by_question: string; by_finished: number; by_mode: string } };
  reviews: { key: string; value: ReviewItem; indexes: { by_due: string; by_question: string } };
  tasks: { key: string; value: Task; indexes: { by_date: string; by_question: string } };
  formulas: { key: string; value: FormulaCard; indexes: { by_due: string } };
  notes: { key: string; value: Note; indexes: { by_updated: number; by_kind: string; by_question: string } };
  imageCards: { key: string; value: ImageCard; indexes: { by_created: number } };
  images: { key: string; value: StoredImage; indexes: { by_created: number } };
  papers: { key: string; value: Paper; indexes: { by_created: number } };
  exams: { key: string; value: ExamAttempt; indexes: { by_paper: string } };
  weekly: { key: string; value: WeeklyReview };
  books: { key: string; value: BookRecord; indexes: { by_created: number } };
  chat: { key: string; value: { id: string; messages: BookChatMessage[] } };
  meta: { key: string; value: { key: string; value: unknown } };
}

let dbPromise: Promise<IDBPDatabase<ShujieDB>> | null = null;
let blockedHandler: ((kind: 'blocked' | 'blocking') => void) | null = null;

/**
 * IndexedDB 版本升级被其它标签页阻塞时（典型场景：旧版本标签页仍开着旧数据库连接），
 * 通知界面显示明确指引；本页若持有挡住别人的连接，则主动关闭并刷新。
 */
export function setDbBlockedHandler(fn: ((kind: 'blocked' | 'blocking') => void) | null): void {
  blockedHandler = fn;
}

export function getDB(): Promise<IDBPDatabase<ShujieDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ShujieDB>(DB_NAME, DB_VERSION, {
      blocked() {
        blockedHandler?.('blocked');
      },
      blocking() {
        // 本页的旧连接挡住了其他标签页的数据库升级：关闭连接并刷新到新版本
        blockedHandler?.('blocking');
        const p = dbPromise;
        dbPromise = null;
        p?.then((db) => {
          try {
            db.close();
          } catch {
            /* ignore */
          }
        }).catch(() => undefined);
        if (typeof window !== 'undefined') {
          setTimeout(() => {
            try {
              window.location.reload();
            } catch {
              /* ignore */
            }
          }, 150);
        }
      },
      upgrade(db) {
        if (!db.objectStoreNames.contains('profile')) db.createObjectStore('profile');
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('knowledge')) {
          const s = db.createObjectStore('knowledge', { keyPath: 'id' });
          s.createIndex('by_part', 'partId');
          s.createIndex('by_parent', 'parentId');
        }
        if (!db.objectStoreNames.contains('questions')) {
          const s = db.createObjectStore('questions', { keyPath: 'id' });
          s.createIndex('by_created', 'createdAt');
          s.createIndex('by_knowledge', 'knowledgeIds', { multiEntry: true });
          s.createIndex('by_source', 'sourceKind');
        }
        if (!db.objectStoreNames.contains('attempts')) {
          const s = db.createObjectStore('attempts', { keyPath: 'id' });
          s.createIndex('by_question', 'questionId');
          s.createIndex('by_finished', 'finishedAt');
          s.createIndex('by_mode', 'mode');
        }
        if (!db.objectStoreNames.contains('reviews')) {
          const s = db.createObjectStore('reviews', { keyPath: 'id' });
          s.createIndex('by_due', 'dueDate');
          s.createIndex('by_question', 'questionId');
        }
        if (!db.objectStoreNames.contains('tasks')) {
          const s = db.createObjectStore('tasks', { keyPath: 'id' });
          s.createIndex('by_date', 'date');
          s.createIndex('by_question', 'questionId');
        }
        if (!db.objectStoreNames.contains('formulas')) {
          const s = db.createObjectStore('formulas', { keyPath: 'id' });
          s.createIndex('by_due', 'dueDate');
        }
        if (!db.objectStoreNames.contains('notes')) {
          const s = db.createObjectStore('notes', { keyPath: 'id' });
          s.createIndex('by_updated', 'updatedAt');
          s.createIndex('by_kind', 'kind');
          s.createIndex('by_question', 'questionId');
        }
        if (!db.objectStoreNames.contains('imageCards')) {
          const s = db.createObjectStore('imageCards', { keyPath: 'id' });
          s.createIndex('by_created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('images')) {
          const s = db.createObjectStore('images', { keyPath: 'id' });
          s.createIndex('by_created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('papers')) {
          const s = db.createObjectStore('papers', { keyPath: 'id' });
          s.createIndex('by_created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('exams')) {
          const s = db.createObjectStore('exams', { keyPath: 'id' });
          s.createIndex('by_paper', 'paperId');
        }
        if (!db.objectStoreNames.contains('weekly')) db.createObjectStore('weekly', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('books')) {
          const s = db.createObjectStore('books', { keyPath: 'id' });
          s.createIndex('by_created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('chat')) db.createObjectStore('chat', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

// 测试用：重置连接
export function resetDBConnection(): void {
  dbPromise = null;
}

export async function dbGetAll<T>(store: string): Promise<T[]> {
  const db = await getDB();
  return (await db.getAll(store as never)) as T[];
}

export async function dbGet<T>(store: string, key: string): Promise<T | undefined> {
  const db = await getDB();
  return (await db.get(store as never, key)) as T | undefined;
}

export async function dbPut<T>(store: string, value: T, key?: string): Promise<void> {
  const db = await getDB();
  if (key !== undefined) await db.put(store as never, value as never, key as never);
  else await db.put(store as never, value as never);
}

export async function dbDelete(store: string, key: string): Promise<void> {
  const db = await getDB();
  await db.delete(store as never, key as never);
}

export async function dbClear(store: string): Promise<void> {
  const db = await getDB();
  await db.clear(store as never);
}

export async function dbGetProfile(): Promise<Profile | undefined> {
  return dbGet<Profile>('profile', 'profile');
}

export async function dbPutProfile(profile: Profile): Promise<void> {
  await dbPut('profile', profile, 'profile');
}

export async function dbGetSettings(): Promise<Settings | undefined> {
  return dbGet<Settings>('settings', 'settings');
}

export async function dbPutSettings(settings: Settings): Promise<void> {
  await dbPut('settings', settings, 'settings');
}

// 软删除/恢复工具
export async function softDelete<T extends { id: string; deletedAt?: number }>(store: string, id: string): Promise<void> {
  const db = await getDB();
  const rec = (await db.get(store as never, id)) as T | undefined;
  if (!rec) return;
  rec.deletedAt = Date.now();
  await db.put(store as never, rec as never);
}

export async function restoreRecord<T extends { id: string; deletedAt?: number }>(store: string, id: string): Promise<void> {
  const db = await getDB();
  const rec = (await db.get(store as never, id)) as T | undefined;
  if (!rec) return;
  delete rec.deletedAt;
  await db.put(store as never, rec as never);
}

// 存储失败提示：统一包装写入
export async function safeWrite<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const value = await fn();
    return { ok: true, value };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

export async function estimateStorage(): Promise<{ usage?: number; quota?: number }> {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return { usage: est.usage, quota: est.quota };
    }
  } catch {
    // 某些浏览器在隐私模式下会拒绝
  }
  return {};
}
