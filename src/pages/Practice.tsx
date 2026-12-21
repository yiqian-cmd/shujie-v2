import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { useNow } from '../state/useNow';
import { dbGet, dbPut, dbDelete } from '../db/db';
import { autoGradeAnswer, isIndependentCorrectAttempt } from '../lib/grade';
import { applySchedule, createReviewItem, shouldCollectAsWeak } from '../lib/schedule';
import { formatDuration, formatMinutes, uid, todayStr } from '../lib/date';
import { effectiveMs, elapsedMs, finalizeTimer, pauseTimer, resumeTimer, startTimer } from '../lib/timer';
import {
  ATTEMPT_STATUS_LABEL,
  QUESTION_TYPE_LABEL,
  VERDICT_LABEL,
  AI_FLAG_LABEL,
  type AiFlag,
  type Attempt,
  type AttemptStatus,
  type ErrorCause,
  type PracticeDraft,
  type Question,
  type TimerState,
  type Verdict,
  type KnowledgeStatus,
} from '../types';
import { MathPreview, MathText } from '../components/MathText';
import { QuestionBadges, AttemptStatusBadge } from '../components/Badges';
import { ImageUpload } from '../components/ImageUpload';
import { Modal } from '../components/Modal';
import { FinishModal, type FinishPayload } from '../components/FinishModal';
import { AiGradingPanel } from '../components/AiGradingPanel';

const draftKey = (qid: string) => `draft:${qid}`;

interface SavedTimer {
  questionId: string;
  timer: TimerState;
}

function stripDelims(s: string): string {
  return s.trim().replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').replace(/^\\\(|\\\)$/g, '');
}

function answerDisplay(q: Question): string {
  const a = q.answer;
  if (a.kind === 'open') return a.reference;
  if (a.kind === 'numeric') return String(a.value);
  return a.value;
}

