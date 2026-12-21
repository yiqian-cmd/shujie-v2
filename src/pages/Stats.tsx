import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { todayStr, addDaysStr, formatDateShort, weekStartOf, formatMinutes } from '../lib/date';
import {
  ATTEMPT_STATUS_LABEL,
  ERROR_CAUSES,
  TASK_TYPE_LABEL,
  type Attempt,
  type Question,
} from '../types';
import { MathText } from '../components/MathText';
import { isIndependentCorrectAttempt } from '../lib/grade';
import { Modal, ConfirmDialog } from '../components/Modal';
import { SourceBadge, VerifyBadge } from '../components/Badges';

function isIndependentCorrect(a: Attempt): boolean {
  return isIndependentCorrectAttempt(a);
}

export function Stats() {
  const { data, saveWeekly, toast } = useApp();
  const { navigate } = useRouter();
  const today = todayStr();
  const weekStart = weekStartOf(today);
  const weekEnd = addDaysStr(weekStart, 6);
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [progress, setProgress] = useState('');
  const [recurring, setRecurring] = useState('');
  const [reduce, setReduce] = useState('');
  const [increase, setIncrease] = useState('');
  const [tasksText, setTasksText] = useState('');

  const qMap = useMemo(() => new Map(data.questions.map((q) => [q.id, q])), [data.questions]);
  const activeQuestions = useMemo(() => data.questions.filter((q) => !q.deletedAt), [data.questions]);
  // 可靠正确率：排除被标记问题的 AI 题；内置演示题、用户题、已核验 AI 题与真题分开统计
  const reliable = (q: Question | undefined) => !!q && !q.aiFlag;

  const since = Date.now() - rangeDays * 86400000;
  const attemptsInRange = data.attempts.filter((a) => a.finishedAt >= since);
  const firstAttempts = useMemo(() => {
    const seen = new Set<string>();
    const list: Attempt[] = [];
    for (const a of [...data.attempts].sort((x, y) => x.finishedAt - y.finishedAt)) {
      if (seen.has(a.questionId)) continue;
      seen.add(a.questionId);
      if (a.finishedAt >= since) list.push(a);
    }
    return list;
  }, [data.attempts, since]);
  const reliableFirst = firstAttempts.filter((a) => reliable(qMap.get(a.questionId)));
  const reliableAll = attemptsInRange.filter((a) => reliable(qMap.get(a.questionId)));

  const firstIndependentRate = reliableFirst.length > 0 ? reliableFirst.filter(isIndependentCorrect).length / reliableFirst.length : null;
  const hintDependency = reliableAll.length > 0 ? reliableAll.filter((a) => a.hintLevelUsed > 0 || a.sawSolution).length / reliableAll.length : null;
  const independentRateAll = reliableAll.length > 0 ? reliableAll.filter(isIndependentCorrect).length / reliableAll.length : null;

  const bySource = useMemo(() => {
    const groups: Record<string, { total: number; independent: number }> = {};
    for (const a of reliableAll) {
      const q = qMap.get(a.questionId);
      const key = q?.sourceKind ?? 'unknown';
      groups[key] ??= { total: 0, independent: 0 };
      groups[key].total++;
      if (isIndependentCorrect(a)) groups[key].independent++;
    }
    return groups;
  }, [reliableAll, qMap]);

  const causeCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of attemptsInRange) for (const c of a.errorCauses) m.set(c, (m.get(c) ?? 0) + 1);
    return ERROR_CAUSES.map((c) => ({ cause: c, count: m.get(c) ?? 0 })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
  }, [attemptsInRange]);

  const repeatedMistakeKnowledge = useMemo(() => {
    const m = new Map<string, { wrong: number; attempts: number }>();
    for (const a of attemptsInRange) {
      const q = qMap.get(a.questionId);
      if (!q) continue;
      const bad = a.autoGrade === 'incorrect' || a.status === 'after_solution' || a.status === 'incomplete' || a.status === 'guessed';
      for (const kid of q.knowledgeIds) {
        const cur = m.get(kid) ?? { wrong: 0, attempts: 0 };
        cur.attempts++;
        if (bad) cur.wrong++;
        m.set(kid, cur);
      }
    }
    return Array.from(m.entries())
      .filter(([, v]) => v.wrong >= 2)
      .map(([kid, v]) => ({ node: data.knowledge.find((k) => k.id === kid), ...v }))
      .filter((x) => x.node)
      .sort((a, b) => b.wrong - a.wrong)
      .slice(0, 6);
  }, [attemptsInRange, qMap, data.knowledge]);

  // 原题会做但变式不会：同一原题有独立正确记录，但 variant 模式作答出现错误/看提示
  const variantGaps = useMemo(() => {
    const out: { source: Question; variant: Question; attempt: Attempt }[] = [];
    for (const a of attemptsInRange) {
      if (a.mode !== 'variant') continue;
      const variant = qMap.get(a.questionId);
      if (!variant) continue;
      const failedVariant = a.autoGrade === 'incorrect' || a.status === 'after_solution' || a.status === 'incomplete' || a.status === 'guessed' || a.hintLevelUsed > 0;
      if (!failedVariant) continue;
      const origin = variant.variantOf ? qMap.get(variant.variantOf) : undefined;
      if (!origin) continue;
      const originOk = data.attempts.some((x) => x.questionId === origin.id && isIndependentCorrect(x));
      if (originOk) out.push({ source: origin, variant, attempt: a });
    }
    return out.slice(0, 5);
  }, [attemptsInRange, qMap, data.attempts]);

  const planVsActual = useMemo(() => {
    const days: { date: string; planned: number; done: number; tasks: number; doneTasks: number }[] = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const date = addDaysStr(today, -i);
      const tasks = data.tasks.filter((t) => t.date === date && !t.deletedAt);
      const doneTasks = tasks.filter((t) => t.done);
      days.push({
        date,
        planned: tasks.reduce((s, t) => s + t.estimatedMinutes, 0),
        done: doneTasks.reduce((s, t) => s + t.estimatedMinutes, 0),
        tasks: tasks.length,
        doneTasks: doneTasks.length,
      });
    }
    return days;
  }, [data.tasks, rangeDays, today]);
  const totalPlanned = planVsActual.reduce((s, d) => s + d.planned, 0);
  const totalDonePlanned = planVsActual.reduce((s, d) => s + d.done, 0);
  const actualActiveMs = attemptsInRange.reduce((s, a) => s + a.activeMs, 0);
  const activeDays = planVsActual.filter((d) => d.doneTasks > 0 || data.attempts.some((a) => todayStr(new Date(a.finishedAt)) === d.date)).length;

  const moduleCompletion = useMemo(() => {
    const m: Record<string, { planned: number; done: number }> = {};
    for (const d of planVsActual) {
      const tasks = data.tasks.filter((t) => t.date === d.date && !t.deletedAt);
      for (const t of tasks) {
        m[t.type] ??= { planned: 0, done: 0 };
        m[t.type].planned++;
        if (t.done) m[t.type].done++;
      }
    }
    return m;
  }, [planVsActual, data.tasks]);

  const dueReviews = data.reviews.filter((r) => !r.deletedAt && !r.archived && r.dueDate <= today).length;
  const overdueReviews = data.reviews.filter((r) => !r.deletedAt && !r.archived && r.dueDate < today).length;

  const typicalTime = useMemo(() => {
    const byType: Record<string, { total: number; n: number }> = {};
    for (const a of attemptsInRange) {
      const q = qMap.get(a.questionId);
      if (!q) continue;
      const key = q.type === 'single' ? '单选' : q.type === 'fill' ? '填空' : q.questionNo || q.sourceKind === 'exam' ? '真题/套卷' : '解答/文本';
      byType[key] ??= { total: 0, n: 0 };
      byType[key].total += a.activeMs;
      byType[key].n++;
    }
    return Object.entries(byType).map(([k, v]) => ({ label: k, minutes: v.total / v.n / 60000, n: v.n }));
  }, [attemptsInRange, qMap]);

  // 最近 14 天活动
  const recentDays = planVsActual.slice(-14);

  // 自动生成周复盘草稿（基于数据，不编造分数提升）
  const weekAttempts = data.attempts.filter((a) => {
    const d = todayStr(new Date(a.finishedAt));
    return d >= weekStart && d <= weekEnd;
  });
  const weekTasks = data.tasks.filter((t) => !t.deletedAt && t.date >= weekStart && t.date <= weekEnd);
  const weekDone = weekTasks.filter((t) => t.done);
  const weekFirst = (() => {
    const seen = new Set<string>();
    const list: Attempt[] = [];
    for (const a of [...data.attempts].sort((x, y) => x.finishedAt - y.finishedAt)) {
      if (seen.has(a.questionId)) continue;
      seen.add(a.questionId);
      const d = todayStr(new Date(a.finishedAt));
      if (d >= weekStart && d <= weekEnd) list.push(a);
    }
    return list;
  })();
  const weekIndependent = weekFirst.filter(isIndependentCorrect).length;
  const weekHints = weekAttempts.filter((a) => a.hintLevelUsed > 0 || a.sawSolution).length;
  const weekCauses = (() => {
    const m = new Map<string, number>();
    for (const a of weekAttempts) for (const c of a.errorCauses) m.set(c, (m.get(c) ?? 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  })();
  const weekWeakKnowledge = (() => {
    const m = new Map<string, number>();
    for (const a of weekAttempts) {
      const q = qMap.get(a.questionId);
      if (!q) continue;
      const bad = a.autoGrade === 'incorrect' || a.status === 'after_solution' || a.status === 'incomplete' || a.status === 'guessed' || a.hintLevelUsed > 0;
      if (!bad) continue;
      for (const kid of q.knowledgeIds) m.set(kid, (m.get(kid) ?? 0) + 1);
    }
    return Array.from(m.entries())
      .map(([id, n]) => ({ title: data.knowledge.find((k) => k.id === id)?.title ?? id, n }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 3);
  })();

  const savedReview = data.weekly.find((w) => w.weekStart === weekStart);

  const openWeekly = () => {
    setProgress(savedReview?.progress || (weekAttempts.length ? `本周完成 ${weekDone.length}/${weekTasks.length} 项任务，作答 ${weekAttempts.length} 次，其中首次独立正确 ${weekIndependent}/${weekFirst.length} 次。` : '本周还没有作答记录。'));
    setRecurring(savedReview?.recurring || (weekCauses.length ? `高频错因：${weekCauses.slice(0, 2).map(([c, n]) => `${c}（${n} 次）`).join('、')}${weekWeakKnowledge.length ? `；相关知识点：${weekWeakKnowledge.map((k) => k.title).join('、')}` : ''}。` : '尚未发现明显反复出现的问题（样本较少，继续记录）。'));
    setReduce(savedReview?.reduce || (weekHints > Math.max(1, weekAttempts.length / 3) ? '看提示/看解析的比例偏高，下周减少直接看完整解答的次数，先自己写出卡在哪一步。' : '减少无目标地重复已掌握的简单题，把时间留给到期复习和综合题。'));
    setIncrease(savedReview?.increase || (weekWeakKnowledge.length ? `增加针对“${weekWeakKnowledge.map((k) => k.title).join('、')}”的基础题与变式训练，并记录错因。` : '增加限时训练，检验在时间压力下能否稳定完成。'));
    setTasksText(savedReview?.tasks || (dueReviews > 0 ? `1. 先清理解题/错题复习队列（当前到期 ${dueReviews} 项）；\n2. 为薄弱知识点安排 2–3 道不同题；\n3. 周末用一份小套卷做限时训练。` : '1. 每天完成公式主动回忆；\n2. 为每个薄弱知识点安排 2–3 道不同题；\n3. 周末做一次 30 分钟限时训练。'));
    setReviewOpen(true);
  };

  const saveReview = async () => {
    const now = Date.now();
    await saveWeekly({ id: weekStart, weekStart, progress, recurring, reduce, increase, tasks: tasksText, updatedAt: now });
    setReviewOpen(false);
    toast('ok', '本周复盘已保存（可随时修改）。');
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>统计与周复盘</h1>
          <p>
            统计用于指导下一步行动，而不是制造“能力提升百分比”。不同来源、不同难度的题目不合并成一个能力分数；样本不足时会明确提示。AI 题被标记问题后不计入可靠正确率统计。
          </p>
        </div>
        <div className="row">
          <div className="btn-group" role="group" aria-label="统计范围">
            {([7, 30, 90] as const).map((d) => (
              <button key={d} className="btn sm" aria-pressed={rangeDays === d} onClick={() => setRangeDays(d)}>近 {d} 天</button>
            ))}
          </div>
          <button className="btn primary" onClick={openWeekly}>打开本周复盘</button>
        </div>
      </div>

      <div className="grid grid-4 section">
        <div className="stat-tile"><div className="num">{formatMinutes(totalPlanned)}</div><div className="lbl">计划投入（任务预计用时）</div></div>
        <div className="stat-tile"><div className="num">{formatMinutes(totalDonePlanned)}</div><div className="lbl">已完成任务的预计用时</div></div>
        <div className="stat-tile"><div className="num">{formatMinutes(actualActiveMs / 60000)}</div><div className="lbl">实际有效学习时间（作答计时）</div></div>
        <div className="stat-tile"><div className="num">{activeDays} 天</div><div className="lbl">有学习记录的天数</div></div>
      </div>
      <p className="small muted">口径说明：“计划投入”按任务预计用时累加；“实际有效学习时间”只统计做题计时器累计的有效时间（不含暂停），不包含尚未计时的阅读、看课等。两者口径不同，不直接相减当作“效率”。</p>

      <div className="grid grid-2 section">
        <div className="card">
          <h2>首次独立正确率</h2>
          {firstIndependentRate === null ? (
            <p className="small muted">样本不足：所选时间范围内没有可统计的首次作答。至少完成 1 道题后这里才会有数据；样本少于 5 题时请谨慎解读。</p>
          ) : (
            <>
              <div className="stat-tile" style={{ border: 'none', padding: 0 }}>
                <div className="num">{Math.round(firstIndependentRate * 100)}%</div>
                <div className="lbl">{reliableFirst.filter(isIndependentCorrect).length} / {reliableFirst.length} 次首次作答（已排除被标记问题的 AI 题；不同来源的明细见下方）</div>
              </div>
              {reliableFirst.length < 5 ? <div className="notice warn small mt8">样本不足（少于 5 次），暂时不适合据此判断掌握程度。</div> : null}
              <p className="small muted mt8">“首次独立正确”要求：未使用提示、未看完整解析、非“猜对/过程不确定”、未超时。单选/数值/固定文本按程序判定；开放解答以你的自评“正确”为准（应用不自动阅卷）。“看解析后理解”不计入。</p>
            </>
          )}
        </div>
        <div className="card">
          <h2>提示依赖情况</h2>
          {hintDependency === null ? (
            <p className="small muted">样本不足：还没有作答记录。</p>
          ) : (
            <>
              <div className="stat-tile" style={{ border: 'none', padding: 0 }}>
                <div className="num">{Math.round(hintDependency * 100)}%</div>
                <div className="lbl">{reliableAll.filter((a) => a.hintLevelUsed > 0 || a.sawSolution).length} / {reliableAll.length} 次作答使用了提示或看过完整解析</div>
              </div>
              <div className="row mt8">
                {[0, 1, 2, 3, 4].map((lvl) => (
                  <span key={lvl} className="badge">{lvl === 0 ? '未用提示' : `第 ${lvl} 级`}：{reliableAll.filter((a) => a.hintLevelUsed === lvl).length}</span>
                ))}
                <span className="badge warn">看过完整解析：{reliableAll.filter((a) => a.sawSolution).length}</span>
              </div>
            </>
          )}
        </div>
        <div className="card">
          <h2>重复作答（全部来源）</h2>
          {reliableAll.length === 0 ? (
            <p className="small muted">暂无数据。</p>
          ) : (
            <>
              <div className="stat-tile" style={{ border: 'none', padding: 0 }}>
                <div className="num">{independentRateAll === null ? '—' : `${Math.round(independentRateAll * 100)}%`}</div>
                <div className="lbl">全部作答中独立完成且自动判定正确的比例（含重做，会高估掌握程度，仅供参考）</div>
              </div>
              <p className="small muted mt8">原题重做、同知识点不同题、变式题应分开看；请优先关注“首次独立正确率”与“变式题表现”，而不是重复原题刷出的高正确率。</p>
            </>
          )}
        </div>
        <div className="card">
          <h2>按来源分开统计</h2>
          {Object.keys(bySource).length === 0 ? (
            <p className="small muted">暂无样本。AI 题被标记问题后不计入；不同来源分开统计，不合并成能力分数。</p>
          ) : (
            <ul className="list-plain">
              {Object.entries(bySource).map(([src, v]) => (
                <li key={src} className="list-item">
                  <div className="row-between">
                    <SourceBadge kind={src as Question['sourceKind']} />
                    <span className="small">{v.independent}/{v.total} 次独立正确（{Math.round((v.independent / v.total) * 100)}%）</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="tiny muted mt8">不同来源、不同难度的题目不混成一个能力分数。</p>
        </div>
      </div>

      <div className="grid grid-2 section">
        <div className="card">
          <h2>高频错因（近 {rangeDays} 天）</h2>
          {causeCounts.length === 0 ? (
            <p className="small muted">还没有记录错因。做题完成时在“完成并核对”中勾选错因，这里会汇总。</p>
          ) : (
            <ul className="list-plain">
              {causeCounts.map(({ cause, count }) => (
                <li key={cause} className="list-item">
                  <div className="row-between">
                    <span>{cause}</span>
                    <span className="badge danger">{count} 次</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <h2>典型题用时（平均有效学习时间）</h2>
          {typicalTime.length === 0 ? (
            <p className="small muted">样本不足。</p>
          ) : (
            <ul className="list-plain">
              {typicalTime.map((t) => (
                <li key={t.label} className="list-item">
                  <div className="row-between">
                    <span>{t.label}</span>
                    <span className="small">{t.minutes.toFixed(1)} 分钟/题（{t.n} 次）</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="tiny muted mt8">不同题型、难度与来源的用时不宜直接比较；样本少于 3 次时波动较大。</p>
        </div>
        <div className="card">
          <h2>到期复习量与积压</h2>
          <div className="row">
            <span className="badge info">到期：{dueReviews} 项</span>
            <span className={`badge ${overdueReviews > 0 ? 'warn' : ''}`}>其中逾期：{overdueReviews} 项</span>
          </div>
          <p className="small muted mt8">复习积压过多时，今日任务会自动减少新任务；你也可以在今日任务中选择“忙碌日”。</p>
          <button className="btn sm" onClick={() => navigate({ name: 'review' })}>打开复习队列</button>
        </div>
        <div className="card">
          <h2>重复犯错的知识点（近 {rangeDays} 天）</h2>
          {repeatedMistakeKnowledge.length === 0 ? (
            <p className="small muted">暂未发现同一知识点出现 2 次及以上错误/看解析/看提示记录。</p>
          ) : (
            <ul className="list-plain">
              {repeatedMistakeKnowledge.map(({ node, wrong, attempts }) => (
                <li key={node!.id} className="list-item">
                  <div className="row-between">
                    <span>{node!.title}</span>
                    <span className="small">失误 {wrong} / 作答 {attempts} 次</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card section">
        <h2>原题会做但变式不会</h2>
        {variantGaps.length === 0 ? (
          <p className="small muted mb0">暂未发现。要得到这项统计，需要：① 为原题建立变式题（在“题库与导入 → AI 专项训练/变式”中生成，并确保导入后的题目填写了“所属原题”字段），② 以“变式训练”模式完成变式题且出现错误/看提示。若没有变式题记录，这项统计为空并不代表没有问题。</p>
        ) : (
          <ul className="list-plain">
            {variantGaps.map((g, i) => (
              <li key={i} className="list-item">
                <div className="small">原题：{g.source.title || g.source.stem.slice(0, 30)}</div>
                <div className="small">变式：{g.variant.title || g.variant.stem.slice(0, 30)} — 变式作答：{ATTEMPT_STATUS_LABEL[g.attempt.status]}，提示 {g.attempt.hintLevelUsed} 级</div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card section">
        <h2>最近 14 天：计划与实际完成</h2>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>日期</th><th>任务完成</th><th>计划用时</th><th>完成任务的预计用时</th></tr>
            </thead>
            <tbody>
              {recentDays.map((d) => (
                <tr key={d.date}>
                  <td className="nowrap">{formatDateShort(d.date)}</td>
                  <td>{d.doneTasks}/{d.tasks}</td>
                  <td>{formatMinutes(d.planned)}</td>
                  <td>{formatMinutes(d.done)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="tiny muted mt8">这里展示的是任务预计用时口径；实际有效学习时间见上方“实际有效学习时间”。</p>
      </div>

      <div className="card section">
        <h2>各任务类型完成情况（近 {rangeDays} 天）</h2>
        {Object.keys(moduleCompletion).length === 0 ? (
          <p className="small muted mb0">所选时间范围内还没有任务。</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>任务类型</th><th>已完成 / 计划</th><th>完成率</th></tr></thead>
              <tbody>
                {Object.entries(moduleCompletion).map(([type, v]) => (
                  <tr key={type}>
                    <td>{TASK_TYPE_LABEL[type as keyof typeof TASK_TYPE_LABEL] ?? type}</td>
                    <td>{v.done}/{v.planned}</td>
                    <td>{Math.round((v.done / Math.max(1, v.planned)) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card section">
        <div className="row-between">
          <div>
            <h2 className="mb0">本周复盘（{formatDateShort(weekStart)} – {formatDateShort(weekEnd)}）</h2>
            <p className="small muted mb0">建议基于数据自动生成草稿，但必须由你确认与修改；应用不会编造“预计能提高多少分”。</p>
          </div>
          <button className="btn primary" onClick={openWeekly}>{savedReview ? '查看/修改本周复盘' : '生成本周复盘草稿'}</button>
        </div>
        {savedReview ? (
          <div className="small mt12">
            <div><strong>主要进展：</strong>{savedReview.progress}</div>
            <div><strong>反复出现的问题：</strong>{savedReview.recurring}</div>
            <div><strong>下周减少：</strong>{savedReview.reduce}</div>
            <div><strong>下周增加：</strong>{savedReview.increase}</div>
            <div className="pre-wrap"><strong>建议任务：</strong>{savedReview.tasks}</div>
            <div className="tiny muted">最后更新：{new Date(savedReview.updatedAt).toLocaleString('zh-CN')}</div>
          </div>
        ) : null}
      </div>

      {reviewOpen ? (
        <Modal
          title={`本周复盘（${formatDateShort(weekStart)} – ${formatDateShort(weekEnd)}）`}
          onClose={() => setReviewOpen(false)}
          wide
          footer={
            <>
              <button className="btn" onClick={() => setReviewOpen(false)}>取消</button>
              <button className="btn primary" onClick={saveReview}>保存本周复盘</button>
            </>
          }
        >
          <div className="stack">
            <div className="notice info small">
              数据摘要：本周任务 {weekDone.length}/{weekTasks.length} 项完成；作答 {weekAttempts.length} 次；首次作答 {weekFirst.length} 次，其中独立正确 {weekIndependent} 次；使用提示/看解析 {weekHints} 次；记录错因 {weekCauses.reduce((s, [, n]) => s + n, 0)} 次。样本不足时请勿过度解读。
            </div>
            <div className="field">
              <label htmlFor="wr-progress">本周主要进展</label>
              <textarea id="wr-progress" className="textarea" rows={2} value={progress} onChange={(e) => setProgress(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="wr-recurring">反复出现的问题</label>
              <textarea id="wr-recurring" className="textarea" rows={2} value={recurring} onChange={(e) => setRecurring(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="wr-reduce">下周需要减少什么</label>
              <textarea id="wr-reduce" className="textarea" rows={2} value={reduce} onChange={(e) => setReduce(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="wr-increase">下周需要增加什么</label>
              <textarea id="wr-increase" className="textarea" rows={2} value={increase} onChange={(e) => setIncrease(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="wr-tasks">建议的具体任务（可手动修改）</label>
              <textarea id="wr-tasks" className="textarea" rows={4} value={tasksText} onChange={(e) => setTasksText(e.target.value)} />
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
