import { describe, expect, it } from 'vitest';
import { planNextDayFromCards } from '../src/lib/photoPlan';
import type { ImageCard, KnowledgeNode, Question, ReviewItem, Task } from '../src/types';

const knowledge: KnowledgeNode[] = [
  {
    id: 'gs-int-indefinite', partId: 'gaoshu', title: '不定积分', order: 1, status: 'needs_review',
    concepts: '原函数', conditions: '', note: '', nextAction: '', syllabus: { version: '', source: '', status: 'pending' }, createdAt: 1, updatedAt: 1,
  },
];

const card: ImageCard = {
  id: 'card-1', imageId: 'img-1', caption: '不定积分错题', knowledgeId: 'gs-int-indefinite', cardType: 'mistake',
  createdAt: Date.parse('2026-12-20T10:00:00+08:00'), updatedAt: 1, linkedNoteIds: [], linkedQuestionIds: [], status: 'analyzed',
  analysis: {
    schemaVersion: 'shujie.ai.image-analysis.v1', summary: '分部积分错题', stuckPoints: [{ title: 'u 与 dv 选择', detail: '不会选' }],
    knowledgeSummary: [{ title: '不定积分', points: ['分部积分'] }],
    problems: [
      { stem: '求 ∫x e^x dx', type: 'fill', knowledgeIds: ['gs-int-indefinite'], method: '分部积分', note: '漏 C', answer: '(x-1)e^x+C', solution: '分部积分', difficulty: 1, estimatedMinutes: 3 },
      { stem: '求 ∫x ln x dx', type: 'fill', knowledgeIds: ['gs-int-indefinite'], method: '分部积分', note: '对数作 u', difficulty: 2, estimatedMinutes: 5 },
    ],
    errorCauses: ['不会选择方法'], nextActions: ['复述 u 的选择', '做 2 道题'], uncertainties: [], source: 'ai', model: 'test', createdAt: 1,
  },
};

const base = { knowledge, existingQuestions: [] as Question[], existingTasks: [] as Task[], existingReviews: [] as ReviewItem[], now: Date.parse('2026-12-20T21:00:00+08:00') };

describe('拍照解析 → 第二天题与复习计划', () => {
  it('生成归纳题、明日复习项、错题重做任务和概念回忆', () => {
    const plan = planNextDayFromCards({ ...base, cards: [card] });
    expect(plan.date).toBe('2026-12-21');
    expect(plan.questions).toHaveLength(2);
    expect(plan.questions.every((q) => q.aiGenerated && q.sourceKind === 'ai' && q.verifyStatus === 'pending')).toBe(true);
    expect(plan.reviews).toHaveLength(2);
    expect(plan.reviews.every((r) => r.dueDate === '2026-12-21')).toBe(true);
    // 错题照片 → 错题重做 + 概念回忆
    expect(plan.tasks.filter((t) => t.type === 'error_redo')).toHaveLength(2);
    expect(plan.tasks.filter((t) => t.type === 'concept_recall')).toHaveLength(1);
    expect(plan.tasks.every((t) => t.date === '2026-12-21')).toBe(true);
    expect(plan.updatedCards[0].autoPlanDate).toBe('2026-12-21');
    expect(plan.updatedCards[0].autoPlanTaskIds?.length).toBe(2);
    expect(plan.knowledgeNextActions[0]).toEqual({ id: 'gs-int-indefinite', nextAction: '复述 u 的选择；做 2 道题' });
    expect(plan.summary).toContain('已为明天（2026-12-21）生成 3 项任务');
  });

  it('笔记照片 → 基础题训练；同一天重复运行不会重复生成', () => {
    const noteCard: ImageCard = { ...card, id: 'card-2', cardType: 'note' };
    const first = planNextDayFromCards({ ...base, cards: [noteCard] });
    expect(first.tasks.filter((t) => t.type === 'basic_practice')).toHaveLength(2);
    expect(first.tasks.filter((t) => t.type === 'error_redo')).toHaveLength(0);

    // 再次传回已生成计划的卡片 → 跳过
    const second = planNextDayFromCards({ ...base, cards: first.updatedCards });
    expect(second.tasks).toHaveLength(0);
    expect(second.questions).toHaveLength(0);
    expect(second.reviews).toHaveLength(0);
  });

  it('关闭概念回忆时只生成题目任务；无解析的卡片不处理', () => {
    const plan = planNextDayFromCards({ ...base, cards: [card, { ...card, id: 'empty', analysis: undefined }], includeConceptRecall: false });
    expect(plan.tasks.some((t) => t.type === 'concept_recall')).toBe(false);
    expect(plan.questions).toHaveLength(2);
  });
});
