import React, { useState } from 'react';
import { useApp } from '../state/store';
import { todayStr } from '../lib/date';
import {
  AI_QUESTIONS_SCHEMA_VERSION,
  ANSWER_KINDS,
  ERROR_CAUSES,
  QUESTION_TYPES,
  QUESTION_TYPE_LABEL,
  TASK_TYPES,
  TASK_TYPE_LABEL,
  type AnswerKind,
  type AnswerSpec,
  type ErrorCause,
  type Question,
  type QuestionSourceKind,
  type QuestionType,
  type Task,
  type TaskType,
} from '../types';
import { Modal } from './Modal';
import { MathText } from './MathText';
import { uid } from '../lib/date';

/**
 * 手动录入题目（无需 API / JSON）：
 * 用户可以逐字段填写一道题，包括题干、题型、来源、知识点、答案结构、解答、四级提示与常见错误。
 * 新题默认“待核验”；如果来源类型选“AI 生成”，默认标记 aiGenerated 并提示未人工核验。
 */
export function ManualQuestionModal({
  onClose,
  onSave,
  initial,
}: {
  onClose: () => void;
  onSave: (q: Question) => Promise<void>;
  initial?: Partial<Question>;
}) {
  const { data, toast } = useApp();
  const knowledge = data.knowledge.filter((k) => !k.deletedAt);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [stem, setStem] = useState(initial?.stem ?? '');
  const [type, setType] = useState<QuestionType>(initial?.type ?? 'fill');
  const [sourceKind, setSourceKind] = useState<QuestionSourceKind>(initial?.sourceKind ?? 'user');
  const [source, setSource] = useState(initial?.source ?? '用户手动录入');
  const [sourceTouched, setSourceTouched] = useState(!!initial?.source);
  const [year, setYear] = useState(initial?.year ? String(initial.year) : '');
  const [questionNo, setQuestionNo] = useState(initial?.questionNo ?? '');
  const [difficulty, setDifficulty] = useState(initial?.difficulty ?? 2);
  const [minutes, setMinutes] = useState(initial?.estimatedMinutes ?? 5);
  const [knowledgeIds, setKnowledgeIds] = useState<string[]>(initial?.knowledgeIds ?? []);
  const [optionsText, setOptionsText] = useState((initial?.options ?? []).map((o) => `${o.key}|${o.text}`).join('\n'));
  const [answerKind, setAnswerKind] = useState<AnswerKind>(initial?.answer?.kind ?? (type === 'single' ? 'single' : type === 'solution' || type === 'text' ? 'open' : 'exact'));
  const [answerText, setAnswerText] = useState('');
  const [toleranceText, setToleranceText] = useState('0.0005');
  const [solution, setSolution] = useState(initial?.solution ?? '');
  const [steps, setSteps] = useState((initial?.steps ?? []).join('\n'));
  const [commonErrors, setCommonErrors] = useState((initial?.commonErrors ?? []).join('\n'));
  const [conditions, setConditions] = useState(initial?.conditions ?? '');
  const [hint1, setHint1] = useState(initial?.hints?.level1 ?? '');
  const [hint2, setHint2] = useState(initial?.hints?.level2 ?? '');
  const [hint3, setHint3] = useState(initial?.hints?.level3 ?? '');
  const [hint4, setHint4] = useState(initial?.hints?.level4 ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const validateAndBuild = (): Question | null => {
    const errs: string[] = [];
    if (!stem.trim()) errs.push('题干不能为空。');
    if (!solution.trim()) errs.push('解答/参考解答不能为空。');
    let options: Question['options'];
    if (type === 'single') {
      options = optionsText
        .split('\n')
        .map((line) => {
          const [key, ...rest] = line.split('|');
          return { key: (key ?? '').trim().toUpperCase(), text: rest.join('|').trim() };
        })
        .filter((o) => o.key);
      if (options.length < 2) errs.push('单选题至少需要 2 个选项（每行格式：A|选项内容）。');
      if (!answerText.trim()) errs.push('单选题需要填写正确选项字母。');
      else if (!options.some((o) => o.key === answerText.trim().toUpperCase())) errs.push(`答案字母必须在选项中（当前选项：${options.map((o) => o.key).join('/')}）。`);
    }
    let answer: AnswerSpec | null = null;
    if (answerKind === 'single') {
      if (!answerText.trim()) errs.push('单选答案不能为空。');
      else answer = { kind: 'single', value: answerText.trim().toUpperCase() };
    } else if (answerKind === 'numeric') {
      const v = Number(answerText);
      if (answerText.trim() === '' || !Number.isFinite(v)) errs.push('数值答案必须是有限数字。');
      const t = Number(toleranceText);
      if (!Number.isFinite(t) || t < 0) errs.push('容差必须是非负数字。');
      if (Number.isFinite(v) && Number.isFinite(t) && t >= 0) answer = { kind: 'numeric', value: v, tolerance: t };
    } else if (answerKind === 'exact') {
      if (!answerText.trim()) errs.push('固定文本答案不能为空。');
      else answer = { kind: 'exact', value: answerText.trim() };
    } else {
      if (!answerText.trim()) errs.push('开放题需要填写参考答案/评分要点。');
      else answer = { kind: 'open', reference: answerText.trim() };
    }
    if (errs.length > 0 || !answer) {
      setErrors(errs);
      return null;
    }
    setErrors([]);
    const now = Date.now();
    const isAi = sourceKind === 'ai';
    return {
      id: initial?.id ?? uid('q'),
      title: title.trim() || undefined,
      stem: stem.trim(),
      type,
      sourceKind,
      source: source.trim() || (isAi ? 'AI 生成（未人工核验）' : '用户手动录入'),
      year: year.trim() ? Number(year) : undefined,
      questionNo: questionNo.trim() || undefined,
      knowledgeIds,
      difficulty: Math.max(1, Math.min(5, Math.round(difficulty) || 2)),
      estimatedMinutes: Math.max(1, Math.min(240, Math.round(minutes) || 5)),
      options,
      answer,
      solution: solution.trim(),
      steps: steps.split('\n').map((s) => s.trim()).filter(Boolean),
      commonErrors: commonErrors.split('\n').map((s) => s.trim()).filter(Boolean),
      conditions: conditions.trim() || undefined,
      verifyStatus: 'pending',
      aiGenerated: isAi,
      hints: { level1: hint1.trim() || undefined, level2: hint2.trim() || undefined, level3: hint3.trim() || undefined, level4: hint4.trim() || undefined },
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
  };

  const save = async () => {
    const q = validateAndBuild();
    if (!q) return;
    setSaving(true);
    try {
      await onSave(q);
      toast('ok', '题目已保存（待核验）。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="手动录入题目"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn primary" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存题目（待核验）'}</button>
        </>
      }
    >
      <div className="stack">
        {errors.length > 0 ? (
          <div className="notice danger small">
            <strong>请先修正：</strong>
            <ul>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
        ) : null}
        <div className="notice info small">
          手动录入不依赖 API。保存后默认“待核验”；请自行核对题干、答案与步骤后再改为“已核验”。来源类型不要选“真题/套卷材料”，除非你确实有权使用并自行录入真题材料（那类材料建议用“真题与套卷”页管理）。
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="mq-title">标题（可选）</label>
            <input id="mq-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mq-type">题型</label>
            <select id="mq-type" className="select" value={type} onChange={(e) => {
              const t = e.target.value as QuestionType;
              setType(t);
              setAnswerKind(t === 'single' ? 'single' : t === 'solution' || t === 'text' ? 'open' : 'exact');
            }}>
              {QUESTION_TYPES.map((t) => <option key={t} value={t}>{QUESTION_TYPE_LABEL[t]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="mq-srckind">来源类型</label>
            <select id="mq-srckind" className="select" value={sourceKind} onChange={(e) => {
              const kind = e.target.value as QuestionSourceKind;
              setSourceKind(kind);
              if (!sourceTouched) {
                setSource(kind === 'ai' ? 'AI 生成（未人工核验）' : kind === 'exam' ? '用户录入的真题/套卷材料（请核对来源）' : '用户手动录入');
              }
            }}>
              <option value="user">用户录入</option>
              <option value="ai">AI 生成（未人工核验）</option>
              <option value="exam">真题/套卷材料（请确认有权使用并填写来源）</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="mq-source">来源文字</label>
            <input id="mq-source" className="input" value={source} onChange={(e) => { setSource(e.target.value); setSourceTouched(true); }} placeholder="例如：某教材习题 / 自编 / AI 生成" />
          </div>
          <div className="field">
            <label htmlFor="mq-year">年份（可选）</label>
            <input id="mq-year" type="number" className="input" value={year} onChange={(e) => setYear(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mq-no">题号（可选）</label>
            <input id="mq-no" className="input" value={questionNo} onChange={(e) => setQuestionNo(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mq-diff">难度（1–5）</label>
            <input id="mq-diff" type="number" min={1} max={5} className="input" value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="mq-min">预计用时（分钟）</label>
            <input id="mq-min" type="number" min={1} max={240} className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="mq-stem">题干（必填；支持 LaTeX）</label>
          <textarea id="mq-stem" className="textarea mono" rows={4} value={stem} onChange={(e) => setStem(e.target.value)} />
          {stem.trim() ? <div className="card flat small"><MathText text={stem} /></div> : null}
        </div>
        {type === 'single' ? (
          <div className="field">
            <label htmlFor="mq-options">选项（每行一个，格式：A|选项内容；至少 2 个）</label>
            <textarea id="mq-options" className="textarea mono" rows={4} value={optionsText} onChange={(e) => setOptionsText(e.target.value)} placeholder={'A|选项一\nB|选项二\nC|选项三\nD|选项四'} />
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="mq-kn">关联知识点（按住 Ctrl/Cmd 可多选）</label>
          <select id="mq-kn" className="select" multiple value={knowledgeIds} onChange={(e) => setKnowledgeIds(Array.from(e.target.selectedOptions).map((o) => o.value))} style={{ minHeight: 120 }}>
            {knowledge.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
          </select>
          <span className="field-hint">当前：{knowledgeIds.map((id) => knowledge.find((k) => k.id === id)?.title ?? id).join('、') || '未选择'}</span>
        </div>
        <div className="card flat stack-sm">
          <span className="field-label">答案结构</span>
          <div className="row">
            <select className="select" style={{ width: 240 }} value={answerKind} onChange={(e) => setAnswerKind(e.target.value as AnswerKind)} aria-label="答案类型">
              {ANSWER_KINDS.map((k) => (
                <option key={k} value={k}>{k === 'single' ? 'single：单选字母' : k === 'numeric' ? 'numeric：数值（按容差）' : k === 'exact' ? 'exact：固定文本（严格比较）' : 'open：开放解答（自评）'}</option>
              ))}
            </select>
            {answerKind === 'numeric' ? (
              <>
                <span className="small muted">容差</span>
                <input className="input" style={{ width: 110 }} value={toleranceText} onChange={(e) => setToleranceText(e.target.value)} aria-label="容差" />
              </>
            ) : null}
          </div>
          <textarea
            className="textarea mono"
            rows={answerKind === 'open' ? 3 : 1}
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
            aria-label="答案内容"
            placeholder={answerKind === 'single' ? '正确选项字母，例如 A' : answerKind === 'numeric' ? '标准数值，例如 0.3333' : answerKind === 'exact' ? '标准文本，例如 (x-1)e^x+C' : '参考答案与评分要点'}
          />
          <span className="field-hint">程序只做单选/数值/固定文本的确定性判定；固定文本会去掉空格与公式定界符后严格比较，不做数学等价推断。答案形式不同时，做题页可选“待确认”。</span>
        </div>
        <div className="field">
          <label htmlFor="mq-solution">解答/参考解答（必填；支持 LaTeX）</label>
          <textarea id="mq-solution" className="textarea mono" rows={4} value={solution} onChange={(e) => setSolution(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="mq-steps">关键步骤（每行一步，用于逐步骤核对）</label>
          <textarea id="mq-steps" className="textarea" rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="mq-errors">常见错误（每行一条）</label>
          <textarea id="mq-errors" className="textarea" rows={2} value={commonErrors} onChange={(e) => setCommonErrors(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="mq-cond">适用条件</label>
          <textarea id="mq-cond" className="textarea" rows={2} value={conditions} onChange={(e) => setConditions(e.target.value)} />
        </div>
        <div className="card flat stack-sm">
          <span className="field-label">分级提示（可选；留空表示缺失，做题时可再补充）</span>
          <input className="input" placeholder="第 1 级：涉及的知识点（不要直接给出答案）" value={hint1} onChange={(e) => setHint1(e.target.value)} aria-label="第 1 级提示" />
          <input className="input" placeholder="第 2 级：需要观察的结构、条件或切入点" value={hint2} onChange={(e) => setHint2(e.target.value)} aria-label="第 2 级提示" />
          <input className="input" placeholder="第 3 级：关键公式或方法" value={hint3} onChange={(e) => setHint3(e.target.value)} aria-label="第 3 级提示" />
          <input className="input" placeholder="第 4 级：部分推导（仍不直接给出最终答案）" value={hint4} onChange={(e) => setHint4(e.target.value)} aria-label="第 4 级提示" />
        </div>
      </div>
    </Modal>
  );
}

/**
 * 手动添加任务弹窗：可选任务类型、标题、预计用时、关联题目/知识点。
 */
export function ManualTaskModal({
  date,
  onClose,
  onSave,
  initial,
}: {
  date: string;
  onClose: () => void;
  onSave: (t: Task) => Promise<void>;
  initial?: Task;
}) {
  const { data, toast } = useApp();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [type, setType] = useState<TaskType>(initial?.type ?? 'daily_review');
  const [minutes, setMinutes] = useState(initial?.estimatedMinutes ?? 10);
  const [questionId, setQuestionId] = useState(initial?.questionId ?? '');
  const [knowledgeId, setKnowledgeId] = useState(initial?.knowledgeIds[0] ?? '');
  const [paperId, setPaperId] = useState(initial?.paperId ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const activeQuestions = data.questions.filter((q) => !q.deletedAt);

  const save = async () => {
    if (!title.trim()) {
      setError('请填写任务标题。');
      return;
    }
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 480) {
      setError('预计用时应为 1–480 分钟。');
      return;
    }
    setError('');
    const now = Date.now();
    const sameDay = data.tasks.filter((t) => t.date === date && !t.deletedAt);
    const task: Task = initial
      ? {
          ...initial,
          title: title.trim(),
          type,
          estimatedMinutes: Math.round(minutes),
          knowledgeIds: knowledgeId ? [knowledgeId] : [],
          questionId: questionId || undefined,
          paperId: type === 'paper' ? paperId || undefined : undefined,
          updatedAt: now,
        }
      : {
          id: uid('task'),
          date,
          title: title.trim(),
          type,
          estimatedMinutes: Math.round(minutes),
          order: sameDay.reduce((m, t) => Math.max(m, t.order), -1) + 1,
          knowledgeIds: knowledgeId ? [knowledgeId] : [],
          questionId: questionId || undefined,
          paperId: type === 'paper' ? paperId || undefined : undefined,
          mode: 'manual',
          done: false,
          skipped: false,
          generated: false,
          createdAt: now,
          updatedAt: now,
        };
    setSaving(true);
    try {
      await onSave(task);
      toast('ok', initial ? '任务已更新。' : '手动任务已添加。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={initial ? '编辑任务' : '添加手动任务'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn primary" onClick={save} disabled={saving}>{saving ? '保存中…' : initial ? '保存修改' : '添加任务'}</button>
        </>
      }
    >
      <div className="stack">
        {error ? <div className="notice danger small">{error}</div> : null}
        <div className="field">
          <label htmlFor="mt-title">任务标题（必填）</label>
          <input id="mt-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：复习不定积分换元法" />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="mt-type">任务类型</label>
            <select id="mt-type" className="select" value={type} onChange={(e) => setType(e.target.value as TaskType)}>
              {TASK_TYPES.map((t) => <option key={t} value={t}>{TASK_TYPE_LABEL[t]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="mt-min">预计用时（分钟）</label>
            <input id="mt-min" type="number" min={1} max={480} className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="mt-q">关联题目（可选；做题任务建议关联）</label>
          <select id="mt-q" className="select" value={questionId} onChange={(e) => setQuestionId(e.target.value)}>
            <option value="">不关联题目</option>
            {activeQuestions.map((q) => <option key={q.id} value={q.id}>{q.title || q.stem.slice(0, 40)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="mt-kn">关联知识点（可选）</label>
          <select id="mt-kn" className="select" value={knowledgeId} onChange={(e) => setKnowledgeId(e.target.value)}>
            <option value="">不关联知识点</option>
            {data.knowledge.filter((k) => !k.deletedAt).map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
          </select>
        </div>
        {type === 'paper' ? (
          <div className="field">
            <label htmlFor="mt-paper">关联套卷（可选；点击任务会打开“真题与套卷”页）</label>
            <select id="mt-paper" className="select" value={paperId} onChange={(e) => setPaperId(e.target.value)}>
              <option value="">不关联套卷</option>
              {data.papers.filter((p) => !p.deletedAt).map((p) => <option key={p.id} value={p.id}>{p.title}（{p.questionIds.length} 题）</option>)}
            </select>
          </div>
        ) : null}
        <div className="tiny muted">手动任务与自动生成的任务一样支持勾选、排序、延期、跳过并记录原因。概念回忆、限时训练、套卷等任务可在这里手动添加（关联题目后点击“开始做题”会带上对应模式提示）。</div>
      </div>
    </Modal>
  );
}
