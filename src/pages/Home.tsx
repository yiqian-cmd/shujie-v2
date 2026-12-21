import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { buildDayPlan, computePhase, deferTasks, PHASE_LABEL, sortTasks, summarizeDay } from '../lib/plan';
import { addDaysStr, daysUntil, formatMinutes, todayStr, humanRelativeDay } from '../lib/date';
import type { Task, TaskMode, TaskType } from '../types';
import { TASK_TYPE_LABEL } from '../types';
import { KnowledgeStatusBadge, SourceBadge } from '../components/Badges';
import { Modal, ConfirmDialog } from '../components/Modal';
import { MathText } from '../components/MathText';
import { useNow } from '../state/useNow';
import { ManualTaskModal } from '../components/ManualEntry';
import { planNextDayFromCards } from '../lib/photoPlan';

export function Home() {
  const { data, saveTasks, saveTask, saveQuestion, saveReview, saveKnowledge, saveImageCard, updateSettings, setMeta, toast, reload } = useApp();
  const { navigate } = useRouter();
  const now = useNow(30000);
  const today = todayStr(new Date(now));
  const [mode, setMode] = useState<'standard' | 'busy' | 'custom'>(data.settings.defaultMode ?? 'standard');
  const [generating, setGenerating] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [skipTarget, setSkipTarget] = useState<Task | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [deferTarget, setDeferTarget] = useState<Task | null>(null);
  const [deferDate, setDeferDate] = useState(addDaysStr(today, 1));
  const [deferReason, setDeferReason] = useState('');
  const [customOpen, setCustomOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(data.settings.customMinutes);
  const [customTypes, setCustomTypes] = useState<TaskType[]>(data.settings.customTypes);
  const [manualOpen, setManualOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  const profile = data.profile!;
  const phase = computePhase(profile, today);
  const daysLeft = daysUntil(profile.examDate, new Date(now));

  const todayTasks = useMemo(() => sortTasks(data.tasks.filter((t) => t.date === today && !t.deletedAt)), [data.tasks, today]);
  // 过去日期未完成、未跳过的任务：不自动堆到今天，由用户选择移到今天/延期/跳过
  const overdueTasks = useMemo(
    () =>
      sortTasks(
        data.tasks.filter((t) => !t.deletedAt && !t.done && !t.skipped && t.date < today),
      ),
    [data.tasks, today],
  );
  const summary = summarizeDay(todayTasks);
  const tomorrow = addDaysStr(today, 1);
  const unplannedPhotoCards = useMemo(
    () => data.imageCards.filter((c) => !c.deletedAt && c.analysis && c.source !== 'demo' && c.autoPlanDate !== tomorrow),
    [data.imageCards, tomorrow],
  );
  const tomorrowTasks = useMemo(() => data.tasks.filter((t) => t.date === tomorrow && !t.deletedAt), [data.tasks, tomorrow]);
  const [photoPlanning, setPhotoPlanning] = useState(false);

  const planTomorrowFromPhotos = async () => {
    setPhotoPlanning(true);
    try {
      const plan = planNextDayFromCards({
        cards: unplannedPhotoCards,
        existingQuestions: data.questions,
        knowledge: data.knowledge,
        existingTasks: data.tasks,
        existingReviews: data.reviews,
        includeConceptRecall: true,
        now: Date.now(),
      });
      for (const q of plan.questions) await saveQuestion(q);
      for (const r of plan.reviews) await saveReview(r);
      if (plan.tasks.length > 0) await saveTasks(plan.tasks);
      for (const c of plan.updatedCards) await saveImageCard(c);
      for (const act of plan.knowledgeNextActions) {
        const node = data.knowledge.find((k) => k.id === act.id);
        if (node) await saveKnowledge({ ...node, nextAction: act.nextAction, updatedAt: Date.now() });
      }
      toast(plan.tasks.length > 0 ? 'ok' : 'info', plan.summary);
      await reload();
    } finally {
      setPhotoPlanning(false);
    }
  };

  const dueReviews = useMemo(
    () => data.reviews.filter((r) => !r.deletedAt && !r.archived && r.dueDate <= today),
    [data.reviews, today],
  );
  const dueQuestions = useMemo(
    () => dueReviews.map((r) => ({ review: r, question: data.questions.find((q) => q.id === r.questionId && !q.deletedAt) })).filter((x) => x.question),
    [dueReviews, data.questions],
  );

  // 最近薄弱知识点：优先关联了错因/错误作答的知识点，其次为“需复习/已学但不熟”
  const weakKnowledge = useMemo(() => {
    const score = new Map<string, { score: number; wrong: number; lastAt: number }>();
    const since = Date.now() - 30 * 86400000;
    for (const a of data.attempts) {
      if (a.finishedAt < since) continue;
      const q = data.questions.find((x) => x.id === a.questionId);
      if (!q) continue;
      const bad = a.autoGrade === 'incorrect' || a.status === 'after_solution' || a.status === 'incomplete' || a.status === 'guessed' || a.errorCauses.length > 0;
      if (!bad) continue;
      for (const kid of q.knowledgeIds) {
        const cur = score.get(kid) ?? { score: 0, wrong: 0, lastAt: 0 };
        cur.score += a.status === 'after_solution' ? 2 : 1;
        cur.wrong += 1;
        cur.lastAt = Math.max(cur.lastAt, a.finishedAt);
        score.set(kid, cur);
      }
    }
    const fromAttempts = Array.from(score.entries())
      .map(([id, s]) => ({ node: data.knowledge.find((k) => k.id === id), ...s }))
      .filter((x) => x.node && !x.node.deletedAt)
      .sort((a, b) => b.score - a.score || b.lastAt - a.lastAt)
      .slice(0, 5);
    if (fromAttempts.length > 0) return fromAttempts;
    return data.knowledge
      .filter((k) => !k.deletedAt && ['needs_review', 'learned_unfamiliar'].includes(k.status))
      .slice(0, 5)
      .map((node) => ({ node, score: 0, wrong: 0, lastAt: 0 }));
  }, [data.attempts, data.questions, data.knowledge]);

  // 一键继续上次任务
  const lastQuestionId = data.settings.lastPracticeQuestionId;
  const lastTask = useMemo(() => {
    const active = data.tasks.filter((t) => !t.deletedAt && !t.done && !t.skipped && (t.date === today || t.deferredTo === today || t.date < today));
    const byLast = data.settings.lastTaskId ? active.find((t) => t.id === data.settings.lastTaskId) : undefined;
    return byLast ?? active.sort((a, b) => (a.date === today ? -1 : 1) - (b.date === today ? -1 : 1) || a.order - b.order)[0];
  }, [data.tasks, data.settings.lastTaskId, today]);

  const generate = async (selectedMode: 'standard' | 'busy' | 'custom') => {
    setGenerating(true);
    try {
      const result = buildDayPlan({
        date: today,
        mode: selectedMode,
        profile,
        settings: selectedMode === 'custom' ? { ...data.settings, customMinutes, customTypes } : data.settings,
        knowledge: data.knowledge,
        questions: data.questions,
        reviews: data.reviews,
        formulas: data.formulas,
        tasks: data.tasks,
        attemptedQuestionIds: data.attempts.map((a) => a.questionId),
      });
      // 自定义模式下按自定义分钟数裁剪新任务（保留复习）
      let created = result.created;
      if (selectedMode === 'custom') {
        let budget = Math.max(10, customMinutes);
        const keep: Task[] = [];
        for (const t of created) {
          if (t.type === 'error_redo' || t.type === 'formula_recall') { keep.push(t); continue; }
          if (budget - t.estimatedMinutes >= 0) { keep.push(t); budget -= t.estimatedMinutes; }
        }
        created = keep;
      }
      if (created.length === 0) {
        toast('info', result.notes[0] ?? '今天没有需要自动补充的新任务；你仍可手动添加任务。');
        setNotes(result.notes);
        return;
      }
      await saveTasks(created);
      await updateSettings((s) => ({ ...s, defaultMode: selectedMode, customMinutes, customTypes }));
      setMode(selectedMode);
      setNotes(result.notes);
      toast('ok', `已生成 ${created.length} 项任务。`);
    } finally {
      setGenerating(false);
    }
  };

  const toggleDone = async (t: Task) => {
    await saveTask({ ...t, done: !t.done, skipped: !t.done ? false : t.skipped, doneAt: !t.done ? Date.now() : undefined, updatedAt: Date.now() });
  };

  const move = async (t: Task, dir: -1 | 1) => {
    const sorted = [...todayTasks];
    const idx = sorted.findIndex((x) => x.id === t.id);
    const swap = idx + dir;
    if (swap < 0 || swap >= sorted.length) return;
    const a = { ...sorted[idx], order: sorted[swap].order };
    const b = { ...sorted[swap], order: sorted[idx].order };
    await saveTasks([a, b]);
  };

  const submitSkip = async () => {
    if (!skipTarget) return;
    if (!skipReason.trim()) {
      toast('warn', '请填写跳过原因（例如：时间不足、已掌握、临时有事）。');
      return;
    }
    await saveTask({ ...skipTarget, skipped: true, done: false, skipReason: skipReason.trim(), updatedAt: Date.now() });
    setSkipTarget(null);
    setSkipReason('');
    toast('ok', '已跳过，并记录原因。');
  };

  const submitDefer = async () => {
    if (!deferTarget) return;
    if (!deferReason.trim()) {
      toast('warn', '请填写延期原因。');
      return;
    }
    const updated = deferTasks([deferTarget], [deferTarget.id], deferDate, deferReason.trim());
    await saveTask(updated[0]);
    setDeferTarget(null);
    setDeferReason('');
    toast('ok', `已延期到 ${deferDate}，并记录原因。`);
  };

  const continueTask = (t: Task) => {
    setMeta('lastTaskId', t.id).catch(() => undefined);
    updateSettings((s) => ({ ...s, lastTaskId: t.id })).catch(() => undefined);
    if (t.questionId) {
      const taskMode = t.type === 'error_redo' ? 'retry' : t.type === 'timed_practice' || t.type === 'paper' ? 'exam' : 'first';
      navigate({
        name: 'practice',
        questionId: t.questionId,
        taskId: t.id,
        reviewId: t.reviewItemId,
        mode: taskMode,
        timed: t.type === 'timed_practice',
      });
    } else if (t.formulaId) {
      navigate({ name: 'formulas' });
    } else if (t.type === 'paper' || t.paperId) {
      navigate({ name: 'papers' });
    } else if (t.type === 'concept_recall' && t.knowledgeIds[0]) {
      // 概念回忆任务：进入知识树并选中该知识点，便于核对概念与适用条件
      try {
        sessionStorage.setItem('shujie.selectedKnowledge', t.knowledgeIds[0]);
      } catch {
        /* ignore */
      }
      navigate({ name: 'knowledge' });
    } else if (t.type === 'daily_review') {
      navigate({ name: 'stats' });
    } else if (t.knowledgeIds[0]) {
      navigate({ name: 'knowledge' });
    } else {
      navigate({ name: 'review' });
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>今日学习工作台</h1>
          <p>{today} · 当前阶段：{PHASE_LABEL[phase]}（按目标日期自动划分，可在档案中手动指定）</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => generate(mode)} disabled={generating}>{generating ? '正在安排…' : `按「${mode === 'standard' ? '标准日' : mode === 'busy' ? '忙碌日' : '自定义'}」补齐今日任务`}</button>
        </div>
      </div>

      <div className="hero">
        <div>
          <div className="tiny muted">距离目标考试日期</div>
          <div className="countdown">{daysLeft >= 0 ? `${daysLeft} 天` : `已过 ${-daysLeft} 天`}</div>
          <div className="small muted">目标日期 {profile.examDate}（请以官方公告为准）</div>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <div className="stat-tile">
            <div className="num">{summary.done}/{summary.total}</div>
            <div className="lbl">今日任务完成</div>
          </div>
          <div className="stat-tile">
            <div className="num">{formatMinutes(summary.estimatedMinutes)}</div>
            <div className="lbl">今日计划用时</div>
          </div>
          <div className="stat-tile">
            <div className="num">{dueReviews.length}</div>
            <div className="lbl">到期复习题</div>
          </div>
        </div>
      </div>

      {profile.paused ? (
        <div className="notice warn">
          <strong>已暂停学习计划。</strong> {profile.pauseUntil ? `暂停至 ${profile.pauseUntil}。` : ''} {profile.pauseNote || '可在“计划与档案”中恢复。'} 暂停期间不会自动堆叠新任务。
        </div>
      ) : null}
      {notes.length > 0 ? (
        <div className="stack-sm" style={{ marginBottom: 12 }}>
          {notes.map((n, i) => <div className="notice info" key={i}>{n}</div>)}
        </div>
      ) : null}
      {unplannedPhotoCards.length > 0 ? (
        <div className="notice warn" style={{ marginBottom: 12 }}>
          <div className="row-between">
            <span>
              今天有 {unplannedPhotoCards.length} 张拍照解析尚未生成明日计划；明天已有 {tomorrowTasks.length} 项任务。
            </span>
            <div className="row">
              <button className="btn sm primary" onClick={planTomorrowFromPhotos} disabled={photoPlanning}>
                {photoPlanning ? '正在生成…' : '生成明日题与复习计划'}
              </button>
              <button className="btn sm ghost" onClick={() => navigate({ name: 'photos' })}>去拍照解析</button>
            </div>
          </div>
        </div>
      ) : tomorrowTasks.length > 0 ? (
        <div className="notice info small" style={{ marginBottom: 12 }}>
          已为明天（{tomorrow}）安排 {tomorrowTasks.length} 项任务（来自拍照解析或手动添加）。
        </div>
      ) : null}

      <div className="section">
        <div className="row-between">
          <div className="section-title"><h2>今日任务</h2><span className="small muted">完成 {summary.done} 项 · 跳过 {summary.skipped} 项 · 待办 {summary.pending} 项</span></div>
          <div className="row">
            <div className="btn-group" role="group" aria-label="任务模式">
              {(['standard', 'busy', 'custom'] as const).map((m) => (
                <button
                  key={m}
                  className="btn sm"
                  aria-pressed={mode === m}
                  onClick={() => {
                    if (m === 'custom') { setCustomOpen(true); setMode('custom'); }
                    else { setMode(m); generate(m); }
                  }}
                >
                  {m === 'standard' ? '标准日' : m === 'busy' ? '忙碌日' : '自定义'}
                </button>
              ))}
            </div>
            <button className="btn sm" onClick={() => setManualOpen(true)}>添加手动任务</button>
          </div>
        </div>
        <p className="small muted">
          忙碌日优先保留重要复习、减少新任务；漏学的任务不会自动全部堆到第二天，你可以逐项延期或跳过并记录原因。
          生成任务只会“补齐”当天尚不存在的同类任务，不会覆盖你已有的手动安排。
        </p>
        {todayTasks.length === 0 ? (
          <div className="card">
            <p className="mb0">今天还没有任务。点击上方“按标准日补齐今日任务”，或手动添加一个任务开始。</p>
          </div>
        ) : (
          <ul className="task-list">
            {todayTasks.map((t) => (
              <li key={t.id} className={`task-item ${t.done ? 'done' : ''} ${t.skipped ? 'skipped' : ''}`}>
                <input
                  type="checkbox"
                  className="task-check"
                  checked={t.done}
                  onChange={() => toggleDone(t)}
                  aria-label={`标记任务完成：${t.title}`}
                />
                <div className="task-main">
                  <div className="task-title">
                    {t.title} <span className="badge outline">{TASK_TYPE_LABEL[t.type]}</span>
                    {t.deferredTo ? <span className="badge info">延期自 {t.originalDate ?? '原日期'}</span> : null}
                  </div>
                  <div className="task-meta">
                    <span>预计 {formatMinutes(t.estimatedMinutes)}</span>
                    <span>模式：{t.mode === 'standard' ? '标准日' : t.mode === 'busy' ? '忙碌日' : t.mode === 'custom' ? '自定义' : '手动'}</span>
                    {t.done && t.doneAt ? <span>完成于 {new Date(t.doneAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span> : null}
                    {t.skipped ? <span>已跳过：{t.skipReason}</span> : null}
                    {t.deferredTo ? <span>延期至 {t.deferredTo}：{t.deferredReason}</span> : null}
                  </div>
                  {t.knowledgeIds.length > 0 ? (
                    <div className="task-meta">
                      {t.knowledgeIds.map((kid) => {
                        const k = data.knowledge.find((x) => x.id === kid);
                        return k ? <span key={kid} className="badge">{k.title}</span> : null;
                      })}
                    </div>
                  ) : null}
                  {!t.done && !t.skipped ? (
                    <div className="task-actions">
                      <button className="btn sm primary" onClick={() => continueTask(t)}>
                        {t.questionId ? (t.type === 'error_redo' ? '开始重做' : '开始做题') : t.formulaId ? '开始公式回忆' : t.type === 'daily_review' ? '进入复盘' : t.type === 'paper' ? '打开套卷' : t.type === 'concept_recall' ? '回忆概念/条件' : t.knowledgeIds[0] ? '查看知识点' : '查看复习队列'}
                      </button>
                      <button className="btn sm" onClick={() => move(t, -1)} aria-label="上移任务">上移</button>
                      <button className="btn sm" onClick={() => move(t, 1)} aria-label="下移任务">下移</button>
                      <button className="btn sm" onClick={() => setEditingTask(t)}>编辑</button>
                      <button className="btn sm" onClick={() => { setDeferTarget(t); setDeferDate(addDaysStr(today, 1)); setDeferReason(''); }}>延期</button>
                      <button className="btn sm" onClick={() => { setSkipTarget(t); setSkipReason(''); }}>跳过</button>
                    </div>
                  ) : (
                    <div className="task-actions">
                      {t.done ? <button className="btn sm ghost" onClick={() => toggleDone(t)}>撤销完成</button> : null}
                      {t.skipped ? <button className="btn sm ghost" onClick={() => saveTask({ ...t, skipped: false, skipReason: undefined, updatedAt: Date.now() })}>恢复任务</button> : null}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {overdueTasks.length > 0 ? (
        <div className="section">
          <div className="section-title">
            <h2>过去未完成的任务（{overdueTasks.length}）</h2>
            <span className="small muted">不会自动全部堆到今天；请逐项选择移到今天、延期或跳过并记录原因</span>
          </div>
          <ul className="task-list">
            {overdueTasks.map((t) => (
              <li key={t.id} className="task-item skipped">
                <div className="task-main">
                  <div className="task-title">
                    {t.title} <span className="badge outline">{TASK_TYPE_LABEL[t.type]}</span> <span className="badge warn">原定 {t.date}</span>
                  </div>
                  <div className="task-meta">
                    <span>预计 {formatMinutes(t.estimatedMinutes)}</span>
                    {t.originalDate ? <span>最初日期 {t.originalDate}</span> : null}
                    {t.deferredTo ? <span>曾延期到 {t.deferredTo}</span> : null}
                  </div>
                  <div className="task-actions">
                    <button
                      className="btn sm primary"
                      onClick={() =>
                        saveTask({
                          ...t,
                          date: today,
                          order: todayTasks.length + overdueTasks.findIndex((x) => x.id === t.id),
                          deferredTo: today,
                          deferredReason: '漏学后手动移到今天',
                          deferredAt: Date.now(),
                          originalDate: t.originalDate ?? t.date,
                          updatedAt: Date.now(),
                        })
                      }
                    >
                      移到今天
                    </button>
                    <button className="btn sm" onClick={() => { setDeferTarget(t); setDeferDate(addDaysStr(today, 1)); setDeferReason(''); }}>延期到其他日期</button>
                    <button className="btn sm" onClick={() => { setSkipTarget(t); setSkipReason(''); }}>跳过并记录原因</button>
                    {t.questionId ? <button className="btn sm ghost" onClick={() => continueTask(t)}>直接开始</button> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-2 section">
        <div className="card">
          <div className="card-title">
            <span>到期复习题（{dueQuestions.length}）</span>
            <button className="btn sm ghost" onClick={() => navigate({ name: 'review' })}>打开复习队列</button>
          </div>
          {dueQuestions.length === 0 ? (
            <p className="muted small mb0">今天没有到期复习题。完成新题后可在作答页安排复习，或到复习队列手动添加。</p>
          ) : (
            <ul className="list-plain">
              {dueQuestions.slice(0, 5).map(({ review, question }) => (
                <li key={review.id} className="list-item">
                  <div className="row-between">
                    <div className="min0">
                      <div className="wrap-any">{question!.title || question!.stem.slice(0, 40)}</div>
                      <div className="task-meta">
                        <span className="badge warn">{humanRelativeDay(review.dueDate, today)}</span>
                        {question!.sourceKind === 'demo' ? <SourceBadge kind="demo" /> : null}
                      </div>
                    </div>
                    <button className="btn sm primary" onClick={() => navigate({ name: 'practice', questionId: question!.id, reviewId: review.id, mode: 'retry' })}>重做</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <span>最近薄弱知识点</span>
            <button className="btn sm ghost" onClick={() => navigate({ name: 'knowledge' })}>打开知识树</button>
          </div>
          {weakKnowledge.length === 0 ? (
            <p className="muted small mb0">还没有足够的作答记录来判断薄弱点。先完成几道题并记录错因，这里会根据近 30 天的错误与“看解析后理解”记录汇总。</p>
          ) : (
            <ul className="list-plain">
              {weakKnowledge.map(({ node, wrong }) => (
                <li key={node!.id} className="list-item">
                  <div className="row-between">
                    <div className="min0">
                      <div className="wrap-any">{node!.title}</div>
                      <div className="task-meta">
                        <KnowledgeStatusBadge status={node!.status} />
                        {wrong > 0 ? <span>近 30 天相关失误 {wrong} 次</span> : <span>尚未有相关作答记录</span>}
                      </div>
                    </div>
                    <button className="btn sm" onClick={() => navigate({ name: 'knowledge' })}>查看</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card section">
        <div className="row-between">
          <div>
            <div className="card-title">继续上次学习</div>
            <p className="small muted mb0">
              {lastQuestionId ? (
                <>上次打开的题目：{data.questions.find((q) => q.id === lastQuestionId)?.title ?? lastQuestionId}</>
              ) : (
                <>还没有做题记录。</>
              )}
              {lastTask ? <> ｜ 上次任务：{lastTask.title}</> : null}
            </p>
          </div>
          <div className="row">
            {lastQuestionId && data.questions.some((q) => q.id === lastQuestionId) ? (
              <button className="btn primary" onClick={() => navigate({ name: 'practice', questionId: lastQuestionId, mode: 'retry' })}>继续上次题目</button>
            ) : null}
            {lastTask ? <button className="btn" onClick={() => continueTask(lastTask)}>继续上次任务</button> : null}
            {!lastQuestionId && !lastTask ? <button className="btn primary" onClick={() => navigate({ name: 'practice', questionId: 'demo-gs-indef-1', mode: 'first' })}>开始示例题（不定积分）</button> : null}
          </div>
        </div>
      </div>

      {customOpen ? (
        <Modal
          title="自定义日：设置今天的任务类型与时间预算"
          onClose={() => setCustomOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setCustomOpen(false)}>取消</button>
              <button className="btn primary" onClick={async () => { await generate('custom'); setCustomOpen(false); }}>生成自定义任务</button>
            </>
          }
        >
          <div className="stack">
            <div className="field">
              <label htmlFor="custom-min">今日新任务时间预算（分钟）</label>
              <input id="custom-min" type="number" min={10} max={720} className="input" value={customMinutes} onChange={(e) => setCustomMinutes(Number(e.target.value))} />
              <span className="field-hint">到期复习与公式回忆不受该预算裁剪。</span>
            </div>
            <div className="field">
              <span className="field-label">包含的任务类型</span>
              <div className="check-list">
                {(Object.keys(TASK_TYPE_LABEL) as TaskType[]).map((t) => (
                  <label key={t} className="check">
                    <input
                      type="checkbox"
                      checked={customTypes.includes(t)}
                      onChange={(e) => setCustomTypes((prev) => (e.target.checked ? [...prev, t] : prev.filter((x) => x !== t)))}
                    />
                    {TASK_TYPE_LABEL[t]}
                  </label>
                ))}
              </div>
              <span className="field-hint">自定义模式目前会自动生成复习、公式回忆、新知识点、基础/综合题与复盘；概念回忆、限时训练、套卷需手动添加或从对应页面开始。</span>
            </div>
          </div>
        </Modal>
      ) : null}

      {manualOpen ? (
        <ManualTaskModal
          date={today}
          onClose={() => setManualOpen(false)}
          onSave={async (t) => {
            await saveTask(t);
            setManualOpen(false);
          }}
        />
      ) : null}

      {editingTask ? (
        <ManualTaskModal
          date={editingTask.date}
          initial={editingTask}
          onClose={() => setEditingTask(null)}
          onSave={async (t) => {
            await saveTask(t);
            setEditingTask(null);
          }}
        />
      ) : null}

      {skipTarget ? (
        <Modal
          title="跳过任务并记录原因"
          onClose={() => setSkipTarget(null)}
          footer={<><button className="btn" onClick={() => setSkipTarget(null)}>取消</button><button className="btn primary" onClick={submitSkip}>确认跳过</button></>}
        >
          <p className="small">{skipTarget.title}</p>
          <div className="field">
            <label htmlFor="skip-reason">跳过原因（必填）</label>
            <textarea id="skip-reason" className="textarea" value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="例如：今天加班、这部分已能独立完成、需要先补前置知识…" />
          </div>
        </Modal>
      ) : null}

      {deferTarget ? (
        <Modal
          title="延期任务并记录原因"
          onClose={() => setDeferTarget(null)}
          footer={<><button className="btn" onClick={() => setDeferTarget(null)}>取消</button><button className="btn primary" onClick={submitDefer}>确认延期</button></>}
        >
          <p className="small">{deferTarget.title}</p>
          <div className="stack">
            <div className="field">
              <label htmlFor="defer-date">延期到</label>
              <input id="defer-date" type="date" className="input" value={deferDate} min={today} onChange={(e) => setDeferDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="defer-reason">延期原因（必填）</label>
              <textarea id="defer-reason" className="textarea" value={deferReason} onChange={(e) => setDeferReason(e.target.value)} placeholder="例如：今天临时有事，明天优先补上" />
            </div>
            <div className="notice info">延期会移动该任务到目标日期并保留原日期记录；不会改变复习队列中该题的下次复习日期（可在复习队列单独调整）。</div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
