import { describe, expect, it } from 'vitest';
import { applySchedule, createReviewItem, decideSchedule, parseIntervals, shouldCollectAsWeak, validateIntervals } from '../src/lib/schedule';
import type { Attempt, Question, ReviewItem } from '../src/types';

const q: Question = {
  id: 'q1', stem: 'x', type: 'fill', sourceKind: 'demo', source: 's', knowledgeIds: [], difficulty: 1, estimatedMinutes: 3,
  answer: { kind: 'numeric', value: 1, decimals: 2 }, solution: 's', commonErrors: [], verifyStatus: 'pending', aiGenerated: false,
  hints: {}, version: 1, createdAt: 1, updatedAt: 1,
};

function attempt(patch: Partial<Attempt> = {}): Attempt {
  return {
    id: 'a1', questionId: 'q1', questionVersion: 1, mode: 'first', startedAt: 0, finishedAt: 1, elapsedMs: 1000, activeMs: 1000, pausedMs: 0,
    answer: '1', imageIds: [], hintLevelUsed: 0, sawSolution: false, status: 'independent', autoGrade: 'correct', selfVerdict: 'correct',
    errorCauses: [], tooLong: false, note: '', createdAt: 1, ...patch,
  };
}

const intervals = { basic: [1, 3, 7, 14, 30], comprehensive: [1, 3, 7, 14, 30], formula: [1, 3, 7, 14, 30] };

describe('间隔调度', () => {
  it('首次独立完成且未用提示 → 进入下一档（3 天）', () => {
    const d = decideSchedule({ question: q, attempt: attempt(), intervals, today: '2026-12-20' });
    expect(d.action).toBe('advance');
    expect(d.nextStage).toBe(1);
    expect(d.intervalDays).toBe(3);
    expect(d.dueDate).toBe('2026-12-23');
  });

  it('看解析后理解 → 回到最短间隔，且计入一次失误', () => {
    const d = decideSchedule({ question: q, attempt: attempt({ status: 'after_solution', sawSolution: true }), intervals, today: '2026-12-20' });
    expect(d.action).toBe('reset');
    expect(d.nextStage).toBe(0);
    expect(d.intervalDays).toBe(1);
    expect(d.lapses).toBe(1);
    expect(d.reason).toContain('不计为独立完成');
  });

  it('看提示后完成 → 保持当前档位，不延长', () => {
    const existing: ReviewItem = { ...createReviewItem(q, 'r1'), stage: 2, repetitions: 2 };
    const d = decideSchedule({ question: q, attempt: attempt({ status: 'hint_assisted', hintLevelUsed: 2 }), review: existing, intervals, today: '2026-12-20' });
    expect(d.action).toBe('shorten');
    expect(d.nextStage).toBe(2);
    expect(d.intervalDays).toBe(7);
  });

  it('反复错误后即使独立完成也暂不延长', () => {
    const existing: ReviewItem = { ...createReviewItem(q, 'r1'), stage: 1, lapses: 2, repetitions: 3 };
    const d = decideSchedule({ question: q, attempt: attempt(), review: existing, intervals, today: '2026-12-20' });
    expect(d.action).toBe('hold');
    expect(d.nextStage).toBe(1);
    expect(d.intervalDays).toBe(3);
  });

  it('应用调度会保留历史并更新说明', () => {
    const base = createReviewItem(q, 'r1', 1000, '测试');
    const r = applySchedule(base, { question: q, attempt: attempt(), review: base, intervals, today: '2026-12-20' }, base.id, 2000);
    expect(r.id).toBe('r1');
    expect(r.stage).toBe(1);
    expect(r.repetitions).toBe(1);
    expect(r.lastResult).toBe('correct');
    expect(r.lastAttemptId).toBe('a1');
    expect(r.lastReason).toBeTruthy();
  });

  it('间隔解析去重升序，非法回退默认', () => {
    expect(validateIntervals([7, 1, 3, 3, 0, -2])).toEqual([1, 3, 7]);
    expect(parseIntervals('1, 3，7 14,30')).toEqual([1, 3, 7, 14, 30]);
    expect(parseIntervals('abc')).toEqual([1, 3, 7, 14, 30]);
  });

  it('错题自动收录条件', () => {
    expect(shouldCollectAsWeak(attempt({ autoGrade: 'incorrect' }), q).collect).toBe(true);
    expect(shouldCollectAsWeak(attempt({ status: 'guessed' }), q).reasons).toContain('猜对/过程不确定');
    expect(shouldCollectAsWeak(attempt(), q).collect).toBe(false);
    expect(shouldCollectAsWeak(attempt(), { ...q, favorite: true }).reasons).toContain('用户收藏');
  });
});
