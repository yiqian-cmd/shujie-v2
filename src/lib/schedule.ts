import type { Attempt, IntervalSettings, Question, ReviewItem, Verdict } from '../types';
import { addDaysStr, todayStr } from './date';

export const DEFAULT_INTERVALS: IntervalSettings = {
  basic: [1, 3, 7, 14, 30],
  comprehensive: [1, 3, 7, 14, 30],
  formula: [1, 3, 7, 14, 30],
};

export function validateIntervals(list: number[]): number[] {
  const cleaned = Array.from(new Set(list.filter((n) => Number.isFinite(n) && n >= 1).map((n) => Math.round(n)))).sort((a, b) => a - b);
  return cleaned.length ? cleaned : [1, 3, 7, 14, 30];
}

/** 解析用户输入的间隔（逗号/空格分隔），去重升序，非法时回退默认 */
export function parseIntervals(input: string): number[] {
  return validateIntervals(input.split(/[,，\s]+/).map((x) => Number(x)).filter((n) => Number.isFinite(n)));
}

export function stageInterval(stage: number, intervals: number[]): number {
  const list = validateIntervals(intervals);
  const idx = Math.max(0, Math.min(stage, list.length - 1));
  return list[idx];
}

export interface ScheduleInput {
  question: Question;
  attempt: Attempt;
  review?: ReviewItem;
  intervals: IntervalSettings;
  today?: string;
}

export interface ScheduleDecision {
  action: 'advance' | 'hold' | 'shorten' | 'reset';
  nextStage: number;
  intervalDays: number;
  dueDate: string;
  lapses: number;
  repetitions: number;
  reason: string;
}

/**
 * 可解释的间隔调度：
 * - 独立且自动判定正确、未用提示、未看解析：进阶（稳定完成后延长）；
 * - 看提示后完成 / 过程不确定 / 自评部分正确：停留在当前或小幅调整（不延长）；
 * - 看解析后理解、未完成、错误、用时过长：回到第 0 阶（1 天）并提前复习；
 * - 反复错（lapses≥2）：始终回到最短间隔，不再机械延长；
 * - 综合题与基础题使用不同间隔序列（可在设置中修改）。
 */
export function decideSchedule(input: ScheduleInput): ScheduleDecision {
  const { question, attempt, review, intervals } = input;
  const today = input.today ?? todayStr();
  const strategy = question.type === 'solution' || question.type === 'text' || question.difficulty >= 4 ? 'comprehensive' : 'basic';
  const list = validateIntervals(intervals[strategy]);
  const prevStage = review?.stage ?? 0;
  const prevLapses = review?.lapses ?? 0;
  const prevReps = review?.repetitions ?? 0;

  const independentCorrect =
    attempt.status === 'independent' &&
    !attempt.sawSolution &&
    attempt.hintLevelUsed === 0 &&
    attempt.autoGrade === 'correct' &&
    attempt.selfVerdict === 'correct' &&
    !attempt.tooLong;

  const failed =
    attempt.autoGrade === 'incorrect' ||
    attempt.selfVerdict === 'incorrect' ||
    attempt.status === 'incomplete' ||
    attempt.status === 'after_solution';

  let action: ScheduleDecision['action'];
  let nextStage: number;
  let lapses = prevLapses;
  let repetitions = prevReps + 1;
  let reason = '';

  if (independentCorrect) {
    if (prevLapses >= 2) {
      action = 'hold';
      nextStage = Math.max(0, prevStage);
      reason = '历史上有反复错误，本次独立正确但暂不延长间隔，先巩固。';
    } else if (prevReps === 0) {
      action = 'advance';
      nextStage = 1;
      reason = '首次独立完成且未用提示、未看解析，进入下一间隔（从 3 天档开始）。';
    } else {
      action = 'advance';
      nextStage = Math.min(prevStage + 1, list.length - 1);
      reason = '独立完成且未用提示、未看解析，延长到下一间隔。';
    }
  } else if (failed) {
    action = 'reset';
    nextStage = 0;
    lapses = prevLapses + 1;
    reason =
      attempt.status === 'after_solution'
        ? '看了完整解析后理解，不计为独立完成，回到最短间隔重新建立独立完成。'
        : '本次出现错误或未完成，回到最短间隔并优先复习。';
  } else if (attempt.status === 'hint_assisted' || attempt.hintLevelUsed > 0 || attempt.status === 'guessed' || attempt.tooLong || attempt.selfVerdict === 'partial' || attempt.selfVerdict === 'uncertain') {
    action = 'shorten';
    nextStage = Math.max(0, prevStage);
    reason = '使用了提示 / 结果不确定 / 用时过长，暂不延长间隔，保持当前档位。';
  } else {
    action = 'hold';
    nextStage = Math.max(0, prevStage);
    reason = '本次结果不足以判定为稳定独立完成，保持当前档位。';
  }

  const intervalDays = stageInterval(nextStage, list);
  const dueDate = addDaysStr(today, intervalDays);
  return { action, nextStage, intervalDays, dueDate, lapses, repetitions, reason };
}

