import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { addDaysStr, formatDateShort, humanRelativeDay, todayStr } from '../lib/date';
import { VERDICT_LABEL, type ReviewItem, type ReviewStrategy } from '../types';
import { QuestionBadges } from '../components/Badges';
import { Modal, ConfirmDialog } from '../components/Modal';
import { MathText } from '../components/MathText';

export function Review() {
  const { data, saveReview, trash, toast } = useApp();
  const { navigate } = useRouter();
  const today = todayStr();
  const [tab, setTab] = useState<'due' | 'upcoming' | 'all'>('due');
  const [editing, setEditing] = useState<ReviewItem | null>(null);
  const [editDate, setEditDate] = useState(today);
  const [editStrategy, setEditStrategy] = useState<ReviewStrategy>('basic');
  const [addOpen, setAddOpen] = useState(false);
  const [addQuestionId, setAddQuestionId] = useState('');
  const [trashTarget, setTrashTarget] = useState<ReviewItem | null>(null);

  const items = useMemo(() => {
    return data.reviews
      .filter((r) => !r.deletedAt && !r.archived)
      .map((r) => ({ review: r, question: data.questions.find((q) => q.id === r.questionId && !q.deletedAt) }))
      .filter((x) => x.question)
      .sort((a, b) => a.review.dueDate.localeCompare(b.review.dueDate));
  }, [data.reviews, data.questions]);

  const due = items.filter((x) => x.review.dueDate <= today);
  const upcoming = items.filter((x) => x.review.dueDate > today);
  const shown = tab === 'due' ? due : tab === 'upcoming' ? upcoming : items;

  const existingQuestionIds = new Set(data.reviews.filter((r) => !r.deletedAt).map((r) => r.questionId));
  const addable = data.questions.filter((q) => !q.deletedAt && !existingQuestionIds.has(q.id));

  const saveEdit = async () => {
    if (!editing) return;
    await saveReview({
      ...editing,
      dueDate: editDate,
      strategy: editStrategy,
      manual: true,
      manualReason: '用户在复习队列中手动修改',
      lastReason: `用户手动将下次复习日期改为 ${editDate}`,
      updatedAt: Date.now(),
    });
    setEditing(null);
    toast('ok', '复习日期已更新。');
  };

  const addReview = async () => {
    if (!addQuestionId) return;
    const q = data.questions.find((x) => x.id === addQuestionId);
    if (!q) return;
    const now = Date.now();
    const item: ReviewItem = {
      id: `rev_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      questionId: q.id,
      strategy: q.type === 'solution' || q.type === 'text' || q.difficulty >= 4 ? 'comprehensive' : 'basic',
      stage: 0,
      dueDate: today,
      intervalDays: 1,
      lapses: 0,
      repetitions: 0,
      manual: true,
      manualReason: '用户手动加入复习队列',
      createdAt: now,
      updatedAt: now,
    };
    await saveReview(item);
    setAddOpen(false);
    setAddQuestionId('');
    toast('ok', '已加入复习队列，今天到期。');
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>复习队列</h1>
          <p>
            间隔调度是可解释、可修改的初始策略（默认 1/3/7/14/30 天，基础题与综合题使用不同序列）。它不是数学学习的唯一科学标准。
            到期复习先重新展示题目、默认隐藏答案和上次笔记；完成后再对照上次错因。复习积压过多时，今日任务会自动减少新任务。
          </p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setAddOpen(true)}>手动加入复习</button>
          <button className="btn ghost" onClick={() => navigate({ name: 'settings' })}>修改间隔设置</button>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <div className="btn-group" role="group" aria-label="复习列表切换">
          <button className="btn sm" aria-pressed={tab === 'due'} onClick={() => setTab('due')}>已到期（{due.length}）</button>
          <button className="btn sm" aria-pressed={tab === 'upcoming'} onClick={() => setTab('upcoming')}>未来（{upcoming.length}）</button>
          <button className="btn sm" aria-pressed={tab === 'all'} onClick={() => setTab('all')}>全部（{items.length}）</button>
        </div>
        {due.length > 10 ? (
          <div className="notice warn small" style={{ marginBottom: 0 }}>
            当前积压 {due.length} 项。建议先处理逾期最久的题，并在今日任务中选择“忙碌日”或减少新任务，而不是机械地全部做完。
          </div>
        ) : null}
      </div>

      {shown.length === 0 ? (
        <div className="card">
          <p className="mb0 muted">这里还没有复习项。完成题目并保存作答后会自动安排复习，也可以点击“手动加入复习”。</p>
        </div>
      ) : (
        <ul className="list-plain">
          {shown.map(({ review, question }) => {
            const overdueDays = Math.max(0, Math.round((new Date(`${today}T00:00:00`).getTime() - new Date(`${review.dueDate}T00:00:00`).getTime()) / 86400000));
            return (
              <li key={review.id} className="card" style={{ marginBottom: 10 }}>
                <div className="row-between">
                  <div className="min0">
                    <div className="card-title" style={{ marginBottom: 4 }}>
                      <span className="wrap-any">{question!.title || question!.stem.slice(0, 48)}</span>
                    </div>
                    <div className="question-meta">
                      <QuestionBadges q={question!} />
                      <span className={`badge ${overdueDays > 0 ? 'warn' : review.dueDate === today ? 'info' : ''}`}>
                        {humanRelativeDay(review.dueDate, today)}（{formatDateShort(review.dueDate)}）
                      </span>
                      <span className="badge outline">{review.strategy === 'basic' ? '基础题重做' : '综合题重做'}</span>
                      <span className="badge outline">第 {review.stage + 1} 档 · 间隔 {review.intervalDays} 天</span>
                      {review.lapses > 0 ? <span className="badge danger">累计失误 {review.lapses} 次</span> : null}
                      {review.lastResult ? <span className="badge">上次：{VERDICT_LABEL[review.lastResult]}</span> : null}
                    </div>
                    <div className="small muted mt8 wrap-any">
                      <MathText text={question!.stem.slice(0, 160) + (question!.stem.length > 160 ? '…' : '')} />
                    </div>
                    {review.lastReason ? <div className="tiny muted mt8">上次调度说明：{review.lastReason}</div> : null}
                  </div>
                  <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <button className="btn primary sm" onClick={() => navigate({ name: 'practice', questionId: question!.id, reviewId: review.id, mode: 'retry' })}>
                      原题重做
                    </button>
                    <button className="btn sm" onClick={() => { setEditing(review); setEditDate(review.dueDate); setEditStrategy(review.strategy); }}>
                      调整日期/策略
                    </button>
                    <button className="btn sm ghost" onClick={() => setTrashTarget(review)}>
                      移出队列
                    </button>
                  </div>
                </div>
                {data.reviews.filter((r) => r.questionId === question!.id && !r.deletedAt).length === 1 ? (
                  <details className="mt8">
                    <summary className="small" style={{ cursor: 'pointer' }}>其他训练方式</summary>
                    <div className="row mt8">
                      <button className="btn sm" onClick={() => navigate({ name: 'practice', questionId: question!.id, mode: 'retry' })}>
                        原题重做（不计入复习项）
                      </button>
                      <button
                        className="btn sm"
                        onClick={() => {
                          const candidates = data.questions.filter(
                            (q) => !q.deletedAt && q.id !== question!.id && q.knowledgeIds.some((k) => question!.knowledgeIds.includes(k)),
                          );
                          if (candidates.length === 0) {
                            toast('info', '还没有同一知识点的其他题目；可在“导入与题库”中导入，或使用 AI 变式题（需配置 API 或粘贴 JSON）。');
                            return;
                          }
                          navigate({ name: 'practice', questionId: candidates[0].id, mode: 'variant' });
                        }}
                      >
                        同知识点不同题
                      </button>
                      <button className="btn sm" onClick={() => navigate({ name: 'import', tab: 'generate' })}>
                        导入/生成变式题
                      </button>
                      <button className="btn sm" onClick={() => navigate({ name: 'formulas' })}>
                        易混方法：公式卡辨析
                      </button>
                    </div>
                    <p className="tiny muted mt8">不要只靠重复原题刷出虚假的高正确率：同一题的重做、同知识点不同题、相同方法不同外观的变式会分开统计。</p>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {editing ? (
        <Modal
          title="调整复习安排"
          onClose={() => setEditing(null)}
          footer={
            <>
              <button className="btn" onClick={() => setEditing(null)}>取消</button>
              <button className="btn primary" onClick={saveEdit}>保存</button>
            </>
          }
        >
          <div className="stack">
            <div className="field">
              <label htmlFor="rev-date">下次复习日期</label>
              <input id="rev-date" type="date" className="input" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
              <span className="field-hint">手动修改后会记录为“用户手动调整”，之后的作答仍会按规则重新计算。</span>
            </div>
            <div className="field">
              <label htmlFor="rev-strategy">调度策略</label>
              <select id="rev-strategy" className="select" value={editStrategy} onChange={(e) => setEditStrategy(e.target.value as ReviewStrategy)}>
                <option value="basic">基础题重做（使用基础间隔序列）</option>
                <option value="comprehensive">综合题重做（使用综合间隔序列）</option>
              </select>
            </div>
            <div className="row">
              <button className="btn sm" onClick={() => setEditDate(addDaysStr(today, 1))}>明天</button>
              <button className="btn sm" onClick={() => setEditDate(addDaysStr(today, 3))}>3 天后</button>
              <button className="btn sm" onClick={() => setEditDate(addDaysStr(today, 7))}>7 天后</button>
              <button className="btn sm" onClick={() => setEditDate(today)}>今天</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {addOpen ? (
        <Modal
          title="手动加入复习队列"
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setAddOpen(false)}>取消</button>
              <button className="btn primary" onClick={addReview} disabled={!addQuestionId}>加入（今天到期）</button>
            </>
          }
        >
          <div className="field">
            <label htmlFor="rev-add-q">选择题目</label>
            <select id="rev-add-q" className="select" value={addQuestionId} onChange={(e) => setAddQuestionId(e.target.value)}>
              <option value="">请选择</option>
              {addable.map((q) => (
                <option key={q.id} value={q.id}>{q.title || q.stem.slice(0, 40)}（{q.sourceKind === 'demo' ? '内置演示题' : q.sourceKind === 'ai' ? 'AI 生成' : '用户录入'}）</option>
              ))}
            </select>
            {addable.length === 0 ? <span className="field-hint">所有题目都已在复习队列中，或还没有题目。</span> : null}
          </div>
        </Modal>
      ) : null}

      {trashTarget ? (
        <ConfirmDialog
          title="移出复习队列"
          message={`确定把这道题移出复习队列吗？作答记录仍会保留，可在“数据管理 → 回收站”恢复该复习项。`}
          confirmLabel="移出"
          danger
          onCancel={() => setTrashTarget(null)}
          onConfirm={async () => {
            await trash('reviews', trashTarget.id);
            setTrashTarget(null);
            toast('ok', '已移出复习队列（已进入回收站，可恢复）。');
          }}
        />
      ) : null}
    </div>
  );
}
