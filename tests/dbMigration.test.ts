import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { DB_NAME, DB_VERSION, getDB, resetDBConnection } from '../src/db/db';
import { ensureSeeded } from '../src/lib/seed';

describe('IndexedDB v1 → v2 升级', () => {
  it('旧库（v1）升级到 v2：保留已有学习数据，并新增 books / chat 表与教材索引', async () => {
    resetDBConnection();
    // 1) 模拟旧版本（v1）只创建了旧表，并有用户数据
    const oldDb = await openDB(DB_NAME, 1, {
      upgrade(db) {
        for (const name of ['profile', 'settings', 'knowledge', 'questions', 'attempts', 'reviews', 'tasks', 'formulas', 'notes', 'imageCards', 'images', 'papers', 'exams', 'weekly'] as const) {
          if (name === 'profile' || name === 'settings' || name === 'weekly') db.createObjectStore(name, name === 'weekly' ? { keyPath: 'id' } : undefined);
          else db.createObjectStore(name, { keyPath: 'id' });
        }
        db.createObjectStore('meta', { keyPath: 'key' });
      },
    });
    const oldProfile = { examType: 'math1', examDate: '2027-12-19', dailyMinutes: 120, weeklyDays: 6, selfAssessment: 'skipped', learnedChapterIds: [], material: '', targetScore: null, needsFoundation: false, paused: false, pauseNote: '', phase: 'auto', createdAt: 1, updatedAt: 1 };
    await oldDb.put('profile', oldProfile as never, 'profile');
    await oldDb.put('knowledge', { id: 'my-custom-kn', partId: 'gaoshu', title: '我的自定义知识点', order: 1, status: 'needs_review', concepts: '旧数据', conditions: '', note: '', nextAction: '', syllabus: { version: '', source: '', status: 'pending' }, createdAt: 1, updatedAt: 1 } as never);
    oldDb.close();

    // 2) 新版本打开同一个数据库（触发 v1 → v2 upgrade）
    resetDBConnection();
    const seeded = await ensureSeeded(1000);
    expect(seeded.seededNow).toBe(true);
    const db = await getDB();
    expect(db.version).toBe(DB_VERSION);
    expect(DB_VERSION).toBe(2);

    // 旧数据保留
    const profile = await db.get('profile', 'profile');
    expect(profile?.examDate).toBe('2027-12-19');
    const kn = await db.get('knowledge', 'my-custom-kn');
    expect(kn?.title).toBe('我的自定义知识点');

    // 新表与新数据
    const books = await db.getAll('books');
    expect(books.map((b) => b.id).sort()).toEqual(['q660-basic-2027', 'wu-basic-2026']);
    expect(db.objectStoreNames.contains('chat')).toBe(true);
    const chat = await db.getAll('chat');
    expect(chat.length).toBe(0);

    // 已有自定义知识点时不会用种子覆盖知识树
    const knowledge = await db.getAll('knowledge');
    expect(knowledge.some((k) => k.id === 'my-custom-kn')).toBe(true);
    // 题目/公式/解析卡等原本为空 → 种子补齐
    expect((await db.getAll('questions')).length).toBe(9);
    expect((await db.getAll('formulas')).length).toBe(4);
    expect((await db.getAll('imageCards')).length).toBe(1);
  });
});