export function verdictFromAttempt(attempt: Attempt): Verdict {
  if (attempt.autoGrade === 'correct' || attempt.autoGrade === 'incorrect') {
    return attempt.autoGrade === 'correct' ? 'correct' : 'incorrect';
  }
  return attempt.selfVerdict;
}

export function applySchedule(
  existing: ReviewItem | undefined,
  input: ScheduleInput,
  id: string,
  now: number = Date.now(),
): ReviewItem {
  const decision = decideSchedule(input);
  const strategy: ReviewItem['strategy'] =
    input.question.type === 'solution' || input.question.type === 'text' || input.question.difficulty >= 4 ? 'comprehensive' : 'basic';
  const base: ReviewItem = existing ?? {
    id,
    questionId: input.question.id,
    strategy,
    stage: 0,
    dueDate: todayStr(new Date(now)),
    intervalDays: 1,
    lapses: 0,
    repetitions: 0,
    manual: false,
    createdAt: now,
    updatedAt: now,
  };
  return {
    ...base,
    strategy,
    stage: decision.nextStage,
    intervalDays: decision.intervalDays,
    dueDate: decision.dueDate,
    lapses: decision.lapses,
    repetitions: decision.repetitions,
    lastResult: verdictFromAttempt(input.attempt),
    lastAttemptId: input.attempt.id,
    lastReviewedAt: now,
    lastReason: decision.reason,
    updatedAt: now,
  };
}

// 新题进入复习队列（用于手动“加入复习”或自动收录）
export function createReviewItem(question: Question, id: string, now: number = Date.now(), reason = '手动加入复习'): ReviewItem {
  const strategy: ReviewItem['strategy'] =
    question.type === 'solution' || question.type === 'text' || question.difficulty >= 4 ? 'comprehensive' : 'basic';
  return {
    id,
    questionId: question.id,
    strategy,
    stage: 0,
    dueDate: todayStr(new Date(now)),
    intervalDays: 1,
    lapses: 0,
    repetitions: 0,
    manual: true,
    manualReason: reason,
    createdAt: now,
    updatedAt: now,
  };
}

// 是否应该自动收录为不熟练题
export function shouldCollectAsWeak(attempt: Attempt, question: Question): { collect: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (attempt.autoGrade === 'incorrect') reasons.push('做错');
  if (attempt.status === 'incomplete') reasons.push('未完成');
  if (attempt.status === 'guessed') reasons.push('猜对/过程不确定');
  if (attempt.status === 'hint_assisted') reasons.push('看提示才完成');
  if (attempt.tooLong) reasons.push('用时过长');
  if (question.favorite) reasons.push('用户收藏');
  return { collect: reasons.length > 0, reasons };
}
