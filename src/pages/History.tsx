import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { formatDateTime, formatDuration, formatMinutes } from '../lib/date';
import {
  ATTEMPT_MODE_LABEL,
  ATTEMPT_STATUS_LABEL,
  VERDICT_LABEL,
  type Attempt,
  type Question,
} from '../types';
import { MathText } from '../components/MathText';
import { QuestionBadges } from '../components/Badges';
import { Modal } from '../components/Modal';

const PAGE_SIZE = 20;

export function History() {
  const { data } = useApp();
  const { navigate } = useRouter();
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<{ attempt: Attempt; question?: Question } | null>(null);

  const qMap = useMemo(() => new Map(data.questions.map((q) => [q.id, q])), [data.questions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.attempts
      .filter((a) => {
        const question = qMap.get(a.questionId);
        if (modeFilter !== 'all' && a.mode !== modeFilter) return false;
        if (sourceFilter !== 'all' && (question?.sourceKind ?? 'unknown') !== sourceFilter) return false;
        if (onlyWrong) {
          const bad = a.autoGrade === 'incorrect' || a.status === 'after_solution' || a.status === 'incomplete' || a.status === 'guessed' || a.hintLevelUsed > 0 || a.errorCauses.length > 0 || a.tooLong;
          if (!bad) return false;
        }
        if (!q) return true;
        return (
          (question?.title ?? '').toLowerCase().includes(q) ||
          (question?.stem ?? '').toLowerCase().includes(q) ||
          a.answer.toLowerCase().includes(q) ||
          a.note.toLowerCase().includes(q) ||
          a.errorCauses.join(' ').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.finishedAt - a.finishedAt);
  }, [data.attempts, qMap, query, modeFilter, sourceFilter, onlyWrong]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  // 按题目的作答次数（用于展示“同一题多次作答”）
  const countByQuestion = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of data.attempts) m.set(a.questionId, (m.get(a.questionId) ?? 0) + 1);
    return m;
  }, [data.attempts]);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>历史作答</h1>
          <p>
            每次作答独立保存，不覆盖上次结果；历史不限制只保存 30 条，使用分页展示，不会静默删除。作答记录会保留当时的题目版本号，题目修改后旧作答不会被误认为针对新题干。
          </p>
        </div>
        <div className="small muted">共 {data.attempts.length} 次作答</div>
      </div>

      <div className="card stack-sm" style={{ marginBottom: 14 }}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="hist-q">搜索题干/答案/笔记/错因</label>
            <input id="hist-q" className="input" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
          </div>
          <div className="field">
            <label htmlFor="hist-mode">作答类型</label>
            <select id="hist-mode" className="select" value={modeFilter} onChange={(e) => { setModeFilter(e.target.value); setPage(0); }}>
              <option value="all">全部</option>
              {Object.entries(ATTEMPT_MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="hist-src">题目来源</label>
            <select id="hist-src" className="select" value={sourceFilter} onChange={(e) => { setSourceFilter(e.target.value); setPage(0); }}>
              <option value="all">全部</option>
              <option value="demo">内置演示题</option>
              <option value="user">用户录入/导入</option>
              <option value="ai">AI 生成</option>
              <option value="exam">真题/套卷材料</option>
            </select>
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={onlyWrong} onChange={(e) => { setOnlyWrong(e.target.checked); setPage(0); }} />
          只看错误/未完成/猜对/看提示/用时过长/记录了错因的作答
        </label>
      </div>

      {pageItems.length === 0 ? (
        <div className="card"><p className="mb0 muted">没有符合条件的作答记录。完成一道题后，这里会保留每一次作答。</p></div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>完成时间</th>
                <th>题目</th>
                <th>类型</th>
                <th>状态</th>
                <th>提示/解析</th>
                <th>用时</th>
                <th>错因</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((a) => {
                const question = qMap.get(a.questionId);
                return (
                  <tr key={a.id}>
                    <td className="nowrap small">{formatDateTime(a.finishedAt)}</td>
                    <td>
                      <div className="wrap-any">{question?.title || question?.stem.slice(0, 40) || '（题目已删除）'}</div>
                      <div className="tiny muted">
                        {question ? `${question.sourceKind === 'demo' ? '内置演示题' : question.sourceKind === 'ai' ? 'AI 生成' : question.sourceKind === 'exam' ? '真题/套卷' : '用户录入'} · 版本 v${a.questionVersion}` : ''}
                        {question && countByQuestion.get(question.id)! > 1 ? ` · 本题已作答 ${countByQuestion.get(question.id)} 次` : ''}
                      </div>
                    </td>
                    <td className="small">{ATTEMPT_MODE_LABEL[a.mode]}</td>
                    <td className="small">
                      <div>{ATTEMPT_STATUS_LABEL[a.status]}</div>
                      <div className="tiny muted">{VERDICT_LABEL[a.selfVerdict]}</div>
                    </td>
                    <td className="small nowrap">
                      提示 {a.hintLevelUsed} 级
                      {a.sawSolution ? ' · 看过解析' : ''}
                    </td>
                    <td className="small nowrap">
                      有效 {formatDuration(a.activeMs)}
                      <div className="tiny muted">经过 {formatDuration(a.elapsedMs)}</div>
                    </td>
                    <td className="small">{a.errorCauses.join('、') || '—'}</td>
                    <td>
                      <button className="btn sm" onClick={() => setDetail({ attempt: a, question })}>详情</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > PAGE_SIZE ? (
        <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <span className="small muted">第 {safePage + 1} / {totalPages} 页，共 {filtered.length} 条</span>
          <div className="row">
            <button className="btn sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>上一页</button>
            <button className="btn sm" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)}>下一页</button>
          </div>
        </div>
      ) : null}

      {detail ? (
        <Modal title="作答详情" onClose={() => setDetail(null)} wide>
          <div className="stack">
            <div className="row">
              <span className="badge">{ATTEMPT_MODE_LABEL[detail.attempt.mode]}</span>
              <span className="badge">{ATTEMPT_STATUS_LABEL[detail.attempt.status]}</span>
              <span className="badge">提示 {detail.attempt.hintLevelUsed} 级</span>
              {detail.attempt.sawSolution ? <span className="badge warn">看过完整解析</span> : null}
              <span className="badge">有效 {formatDuration(detail.attempt.activeMs)}</span>
              <span className="badge">经过 {formatDuration(detail.attempt.elapsedMs)}</span>
              <span className="badge">暂停 {formatDuration(detail.attempt.pausedMs)}</span>
            </div>
            <div className="small muted">
              完成于 {formatDateTime(detail.attempt.finishedAt)} · 题目版本 v{detail.attempt.questionVersion}
              {detail.question && detail.question.version !== detail.attempt.questionVersion ? '（题目已修改，作答对应旧版本，请在题目版本历史中查看旧题干）' : ''}
            </div>
            {detail.question ? (
              <div className="card flat">
                <QuestionBadges q={detail.question} />
                <h3 className="mt8">题目</h3>
                <MathText text={detail.question.stem} />
              </div>
            ) : null}
            <div className="field">
              <span className="field-label">我的作答</span>
              <div className="solution-box">
                <MathText text={detail.attempt.answer || '（未填写答案）'} />
              </div>
            </div>
            <div className="small">
              自动判定：{detail.attempt.autoGrade === 'correct' ? '正确' : detail.attempt.autoGrade === 'incorrect' ? '错误' : detail.attempt.autoGrade === 'self' ? '开放题需自评' : detail.attempt.autoGrade === 'na' ? '未作答' : '待确认'}
              {detail.attempt.autoGradeNote ? `（${detail.attempt.autoGradeNote}）` : ''}
              ；自评：{VERDICT_LABEL[detail.attempt.selfVerdict]}
            </div>
            {detail.attempt.errorCauses.length > 0 ? <div className="small">错因：{detail.attempt.errorCauses.join('、')}</div> : null}
            {detail.attempt.note ? <div className="field"><span className="field-label">笔记</span><div className="pre-wrap"><MathText text={detail.attempt.note} /></div></div> : null}
            {detail.attempt.imageIds.length > 0 ? (
              <div>
                <h3>作答图片</h3>
                <p className="small muted">仅保存图片，不自动识别/批改。</p>
                <div className="image-grid">
                  {detail.attempt.imageIds.map((id) => {
                    const img = data.images.find((x) => x.id === id);
                    return img ? <img key={id} src={img.dataUrl} alt="作答图片" className="image-thumb" /> : null;
                  })}
                </div>
              </div>
            ) : null}
            {detail.question && detail.question.version !== detail.attempt.questionVersion && detail.question.history?.length ? (
              <details>
                <summary style={{ cursor: 'pointer' }}>题目版本历史（当前 v{detail.question.version}）</summary>
                <div className="stack-sm mt8">
                  {detail.question.history.map((h) => (
                    <div key={h.version} className="card flat">
                      <div className="small muted">v{h.version} · {formatDateTime(h.changedAt)} {h.note ? `· ${h.note}` : ''}</div>
                      <MathText text={h.stem} />
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
            {detail.attempt.aiReview ? (
              <div className="notice info small">
                <strong>AI 批改辅助（{detail.attempt.aiReview.model}，非官方阅卷）</strong>
                <div>可以明确指出的问题：{detail.attempt.aiReview.clearIssues.join('；') || '无'}</div>
                <div>可能存在的问题：{detail.attempt.aiReview.possibleIssues.join('；') || '无'}</div>
                <div>暂时无法确认的部分：{detail.attempt.aiReview.unverifiable.join('；') || '无'}</div>
                <div>总结：{detail.attempt.aiReview.summary}</div>
                {detail.attempt.aiReview.userCorrection ? <div>用户纠正：{detail.attempt.aiReview.userCorrection}</div> : null}
              </div>
            ) : null}
            <div className="row">
              {detail.question ? (
                <button className="btn primary" onClick={() => { setDetail(null); navigate({ name: 'practice', questionId: detail.question!.id, mode: 'retry' }); }}>
                  再做一次（保留历史）
                </button>
              ) : null}
              <button className="btn" onClick={() => setDetail(null)}>关闭</button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
