import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDB, resetDBConnection, dbGetProfile, dbPutProfile } from '../src/db/db';
import { ensureSeeded, clearAllData, DEFAULT_PROFILE, defaultSettings } from '../src/lib/seed';
import { getQuestions, getReviews, getTasks, getAttempts, putAttempt, putReview, putTask, putQuestion, getNotes, putNote } from '../src/db/repo';
import { buildDayPlan } from '../src/lib/plan';
import { applySchedule, createReviewItem } from '../src/lib/schedule';
import { exportBackup, restoreBackup, backupToJson, STORE_TO_COLLECTION } from '../src/lib/backup';
import { validateBackupFile } from '../src/lib/validate';
import { BACKUP_FORMAT, DATA_COLLECTIONS, type Attempt, type BackupFile, type Profile, type Question, type ReviewItem } from '../src/types';

const today = '2026-12-20';

async function resetDatabase() {
  const db = await getDB();
  for (const store of ['profile', 'settings', 'knowledge', 'questions', 'attempts', 'reviews', 'tasks', 'formulas', 'notes', 'imageCards', 'images', 'papers', 'exams', 'weekly', 'meta'] as const) {
    await db.clear(store);
  }
}

describe('核心流程（IndexedDB 集成）', () => {
  beforeAll(async () => {
    resetDBConnection();
    await resetDatabase();
    await ensureSeeded(1000);
  });

  afterAll(async () => {
    await clearAllData();
  });

  it('A：首次使用自动写入示例数据（题目、知识树、公式卡）', async () => {
    const db = await getDB();
    expect((await db.getAll('knowledge')).length).toBeGreaterThan(20);
    const questions = await getQuestions();
    expect(questions.length).toBe(9);
    expect(questions.every((q) => q.sourceKind === 'demo' && q.verifyStatus === 'pending')).toBe(true);
    expect((await db.getAll('formulas')).length).toBe(4);
    const books = await db.getAll('books');
    expect(books.map((b) => b.id).sort()).toEqual(['q660-basic-2027', 'wu-basic-2026']);
    expect(books.every((b) => b.chapters.length === 12)).toBe(true);
    const settings = await db.get('settings', 'settings');
    expect(settings?.seeded).toBe(true);
    expect(settings?.ai.rememberKey).toBe(false);
  });

  it('A：建立档案 → 生成今日任务（标准日/忙碌日）', async () => {
    const profile: Profile = { ...DEFAULT_PROFILE, examDate: '2027-12-25', createdAt: 1000, updatedAt: 1000 };
    await dbPutProfile(profile);
    const db = await getDB();
    const [knowledge, questions, reviews, formulas, tasks] = await Promise.all([
      db.getAll('knowledge'), db.getAll('questions'), db.getAll('reviews'), db.getAll('formulas'), db.getAll('tasks'),
    ]);
    const settings = defaultSettings();
    const standard = buildDayPlan({ date: today, mode: 'standard', profile, settings, knowledge, questions, reviews, formulas, tasks, now: 2000 });
    expect(standard.created.length).toBeGreaterThan(0);
    // 保存今日任务，供后续测试使用
    for (const t of standard.created) await putTask(t);
    const types = standard.created.map((t) => t.type);
    expect(types).toContain('formula_recall');
    expect(types).toContain('new_learning');
    expect(types).toContain('basic_practice');
    expect(types).toContain('daily_review');
    // 新知识优先选择“不定积分”之前的未学章节（按章节顺序），只验证不越界
    expect(standard.created.every((t) => t.date === today && !t.done)).toBe(true);

    // 忙碌日只保留重要复习，不生成新知识点/基础题/综合题
    const busy = buildDayPlan({ date: today, mode: 'busy', profile, settings, knowledge, questions, reviews, formulas, tasks: [], now: 2000 });
    const busyTypes = busy.created.map((t) => t.type);
    expect(busyTypes).not.toContain('new_learning');
    expect(busyTypes).not.toContain('basic_practice');
    expect(busyTypes).not.toContain('comprehensive_practice');
    expect(busyTypes).toContain('daily_review');

    // 第二次生成不会重复创建相同任务
    const again = buildDayPlan({ date: today, mode: 'standard', profile, settings, knowledge, questions, reviews, formulas, tasks: standard.created, now: 3000 });
    expect(again.created.every((t) => !standard.created.some((x) => x.type === t.type && x.questionId === t.questionId && x.formulaId === t.formulaId && x.knowledgeIds.join() === t.knowledgeIds.join()))).toBe(true);
  });

  it('A/B/C：同一题两次作答分别保留；看解析后理解不计独立完成并重置间隔', async () => {
    const questions = await getQuestions();
    const q = questions.find((x) => x.id === 'demo-gs-indef-1')!;
    const baseAttempt: Attempt = {
      id: 'att-1', questionId: q.id, questionVersion: q.version, mode: 'first', startedAt: 1000, finishedAt: 2000,
      elapsedMs: 1000, activeMs: 900, pausedMs: 100, answer: 'x e^x', imageIds: [], hintLevelUsed: 0, sawSolution: false,
      status: 'independent', autoGrade: 'incorrect', autoGradeNote: '错误', selfVerdict: 'incorrect',
      errorCauses: ['不会选择方法', '公式记错'], tooLong: false, note: '选错 u', createdAt: 2000,
    };
    await putAttempt(baseAttempt);

    const review: ReviewItem = createReviewItem(q, 'rev-1', 2000, '首次做错');
    const afterFirst = applySchedule(review, { question: q, attempt: baseAttempt, review, intervals: { basic: [1, 3, 7, 14, 30], comprehensive: [1, 3, 7, 14, 30], formula: [1, 3, 7, 14, 30] } }, review.id, 2500);
    await putReview(afterFirst);
    expect(afterFirst.stage).toBe(0);
    expect(afterFirst.lapses).toBe(1);
    expect(afterFirst.lastResult).toBe('incorrect');

    const secondAttempt: Attempt = {
      ...baseAttempt, id: 'att-2', mode: 'retry', finishedAt: 5000, answer: '(x-1)e^x+C', autoGrade: 'correct', autoGradeNote: '一致',
      status: 'after_solution', sawSolution: true, hintLevelUsed: 3, selfVerdict: 'correct', note: '看了解析后理解',
    };
    await putAttempt(secondAttempt);
    const afterSecond = applySchedule(afterFirst, { question: q, attempt: secondAttempt, review: afterFirst, intervals: { basic: [1, 3, 7, 14, 30], comprehensive: [1, 3, 7, 14, 30], formula: [1, 3, 7, 14, 30] } }, afterFirst.id, 5500);
    await putReview(afterSecond);

    const attempts = (await getAttempts()).filter((a) => a.questionId === q.id);
    expect(attempts).toHaveLength(2);
    expect(attempts.map((a) => a.id).sort()).toEqual(['att-1', 'att-2']);
    // “看解析后理解”不计为独立做对：调度重置，且 lapses 增加
    expect(afterSecond.stage).toBe(0);
    expect(afterSecond.lapses).toBe(2);
    expect(afterSecond.lastResult).toBe('correct');
    expect(afterSecond.lastReason).toContain('不计为独立完成');
    // 旧作答不被覆盖，保留各自的题目版本与状态
    expect(attempts.find((a) => a.id === 'att-1')!.status).toBe('independent');
    expect(attempts.find((a) => a.id === 'att-2')!.status).toBe('after_solution');
    expect(attempts.find((a) => a.id === 'att-2')!.hintLevelUsed).toBe(3);
  });

  it('A：任务与笔记保存后可重新读取', async () => {
    const tasks = await getTasks();
    expect(tasks.length).toBeGreaterThan(0);
    const t = { ...tasks[0], title: '今日复盘（测试）', done: true, doneAt: 4000 };
    await putTask(t);
    expect((await getTasks()).find((x) => x.id === t.id)!.done).toBe(true);
    await putNote({ id: 'note-1', kind: 'mistake', title: '易错清单', content: '分部积分漏写 C', createdAt: 1, updatedAt: 2 });
    expect((await getNotes()).some((n) => n.id === 'note-1')).toBe(true);
  });

  it('E/I：导出完整备份不含 API Key；清空后可完整恢复', async () => {
    // 模拟 settings 中混入 Key 的情况，导出时也必须剔除
    const db = await getDB();
    const settings = (await db.get('settings', 'settings'))!;
    await db.put('settings', { ...settings, apiKey: 'sk-should-not-export' } as never, 'settings');

    const backup = await exportBackup({ includeImages: true });
    const json = backupToJson(backup);
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.schemaVersion).toBe(1);
    expect(json).not.toContain('sk-should-not-export');
    expect(json).not.toMatch(/"apiKey"\s*:/i);
    expect(validateBackupFile(backup).ok).toBe(true);

    const before = {
      questions: (await getQuestions()).length,
      attempts: (await getAttempts()).length,
      reviews: (await getReviews()).length,
      tasks: (await getTasks()).length,
      notes: (await getNotes()).length,
      knowledge: (await db.getAll('knowledge')).length,
    };

    await clearAllData();
    expect(await dbGetProfile()).toBeUndefined();
    expect((await getQuestions()).length).toBe(0);

    const restore = await restoreBackup(backup, {
      collections: [...DATA_COLLECTIONS],
      mode: 'replace',
      overwriteProfile: true,
      overwriteSettings: true,
    });
    expect(restore.imported.questions).toBe(before.questions);

    const after = {
      questions: (await getQuestions()).length,
      attempts: (await getAttempts()).length,
      reviews: (await getReviews()).length,
      tasks: (await getTasks()).length,
      notes: (await getNotes()).length,
      knowledge: (await db.getAll('knowledge')).length,
    };
    expect(after).toEqual(before);
    expect((await dbGetProfile())?.examDate).toBe('2027-12-25');
    // 恢复后的设置里不应有 Key
    const restoredSettings = await db.get('settings', 'settings');
    expect(JSON.stringify(restoredSettings)).not.toContain('sk-should-not-export');
    expect(restoredSettings?.seeded).toBe(true);
  });

  it('D：恢复失败时不修改旧数据（预检在任何写入之前）', async () => {
    const notesBefore = await getNotes();
    const backup = (await exportBackup()) as BackupFile;
    const broken: BackupFile = {
      ...backup,
      data: {
        ...backup.data,
        notes: [{ id: 'note-new', kind: 'mistake', title: '新笔记', content: '不应写入', createdAt: 1, updatedAt: 2 }],
        questions: [{ stem: '缺少 id 的记录' } as unknown as Question],
      },
    };
    await expect(
      restoreBackup(broken, { collections: ['notes', 'questions'], mode: 'merge' }),
    ).rejects.toThrow();
    const notesAfter = await getNotes();
    expect(notesAfter.map((n) => n.id)).toEqual(notesBefore.map((n) => n.id));
    expect(notesAfter.some((n) => n.id === 'note-new')).toBe(false);
  });

  it('A：重复的示例题被修改后，旧作答仍保留版本号', async () => {
    const q = (await getQuestions()).find((x) => x.id === 'demo-gs-limit-1')!;
    const updated: Question = {
      ...q,
      stem: q.stem + '（修订）',
      version: q.version + 1,
      history: [...(q.history ?? []), { version: q.version, stem: q.stem, answer: q.answer, solution: q.solution, changedAt: 9999, note: '测试' }],
      updatedAt: 9999,
    };
    await putQuestion(updated);
    const stored = (await getQuestions()).find((x) => x.id === q.id)!;
    expect(stored.version).toBe(2);
    expect(stored.history?.[0].stem).toBe(q.stem);
  });
});

