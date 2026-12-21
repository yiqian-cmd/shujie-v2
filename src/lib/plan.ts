import type {
  FormulaCard,
  KnowledgeNode,
  Profile,
  Question,
  ReviewItem,
  Settings,
  Task,
  TaskMode,
  TaskType,
} from '../types';
import { TASK_TYPE_LABEL } from '../types';
import { addDaysStr, daysBetween, todayStr, uid, weekStartOf } from './date';

export type PhaseKey = 'foundation' | 'strengthen' | 'sprint' | 'final';
export const PHASE_LABEL: Record<PhaseKey, string> = {
  foundation: '基础阶段',
  strengthen: '强化阶段',
  sprint: '冲刺阶段',
  final: '考前阶段',
};

export function computePhase(profile: Profile, today: string = todayStr()): PhaseKey {
  if (profile.phase !== 'auto') return profile.phase;
  const remain = daysBetween(today, profile.examDate);
  if (remain <= 30) return 'final';
  if (remain <= 100) return 'sprint';
  if (remain <= 220) return 'strengthen';
  return 'foundation';
}

export interface DayPlanInput {
  date: string;
  mode: TaskMode;
  profile: Profile;
  settings: Settings;
  knowledge: KnowledgeNode[];
  questions: Question[];
  reviews: ReviewItem[];
  formulas: FormulaCard[];
  tasks: Task[];
  /** 历史作答过的题目 id（可选；用于尽量选择未做过的题） */
  attemptedQuestionIds?: string[];
  now?: number;
}

export interface DayPlanResult {
  tasks: Task[];
  created: Task[];
  overdueCount: number;
  newTaskCount: number;
  notes: string[];
}

const CUSTOM_DEFAULT_TYPES: TaskType[] = ['formula_recall', 'new_learning', 'basic_practice', 'daily_review'];

function isActive<T extends { deletedAt?: number }>(x: T): boolean {
  return !x.deletedAt;
}

/**
 * 生成/补齐某日任务。
 * 原则：
 * - 到期复习题优先（来自复习队列，逾期也进入今天，但超过阈值的积压不自动堆入，由用户重新分配）；
 * - 忙碌日：只保留重要复习 + 最多一个短时新任务；
 * - 复习积压过多时减少新任务；
 * - 标准日：公式回忆 + 概念回忆 + 新知识点/基础题 + 当日复盘。
 */
