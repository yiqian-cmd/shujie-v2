import type { TimerState } from '../types';

/**
 * 计时口径（明确写进界面）：
 * - 总经过时间 = 从“开始”到当前（或完成）的真实时间，包含暂停；
 * - 有效学习时间 = 所有运行时段之和，暂停期间不累计。
 * 计时状态持久化在 IndexedDB（meta.timer），刷新后按时间戳继续计算，不会重复累计或归零。
 */
export function startTimer(now: number = Date.now()): TimerState {
  return { startedAt: now, runningSince: now, activeMs: 0, pausedTotalMs: 0, pausedAt: null };
}

export function pauseTimer(t: TimerState, now: number = Date.now()): TimerState {
  if (t.runningSince === null) return t;
  const delta = Math.max(0, now - t.runningSince);
  return {
    ...t,
    activeMs: t.activeMs + delta,
    runningSince: null,
    pausedAt: now,
  };
}

export function resumeTimer(t: TimerState, now: number = Date.now()): TimerState {
  if (t.runningSince !== null) return t;
  const pausedFor = t.pausedAt !== null ? Math.max(0, now - t.pausedAt) : 0;
  return {
    ...t,
    runningSince: now,
    pausedAt: null,
    pausedTotalMs: t.pausedTotalMs + pausedFor,
  };
}

export function effectiveMs(t: TimerState, now: number = Date.now()): number {
  return t.activeMs + (t.runningSince !== null ? Math.max(0, now - t.runningSince) : 0);
}

export function elapsedMs(t: TimerState, now: number = Date.now()): number {
  return Math.max(0, now - t.startedAt);
}

export function finalizeTimer(t: TimerState, now: number = Date.now()): { elapsedMs: number; activeMs: number; pausedMs: number } {
  const active = effectiveMs(t, now);
  const elapsed = elapsedMs(t, now);
  return { elapsedMs: elapsed, activeMs: active, pausedMs: Math.max(0, elapsed - active) };
}

export function isRunning(t: TimerState): boolean {
  return t.runningSince !== null;
}
