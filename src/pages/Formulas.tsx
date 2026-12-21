import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { addDaysStr, todayStr } from '../lib/date';
import { FORMULA_MODE_LABEL, FORMULA_MODES, type FormulaCard, type FormulaPracticeMode } from '../types';
import { MathText } from '../components/MathText';
import { Modal, ConfirmDialog } from '../components/Modal';

function newFormula(id: string): FormulaCard {
  const now = Date.now();
  return {
    id,
    name: '',
    conditions: '',
    conclusion: '',
    commonMisuse: '',
    example: '',
    counterexample: '',
    practice: [],
    recall: [],
    stage: 0,
    dueDate: todayStr(),
    intervalDays: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function Formulas() {
  const { data, saveFormula, trash, toast } = useApp();
  const today = todayStr();
  const [mode, setMode] = useState<'due' | 'all'>('due');
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [practice, setPractice] = useState<{ formulaId: string; mode: FormulaPracticeMode } | null>(null);
  const [answer, setAnswer] = useState('');
  const [showAnswer, setShowAnswer] = useState(false);
  const [editing, setEditing] = useState<FormulaCard | null>(null);
  const [trashTarget, setTrashTarget] = useState<FormulaCard | null>(null);

  const cards = useMemo(
    () => data.formulas.filter((f) => !f.deletedAt).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '') || a.name.localeCompare(b.name)),
    [data.formulas],
  );
  const shown = mode === 'due' ? cards.filter((c) => !c.dueDate || c.dueDate <= today) : cards;
  const current = practice ? data.formulas.find((f) => f.id === practice.formulaId) : undefined;
  const currentPractice = practice && current ? current.practice.find((p) => p.mode === practice.mode) : undefined;

  const rate = async (rating: 'again' | 'hard' | 'good') => {
    if (!current || !practice) return;
    const now = Date.now();
    const list = data.settings.intervals.formula;
    let stage = current.stage;
    let lapses = 0;
    if (rating === 'again') { stage = 0; }
    else if (rating === 'hard') { stage = Math.max(0, stage); }
    else { stage = Math.min(current.stage + 1, list.length - 1); }
    const interval = list[Math.max(0, Math.min(stage, list.length - 1))];
    const dueDate = rating === 'again' ? addDaysStr(today, 1) : addDaysStr(today, interval);
    await saveFormula({
      ...current,
      stage,
      intervalDays: interval,
      dueDate,
      recall: [...current.recall.slice(-49), { at: now, mode: practice.mode, rating }],
      updatedAt: now,
    });
    toast('ok', `已记录公式回忆结果（${rating === 'again' ? '没想起来，明天再来' : rating === 'hard' ? '模糊，保持当前档位' : '能写/能判断，进入下一档'}）。公式回忆与做题掌握分开记录。`);
    setPractice(null);
    setAnswer('');
    setShowAnswer(false);
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.name.trim() || !editing.conclusion.trim()) {
      toast('warn', '公式名称与结论为必填。');
      return;
    }
    await saveFormula({ ...editing, updatedAt: Date.now() });
    setEditing(null);
    toast('ok', '公式卡已保存。');
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>公式与定理主动回忆</h1>
          <p>
            公式卡不只展示公式：包含名称、适用条件、结论、常见误用、简短例子、反例或条件缺失时的问题。
            练习时先隐藏结论或条件，通过“写公式 / 补适用条件 / 判断能否使用 / 选择方法 / 找出错误推导”主动回忆。
            公式回忆的熟练度与做题掌握分开记录，不会因为“背出公式”就视为会应用。
          </p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setEditing(newFormula(`formula_${Date.now().toString(36)}`))}>添加公式卡</button>
          <div className="btn-group" role="group" aria-label="公式卡筛选">
            <button className="btn sm" aria-pressed={mode === 'due'} onClick={() => setMode('due')}>到期（{cards.filter((c) => !c.dueDate || c.dueDate <= today).length}）</button>
            <button className="btn sm" aria-pressed={mode === 'all'} onClick={() => setMode('all')}>全部（{cards.length}）</button>
          </div>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="card"><p className="mb0 muted">没有到期的公式卡。切换到“全部”可查看或手动复习所有公式卡。</p></div>
      ) : (
        <div className="stack">
          {shown.map((f) => {
            const open = !!reveal[f.id];
            return (
              <div className="card" key={f.id}>
                <div className="row-between">
                  <div className="min0">
                    <h2 className="mb0">{f.name || '未命名公式'}</h2>
                    <div className="row" style={{ marginTop: 6 }}>
                      <span className="badge outline">{f.dueDate ? (f.dueDate <= today ? '今日到期' : `${f.dueDate} 复习`) : '未排期'}</span>
                      <span className="badge">回忆档位 {f.stage + 1}</span>
                      <span className="badge">间隔 {f.intervalDays || '—'} 天</span>
                      {f.knowledgeId ? <span className="badge info">{data.knowledge.find((k) => k.id === f.knowledgeId)?.title ?? f.knowledgeId}</span> : null}
                    </div>
                  </div>
                  <div className="row">
                    <button className="btn sm" onClick={() => { setReveal((r) => ({ ...r, [f.id]: !open })); }} aria-expanded={open}>
                      {open ? '隐藏条件与结论' : '显示条件与结论'}
                    </button>
                    <button className="btn sm" onClick={() => setEditing({ ...f })}>编辑</button>
                    <button className="btn sm ghost" onClick={() => setTrashTarget(f)}>删除</button>
                  </div>
                </div>

                {f.practice.length > 0 ? (
                  <div className="row mt12">
                    {FORMULA_MODES.map((m) => {
                      const exists = f.practice.some((p) => p.mode === m);
                      if (!exists) return null;
                      return (
                        <button key={m} className="btn sm primary" onClick={() => { setPractice({ formulaId: f.id, mode: m }); setAnswer(''); setShowAnswer(false); }}>
                          练习：{FORMULA_MODE_LABEL[m]}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="small muted mt8">这张卡还没有主动回忆练习；可编辑添加“写公式/补条件/判断/方法/找错”练习。</p>
                )}

                {open ? (
                  <div className="solution-box mt12 stack-sm">
                    <div>
                      <h4>适用条件</h4>
                      <MathText text={f.conditions || '（未填写）'} />
                    </div>
                    <div>
                      <h4>结论</h4>
                      <MathText text={f.conclusion} />
                    </div>
                    <div>
                      <h4>常见误用</h4>
                      <MathText text={f.commonMisuse || '（未填写）'} />
                    </div>
                    <div>
                      <h4>简短例子</h4>
                      <MathText text={f.example || '（未填写）'} />
                    </div>
                    {f.counterexample ? (
                      <div>
                        <h4>反例 / 条件缺失时的问题</h4>
                        <MathText text={f.counterexample} />
                      </div>
                    ) : null}
                    {f.recall.length > 0 ? (
                      <div className="tiny muted">
                        最近回忆记录：{f.recall.slice(-5).map((r) => `${new Date(r.at).toLocaleDateString('zh-CN')} ${FORMULA_MODE_LABEL[r.mode]} ${r.rating === 'good' ? '能' : r.rating === 'hard' ? '模糊' : '没想起'}`).join('；')}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="small muted mt8">先尝试自己回忆条件与结论，再点击“显示条件与结论”核对；直接显示不会替代主动回忆。</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {practice && current ? (
        <Modal
          title={`主动回忆：${FORMULA_MODE_LABEL[practice.mode]} · ${current.name}`}
          onClose={() => { setPractice(null); setShowAnswer(false); }}
          wide
          footer={
            <>
              <button className="btn" onClick={() => { setPractice(null); setShowAnswer(false); }}>取消</button>
              {!showAnswer ? (
                <button className="btn" onClick={() => setShowAnswer(true)}>查看参考答案</button>
              ) : (
                <>
                  <button className="btn danger" onClick={() => rate('again')}>没想起来（明天再来）</button>
                  <button className="btn" onClick={() => rate('hard')}>模糊（保持档位）</button>
                  <button className="btn primary" onClick={() => rate('good')}>能写/能判断（进一档）</button>
                </>
              )}
            </>
          }
        >
          <div className="stack">
            <div className="notice info small">
              先自己写下答案或说出判断，再点“查看参考答案”。本次结果会记录到公式回忆历史，但不会改变任何题目或知识点的做题掌握状态。
            </div>
            <div className="card flat">
              <div className="small muted">问题</div>
              <div className="question-stem" style={{ margin: '8px 0 0' }}>
                <MathText text={currentPractice?.prompt || '（未填写练习提示）'} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="formula-answer">我的回忆（可选；支持 LaTeX，仅作为本次自我核对参考，不自动判分）</label>
              <textarea id="formula-answer" className="textarea mono" rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="写出公式、条件或判断理由" />
              {answer.trim() ? <div className="card flat small"><MathText text={answer} /></div> : null}
            </div>
            {showAnswer ? (
              <div className="solution-box">
                <h4>参考答案</h4>
                <MathText text={currentPractice?.answer || '（未填写参考答案）'} />
                <h4>适用条件</h4>
                <MathText text={current.conditions || '（未填写）'} />
                <h4>结论</h4>
                <MathText text={current.conclusion} />
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {editing ? (
        <Modal
          title={editing.name ? '编辑公式卡' : '添加公式卡'}
          onClose={() => setEditing(null)}
          wide
          footer={
            <>
              <button className="btn" onClick={() => setEditing(null)}>取消</button>
              <button className="btn primary" onClick={saveEdit}>保存</button>
            </>
          }
        >
          <div className="stack">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="f-name">公式/定理名称（必填）</label>
                <input id="f-name" className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="f-kn">关联知识点（可选）</label>
                <select id="f-kn" className="select" value={editing.knowledgeId ?? ''} onChange={(e) => setEditing({ ...editing, knowledgeId: e.target.value || undefined })}>
                  <option value="">不关联</option>
                  {data.knowledge.filter((k) => !k.deletedAt).map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="f-cond">适用条件</label>
              <textarea id="f-cond" className="textarea" rows={2} value={editing.conditions} onChange={(e) => setEditing({ ...editing, conditions: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="f-conc">结论（必填，支持 LaTeX）</label>
              <textarea id="f-conc" className="textarea mono" rows={3} value={editing.conclusion} onChange={(e) => setEditing({ ...editing, conclusion: e.target.value })} />
              {editing.conclusion ? <div className="card flat small"><MathText text={editing.conclusion} /></div> : null}
            </div>
            <div className="field">
              <label htmlFor="f-mis">常见误用</label>
              <textarea id="f-mis" className="textarea" rows={2} value={editing.commonMisuse} onChange={(e) => setEditing({ ...editing, commonMisuse: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="f-ex">简短例子</label>
              <textarea id="f-ex" className="textarea" rows={2} value={editing.example} onChange={(e) => setEditing({ ...editing, example: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="f-counter">反例 / 条件缺失时的问题（可选）</label>
              <textarea id="f-counter" className="textarea" rows={2} value={editing.counterexample ?? ''} onChange={(e) => setEditing({ ...editing, counterexample: e.target.value })} />
            </div>
            <div className="field">
              <span className="field-label">主动回忆练习</span>
              {editing.practice.map((p, i) => (
                <div className="card flat stack-sm" key={i}>
                  <div className="row">
                    <select
                      className="select"
                      style={{ width: 180 }}
                      value={p.mode}
                      onChange={(e) => setEditing({ ...editing, practice: editing.practice.map((x, j) => (j === i ? { ...x, mode: e.target.value as FormulaPracticeMode } : x)) })}
                      aria-label="练习类型"
                    >
                      {FORMULA_MODES.map((m) => <option key={m} value={m}>{FORMULA_MODE_LABEL[m]}</option>)}
                    </select>
                    <button className="btn sm ghost" onClick={() => setEditing({ ...editing, practice: editing.practice.filter((_, j) => j !== i) })}>删除此练习</button>
                  </div>
                  <input className="input" value={p.prompt} placeholder="问题/提示" onChange={(e) => setEditing({ ...editing, practice: editing.practice.map((x, j) => (j === i ? { ...x, prompt: e.target.value } : x)) })} />
                  <textarea className="textarea mono" rows={2} placeholder="参考答案" value={p.answer} onChange={(e) => setEditing({ ...editing, practice: editing.practice.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })} />
                </div>
              ))}
              <button className="btn sm" onClick={() => setEditing({ ...editing, practice: [...editing.practice, { mode: 'write', prompt: '', answer: '' }] })}>添加练习</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {trashTarget ? (
        <ConfirmDialog
          title="删除公式卡"
          message={`确定把“${trashTarget.name || '未命名公式'}”移入回收站吗？可在“数据管理 → 回收站”恢复。`}
          confirmLabel="移入回收站"
          danger
          onCancel={() => setTrashTarget(null)}
          onConfirm={async () => {
            await trash('formulas', trashTarget.id);
            setTrashTarget(null);
            toast('ok', '公式卡已移入回收站。');
          }}
        />
      ) : null}
    </div>
  );
}
