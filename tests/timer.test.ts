import { describe, expect, it } from 'vitest';
import { effectiveMs, elapsedMs, finalizeTimer, pauseTimer, resumeTimer, startTimer } from '../src/lib/timer';

describe('计时器口径与刷新恢复', () => {
  it('运行、暂停、继续：有效时间不重复累计，经过时间包含暂停', () => {
    let t = startTimer(1000);
    expect(effectiveMs(t, 4000)).toBe(3000);
    t = pauseTimer(t, 4000);
    expect(effectiveMs(t, 10000)).toBe(3000);
    t = resumeTimer(t, 10000);
    expect(t.pausedTotalMs).toBe(6000);
    expect(effectiveMs(t, 12000)).toBe(5000);
    const fin = finalizeTimer(t, 12000);
    expect(fin.activeMs).toBe(5000);
    expect(fin.elapsedMs).toBe(11000);
    expect(fin.pausedMs).toBe(6000);
  });

  it('暂停状态可以被“序列化后恢复”，不归零也不重复累计', () => {
    let t = startTimer(1000);
    t = pauseTimer(t, 3000);
    // 模拟刷新：只保存数据，按之后的时间继续计算
    const restored = JSON.parse(JSON.stringify(t));
    expect(effectiveMs(restored, 50000)).toBe(2000);
    expect(elapsedMs(restored, 50000)).toBe(49000);
    const resumed = resumeTimer(restored, 50000);
    expect(effectiveMs(resumed, 51000)).toBe(3000);
  });

  it('运行中刷新：按 startedAt 与 runningSince 继续累计', () => {
    const t = startTimer(1000);
    const restored = JSON.parse(JSON.stringify(t));
    expect(effectiveMs(restored, 6000)).toBe(5000);
    const fin = finalizeTimer(restored, 6000);
    expect(fin.activeMs).toBe(5000);
    expect(fin.pausedMs).toBe(0);
  });

  it('重复暂停/继续不产生负时间或重复累计', () => {
    let t = startTimer(0);
    t = pauseTimer(t, 1000);
    const again = pauseTimer(t, 5000);
    expect(again).toEqual(t);
    t = resumeTimer(t, 5000);
    const againResume = resumeTimer(t, 6000);
    expect(againResume).toEqual(t);
    expect(effectiveMs(t, 8000)).toBe(4000);
  });
});
