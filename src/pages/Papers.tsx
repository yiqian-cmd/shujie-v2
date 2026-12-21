import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { dbGet, dbPut, dbDelete } from '../db/db';
import { autoGradeAnswer } from '../lib/grade';
import { formatDateTime, formatDuration, todayStr, uid } from '../lib/date';
import { QUESTION_TYPE_LABEL, type Attempt, type ExamAttempt, type Paper, type Question } from '../types';
import { MathText } from '../components/MathText';
import { QuestionBadges } from '../components/Badges';
import { Modal, ConfirmDialog } from '../components/Modal';

interface ExamSession {
  paperId: string;
  startedAt: number;
  currentIndex: number;
  answers: Record<string, { first: string; final: string }>;
  timeMs: Record<string, number>;
  skipped: string[];
  currentSince: number;
  finished: boolean;
}

export function Papers() {
  const { data, savePaper, saveExam, saveAttempt, saveQuestion, trash, toast, getMeta, setMeta } = useApp();
  const { navigate } = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Paper | null>(null);
  const [session, setSession] = useState<ExamSession | null>(null);
  const [examResult, setExamResult] = useState<ExamAttempt | null>(null);
  const [trashTarget, setTrashTarget] = useState<Paper | null>(null);
  const [scoreEdit, setScoreEdit] = useState<{ examId: string; score: string; basis: string } | null>(null);
  const [viewAttempts, setViewAttempts] = useState<ExamAttempt | null>(null);

  const activeQuestions = useMemo(() => data.questions.filter((q) => !q.deletedAt), [data.questions]);
  const papers = useMemo(() => data.papers.filter((p) => !p.deletedAt).sort((a, b) => b.createdAt - a.createdAt), [data.papers]);

  const startExam = async (paper: Paper) => {
    if (paper.questionIds.length === 0) {
      toast('warn', '这份套卷还没有题目。');
      return;
    }
    const saved = await getMeta<ExamSession>('examSession');
    if (saved && !saved.finished) {
      if (saved.paperId === paper.id) {
        setSession(saved);
        toast('info', '已恢复上次未完成的套卷作答。');
        return;
      }
      if (!window.confirm('还有另一份套卷未完成。开始新套卷会放弃那份未提交的套卷进度（不会删除已提交记录）。继续？')) return;
    }
    const s: ExamSession = {
      paperId: paper.id,
      startedAt: Date.now(),
      currentIndex: 0,
      answers: {},
      timeMs: {},
      skipped: [],
      currentSince: Date.now(),
      finished: false,
    };
    await setMeta('examSession', s);
    setSession(s);
  };

  const syncSession = async (s: ExamSession) => {
    setSession(s);
    await setMeta('examSession', s);
  };

  const switchTo = async (index: number) => {
    if (!session) return;
    const now = Date.now();
    const q = paperQuestionAt(session, index);
    const prevQ = paperQuestionAt(session, session.currentIndex);
    const timeMs = { ...session.timeMs };
    if (prevQ) timeMs[prevQ.id] = (timeMs[prevQ.id] ?? 0) + Math.max(0, now - session.currentSince);
    await syncSession({ ...session, currentIndex: index, timeMs, currentSince: now });
    if (q) await saveQuestionAnswerAuto(session, q);
  };

  // 在切换题目时，如果当前题有输入但未保存，自动保存到 session
  const saveQuestionAnswerAuto = async (s: ExamSession, q: Question) => {
    const existing = s.answers[q.id];
    if (existing) return;
    // 无输入时不创建
  };

  const setAnswer = (qid: string, value: string) => {
    if (!session) return;
    const cur = session.answers[qid] ?? { first: '', final: '' };
    const first = cur.first === '' && value !== '' ? value : cur.first;
    const next: ExamSession = {
      ...session,
      answers: { ...session.answers, [qid]: { first, final: value } },
      skipped: value === '' ? session.skipped : session.skipped.filter((x) => x !== qid),
    };
    setSession(next);
    setMeta('examSession', next).catch(() => undefined);
  };

  const toggleSkip = () => {
    if (!session) return;
    const q = paperQuestionAt(session, session.currentIndex);
    if (!q) return;
    const isSkipped = session.skipped.includes(q.id);
    const next = { ...session, skipped: isSkipped ? session.skipped.filter((x) => x !== q.id) : [...session.skipped, q.id] };
    setSession(next);
    setMeta('examSession', next).catch(() => undefined);
  };

  const submitExam = async () => {
    if (!session) return;
    const paper = papers.find((p) => p.id === session.paperId);
    if (!paper) return;
    if (!window.confirm('确定提交这份套卷吗？提交后会生成每题作答记录；之后仍可重做，但本次套卷记录不会被覆盖。')) return;
    const now = Date.now();
    const timeMs = { ...session.timeMs };
    const curQ = paperQuestionAt(session, session.currentIndex);
    if (curQ) timeMs[curQ.id] = (timeMs[curQ.id] ?? 0) + Math.max(0, now - session.currentSince);
    const examId = uid('exam');
    const perQuestion: ExamAttempt['perQuestion'] = [];
    for (const qid of paper.questionIds) {
      const q = activeQuestions.find((x) => x.id === qid);
      if (!q) continue;
      const a = session.answers[qid] ?? { first: '', final: '' };
      const time = timeMs[qid] ?? 0;
      const skipped = session.skipped.includes(qid) || a.final.trim() === '';
      const grade = autoGradeAnswer(q, a.final);
      const status = skipped ? 'incomplete' : grade.autoGrade === 'correct' || grade.autoGrade === 'incorrect' || grade.autoGrade === 'self' ? 'independent' : 'incomplete';
      perQuestion.push({ questionId: qid, firstAnswer: a.first, finalAnswer: a.final, modified: a.first !== a.final, skipped, timeMs: time, completed: !skipped });
      const attempt: Attempt = {
        id: uid('att'),
        questionId: qid,
        questionVersion: q.version,
        mode: 'exam',
        startedAt: session.startedAt,
        finishedAt: now,
        elapsedMs: time,
        activeMs: time,
        pausedMs: 0,
        answer: a.final,
        imageIds: [],
        hintLevelUsed: 0,
        sawSolution: false,
        status,
        autoGrade: grade.autoGrade,
        autoGradeNote: grade.note,
        selfVerdict: grade.autoGrade === 'correct' ? 'correct' : grade.autoGrade === 'incorrect' ? 'incorrect' : 'pending',
        errorCauses: [],
        tooLong: false,
        note: `套卷作答：${paper.title}`,
        paperId: paper.id,
        examId,
        createdAt: now,
      };
      await saveAttempt(attempt);
    }
    const exam: ExamAttempt = {
      id: examId,
      paperId: paper.id,
      title: paper.title,
      startedAt: session.startedAt,
      finishedAt: now,
      perQuestion,
      userScore: null,
      scoreBasis: '',
      createdAt: now,
    };
    await saveExam(exam);
    await dbDelete('meta', 'examSession');
    setSession(null);
    setExamResult(exam);
    toast('ok', '套卷已提交。请对照参考解答自行评分，并记录评分依据。');
  };

  const saveScore = async (examId: string) => {
    if (!scoreEdit) return;
    const exam = data.exams.find((e) => e.id === examId);
    if (!exam) return;
    const score = scoreEdit.score.trim() === '' ? null : Number(scoreEdit.score);
    if (score !== null && !Number.isFinite(score)) {
      toast('warn', '分数必须是数字或留空。');
      return;
    }
    await saveExam({ ...exam, userScore: score, scoreBasis: scoreEdit.basis.trim() });
    setScoreEdit(null);
    toast('ok', '套卷自评分与评分依据已保存。');
  };

  const paperQuestionAt = (s: ExamSession, index: number): Question | undefined => {
    const paper = data.papers.find((p) => p.id === s.paperId);
    const qid = paper?.questionIds[index];
    return qid ? activeQuestions.find((q) => q.id === qid) : undefined;
  };

  const currentPaper = session ? papers.find((p) => p.id === session.paperId) : null;
  const currentQuestion = session ? paperQuestionAt(session, session.currentIndex) : undefined;

  // 考试中的计时显示（不强制每秒刷新；提交时按时间戳结算）
  const examElapsed = session ? Date.now() - session.startedAt : 0;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>真题与套卷</h1>
          <p>
            支持用户自行导入或录入有权使用的材料。套卷可按原顺序进行限时训练；每题记录用时、首次答案、修改后的答案、是否跳题、最终完成状态，以及用户自评分与评分依据。
            考试时长、题量与分值需依据官方信息核验，应用不凭记忆写死；请在套卷中自行填写并注明依据。
          </p>
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => setCreating(true)}>新建套卷</button>
          <button className="btn ghost" onClick={() => navigate({ name: 'import' })}>录入真题/题目</button>
        </div>
      </div>

      <div className="notice info small" style={{ marginBottom: 14 }}>
        建议保留部分未做真题作为后期模拟，避免提前全部消耗。真题请通过“题库与导入”录入（来源类型选“真题/套卷材料”，填写年份、题号、来源与核验状态）；本应用不抓取任何未授权题库。
      </div>

      {session && currentPaper && currentQuestion ? (
        <div className="card stack" style={{ marginBottom: 16, borderColor: 'var(--accent)' }}>
          <div className="row-between">
            <div>
              <h2 className="mb0">套卷进行中：{currentPaper.title}</h2>
              <div className="small muted">
                第 {session.currentIndex + 1} / {currentPaper.questionIds.length} 题 · 已用时约 {formatDuration(examElapsed)}
                {currentPaper.durationMinutes ? ` / 建议 ${currentPaper.durationMinutes} 分钟` : ''}
              </div>
            </div>
            <div className="row">
              <button className="btn sm" onClick={toggleSkip}>
                {session.skipped.includes(currentQuestion.id) ? '取消跳题标记' : '标记跳题'}
              </button>
              <button className="btn sm primary" onClick={submitExam}>提交套卷</button>
            </div>
          </div>
          <div className="question-meta">
            <QuestionBadges q={currentQuestion} />
            <span className="badge">{QUESTION_TYPE_LABEL[currentQuestion.type]}</span>
            {session.skipped.includes(currentQuestion.id) ? <span className="badge warn">已标记跳题</span> : null}
            <span className="badge outline">本题已用 {formatDuration(session.timeMs[currentQuestion.id] ?? 0)}</span>
          </div>
          <div className="question-stem"><MathText text={currentQuestion.stem} /></div>
          {currentQuestion.type === 'single' ? (
            <div className="option-list" role="radiogroup" aria-label="选项">
              {currentQuestion.options?.map((o) => (
                <label key={o.key} className={`option-item ${(session.answers[currentQuestion.id]?.final ?? '') === o.key ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name={`exam-${currentQuestion.id}`}
                    checked={(session.answers[currentQuestion.id]?.final ?? '') === o.key}
                    onChange={() => setAnswer(currentQuestion.id, o.key)}
                  />
                  <span className="option-key">{o.key}</span>
                  <span><MathText text={o.text} /></span>
                </label>
              ))}
            </div>
          ) : (
            <div className="field">
              <label htmlFor="exam-answer">本题作答（套卷中不显示提示与解析；可写 LaTeX）</label>
              <textarea
                id="exam-answer"
                className="textarea mono"
                rows={4}
                value={session.answers[currentQuestion.id]?.final ?? ''}
                onChange={(e) => setAnswer(currentQuestion.id, e.target.value)}
                placeholder="写下答案或关键步骤"
              />
            </div>
          )}
          <div className="row-between">
            <button className="btn" disabled={session.currentIndex === 0} onClick={() => switchTo(session.currentIndex - 1)}>上一题</button>
            <div className="row">
              {currentPaper.questionIds.map((qid, i) => {
                const answered = (session.answers[qid]?.final ?? '').trim() !== '';
                const skipped = session.skipped.includes(qid);
                return (
                  <button
                    key={qid}
                    className="btn sm"
                    aria-pressed={i === session.currentIndex}
                    style={{ background: i === session.currentIndex ? 'var(--accent-soft)' : answered ? 'var(--ok-soft)' : skipped ? 'var(--warn-soft)' : undefined }}
                    onClick={() => switchTo(i)}
                    aria-label={`第 ${i + 1} 题${answered ? '（已作答）' : skipped ? '（已跳题）' : ''}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <button className="btn primary" disabled={session.currentIndex >= currentPaper.questionIds.length - 1} onClick={() => switchTo(session.currentIndex + 1)}>下一题</button>
          </div>
          <p className="tiny muted mb0">套卷作答不显示分级提示与完整解析；每题用时在切换题目和提交时结算。刷新页面后可从“继续套卷”恢复未提交的进度。</p>
        </div>
      ) : null}

      {session && !currentPaper ? (
        <div className="notice warn">上次套卷记录引用的套卷已不存在。<button className="btn sm" onClick={async () => { await dbDelete('meta', 'examSession'); setSession(null); }}>清除未完成进度</button></div>
      ) : null}

      <ResumeExamButton
        onResume={(s) => setSession(s)}
        currentSession={session}
      />

      {papers.length === 0 ? (
        <div className="card">
          <p className="mb0 muted">还没有套卷。点击“新建套卷”，从题库中选择题目组成自定义套卷或按原顺序的整卷。</p>
        </div>
      ) : (
        <div className="stack">
          {papers.map((p) => {
            const qs = p.questionIds.map((id) => activeQuestions.find((q) => q.id === id)).filter(Boolean) as Question[];
            const attempts = data.exams.filter((e) => e.paperId === p.id).sort((a, b) => b.finishedAt - a.finishedAt);
            return (
              <div className="card" key={p.id}>
                <div className="row-between">
                  <div className="min0">
                    <h2 className="mb0 wrap-any">{p.title}</h2>
                    <div className="row" style={{ marginTop: 6 }}>
                      {p.year ? <span className="badge outline">{p.year} 年</span> : null}
                      <span className="badge outline">{p.questionIds.length} 题</span>
                      {p.durationMinutes ? <span className="badge outline">建议时长 {p.durationMinutes} 分钟</span> : <span className="badge warn">未设置建议时长（请按官方信息填写）</span>}
                      {p.totalScore ? <span className="badge outline">总分 {p.totalScore}</span> : <span className="badge warn">未设置总分</span>}
                      {p.source ? <span className="badge">来源：{p.source}</span> : null}
                    </div>
                    {p.structureNote ? <div className="small muted mt8">结构说明：{p.structureNote}</div> : null}
                    {p.scoringNote ? <div className="small muted">评分说明：{p.scoringNote}</div> : null}
                  </div>
                  <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <button className="btn primary sm" onClick={() => startExam(p)} disabled={qs.length === 0}>开始/继续套卷</button>
                    <button className="btn sm" onClick={() => setEditing(p)}>编辑套卷</button>
                    <button className="btn sm ghost" onClick={() => setTrashTarget(p)}>移入回收站</button>
                  </div>
                </div>
                <details className="mt8">
                  <summary className="small" style={{ cursor: 'pointer' }}>题目列表（保留顺序）</summary>
                  <ol className="small mt8">
                    {qs.map((q) => (
                      <li key={q.id} className="mt8">
                        {q.title || q.stem.slice(0, 40)} <span className="muted">（{QUESTION_TYPE_LABEL[q.type]}，难度 {q.difficulty}/5）</span>
                      </li>
                    ))}
                  </ol>
                </details>
                {attempts.length > 0 ? (
                  <div className="mt12">
                    <h3>历史套卷记录（{attempts.length}）</h3>
                    <div className="table-wrap">
                      <table className="data">
                        <thead><tr><th>提交时间</th><th>完成题数</th><th>总用时</th><th>自评分</th><th>评分依据</th><th>操作</th></tr></thead>
                        <tbody>
                          {attempts.map((e) => (
                            <tr key={e.id}>
                              <td className="nowrap small">{formatDateTime(e.finishedAt)}</td>
                              <td>{e.perQuestion.filter((x) => x.completed).length}/{e.perQuestion.length}</td>
                              <td className="nowrap small">{formatDuration(e.finishedAt - e.startedAt)}</td>
                              <td>{e.userScore !== null ? e.userScore : '未评分'}</td>
                              <td className="small">{e.scoreBasis || '—'}</td>
                              <td>
                                <div className="row">
                                  <button className="btn sm" onClick={() => setViewAttempts(e)}>详情</button>
                                  <button className="btn sm" onClick={() => setScoreEdit({ examId: e.id, score: e.userScore === null ? '' : String(e.userScore), basis: e.scoreBasis })}>评分</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {creating || editing ? (
        <PaperEditor
          paper={editing}
          questions={activeQuestions}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSave={async (p) => {
            await savePaper({ ...p, updatedAt: Date.now() });
            setCreating(false);
            setEditing(null);
            toast('ok', '套卷已保存。');
          }}
        />
      ) : null}

      {examResult ? (
        <Modal title="套卷已提交：自评分" onClose={() => setExamResult(null)} wide>
          <ExamDetail exam={examResult} questions={activeQuestions} />
          <div className="card flat mt12 stack-sm">
            <div className="row">
              <div className="field grow">
                <label htmlFor="exam-score">自评分（可留空）</label>
                <input id="exam-score" type="number" className="input" value={scoreEdit?.examId === examResult.id ? scoreEdit.score : examResult.userScore === null ? '' : String(examResult.userScore)} onChange={(e) => setScoreEdit({ examId: examResult.id, score: e.target.value, basis: scoreEdit?.examId === examResult.id ? scoreEdit.basis : examResult.scoreBasis })} />
              </div>
              <div className="field grow">
                <label htmlFor="exam-basis">评分依据（例如：解答题按步骤给分，选填每题 5 分，依据某年官方分值结构）</label>
                <input id="exam-basis" className="input" value={scoreEdit?.examId === examResult.id ? scoreEdit.basis : examResult.scoreBasis} onChange={(e) => setScoreEdit({ examId: examResult.id, score: scoreEdit?.examId === examResult.id ? scoreEdit.score : examResult.userScore === null ? '' : String(examResult.userScore), basis: e.target.value })} />
              </div>
            </div>
            <div className="row">
              <button className="btn primary" onClick={() => saveScore(examResult.id)}>保存评分</button>
              <button className="btn" onClick={() => setExamResult(null)}>关闭</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {scoreEdit && !examResult ? (
        <Modal
          title="记录自评分与依据"
          onClose={() => setScoreEdit(null)}
          footer={<><button className="btn" onClick={() => setScoreEdit(null)}>取消</button><button className="btn primary" onClick={() => saveScore(scoreEdit.examId)}>保存</button></>}
        >
          <div className="stack">
            <div className="field">
              <label htmlFor="se-score">自评分</label>
              <input id="se-score" type="number" className="input" value={scoreEdit.score} onChange={(e) => setScoreEdit({ ...scoreEdit, score: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="se-basis">评分依据</label>
              <textarea id="se-basis" className="textarea" rows={3} value={scoreEdit.basis} onChange={(e) => setScoreEdit({ ...scoreEdit, basis: e.target.value })} placeholder="说明各题如何给分、参考了哪份官方/权威材料" />
            </div>
            <p className="small muted mb0">应用不做官方阅卷；自评分仅作为你的个人记录，不同套卷/不同评分标准之间不可直接比较。</p>
          </div>
        </Modal>
      ) : null}

      {viewAttempts ? (
        <Modal title={`套卷记录：${viewAttempts.title}`} onClose={() => setViewAttempts(null)} wide>
          <ExamDetail exam={viewAttempts} questions={activeQuestions} />
        </Modal>
      ) : null}

      {trashTarget ? (
        <ConfirmDialog
          title="移入回收站"
          message={`确定把套卷“${trashTarget.title}”移入回收站吗？历史套卷记录会保留，可在“数据管理 → 回收站”恢复套卷。`}
          confirmLabel="移入回收站"
          danger
          onCancel={() => setTrashTarget(null)}
          onConfirm={async () => {
            await trash('papers', trashTarget.id);
            setTrashTarget(null);
            toast('ok', '套卷已移入回收站。');
          }}
        />
      ) : null}
    </div>
  );
}

function ResumeExamButton({ onResume, currentSession }: { onResume: (s: ExamSession) => void; currentSession: ExamSession | null }) {
  const { getMeta, toast } = useApp();
  const [available, setAvailable] = React.useState(false);
  React.useEffect(() => {
    (async () => {
      const s = await getMeta<ExamSession>('examSession');
      setAvailable(!!s && !s.finished);
    })();
  }, [getMeta, currentSession]);
  if (!available || currentSession) return null;
  return (
    <div className="notice info small" style={{ marginBottom: 14 }}>
      发现一份未提交的套卷进度。
      <button
        className="btn sm"
        style={{ marginLeft: 8 }}
        onClick={async () => {
          const s = await getMeta<ExamSession>('examSession');
          if (s) {
            onResume(s);
            toast('info', '已恢复未完成的套卷进度。');
          }
        }}
      >
        继续套卷
      </button>
    </div>
  );
}

function ExamDetail({ exam, questions }: { exam: ExamAttempt; questions: Question[] }) {
  return (
    <div className="stack-sm">
      <div className="small muted">
        开始：{formatDateTime(exam.startedAt)} · 提交：{formatDateTime(exam.finishedAt)} · 自评分：{exam.userScore !== null ? exam.userScore : '未评分'}
        {exam.scoreBasis ? ` · 依据：${exam.scoreBasis}` : ''}
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr><th>#</th><th>题目</th><th>首次答案</th><th>最终答案</th><th>修改</th><th>跳题</th><th>用时</th><th>完成</th></tr>
          </thead>
          <tbody>
            {exam.perQuestion.map((pq, i) => {
              const q = questions.find((x) => x.id === pq.questionId);
              return (
                <tr key={pq.questionId}>
                  <td>{i + 1}</td>
                  <td className="small wrap-any">{q?.title || q?.stem.slice(0, 36) || pq.questionId}</td>
                  <td className="small wrap-any">{pq.firstAnswer || '—'}</td>
                  <td className="small wrap-any">{pq.finalAnswer || '—'}</td>
                  <td>{pq.modified ? '是' : '否'}</td>
                  <td>{pq.skipped ? '是' : '否'}</td>
                  <td className="nowrap small">{formatDuration(pq.timeMs)}</td>
                  <td>{pq.completed ? '完成' : '未完成'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="tiny muted mb0">首次作答、重做、AI 题、真题分别统计；套卷内每题也生成独立的作答记录（作答类型为“套卷/真题训练”）。</p>
    </div>
  );
}

function PaperEditor({
  paper,
  questions,
  onClose,
  onSave,
}: {
  paper: Paper | null;
  questions: Question[];
  onClose: () => void;
  onSave: (p: Paper) => Promise<void>;
}) {
  const now = Date.now();
  const [title, setTitle] = useState(paper?.title ?? '');
  const [year, setYear] = useState(paper?.year ? String(paper.year) : '');
  const [source, setSource] = useState(paper?.source ?? '');
  const [duration, setDuration] = useState(paper?.durationMinutes ? String(paper.durationMinutes) : '');
  const [totalScore, setTotalScore] = useState(paper?.totalScore ? String(paper.totalScore) : '');
  const [structureNote, setStructureNote] = useState(paper?.structureNote ?? '');
  const [scoringNote, setScoringNote] = useState(paper?.scoringNote ?? '');
  const [selected, setSelected] = useState<string[]>(paper?.questionIds ?? []);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const filtered = questions.filter((q) => {
    const s = query.trim().toLowerCase();
    return !s || (q.title ?? '').toLowerCase().includes(s) || q.stem.toLowerCase().includes(s) || q.knowledgeIds.join(' ').includes(s);
  });

  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= selected.length) return;
    const next = [...selected];
    [next[idx], next[j]] = [next[j], next[idx]];
    setSelected(next);
  };

  return (
    <Modal
      title={paper ? '编辑套卷' : '新建套卷'}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button
            className="btn primary"
            disabled={!title.trim() || selected.length === 0 || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave({
                  id: paper?.id ?? `paper_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
                  title: title.trim(),
                  year: year.trim() ? Number(year) : undefined,
                  source: source.trim() || undefined,
                  questionIds: selected,
                  durationMinutes: duration.trim() ? Number(duration) : undefined,
                  totalScore: totalScore.trim() ? Number(totalScore) : undefined,
                  structureNote: structureNote.trim() || undefined,
                  scoringNote: scoringNote.trim() || undefined,
                  createdAt: paper?.createdAt ?? now,
                  updatedAt: now,
                });
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? '保存中…' : '保存套卷'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="notice info small">
          目标年份的考试时长、题量与分值需依据官方信息核验，应用不凭记忆写死；请自行填写并注明依据。留空时界面会提示“未设置”，不会套用假设值。
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="pe-title">套卷标题（必填）</label>
            <input id="pe-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：2024 数学一真题（自建）" />
          </div>
          <div className="field">
            <label htmlFor="pe-year">年份（可选）</label>
            <input id="pe-year" type="number" className="input" value={year} onChange={(e) => setYear(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pe-source">来源（可选）</label>
            <input id="pe-source" className="input" value={source} onChange={(e) => setSource(e.target.value)} placeholder="你自行录入的有权使用材料" />
          </div>
          <div className="field">
            <label htmlFor="pe-duration">建议时长（分钟，可留空）</label>
            <input id="pe-duration" type="number" min={1} className="input" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pe-total">总分（可留空）</label>
            <input id="pe-total" type="number" min={0} className="input" value={totalScore} onChange={(e) => setTotalScore(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="pe-structure">试卷结构说明（可选，例如：单选 10 题×5 分、填空 6 题×5 分…）</label>
          <textarea id="pe-structure" className="textarea" rows={2} value={structureNote} onChange={(e) => setStructureNote(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pe-scoring">评分依据说明（可选）</label>
          <textarea id="pe-scoring" className="textarea" rows={2} value={scoringNote} onChange={(e) => setScoringNote(e.target.value)} />
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          <div className="field">
            <span className="field-label">套卷题目顺序（{selected.length} 题）</span>
            {selected.length === 0 ? <p className="small muted">还没有选择题目。请从右侧题库中添加。</p> : (
              <ol className="small" style={{ paddingLeft: 20 }}>
                {selected.map((id, i) => {
                  const q = questions.find((x) => x.id === id);
                  return (
                    <li key={id} className="mt8">
                      <span className="wrap-any">{q?.title || q?.stem.slice(0, 36) || id}</span>
                      <span className="row" style={{ display: 'inline-flex', marginLeft: 6 }}>
                        <button className="btn sm" onClick={() => move(i, -1)} aria-label="上移">上移</button>
                        <button className="btn sm" onClick={() => move(i, 1)} aria-label="下移">下移</button>
                        <button className="btn sm ghost" onClick={() => setSelected(selected.filter((x) => x !== id))}>移除</button>
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          <div className="field">
            <span className="field-label">从题库添加（按选择顺序追加）</span>
            <input className="input" placeholder="搜索题目" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="搜索题目" />
            <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 6 }}>
              {filtered.length === 0 ? <p className="small muted">没有题目。可先到“题库与导入”录入或导入。</p> : filtered.map((q) => {
                const inPaper = selected.includes(q.id);
                return (
                  <div key={q.id} className="row-between" style={{ padding: '6px 4px', borderBottom: '1px solid var(--border)' }}>
                    <span className="small wrap-any min0">{q.title || q.stem.slice(0, 36)} <span className="muted">（{q.sourceKind === 'demo' ? '演示' : q.sourceKind === 'ai' ? 'AI' : q.sourceKind === 'exam' ? '真题/套卷' : '用户'}）</span></span>
                    <button className="btn sm" disabled={inPaper} onClick={() => setSelected([...selected, q.id])}>{inPaper ? '已添加' : '添加'}</button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