export function Practice() {
  const { data, saveAttempt, saveReview, saveQuestion, saveKnowledge, saveTask, updateSettings, toast, apiKey } = useApp();
  const { route, navigate, navSeq } = useRouter();
  const now = useNow(1000);
  const routeQ = route.name === 'practice' ? route : null;
  const questionId = routeQ?.questionId;
  const question = useMemo(
    () => data.questions.find((q) => q.id === questionId && !q.deletedAt),
    [data.questions, questionId],
  );

  const [timer, setTimer] = useState<TimerState | null>(null);
  const [draft, setDraft] = useState<PracticeDraft | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [focus, setFocus] = useState(false);
  const [latexOpen, setLatexOpen] = useState(false);
  const [latexInput, setLatexInput] = useState('');
  const [latexTarget, setLatexTarget] = useState<'answer' | 'note'>('answer');
  const [hintOpen, setHintOpen] = useState(0);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [zoomImageId, setZoomImageId] = useState<string | null>(null);
  const [editingMinutes, setEditingMinutes] = useState<number | null>(null);
  const [completedAttempt, setCompletedAttempt] = useState<Attempt | null>(null);
  const [suggestedStatus, setSuggestedStatus] = useState<{ id: string; status: KnowledgeStatus; reason: string }[]>([]);
  const saveTimeout = useRef<number | null>(null);

  // 加载题目对应的草稿与计时状态
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!question) {
        setLoaded(true);
        return;
      }
      setLoaded(false);
      setCompletedAttempt(null);
      setSolutionOpen(false);
      setHintOpen(0);
      setLatexOpen(false);
      setSuggestedStatus([]);
      setDirty(false);
      try {
        const savedDraft = await dbGet<{ key: string; value: PracticeDraft }>('meta', draftKey(question.id));
        const savedTimer = await dbGet<{ key: string; value: SavedTimer }>('meta', 'timer');
        if (cancelled) return;
        let d = savedDraft?.value;
        if (!d) {
          const nowMs = Date.now();
          d = {
            questionId: question.id,
            taskId: routeQ?.taskId,
            mode: routeQ?.mode ?? 'first',
            reviewItemId: routeQ?.reviewId,
            paperId: routeQ?.paperId,
            timed: routeQ?.timed,
            startedAt: nowMs,
            runningSince: null,
            activeMs: 0,
            pausedTotalMs: 0,
            pausedAt: null,
            answer: '',
            answerLatex: '',
            note: '',
            hintLevel: 0,
            sawSolution: false,
            imageIds: [],
            stepChecks: (question.steps ?? []).map(() => false),
            errorCauses: [],
            savedAt: nowMs,
          };
        } else {
          d = {
            ...d,
            taskId: routeQ?.taskId ?? d.taskId,
            reviewItemId: routeQ?.reviewId ?? d.reviewItemId,
            mode: routeQ?.mode ?? d.mode,
          };
        }
        setDraft(d);
        if (savedTimer?.value && savedTimer.value.questionId === question.id) {
          setTimer(savedTimer.value.timer);
        } else {
          if (savedTimer?.value && savedTimer.value.questionId !== question.id) {
            // 把上一题的计时归档保存，避免丢失；本题恢复自己的计时
            const old = savedTimer.value.timer;
            const archived = old.runningSince !== null ? pauseTimer(old, Date.now()) : old;
            await dbPut('meta', { key: `timer:${savedTimer.value.questionId}`, value: archived });
            await dbDelete('meta', 'timer');
          }
          const savedOld = await dbGet<TimerState>('meta', `timer:${question.id}`);
          setTimer(savedOld ?? null);
        }
        setLoaded(true);
      } catch (e) {
        if (!cancelled) {
          toast('danger', `读取作答草稿失败：${e instanceof Error ? e.message : String(e)}`);
          setLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, routeQ?.taskId, routeQ?.reviewId, routeQ?.mode, routeQ?.paperId, routeQ?.timed, navSeq]);

  // 离开页面时提示未提交的作答
  useEffect(() => {
    if (!dirty || completedAttempt) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, completedAttempt]);

  // 专注模式：给 body 加类以隐藏导航/侧栏；Esc 退出
  useEffect(() => {
    if (focus) document.body.classList.add('focus-mode');
    else document.body.classList.remove('focus-mode');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocus(false);
    };
    if (focus) document.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('focus-mode');
      document.removeEventListener('keydown', onKey);
    };
  }, [focus]);

  const persistDraft = useCallback(async (d: PracticeDraft) => {
    await dbPut('meta', { key: draftKey(d.questionId), value: { ...d, savedAt: Date.now() } });
  }, []);

  const persistTimer = useCallback(async (qid: string, t: TimerState | null) => {
    if (t === null) {
      await dbDelete('meta', 'timer');
      await dbDelete('meta', `timer:${qid}`);
    } else {
      await dbPut('meta', { key: 'timer', value: { questionId: qid, timer: t } satisfies SavedTimer });
      await dbPut('meta', { key: `timer:${qid}`, value: t });
    }
  }, []);

  const updateDraft = useCallback(
    (patch: Partial<PracticeDraft>) => {
      setDraft((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        if (saveTimeout.current) window.clearTimeout(saveTimeout.current);
        saveTimeout.current = window.setTimeout(() => {
          persistDraft(next).catch(() => undefined);
        }, 250);
        return next;
      });
      setDirty(true);
    },
    [persistDraft],
  );

  const startOrResume = async () => {
    if (!question) return;
    const t = timer ? resumeTimer(timer) : startTimer();
    setTimer(t);
    await persistTimer(question.id, t);
  };

  const doPause = async () => {
    if (!question || !timer) return;
    const t = pauseTimer(timer);
    setTimer(t);
    await persistTimer(question.id, t);
  };

  const resetTimer = async () => {
    if (!question) return;
    if (!window.confirm('确定重置本题计时吗？已累计的有效学习时间将清零（作答草稿保留）。')) return;
    const t = startTimer();
    setTimer(t);
    await persistTimer(question.id, t);
    toast('info', '计时已重置并重新开始。');
  };

  // 用户开始作答但尚未开始计时时自动启动，避免漏记时间；已暂停时不自动恢复
  const ensureTimerStarted = async () => {
    if (!question || timer) return;
    const t = startTimer();
    setTimer(t);
    await persistTimer(question.id, t);
  };

  const currentHintLevel = draft?.hintLevel ?? 0;
  const hints = question?.hints ?? {};
  const hintList = [hints.level1, hints.level2, hints.level3, hints.level4];

  const revealHint = async (level: number) => {
    if (!question) return;
    await ensureTimerStarted();
    if (level > currentHintLevel) updateDraft({ hintLevel: level });
    setHintOpen(level);
  };

  const revealSolution = async () => {
    if (!question) return;
    await ensureTimerStarted();
    setSolutionOpen(true);
    if (!draft?.sawSolution) updateDraft({ sawSolution: true });
  };

  const insertLatex = () => {
    if (!draft || !latexInput.trim()) return;
    const wrapped = `$${stripDelims(latexInput)}$$`;
    if (latexTarget === 'answer') {
      const next = `${draft.answer}${draft.answer ? ' ' : ''}${wrapped}`;
      updateDraft({ answer: next, answerLatex: next });
    } else {
      updateDraft({ note: `${draft.note}${draft.note ? '\n' : ''}${wrapped}` });
    }
    setLatexInput('');
    toast('ok', '已插入公式。');
  };

  const handleFinish = async (payload: FinishPayload) => {
    if (!question || !draft) return;
    const nowMs = Date.now();
    const t: TimerState = timer ?? { startedAt: nowMs, runningSince: null, activeMs: 0, pausedTotalMs: 0, pausedAt: null };
    const fin = finalizeTimer(t, nowMs);
    const grade = autoGradeAnswer(question, draft.answer);
    const sawSolution = draft.sawSolution || solutionOpen;
    // 规则：看过完整解析或使用过提示，不允许记录为“独立完成”
    let status = payload.status;
    if (sawSolution && status === 'independent') status = 'after_solution';
    if (draft.hintLevel > 0 && status === 'independent') status = 'hint_assisted';
    const attempt: Attempt = {
      id: uid('att'),
      questionId: question.id,
      questionVersion: question.version,
      mode: draft.mode,
      startedAt: t.startedAt,
      finishedAt: nowMs,
      elapsedMs: fin.elapsedMs,
      activeMs: fin.activeMs,
      pausedMs: fin.pausedMs,
      answer: draft.answer,
      answerLatex: draft.answerLatex,
      imageIds: draft.imageIds,
      hintLevelUsed: draft.hintLevel,
      sawSolution,
      status,
      autoGrade: grade.autoGrade,
      autoGradeNote: grade.note,
      selfVerdict: payload.selfVerdict,
      errorCauses: payload.errorCauses,
      tooLong: payload.tooLong,
      note: payload.note,
      stepChecks: payload.stepChecks,
      paperId: draft.paperId,
      reviewItemId: draft.reviewItemId,
      createdAt: nowMs,
    };
    await saveAttempt(attempt);

    // 如果本次作答来自今日任务，完成作答后自动把该任务标记为完成
    if (draft.taskId) {
      const linkedTask = data.tasks.find((x) => x.id === draft.taskId && !x.deletedAt);
      if (linkedTask && !linkedTask.done) {
        await saveTask({ ...linkedTask, done: true, skipped: false, doneAt: nowMs, updatedAt: nowMs });
      }
    }

    // 复习调度
    let updatedReviewId: string | undefined;
    const existingReview = draft.reviewItemId
      ? data.reviews.find((r) => r.id === draft.reviewItemId)
      : data.reviews.find((r) => r.questionId === question.id && !r.deletedAt);
    const weak = shouldCollectAsWeak(attempt, question);
    const needReview = payload.addToReview || weak.collect;
    if (needReview) {
      let base = existingReview;
      if (!base) {
        base = createReviewItem(question, uid('rev'), nowMs, weak.reasons.join('、') || '用户加入复习');
        await saveReview(base);
      }
      const updated = applySchedule(
        base,
        { question, attempt, review: base, intervals: data.settings.intervals },
        base.id,
        nowMs,
      );
      const autoDue = updated.dueDate;
      if (payload.reviewDate) {
        const days = Math.max(
          1,
          Math.round(
            (new Date(`${payload.reviewDate}T00:00:00`).getTime() - new Date(`${todayStr(new Date(nowMs))}T00:00:00`).getTime()) /
              86400000,
          ),
        );
        updated.dueDate = payload.reviewDate;
        updated.intervalDays = days;
        updated.manual = true;
        updated.manualReason = '用户手动指定复习日期';
        updated.lastReason = `用户手动指定复习日期为 ${payload.reviewDate}（默认调度为 ${autoDue}）`;
      }
      await saveReview(updated);
      updatedReviewId = updated.id;
    }

    const suggestions = suggestKnowledge(question, attempt, data.attempts, data.questions, data.knowledge);
    setSuggestedStatus(suggestions);

    await persistTimer(question.id, null);
    await dbDelete('meta', draftKey(question.id));
    await updateSettings((s) => ({ ...s, lastPracticeQuestionId: question.id }));

    setCompletedAttempt({ ...attempt, reviewItemId: updatedReviewId ?? attempt.reviewItemId });
    setTimer(null);
    setDirty(false);
    setFinishOpen(false);
    setHintOpen(0);
    toast('ok', needReview ? '作答已保存，并已按规则安排复习。' : '作答已保存。');
  };

  const applySuggested = async (kid: string, status: KnowledgeStatus, reason: string) => {
    const node = data.knowledge.find((k) => k.id === kid);
    if (!node) return;
    await saveKnowledge({ ...node, status, nextAction: reason, updatedAt: Date.now() });
    toast('ok', `已将“${node.title}”的学习状态更新为建议值。`);
    setSuggestedStatus((prev) => prev.filter((s) => s.id !== kid));
  };

  if (!question) {
    return (
      <div>
        <div className="page-head">
          <h1>做题工作台</h1>
        </div>
        <div className="card">
          <p>未找到指定的题目（可能已被删除或链接有误）。</p>
          <div className="row">
            <button className="btn primary" onClick={() => navigate({ name: 'practice', questionId: 'demo-gs-indef-1', mode: 'first' })}>
              打开示例题
            </button>
            <button className="btn" onClick={() => navigate({ name: 'history' })}>
              查看历史作答
            </button>
            <button className="btn" onClick={() => navigate({ name: 'import' })}>
              导入题目
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!loaded || !draft) {
    return <div className="card">正在恢复上次的题目与计时状态…</div>;
  }

  const questionAttempts = data.attempts
    .filter((a) => a.questionId === question.id)
    .sort((a, b) => b.finishedAt - a.finishedAt);
  const previousAttempt = questionAttempts[0];
  const isReview = draft.mode === 'retry' || !!draft.reviewItemId;
  const grade = autoGradeAnswer(question, draft.answer);
  const timerRunning = timer?.runningSince != null;
  const eff = timer ? effectiveMs(timer, now) : 0;
  const el = timer ? elapsedMs(timer, now) : 0;
  const knowledgeNames = question.knowledgeIds.map(
    (id) => data.knowledge.find((k) => k.id === id)?.title ?? id,
  );
  const canFinish = draft.answer.trim().length > 0 || draft.imageIds.length > 0;
  const visionReady = !!data.settings.ai.baseUrl && !!data.settings.ai.model && data.settings.ai.supportsVision && !!apiKey;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>做题工作台</h1>
          <p>
            {isReview
              ? '复习重做：先独立重做，默认不显示上次答案与笔记；完成后再对照上次错因。'
              : '先独立思考并作答，再逐级查看提示；完整解答需要主动点击显示。'}
          </p>
        </div>
        <div className="row">
          <button className="btn sm" onClick={() => setFocus((f) => !f)} aria-pressed={focus}>
            {focus ? '退出专注模式' : '专注模式'}
          </button>
          {!focus ? (
            <button className="btn sm ghost" onClick={() => navigate({ name: 'home' })}>
              返回首页
            </button>
          ) : null}
        </div>
      </div>

      {focus ? (
        <div className="row-between card flat" style={{ marginBottom: 12 }}>
          <div className="row">
            <strong>专注模式</strong>
            <span className="small muted">
              {timer ? (timerRunning ? '计时中' : '已暂停') : '尚未开始计时'} · 有效 {formatDuration(eff)} · 经过 {formatDuration(el)}
            </span>
          </div>
          <button className="btn sm" onClick={() => setFocus(false)}>
            退出专注
          </button>
        </div>
      ) : null}

      <div className="practice-layout">
        <div className="min0">
          <div className="question-meta">
            <span className="badge">{QUESTION_TYPE_LABEL[question.type]}</span>
            <QuestionBadges q={question} />
            <span className="badge outline">难度 {question.difficulty}/5</span>
            {draft.mode === 'retry' ? (
              <span className="badge info">复习重做</span>
            ) : draft.mode === 'variant' ? (
              <span className="badge info">变式训练</span>
            ) : draft.mode === 'exam' ? (
              <span className="badge info">套卷/真题训练</span>
            ) : (
              <span className="badge outline">首次作答</span>
            )}
            {draft.timed ? <span className="badge warn">限时</span> : null}
          </div>
          <h2 className="mb0" style={{ fontSize: '1.2rem' }}>
            {question.title || '题目'}
          </h2>
          <p className="small muted">
            来源：{question.source}
            {question.year ? ` · ${question.year} 年` : ''}
            {question.questionNo ? ` · 第 ${question.questionNo} 题` : ''} · 知识点：{knowledgeNames.join('、') || '未标注'}
          </p>
          {question.sourceKind === 'demo' ? (
            <div className="notice info small">
              这是内置演示题，用于体验完整学习流程，不是历年真题；答案与关键步骤已人工推导，仍建议你自行核对。
            </div>
          ) : null}
          {question.aiGenerated || question.sourceKind === 'ai' ? (
            <div className="notice warn small">
              这是 AI 生成题，默认状态为“AI 生成，未人工核验”。
              {question.verificationMethod ? ` 验证建议：${question.verificationMethod}` : ''}
              {question.ambiguity ? ` 潜在歧义：${question.ambiguity}` : ''}
            </div>
          ) : null}
          {question.aiFlag ? (
            <div className="notice danger small">
              该题已被标记为“{AI_FLAG_LABEL[question.aiFlag as AiFlag]}”，不再计入可靠正确率统计。
            </div>
          ) : null}
          {isReview && previousAttempt ? (
            <div className="notice small">
              这是一次复习重做。上次作答记录（{new Date(previousAttempt.finishedAt).toLocaleDateString('zh-CN')}）与错因会在你完成本次作答后显示。
            </div>
          ) : null}

          <div className="question-stem">
            <MathText text={question.stem} />
            {question.options && question.options.length > 0 && question.type === 'single' ? (
              <div className="option-list" role="radiogroup" aria-label="选项">
                {question.options.map((o) => (
                  <label key={o.key} className={`option-item ${draft.answer === o.key ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name={`opt-${question.id}`}
                      value={o.key}
                      checked={draft.answer === o.key}
                      onChange={() => {
                        ensureTimerStarted();
                        updateDraft({ answer: o.key });
                      }}
                      disabled={!!completedAttempt}
                    />
                    <span className="option-key">{o.key}</span>
                    <span className="min0">
                      <MathText text={o.text} />
                    </span>
                  </label>
                ))}
              </div>
            ) : null}
          </div>

          {!completedAttempt ? (
            <div className="card stack" style={{ marginBottom: 14 }}>
              <div className="row-between">
                <h3 className="mb0">我的作答</h3>
                <div className="row">
                  <button
                    className="btn sm"
                    onClick={() => {
                      setLatexTarget('answer');
                      setLatexOpen((v) => !v);
                    }}
                    aria-expanded={latexOpen}
                  >
                    LaTeX 输入与预览
                  </button>
                </div>
              </div>
              {question.type === 'single' ? (
                <div className="field">
                  <label htmlFor="ans-single">所选选项</label>
                  <select
                    id="ans-single"
                    className="select"
                    value={draft.answer}
                    onChange={(e) => {
                      ensureTimerStarted();
                      updateDraft({ answer: e.target.value });
                    }}
                  >
                    <option value="">请选择</option>
                    {question.options?.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.key}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="field">
                  <label htmlFor="ans-text">
                    {question.type === 'fill'
                      ? '填空答案（数值题请按题目要求填写；文本题可使用 $...$ 输入公式）'
                      : question.type === 'solution'
                        ? '解答过程（可写文字、公式；也可上传纸笔解答图片）'
                        : '文本作答'}
                  </label>
                  <textarea
                    id="ans-text"
                    className="textarea mono"
                    rows={question.type === 'solution' ? 9 : 4}
                    value={draft.answer}
                    onChange={(e) => {
                      ensureTimerStarted();
                      updateDraft({ answer: e.target.value, answerLatex: e.target.value });
                    }}
                    placeholder={
                      question.type === 'fill'
                        ? '例如：1/3 或 0.3333（请按题目要求的格式）'
                        : '写下你的思路与过程；数学公式可用 $...$ 包裹'
                    }
                  />
                  {draft.answer.trim() ? (
                    <div className="card flat" style={{ background: 'var(--surface-2)' }}>
                      <div className="tiny muted">作答预览</div>
                      <MathText text={draft.answer} />
                    </div>
                  ) : null}
                </div>
              )}

              {latexOpen ? (
                <div className="card flat stack-sm">
                  <div className="field">
                    <label htmlFor="latex-input">输入 LaTeX（插入到{latexTarget === 'note' ? '笔记' : '作答'}）</label>
                    <textarea
                      id="latex-input"
                      className="textarea mono"
                      rows={3}
                      value={latexInput}
                      onChange={(e) => setLatexInput(e.target.value)}
                      placeholder={'例如：\\int x e^x\\,dx=(x-1)e^x+C'}
                    />
                  </div>
                  <div className="card flat" style={{ background: 'var(--surface-2)' }}>
                    <div className="tiny muted">预览</div>
                    <MathPreview latex={stripDelims(latexInput)} />
                  </div>
                  <div className="row">
                    <button className="btn sm primary" onClick={insertLatex} disabled={!latexInput.trim()}>
                      插入公式
                    </button>
                    <button className="btn sm" onClick={() => setLatexTarget(latexTarget === 'answer' ? 'note' : 'answer')}>
                      插入目标：{latexTarget === 'answer' ? '作答' : '笔记'}
                    </button>
                    <button className="btn sm ghost" onClick={() => setLatexOpen(false)}>
                      收起
                    </button>
                  </div>
                  <span className="field-hint">
                    支持 KaTeX 常用命令。插入后会以 $...$ 形式进入作答，提交时随作答保存。
                  </span>
                </div>
              ) : null}

              <div className="field">
                <span className="field-label">纸笔解答图片（可选）</span>
                <ImageUpload
                  onUploaded={async (imgs) => {
                    await ensureTimerStarted();
                    updateDraft({ imageIds: [...draft.imageIds, ...imgs.map((i) => i.id)] });
                    toast('ok', `已保存 ${imgs.length} 张图片。`);
                  }}
                  label="拍照/选择图片"
                />
                {visionReady ? (
                  <span className="field-hint">
                    已保存到本机。当前已配置视觉模型，可在“拍照解析”页选择这张图片进行分析。
                  </span>
                ) : (
                  <span className="field-hint">
                    <strong>仅保存图片，不自动批改。</strong>{' '}
                    当前未配置可用的视觉模型；图片作为作答记录保存，你可以在“拍照解析”页使用无 API 流程（复制提示词给其他 AI，再粘贴 JSON 结果）。
                  </span>
                )}
                {draft.imageIds.length > 0 ? (
                  <div className="image-grid">
                    {draft.imageIds.map((id) => {
                      const img = data.images.find((x) => x.id === id);
                      return img ? (
                        <img
                          key={id}
                          src={img.dataUrl}
                          alt="已上传的作答图片"
                          className="image-thumb"
                          onClick={() => setZoomImageId(id)}
                        />
                      ) : null;
                    })}
                  </div>
                ) : null}
              </div>

              <div className="field">
                <label htmlFor="draft-note">题目笔记（可选；提交时随作答保存，也可在提交后转为题目笔记）</label>
                <textarea
                  id="draft-note"
                  className="textarea"
                  rows={2}
                  value={draft.note}
                  onChange={(e) => updateDraft({ note: e.target.value })}
                  placeholder="记录思路、卡点或待确认的问题"
                />
              </div>
            </div>
          ) : null}

          {!completedAttempt ? (
            <div className="card stack" style={{ marginBottom: 14 }}>
              <div className="row-between">
                <h3 className="mb0">分级提示与解答</h3>
                <span className="small muted">已展开到第 {draft.hintLevel} 级提示</span>
              </div>
              <p className="small muted mb0">
                提示不会自动显示。每展开一级都会记录到本次作答的“提示使用级别”；看提示后完成不会被统计为独立完成。
              </p>
              <div className="stack-sm">
                {[1, 2, 3, 4].map((lvl) => {
                  const text = hintList[lvl - 1];
                  const unlocked = currentHintLevel >= lvl;
                  const isOpen = hintOpen === lvl;
                  return (
                    <div key={lvl} className="hint-level">
                      <div className="row-between">
                        <h4>
                          第 {lvl} 级：
                          {lvl === 1 ? '涉及的知识点' : lvl === 2 ? '结构、条件或切入点' : lvl === 3 ? '关键公式或方法' : '部分推导'}
                        </h4>
                        {unlocked ? (
                          <button className="btn sm ghost" onClick={() => setHintOpen(isOpen ? 0 : lvl)} aria-expanded={isOpen}>
                            {isOpen ? '收起' : '显示'}
                          </button>
                        ) : (
                          <button
                            className="btn sm"
                            onClick={() => revealHint(lvl)}
                            disabled={lvl > currentHintLevel + 1}
                          >
                            {lvl > currentHintLevel + 1 ? `需先展开第 ${lvl - 1} 级` : `展开第 ${lvl} 级提示`}
                          </button>
                        )}
                      </div>
                      {unlocked && isOpen ? (
                        <div className="mt8">
                          {text ? (
                            <>
                              {question.hintsAiGenerated ? (
                                <span className="badge warn">AI 生成提示，未人工核验</span>
                              ) : null}
                              <MathText text={text} />
                            </>
                          ) : (
                            <p className="small muted mb0">
                              这道题尚未填写该级提示。你可以在题目管理中手动补充，或配置 AI 后生成并明确标记为 AI 内容。
                            </p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <div className="card flat" style={{ background: 'var(--surface-2)' }}>
                <div className="row-between">
                  <div>
                    <strong>完整解答</strong>
                    <div className="small muted">查看后，本次作答不会统计为“独立完成”或“首次独立做对”。</div>
                  </div>
                  <button className="btn" onClick={revealSolution} disabled={solutionOpen}>
                    查看完整解答
                  </button>
                </div>
                {solutionOpen ? (
                  <div className="solution-box mt12">
                    <h4>答案</h4>
                    <MathText text={answerDisplay(question)} />
                    <h4>解题步骤</h4>
                    <MathText text={question.solution} />
                    {question.steps && question.steps.length > 0 ? (
                      <>
                        <h4>关键步骤</h4>
                        <ol>
                          {question.steps.map((s, i) => (
                            <li key={i}>
                              <MathText text={s} />
                            </li>
                          ))}
                        </ol>
                      </>
                    ) : null}
                    {question.conditions ? (
                      <>
                        <h4>适用条件</h4>
                        <MathText text={question.conditions} />
                      </>
                    ) : null}
                    {question.commonErrors.length > 0 ? (
                      <>
                        <h4>易错点</h4>
                        <ul>
                          {question.commonErrors.map((s, i) => (
                            <li key={i}>
                              <MathText text={s} />
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                    <div className="tiny muted">
                      验证状态：
                      {question.verifyStatus === 'verified' ? '已核验' : question.verifyStatus === 'pending' ? '待核验' : '未核验'}。
                      {question.sourceKind === 'demo' ? '内置演示题，非真题。' : ''}
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="row">
                <button className="btn primary" onClick={() => setFinishOpen(true)} disabled={!canFinish}>
                  完成并核对
                </button>
                <span className="small muted">
                  {canFinish ? '完成后可记录作答状态、错因并安排复习。' : '请先填写答案或上传纸笔解答图片。'}
                </span>
              </div>
            </div>
          ) : null}

          {completedAttempt ? (
            <div className="card stack" style={{ marginBottom: 14 }}>
              <div className="row-between">
                <h3 className="mb0">本次作答已保存</h3>
                <button
                  className="btn sm"
                  onClick={() => navigate({ name: 'practice', questionId: question.id, mode: 'retry' })}
                >
                  再做一次（保留本次记录）
                </button>
              </div>
              <div className="row">
                <AttemptStatusBadge status={completedAttempt.status} />
                <span
                  className={`badge ${
                    completedAttempt.autoGrade === 'correct'
                      ? 'ok'
                      : completedAttempt.autoGrade === 'incorrect'
                        ? 'danger'
                        : 'warn'
                  }`}
                >
                  {completedAttempt.autoGrade === 'correct'
                    ? '自动判定：正确'
                    : completedAttempt.autoGrade === 'incorrect'
                      ? '自动判定：错误'
                      : completedAttempt.autoGrade === 'self'
                        ? '开放题：需自评'
                        : '自动判定：待确认'}
                </span>
                <span className="badge">自评：{VERDICT_LABEL[completedAttempt.selfVerdict]}</span>
                <span className="badge">提示：第 {completedAttempt.hintLevelUsed} 级</span>
                {completedAttempt.sawSolution ? <span className="badge warn">已看完整解析</span> : null}
                <span className="badge">有效 {formatDuration(completedAttempt.activeMs)}</span>
                <span className="badge">经过 {formatDuration(completedAttempt.elapsedMs)}</span>
              </div>
              {completedAttempt.errorCauses.length > 0 ? (
                <div className="row">
                  <span className="small muted">错因：</span>
                  {completedAttempt.errorCauses.map((c) => (
                    <span key={c} className="badge danger">
                      {c}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="notice small">
                {completedAttempt.autoGradeNote}
                {completedAttempt.status === 'after_solution' ? ' 本次记录为“看解析后理解”，不会统计为独立做对。' : ''}
                {completedAttempt.autoGrade === 'correct' && completedAttempt.status === 'guessed'
                  ? ' 本次记录为“猜对/结果对但过程不确定”，不会统计为稳定掌握。'
                  : ''}
              </div>
              {completedAttempt.note ? (
                <div className="field">
                  <span className="field-label">本次笔记</span>
                  <div className="pre-wrap">
                    <MathText text={completedAttempt.note} />
                  </div>
                </div>
              ) : null}
              <div>
                <h4>完整答案与解答</h4>
                <div className="solution-box">
                  <div className="tiny muted">标准答案</div>
                  <MathText text={answerDisplay(question)} />
                  <div className="tiny muted mt8">解题步骤</div>
                  <MathText text={question.solution} />
                </div>
              </div>
              {question.steps && question.steps.length > 0 ? (
                <div>
                  <h4>逐步骤核对</h4>
                  <ul className="list-plain">
                    {question.steps.map((s, i) => (
                      <li key={i} className="list-item">
                        <label className="check" style={{ alignItems: 'flex-start' }}>
                          <input type="checkbox" checked={!!completedAttempt.stepChecks?.[i]} readOnly />
                          <span>
                            <MathText text={s} />
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <p className="small muted">步骤勾选状态已随本次作答保存。解答题请把“答案正确”和“过程正确”分开判断。</p>
                </div>
              ) : null}
              {suggestedStatus.length > 0 ? (
                <div className="notice info">
                  <strong>知识点状态建议（不会自动改为“完全掌握”）</strong>
                  <ul className="mt8">
                    {suggestedStatus.map((s) => (
                      <li key={s.id}>
                        {data.knowledge.find((k) => k.id === s.id)?.title ?? s.id}：建议为“
                        {s.status === 'needs_review'
                          ? '需复习'
                          : s.status === 'can_basic'
                            ? '可独立完成基础题'
                            : s.status === 'can_comprehensive'
                              ? '可完成综合应用'
                              : '已学但不熟'}
                        ”（{s.reason}）
                        <button
                          className="btn sm"
                          style={{ marginLeft: 8 }}
                          onClick={() => applySuggested(s.id, s.status, s.reason)}
                        >
                          采用建议
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <AiGradingPanel
                question={question}
                attempt={completedAttempt}
                onSaved={(review) => setCompletedAttempt({ ...completedAttempt, aiReview: review })}
              />
            </div>
          ) : null}

          {previousAttempt && !completedAttempt ? (
            <details className="card" style={{ marginBottom: 14 }}>
              <summary style={{ cursor: 'pointer' }}>
                本题历史作答（{questionAttempts.length} 次；默认折叠，复习时先不看）
              </summary>
              <div className="stack-sm mt12">
                {questionAttempts.map((a, i) => (
                  <div key={a.id} className="card flat">
                    <div className="row">
                      <span className="badge">第 {questionAttempts.length - i} 次</span>
                      <AttemptStatusBadge status={a.status} />
                      <span className="small muted">{new Date(a.finishedAt).toLocaleString('zh-CN')}</span>
                      <span className="small muted">提示 {a.hintLevelUsed} 级</span>
                      <span className="small muted">有效 {formatDuration(a.activeMs)}</span>
                    </div>
                    {a.errorCauses.length > 0 ? <div className="small mt8">错因：{a.errorCauses.join('、')}</div> : null}
                    {a.note ? <div className="small mt8 pre-wrap">笔记：{a.note}</div> : null}
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>

        <aside className="practice-side stack">
          <div className="card stack-sm">
            <h3 className="mb0">计时器</h3>
            <div>
              <div className="timer-display" aria-live="off">
                {formatDuration(eff)}
              </div>
              <div className="timer-sub">有效学习时间（暂停不累计）</div>
            </div>
            <div className="small muted">总经过时间：{formatDuration(el)}（包含暂停）</div>
            <div className="row">
              {!timer ? (
                <button className="btn primary sm" onClick={startOrResume}>
                  开始
                </button>
              ) : timerRunning ? (
                <button className="btn sm" onClick={doPause}>
                  暂停
                </button>
              ) : (
                <button className="btn primary sm" onClick={startOrResume}>
                  继续
                </button>
              )}
              {timer ? (
                <button className="btn sm ghost" onClick={resetTimer}>
                  重置
                </button>
              ) : null}
            </div>
            <p className="tiny muted mb0">
              口径：有效学习时间只累计“运行中”的时间段；总经过时间从开始计时算起，包含暂停。刷新或重新打开本题会按时间戳恢复，不会重复累计或归零。
              {timer && !timerRunning ? ' 当前已暂停。' : ''}
            </p>
          </div>
          <div className="card stack-sm">
            <h3 className="mb0">预计用时</h3>
            <div className="row">
              <span>{formatMinutes(editingMinutes ?? question.estimatedMinutes)}</span>
              {editingMinutes === null ? (
                <button className="btn sm ghost" onClick={() => setEditingMinutes(question.estimatedMinutes)}>
                  修改
                </button>
              ) : (
                <>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    className="input"
                    style={{ width: 90 }}
                    value={editingMinutes}
                    onChange={(e) => setEditingMinutes(Number(e.target.value))}
                    aria-label="预计用时（分钟）"
                  />
                  <button
                    className="btn sm primary"
                    onClick={async () => {
                      await saveQuestion({
                        ...question,
                        estimatedMinutes: Math.max(1, Math.min(240, Math.round(editingMinutes))),
                        updatedAt: Date.now(),
                      });
                      setEditingMinutes(null);
                      toast('ok', '预计用时已更新。');
                    }}
                  >
                    保存
                  </button>
                  <button className="btn sm ghost" onClick={() => setEditingMinutes(null)}>
                    取消
                  </button>
                </>
              )}
            </div>
            <p className="tiny muted mb0">用时超过预计用时后，完成时会提示“用时过长”，可手动勾选是否收录为不熟练题。</p>
          </div>
          <div className="card stack-sm">
            <h3 className="mb0">本题操作</h3>
            <button
              className="btn sm"
              onClick={async () => {
                await saveQuestion({ ...question, favorite: !question.favorite, updatedAt: Date.now() });
                toast('ok', question.favorite ? '已取消收藏。' : '已收藏，可在题目管理中查看。');
              }}
            >
              {question.favorite ? '取消收藏' : '收藏本题'}
            </button>
            <button className="btn sm" onClick={() => navigate({ name: 'notes' })}>
              打开笔记
            </button>
            <button className="btn sm ghost" onClick={() => navigate({ name: 'history' })}>
              查看全部历史
            </button>
            {draft.taskId ? (
              <button className="btn sm ghost" onClick={() => navigate({ name: 'home' })}>
                返回今日任务
              </button>
            ) : null}
          </div>
          {question.conditions && !completedAttempt ? (
            <div className="card">
              <h3>适用条件</h3>
              <p className="small muted">先自行回忆适用条件；完成后再对照。</p>
            </div>
          ) : null}
        </aside>
      </div>

      {finishOpen ? (
        <FinishModal
          question={question}
          draft={draft}
          timer={timer}
          grade={grade}
          isReview={isReview}
          previousAttempt={previousAttempt}
          onClose={() => setFinishOpen(false)}
          onSubmit={handleFinish}
        />
      ) : null}

      {zoomImageId ? (
        <Modal title="作答图片" onClose={() => setZoomImageId(null)} wide>
          {(() => {
            const img = data.images.find((x) => x.id === zoomImageId);
            return img ? <img src={img.dataUrl} alt="作答图片大图" className="image-full" /> : <p>图片不存在</p>;
          })()}
          <p className="small muted">图片仅保存在本机，不自动识别、不自动批改。</p>
        </Modal>
      ) : null}
    </div>
  );
}

// 知识点状态建议：基于该知识点下不同题目的独立完成次数，不因单题就判定“完全掌握”
export function suggestKnowledge(
  question: Question,
  newAttempt: Attempt,
  attempts: Attempt[],
  questions: Question[],
  knowledge: { id: string; status: string }[],
): { id: string; status: KnowledgeStatus; reason: string }[] {
  const out: { id: string; status: KnowledgeStatus; reason: string }[] = [];
  const all = [...attempts, newAttempt];
  for (const kid of question.knowledgeIds) {
    const node = knowledge.find((k) => k.id === kid);
    if (!node) continue;
    const related = questions.filter((q) => q.knowledgeIds.includes(kid));
    const relatedIds = new Set(related.map((q) => q.id));
    const relatedAttempts = all.filter((a) => relatedIds.has(a.questionId));
    const latest = relatedAttempts.sort((a, b) => b.finishedAt - a.finishedAt)[0];
    if (!latest) continue;
    const latestBad =
      latest.autoGrade === 'incorrect' ||
      latest.status === 'after_solution' ||
      latest.status === 'incomplete' ||
      latest.status === 'guessed' ||
      latest.hintLevelUsed > 0;
    if (latestBad) {
      if (node.status !== 'needs_review') {
        out.push({ id: kid, status: 'needs_review', reason: '最近一次相关作答出现错误、使用提示或看了解析' });
      }
      continue;
    }
    const independentCorrect = relatedAttempts.filter(isIndependentCorrectAttempt);
    const distinct = new Set(independentCorrect.map((a) => a.questionId));
    const hasComprehensive = independentCorrect.some((a) => {
      const q = questions.find((x) => x.id === a.questionId);
      return q && (q.type === 'solution' || q.type === 'text' || q.difficulty >= 3);
    });
    if (distinct.size >= 2 && hasComprehensive) {
      if (node.status !== 'can_comprehensive') {
        out.push({ id: kid, status: 'can_comprehensive', reason: `已有 ${distinct.size} 道不同题目独立完成且包含综合题` });
      }
    } else if (distinct.size >= 2) {
      if (node.status !== 'can_basic' && node.status !== 'can_comprehensive') {
        out.push({ id: kid, status: 'can_basic', reason: `已有 ${distinct.size} 道不同题目独立完成` });
      }
    } else if (distinct.size === 1) {
      if (node.status === 'unlearned') {
        out.push({ id: kid, status: 'learned_unfamiliar', reason: '刚独立完成 1 道题；需要更多不同题目验证后再提升状态' });
      }
    }
  }
  return out;
}