export function buildDayPlan(input: DayPlanInput): DayPlanResult {
  const now = input.now ?? Date.now();
  const { date, profile, settings, knowledge, questions, reviews, formulas } = input;
  const existingAll = input.tasks.filter((t) => t.date === date && !t.deletedAt);
  const existing = existingAll.filter((t) => !t.skipped);
  const notes: string[] = [];

  const dueReviews = reviews.filter(
    (r) => !r.deletedAt && !r.archived && r.dueDate <= date && questions.some((q) => q.id === r.questionId && !q.deletedAt),
  );
  const overdueReviews = dueReviews.filter((r) => r.dueDate < date);
  const overdueCount = overdueReviews.length;
  // 逾期积压阈值：超过每日可处理上限时，只自动排入一部分，其余留给用户重新分配
  const maxReviews = Math.max(2, Math.floor(profile.dailyMinutes / 20));
  let reviewPool = [...dueReviews].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (reviewPool.length > maxReviews * 2) {
    notes.push(`到期复习共有 ${reviewPool.length} 项，超过当前负荷；今日仅自动安排最早的 ${maxReviews * 2} 项，其余请在复习队列中重新分配。`);
    reviewPool = reviewPool.slice(0, maxReviews * 2);
  }

  const availableKnowledge = knowledge.filter((k) => isActive(k));
  const leafKnowledge = availableKnowledge.filter((k) => !availableKnowledge.some((c) => c.parentId === k.id));
  const dueFormulas = formulas
    .filter((f) => !f.deletedAt && (!f.dueDate || f.dueDate <= date))
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));

  const generated: Task[] = [];
  const seenKey = new Set(existingAll.map((t) => `${t.type}|${t.questionId ?? ''}|${t.reviewItemId ?? ''}|${t.formulaId ?? ''}`));
  const addTask = (t: Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'done' | 'skipped' | 'generated'> & { generated?: boolean }) => {
    const key = `${t.type}|${t.questionId ?? ''}|${t.reviewItemId ?? ''}|${t.formulaId ?? ''}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    generated.push({
      ...t,
      id: uid('task'),
      done: false,
      skipped: false,
      generated: t.generated ?? true,
      createdAt: now,
      updatedAt: now,
    });
  };

  const mode = input.mode;
  const isBusy = mode === 'busy';
  const customTypes: TaskType[] = mode === 'custom' ? settings.customTypes : [];
  const wants = (type: TaskType) => {
    if (mode === 'custom') return customTypes.includes(type);
    if (isBusy) return ['error_redo', 'formula_recall', 'concept_recall', 'daily_review'].includes(type);
    return true;
  };

  let remaining = isBusy ? Math.min(profile.dailyMinutes, 60) : profile.dailyMinutes;

  // 1. 到期复习题（原题重做），忙碌日优先保留
  for (const r of reviewPool) {
    const q = questions.find((x) => x.id === r.questionId);
    if (!q) continue;
    const est = Math.max(3, Math.min(q.estimatedMinutes || 5, 15));
    if (remaining - est < 0 && existing.length + generated.length > 0 && !isBusy) continue;
    if (remaining <= 0) break;
    addTask({
      date,
      title: `重做：${q.title || q.stem.slice(0, 24)}`,
      type: 'error_redo',
      estimatedMinutes: est,
      order: 0,
      knowledgeIds: q.knowledgeIds,
      questionId: q.id,
      reviewItemId: r.id,
      mode,
    });
    remaining -= est;
  }

  // 2. 公式主动回忆（到期公式，最多 2 张）
  if (wants('formula_recall') && remaining >= 5) {
    for (const f of dueFormulas.slice(0, isBusy ? 1 : 2)) {
      addTask({
        date,
        title: `公式回忆：${f.name}`,
        type: 'formula_recall',
        estimatedMinutes: 5,
        order: 0,
        knowledgeIds: f.knowledgeId ? [f.knowledgeId] : [],
        formulaId: f.id,
        mode,
      });
      remaining -= 5;
      if (remaining < 5) break;
    }
  }

  // 3. 新知识 / 基础题 / 综合题：复习积压过多时减少新任务
  const backlogHeavy = dueReviews.length > maxReviews;
  if (backlogHeavy) notes.push('到期复习较多：今日减少新任务，优先清理解题与错题。');

  if (!isBusy && !backlogHeavy && remaining >= 10) {
    const weak = leafKnowledge
      .filter((k) => ['unlearned', 'needs_review', 'learned_unfamiliar'].includes(k.status))
      .sort((a, b) => {
        const order = { needs_review: 0, learned_unfamiliar: 1, unlearned: 2 } as Record<string, number>;
        return (order[a.status] ?? 3) - (order[b.status] ?? 3) || a.order - b.order;
      })[0];
    if (weak && wants('new_learning')) {
      const est = Math.min(30, Math.max(15, Math.floor(remaining / 2)));
      addTask({
        date,
        title: `${weak.status === 'unlearned' ? '学习' : '回顾'}：${weak.title}`,
        type: 'new_learning',
        estimatedMinutes: est,
        order: 0,
        knowledgeIds: [weak.id],
        mode,
      });
      remaining -= est;
    }
  }

  // 3b. 概念/定理条件回忆：优先选择“需复习/已学但不熟”且有概念内容的叶子知识点
  if (!backlogHeavy && wants('concept_recall') && remaining >= 8) {
    const conceptNode = leafKnowledge
      .filter((k) => ['needs_review', 'learned_unfamiliar'].includes(k.status) && (k.concepts || k.conditions))
      .sort((a, b) => (a.status === 'needs_review' ? -1 : 1) - (b.status === 'needs_review' ? -1 : 1))[0];
    if (conceptNode) {
      addTask({
        date,
        title: `概念/定理条件回忆：${conceptNode.title}`,
        type: 'concept_recall',
        estimatedMinutes: 8,
        order: 0,
        knowledgeIds: [conceptNode.id],
        mode,
      });
      remaining -= 8;
    }
  }

  // 4. 基础/综合题训练：从尚未做过且难度合适的题中选取
  const attemptedQuestionIds = new Set([
    ...(input.attemptedQuestionIds ?? []),
    ...input.tasks.filter((t) => !t.deletedAt && t.questionId).map((t) => t.questionId as string),
  ]);
  const pickPractice = (type: 'basic_practice' | 'comprehensive_practice') => {
    const basePool = questions.filter(
      (q) =>
        isActive(q) &&
        (type === 'basic_practice' ? q.difficulty <= 2 : q.difficulty >= 3),
    );
    const fresh = basePool.filter((q) => !attemptedQuestionIds.has(q.id));
    const pool = fresh.length > 0 ? fresh : basePool;
    const q = pool.sort((a, b) => a.difficulty - b.difficulty || a.createdAt - b.createdAt)[0];
    if (!q) return;
    attemptedQuestionIds.add(q.id);
    const est = Math.max(4, Math.min(q.estimatedMinutes || 6, 20));
    addTask({
      date,
      title: `${type === 'basic_practice' ? '基础题' : '综合题'}：${q.title || q.stem.slice(0, 24)}`,
      type,
      estimatedMinutes: est,
      order: 0,
      knowledgeIds: q.knowledgeIds,
      questionId: q.id,
      mode,
    });
    remaining -= est;
  };

  if (!backlogHeavy) {
    if (mode === 'standard' && remaining >= 12) pickPractice('basic_practice');
    if (mode === 'standard' && remaining >= 15) pickPractice('comprehensive_practice');
    if (mode === 'custom' && wants('basic_practice') && remaining >= 10) pickPractice('basic_practice');
    if (mode === 'custom' && wants('comprehensive_practice') && remaining >= 12) pickPractice('comprehensive_practice');
  }

  // 5. 当日复盘
  if (wants('daily_review') && remaining >= 5) {
    addTask({
      date,
      title: '当日复盘：整理错因与明日重点',
      type: 'daily_review',
      estimatedMinutes: 5,
      order: 0,
      knowledgeIds: [],
      mode,
    });
  }

  // 排序：复习题优先，其次公式回忆，其次新知识，其次训练，最后复盘
  const typeWeight: Record<TaskType, number> = {
    error_redo: 0,
    formula_recall: 1,
    concept_recall: 1,
    new_learning: 2,
    basic_practice: 3,
    comprehensive_practice: 4,
    timed_practice: 5,
    paper: 6,
    daily_review: 7,
  };
  generated.sort((a, b) => typeWeight[a.type] - typeWeight[b.type]);
  generated.forEach((t, i) => {
    t.order = existing.length + i;
  });

  const newTaskCount = generated.filter((t) => !['error_redo', 'formula_recall', 'daily_review'].includes(t.type)).length;
  return { tasks: generated, created: generated, overdueCount, newTaskCount, notes };
}

export function taskTypeLabel(t: Task): string {
  return TASK_TYPE_LABEL[t.type];
}

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

export function summarizeDay(tasks: Task[]): {
  total: number;
  done: number;
  skipped: number;
  pending: number;
  estimatedMinutes: number;
  doneMinutes: number;
  pendingMinutes: number;
} {
  const active = tasks.filter((t) => !t.deletedAt);
  const done = active.filter((t) => t.done);
  const skipped = active.filter((t) => t.skipped && !t.done);
  const pending = active.filter((t) => !t.done && !t.skipped);
  return {
    total: active.length,
    done: done.length,
    skipped: skipped.length,
    pending: pending.length,
    estimatedMinutes: active.reduce((s, t) => s + t.estimatedMinutes, 0),
    doneMinutes: done.reduce((s, t) => s + t.estimatedMinutes, 0),
    pendingMinutes: pending.reduce((s, t) => s + t.estimatedMinutes, 0),
  };
}

// 请假/暂停：把当天未完成任务延期到指定日期
export function deferTasks(tasks: Task[], ids: string[], toDate: string, reason: string, now: number = Date.now()): Task[] {
  return tasks.map((t) => {
    if (!ids.includes(t.id)) return t;
    return {
      ...t,
      deferredTo: toDate,
      deferredReason: reason,
      deferredAt: now,
      originalDate: t.originalDate ?? t.date,
      date: toDate,
      order: 999,
      updatedAt: now,
    };
  });
}

export function weekDays(today: string = todayStr()): { start: string; days: string[] } {
  const start = weekStartOf(today);
  return { start, days: Array.from({ length: 7 }, (_, i) => addDaysStr(start, i)) };
}
