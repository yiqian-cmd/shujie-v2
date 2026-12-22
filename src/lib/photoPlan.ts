import type { ImageCard, KnowledgeNode, Question, ReviewItem, Task } from '../types';
import { addDaysStr, todayStr, uid } from './date';
import { createReviewItem } from './schedule';

export interface PhotoPlanInput {
  cards: ImageCard[];
  /** 生成哪一天的计划，默认“明天” */
  date?: string;
  existingQuestions: Question[];
  knowledge: KnowledgeNode[];
  existingTasks: Task[];
  existingReviews: ReviewItem[];
  now?: number;
  includeConceptRecall?: boolean;
}

export interface PhotoPlanResult {
  date: string;
  questions: Question[];
  reviews: ReviewItem[];
  tasks: Task[];
  updatedCards: ImageCard[];
  knowledgeNextActions: { id: string; nextAction: string }[];
  summary: string;
}

/**
 * 根据当天拍照解析卡生成“第二天”的题与复习计划（纯本地、可解释、幂等）：
 * - 把卡里归纳出的题目转成题目（未核验），并建立明天到期的复习项；
 * - 为每道题建立明日任务（错题重做 / 基础题训练）；
 * - 为涉及的知识点建立“概念/定理条件回忆”任务；
 * - 同一张卡同一天不会重复生成；已有同题任务会跳过。
 */