describe('忙碌日与复习积压', () => {
  it('到期复习过多时减少新任务，且不把全部积压一次性塞入当天', async () => {
    await resetDatabase();
    await ensureSeeded(1000);
    const db = await getDB();
    const questions = await getQuestions();
    const profile: Profile = { ...DEFAULT_PROFILE, examDate: '2027-12-25', dailyMinutes: 120, createdAt: 1, updatedAt: 1 };
    const now = 5000;
    // 为 9 道题都建立逾期复习
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const r: ReviewItem = { ...createReviewItem(q, `rev-b-${i}`, now), dueDate: '2026-12-18', manual: false };
      await putReview(r);
    }
    const reviews = await getReviews();
    const plan = buildDayPlan({
      date: today, mode: 'standard', profile, settings: defaultSettings(),
      knowledge: await db.getAll('knowledge'), questions, reviews, formulas: await db.getAll('formulas'), tasks: [], now,
    });
    // 9 项复习、120 分钟 → maxReviews=6，2*maxReviews=12 > 9，全部可进入，但新任务应减少
    expect(plan.notes.join(' ')).toContain('减少新任务');
    const reviewTasks = plan.created.filter((t) => t.type === 'error_redo');
    expect(reviewTasks.length).toBe(9);
    expect(plan.created.some((t) => t.type === 'new_learning')).toBe(false);
    expect(plan.created.some((t) => t.type === 'basic_practice')).toBe(false);
    expect(plan.overdueCount).toBe(9);

    // 积压超过 2*maxReviews 时只自动安排最早的 2*maxReviews 项
    for (let i = 9; i < 20; i++) {
      const q = questions[i % questions.length];
      await putReview({ ...createReviewItem(q, `rev-b-${i}`, now), dueDate: '2026-12-17', manual: false });
    }
    const many = await getReviews();
    const plan2 = buildDayPlan({
      date: today, mode: 'standard', profile, settings: defaultSettings(),
      knowledge: await db.getAll('knowledge'), questions, reviews: many, formulas: await db.getAll('formulas'), tasks: [], now,
    });
    expect(plan2.notes.join(' ')).toContain('仅自动安排最早的 12 项');
    expect(plan2.created.filter((t) => t.type === 'error_redo').length).toBe(12);
  });
});
