import React, { useEffect, useState } from 'react';
import { useApp } from '../state/store';
import { useNow } from '../state/useNow';
import { effectiveMs, elapsedMs } from '../lib/timer';
import { formatDuration, formatMinutes } from '../lib/date';
import { decideSchedule } from '../lib/schedule';
import {
  ATTEMPT_STATUS_LABEL,
  ERROR_CAUSES,
  VERDICT_LABEL,
  type Attempt,
  type AttemptStatus,
  type ErrorCause,
  type PracticeDraft,
  type Question,
  type TimerState,
  type Verdict,
} from '../types';
import { MathText } from './MathText';
import { Modal } from './Modal';

export interface FinishPayload {
  status: AttemptStatus;
  selfVerdict: Verdict;
  errorCauses: ErrorCause[];
  tooLong: boolean;
  note: string;
  stepChecks: boolean[];
  addToReview: boolean;
  reviewDate?: string;
}

export function FinishModal({
  question,
  draft,
  timer,
  grade,
  isReview,
  previousAttempt,
  onClose,
  onSubmit,
}: {
  question: Question;
  draft: PracticeDraft;
  timer: TimerState | null;
  grade: { autoGrade: string; verdict: string; note: string };
  isReview: boolean;
  previousAttempt?: Attempt;
  onClose: () => void;
  onSubmit: (payload: FinishPayload) => Promise<void>;
}) {
  const { data } = useApp();
  const now = useNow(1000);
  const [status, setStatus] = useState<AttemptStatus | ''>(() => {
    if (draft.status) return draft.status;
    if (draft.sawSolution) return 'after_solution';
    if (draft.hintLevel > 0) return 'hint_assisted';
    return '';
  });
  const [selfVerdict, setSelfVerdict] = useState<Verdict>(() => {
    if (draft.selfVerdict) return draft.selfVerdict;
    if (grade.autoGrade === 'correct') return 'correct';
    if (grade.autoGrade === 'incorrect') return 'incorrect';
    return 'pending';
  });
  const [causes, setCauses] = useState<ErrorCause[]>(draft.errorCauses ?? []);
  const [note, setNote] = useState(draft.note ?? '');
  const [stepChecks, setStepChecks] = useState<boolean[]>(
    draft.stepChecks?.length ? draft.stepChecks : (question.steps ?? []).map(() => false),
  );
  const [tooLongTouched, setTooLongTouched] = useState(false);
  const [tooLongManual, setTooLongManual] = useState(false);
  const [addToReview, setAddToReview] = useState(true);
  const [manualDate, setManualDate] = useState('');
  const [saving, setSaving] = useState(false);

  const eff = timer ? effectiveMs(timer, now) : 0;
  const el = timer ? elapsedMs(timer, now) : 0;
  const overTime = eff > question.estimatedMinutes * 60000;
  const tooLong = tooLongTouched ? tooLongManual : overTime;
  const sawSolution = draft.sawSolution;
  const hintUsed = draft.hintLevel > 0;
  const independentBlocked = sawSolution || hintUsed;

  const statusOptions: AttemptStatus[] = ['independent', 'hint_assisted', 'after_solution', 'incomplete', 'guessed'];

  const submit = async () => {
    if (!status) return;
    setSaving(true);
    try {
      let finalVerdict = selfVerdict;
      if (grade.autoGrade === 'correct' && finalVerdict === 'incorrect') finalVerdict = 'correct';
      if (grade.autoGrade === 'incorrect' && finalVerdict === 'correct') finalVerdict = 'incorrect';
      await onSubmit({
        status,
        selfVerdict: finalVerdict,
        errorCauses: causes,
        tooLong,
        note,
        stepChecks,
        addToReview,
        reviewDate: manualDate || undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const previewAttempt: Attempt = {
    id: 'preview',
    questionId: question.id,
    questionVersion: question.version,
    mode: draft.mode,
    startedAt: timer?.startedAt ?? now,
    finishedAt: now,
    elapsedMs: el,
    activeMs: eff,
    pausedMs: Math.max(0, el - eff),
    answer: draft.answer,
    imageIds: draft.imageIds,
    hintLevelUsed: draft.hintLevel,
    sawSolution,
    status: status || 'independent',
    autoGrade: grade.autoGrade as Attempt['autoGrade'],
    selfVerdict,
    errorCauses: causes,
    tooLong,
    note,
    createdAt: now,
  };
  const existing = data.reviews.find((r) => r.questionId === question.id && !r.deletedAt);
  const decision = decideSchedule({ question, attempt: previewAttempt, review: existing, intervals: data.settings.intervals });

  return (
    <Modal title="完成并核对本次作答" onClose={onClose} wide>
      <div className="stack">
        <div className="row">
          <span className="badge">有效学习 {formatDuration(eff)}</span>
          <span className="badge">总经过 {formatDuration(el)}</span>
          <span className={`badge ${grade.autoGrade === 'correct' ? 'ok' : grade.autoGrade === 'incorrect' ? 'danger' : 'warn'}`}>
            {grade.autoGrade === 'correct'
              ? '自动判定：正确'
              : grade.autoGrade === 'incorrect'
                ? '自动判定：错误'
                : grade.autoGrade === 'self'
                  ? '开放题：需自评'
                  : '待确认'}
          </span>
          {overTime ? <span className="badge warn">超过预计用时</span> : null}
        </div>
        <div className={`notice ${grade.autoGrade === 'correct' ? 'ok' : grade.autoGrade === 'incorrect' ? 'danger' : 'info'}`}>
          {grade.note}
          {question.type === 'solution' || question.type === 'text'
            ? ' 解答题/文本题不做自动判分，请对照参考解答自评并逐步骤核对。'
            : ''}
        </div>

        <div className="field">
          <span className="field-label">作答状态（必选）</span>
          <div className="check-list" role="radiogroup" aria-label="作答状态">
            {statusOptions.map((s) => {
              const blocked = s === 'independent' && independentBlocked;
              return (
                <label key={s} className="check" title={blocked ? '看过提示或解析后不能记为独立完成' : undefined}>
                  <input
                    type="radio"
                    name="attempt-status"
                    checked={status === s}
                    disabled={blocked}
                    onChange={() => setStatus(s)}
                  />
                  {ATTEMPT_STATUS_LABEL[s]}
                  {blocked ? '（不可选）' : ''}
                </label>
              );
            })}
          </div>
          {independentBlocked ? (
            <span className="field-hint">
              本次已使用第 {draft.hintLevel} 级提示{sawSolution ? '并查看了完整解析' : ''}，因此不能记为“独立完成”。
            </span>
          ) : (
            <span className="field-hint">
              “独立完成”要求未使用提示、未看完整解析；“猜对/结果对但过程不确定”会按不熟练处理。
            </span>
          )}
        </div>

        <div className="field">
          <span className="field-label">答案与过程自评</span>
          <div className="check-list">
            {(['correct', 'partial', 'incorrect', 'uncertain', 'format_diff', 'pending'] as Verdict[]).map((v) => (
              <label key={v} className="check">
                <input
                  type="radio"
                  name="self-verdict"
                  checked={selfVerdict === v}
                  disabled={
                    (grade.autoGrade === 'correct' && v === 'incorrect') ||
                    (grade.autoGrade === 'incorrect' && v === 'correct')
                  }
                  onChange={() => setSelfVerdict(v)}
                />
                {VERDICT_LABEL[v]}
              </label>
            ))}
          </div>
          <span className="field-hint">
            单选/数值/固定文本题由程序自动判定；若答案形式不同但可能等价，请选“答案形式不同，待确认”。程序不做数学等价推断，不会用随机代入宣称严格证明。
          </span>
        </div>

        {question.type === 'solution' || question.type === 'text' ? (
          <details>
            <summary style={{ cursor: 'pointer' }}>逐步骤核对（{question.steps?.length ?? 0} 步）</summary>
            <div className="stack-sm mt8">
              {question.steps?.map((s, i) => (
                <label key={i} className="check" style={{ alignItems: 'flex-start' }}>
                  <input
                    type="checkbox"
                    checked={!!stepChecks[i]}
                    onChange={(e) =>
                      setStepChecks((prev) => {
                        const next = [...prev];
                        next[i] = e.target.checked;
                        return next;
                      })
                    }
                  />
                  <span>
                    <MathText text={s} />
                  </span>
                </label>
              ))}
            </div>
          </details>
        ) : null}

        <div className="field">
          <span className="field-label">错因（可多选；做错、未完成、猜对、看提示才完成时建议记录）</span>
          <div className="check-list">
            {ERROR_CAUSES.map((c) => (
              <label key={c} className="check">
                <input
                  type="checkbox"
                  checked={causes.includes(c)}
                  onChange={(e) =>
                    setCauses((prev) => (e.target.checked ? [...prev, c] : prev.filter((x) => x !== c)))
                  }
                />
                {c}
              </label>
            ))}
          </div>
        </div>

        <label className="check">
          <input
            type="checkbox"
            checked={tooLong}
            onChange={(e) => {
              setTooLongTouched(true);
              setTooLongManual(e.target.checked);
            }}
          />
          本题用时过长（当前有效 {formatDuration(eff)}，预计 {formatMinutes(question.estimatedMinutes)}）
        </label>

        <div className="field">
          <label htmlFor="finish-note">本次笔记（可选，可包含 LaTeX）</label>
          <textarea
            id="finish-note"
            className="textarea"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="记录卡点、关键思路、待确认的问题"
          />
        </div>

        {isReview && previousAttempt ? (
          <div className="card flat">
            <div className="card-title">上次错因对照</div>
            <div className="small">
              上次状态：{ATTEMPT_STATUS_LABEL[previousAttempt.status]}；错因：
              {previousAttempt.errorCauses.join('、') || '未记录'}；提示级别：{previousAttempt.hintLevelUsed}
            </div>
            {previousAttempt.note ? <div className="small pre-wrap mt8">上次笔记：{previousAttempt.note}</div> : null}
          </div>
        ) : null}

        <div className="card flat">
          <div className="card-title">复习安排（按当前设置的可解释规则计算，可手动修改日期）</div>
          <div className="small">
            本次判定：
            {decision.action === 'advance'
              ? '进阶'
              : decision.action === 'reset'
                ? '重置到最短间隔'
                : decision.action === 'shorten'
                  ? '保持当前档位'
                  : '暂不延长'}
            ；下次间隔 {decision.intervalDays} 天，预计复习日期 {decision.dueDate}。
          </div>
          <div className="small muted mt8">{decision.reason}</div>
          <label className="check mt8">
            <input type="checkbox" checked={addToReview} onChange={(e) => setAddToReview(e.target.checked)} />
            {existing ? '更新本题在复习队列中的安排' : '加入复习队列'}
          </label>
          {addToReview ? (
            <div className="field mt8">
              <label htmlFor="manual-review-date">手动指定下次复习日期（可选；留空则采用上面的自动调度）</label>
              <input
                id="manual-review-date"
                type="date"
                className="input"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
              />
            </div>
          ) : null}
          <div className="tiny muted mt8">
            默认间隔 1/3/7/14/30 天只是初始策略，不是唯一科学标准；可在“设置”中修改，或随时在复习队列中手动调整。基础题与综合题使用不同序列。
          </div>
        </div>
      </div>
      <div className="modal-foot">
        <button className="btn" onClick={onClose}>继续作答</button>
        <button className="btn primary" onClick={submit} disabled={!status || saving}>
          {saving ? '正在保存…' : '保存本次作答'}
        </button>
      </div>
    </Modal>
  );
}