export function planNextDayFromCards(input: PhotoPlanInput): PhotoPlanResult {
  const now = input.now ?? Date.now();
  const date = input.date ?? addDaysStr(todayStr(new Date(now)), 1);
  const questions: Question[] = [];
  const reviews: ReviewItem[] = [];
  const tasks: Task[] = [];
  const updatedCards: ImageCard[] = [];
  const knowledgeNextActions: { id: string; nextAction: string }[] = [];
  const knowledgeTitle = new Map(input.knowledge.map((k) => [k.id, k.title]));
  const existingTaskKeys = new Set(
    input.existingTasks.filter((t) => !t.deletedAt).map((t) => `${t.date}|${t.type}|${t.questionId ?? ''}|${t.knowledgeIds.join(',')}`),
  );
  const existingReviewQ = new Set(input.existingReviews.filter((r) => !r.deletedAt).map((r) => r.questionId));
  const knowledgeSet = new Set<string>();
  const noteTaskTitles = new Map<string, string>();
  let taskOrder = input.existingTasks.filter((t) => !t.deletedAt && t.date === date).reduce((m, t) => Math.max(m, t.order), -1) + 1;

  const pushTask = (partial: Omit<Task, 'id' | 'order' | 'createdAt' | 'updatedAt' | 'done' | 'skipped' | 'generated' | 'mode' | 'date'> & { mode?: Task['mode'] }) => {
    const key = `${date}|${partial.type}|${partial.questionId ?? ''}|${partial.knowledgeIds.join(',')}`;
    if (existingTaskKeys.has(key)) return undefined;
    existingTaskKeys.add(key);
    const task: Task = {
      ...partial,
      id: uid('task'),
      date,
      order: taskOrder++,
      mode: partial.mode ?? 'manual',
      done: false,
      skipped: false,
      generated: true,
      createdAt: now,
      updatedAt: now,
    };
    tasks.push(task);
    return task;
  };

  for (const card of input.cards) {
    if (card.deletedAt || !card.analysis) continue;
    if (card.autoPlanDate === date) continue;
    const a = card.analysis;
    const kind = card.cardType === 'mistake' || card.cardType === 'mixed' || card.cardType === 'note' ? card.cardType : a.imageKind ?? 'mixed';
    const linkedQuestionIds = [...card.linkedQuestionIds];
    const newQuestionIds: string[] = [];
    const newReviewIds: string[] = [];

    for (const p of a.problems) {
      const stem = (p.stem ?? '').trim();
      if (!stem) continue;
      const qid = uid('q');
      const q: Question = {
        id: qid,
        title: stem.slice(0, 30),
        stem,
        type: p.type ?? 'fill',
        sourceKind: 'ai',
        source: '拍照解析归纳（未人工核验）',
        knowledgeIds: p.knowledgeIds?.length ? p.knowledgeIds : card.knowledgeId ? [card.knowledgeId] : [],
        difficulty: p.difficulty ?? 2,
        estimatedMinutes: p.estimatedMinutes ?? 5,
        answer: { kind: 'open', reference: p.answer?.trim() || p.solution?.trim() || p.method || '（拍照解析未给出确定答案，请人工补充）' },
        solution: p.solution?.trim() || p.method || '（拍照解析未给出详细步骤，请人工补充）',
        steps: p.solution ? [p.solution] : [],
        commonErrors: [p.note].filter(Boolean),
        verifyStatus: 'pending',
        aiGenerated: true,
        aiModel: a.model || '拍照解析',
        hints: {},
        hintsAiGenerated: true,
        verificationMethod: '请对照教材/原笔记人工核验题干、答案与步骤后再使用。',
        ambiguity: '由拍照解析归纳，题干可能不完整。',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      questions.push(q);
      newQuestionIds.push(qid);
      linkedQuestionIds.push(qid);

      // 明日复习项（当天到期，之后按用户作答结果调度）
      if (!existingReviewQ.has(qid)) {
        const r: ReviewItem = {
          ...createReviewItem(q, uid('rev'), now, '拍照解析后自动加入明日复习'),
          dueDate: date,
        };
        r.dueDate = date;
        r.manual = true;
        r.manualReason = '拍照解析后自动加入明日复习';
        r.lastReason = '来自拍照解析归纳题，次日先重做/核对；完成后再按独立程度调度。';
        reviews.push(r);
        newReviewIds.push(r.id);
        existingReviewQ.add(qid);
      }

      const type = kind === 'mistake' ? 'error_redo' : 'basic_practice';
      pushTask({
        title: `${kind === 'mistake' ? '明日重做' : '明日基础题'}：${stem.replace(/\s+/g, ' ').slice(0, 26)}`,
        type,
        estimatedMinutes: Math.max(3, Math.min(p.estimatedMinutes ?? 5, 15)),
        knowledgeIds: q.knowledgeIds,
        questionId: qid,
        reviewItemId: newReviewIds[newReviewIds.length - 1],
        mode: 'manual',
      });
    }

    // 纯笔记且没有关联知识点：也按笔记内容生成一条“回顾笔记”任务
    if (kind === 'note' && a.problems.length === 0 && !card.knowledgeId) {
      pushTask({
        title: `笔记回顾：${(a.summary || card.caption || '复习这页笔记').replace(/\s+/g, ' ').slice(0, 26)}`,
        type: 'concept_recall',
        estimatedMinutes: 10,
        knowledgeIds: card.knowledgeId ? [card.knowledgeId] : [],
        mode: 'manual',
      });
    }

    // 涉及的知识点 → 概念回忆 + 写入下一步行动
    for (const kid of [card.knowledgeId, ...a.problems.flatMap((p) => p.knowledgeIds ?? [])].filter(Boolean) as string[]) {
      knowledgeSet.add(kid);
      const kn = input.knowledge.find((k) => k.id === kid);
      if (kn) {
        const action = a.nextActions.slice(0, 2).join('；');
        if (action && kn.nextAction !== action) knowledgeNextActions.push({ id: kid, nextAction: action });
      }
    }
    if (kind === 'note' && a.problems.length === 0 && card.knowledgeId) {
      noteTaskTitles.set(card.knowledgeId, `笔记回顾：${(a.summary || card.caption || '复习这页笔记').replace(/\s+/g, ' ').slice(0, 26)}`);
    }

    updatedCards.push({ ...card, autoPlanDate: date, autoPlanTaskIds: [...(card.autoPlanTaskIds ?? []), ...tasks.filter((t) => newQuestionIds.includes(t.questionId ?? '')).map((t) => t.id)], autoPlanReviewIds: [...(card.autoPlanReviewIds ?? []), ...newReviewIds], updatedAt: now });
  }

  if (input.includeConceptRecall !== false) {
    for (const kid of knowledgeSet) {
      const title = knowledgeTitle.get(kid) ?? kid;
      pushTask({
        title: noteTaskTitles.get(kid) ?? `概念/定理条件回忆：${title}`,
        type: 'concept_recall',
        estimatedMinutes: 8,
        knowledgeIds: [kid],
        mode: 'manual',
      });
    }
  }

  const summary =
    tasks.length === 0
      ? `明天（${date}）没有需要新增的任务；可能今天没有已解析的拍照，或已经生成过。`
      : `已为明天（${date}）生成 ${tasks.length} 项任务（${questions.length} 道归纳题、${reviews.length} 个复习项）与 ${knowledgeSet.size} 个知识点的概念回忆。`;
  return { date, questions, reviews, tasks, updatedCards, knowledgeNextActions, summary };
}
