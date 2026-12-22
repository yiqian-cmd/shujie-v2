import { describe, expect, it } from 'vitest';
import { parseImageAnalysis } from '../src/lib/validate';
import { buildImageAnalysisPrompt } from '../src/ai/prompts';
import { planNextDayFromCards } from '../src/lib/photoPlan';
import { AI_IMAGE_SCHEMA_VERSION, type ImageAnalysis, type ImageCard, type KnowledgeNode, type Question, type ReviewItem, type Task } from '../src/types';

function raw(over: Record<string, unknown> = {}) {
  return {
    schemaVersion: AI_IMAGE_SCHEMA_VERSION,
    summary: '反常积分笔记',
    stuckPoints: [],
    knowledgeSummary: [{ title: '反常积分', points: ['无穷区间上的反常积分定义'] }],
    problems: [],
    errorCauses: [],
    nextActions: ['复述定义', '做 2 道基础题'],
    uncertainties: [],
    ...over,
  };
}

const knowledge: KnowledgeNode[] = [
  { id: 'gs-int-definite', partId: 'gaoshu', title: '定积分与反常积分', order: 1, status: 'needs_review', concepts: '反常积分', conditions: '', note: '', nextAction: '', syllabus: { version: '', source: '', status: 'pending' }, createdAt: 1, updatedAt: 1 },
];

describe('图片类型自动识别与“笔记不生成卡点”', () => {
  it('imageKind = note：丢弃 stuckPoints 与 errorCauses 并给出警告', () => {
    const r = parseImageAnalysis(raw({
      imageKind: 'note',
      stuckPoints: [{ title: '强行卡点', detail: '模型编的' }],
      errorCauses: ['公式记错'],
    }));
    expect(r.ok).toBe(true);
    expect(r.value?.imageKind).toBe('note');
    expect(r.value?.stuckPoints).toEqual([]);
    expect(r.value?.errorCauses).toEqual([]);
    expect(r.value?.warnings.join('\n')).toContain('笔记不生成');
    expect(r.value?.warnings.join('\n')).toContain('笔记不记录错因');
  });

  it('旧 JSON 没有 imageKind：带卡点/错因按内容推断为错题；干净的笔记推断为 note', () => {
    const mistake = parseImageAnalysis(raw({
      summary: '这道题做错了，分部积分选错 u',
      stuckPoints: [{ title: 'u 选错', detail: 'a' }],
      errorCauses: ['不会选择方法'],
    }));
    expect(mistake.ok).toBe(true);
    expect(mistake.value?.imageKind).toBe('mistake');
    expect(mistake.value?.stuckPoints).toHaveLength(1);
    expect(mistake.value?.warnings.join('\n')).toContain('按内容推断');

    const note = parseImageAnalysis(raw());
    expect(note.ok).toBe(true);
    expect(note.value?.imageKind).toBe('note');
    expect(note.value?.warnings.join('\n')).not.toContain('未识别到明确的卡点');
  });

  it('imageKind = mistake 保留卡点与错因；mixed 允许卡点', () => {
    const mistake = parseImageAnalysis(raw({
      imageKind: 'mistake',
      stuckPoints: [{ title: '换元后不换限', detail: '忘记换上下限' }],
      errorCauses: ['忘记适用条件'],
    }));
    expect(mistake.value?.stuckPoints).toHaveLength(1);
    expect(mistake.value?.errorCauses).toEqual(['忘记适用条件']);

    const mixed = parseImageAnalysis(raw({
      imageKind: 'mixed',
      stuckPoints: [{ title: '卡点', detail: '...' }],
      errorCauses: ['不会选择方法'],
    }));
    expect(mixed.value?.imageKind).toBe('mixed');
    expect(mixed.value?.stuckPoints).toHaveLength(1);
  });

  it('提示词要求先判断 imageKind，并规定笔记的 stuckPoints/errorCauses 为空；默认自动判断', () => {
    const card: ImageCard = { id: 'c', imageId: 'i', caption: '', createdAt: 1, updatedAt: 1, linkedNoteIds: [], linkedQuestionIds: [], status: 'saved' };
    const prompt = buildImageAnalysisPrompt(card, '');
    expect(prompt).toContain('imageKind');
    expect(prompt).toContain('note：主要是知识点整理');
    expect(prompt).toContain('stuckPoints 必须为空数组');
    expect(prompt).toContain('用户标注的照片类型（仅供参考，以图片内容为准）：自动判断');
    expect(prompt).not.toContain('照片类型：未标注');
  });

  it('笔记卡自动计划：没有题目也生成“笔记回顾”与概念回忆；不生成错题重做', () => {
    const analysis: ImageAnalysis = {
      schemaVersion: AI_IMAGE_SCHEMA_VERSION,
      imageKind: 'note',
      summary: '反常积分笔记',
      stuckPoints: [],
      knowledgeSummary: [{ title: '反常积分', points: ['定义'] }],
      problems: [],
      errorCauses: [],
      nextActions: ['复述定义', '做基础题'],
      uncertainties: [],
      source: 'ai',
      model: 'test',
      createdAt: 1,
    };
    const card: ImageCard = {
      id: 'note-card', imageId: 'img', caption: '反常积分笔记', knowledgeId: 'gs-int-definite',
      createdAt: Date.parse('2026-12-20T10:00:00+08:00'), updatedAt: 1, linkedNoteIds: [], linkedQuestionIds: [], status: 'analyzed', analysis,
    };
    const plan = planNextDayFromCards({
      cards: [card], existingQuestions: [] as Question[], knowledge, existingTasks: [] as Task[], existingReviews: [] as ReviewItem[],
      now: Date.parse('2026-12-20T21:00:00+08:00'),
    });
    expect(plan.date).toBe('2026-12-21');
    expect(plan.tasks.some((t) => t.type === 'error_redo')).toBe(false);
    const noteTask = plan.tasks.find((t) => t.title.startsWith('笔记回顾：'));
    expect(noteTask).toBeTruthy();
    expect(noteTask?.type).toBe('concept_recall');
    expect(noteTask?.knowledgeIds).toContain('gs-int-definite');
    expect(plan.tasks.filter((t) => t.type === 'concept_recall')).toHaveLength(1);
    expect(plan.questions).toHaveLength(0);
    expect(plan.updatedCards[0].autoPlanDate).toBe('2026-12-21');
  });
});
