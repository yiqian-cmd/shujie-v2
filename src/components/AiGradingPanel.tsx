import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { callChat, extractJson, AiError } from '../ai/client';
import { buildGradingPrompt } from '../ai/prompts';
import { parseGrading, type GradingDraft } from '../lib/validate';
import { AI_GRADING_SCHEMA_VERSION, type AiReview, type Attempt, type Question } from '../types';
import { MathText } from './MathText';

/**
 * AI 批改辅助面板：
 * - 有 API 时：显示将发送的内容范围（题干、参考答案、学生作答、自评），用户确认后发送；输出分为“可明确指出/可能存在问题/暂时无法确认”；
 * - 无 API 时：复制完整提示词到其他 AI，再把返回的 JSON 粘贴回来校验导入；
 * - 允许用户纠正批改结果并保留记录。
 */
export function AiGradingPanel({
  question,
  attempt,
  onSaved,
}: {
  question: Question;
  attempt: Attempt;
  onSaved: (review: AiReview) => void;
}) {
  const { data, apiKey, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'api' | 'paste'>('paste');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [raw, setRaw] = useState('');
  const [paste, setPaste] = useState('');
  const [issues, setIssues] = useState<{ path: string; message: string; fix?: string }[]>([]);
  const [draft, setDraft] = useState<GradingDraft | null>(null);
  const [correction, setCorrection] = useState('');
  const [showPayload, setShowPayload] = useState(false);

  const prompt = useMemo(
    () => buildGradingPrompt(question, attempt, question.knowledgeIds.map((id) => data.knowledge.find((k) => k.id === id)?.title ?? id)),
    [question, attempt, data.knowledge],
  );
  const aiReady = !!data.settings.ai.baseUrl && !!data.settings.ai.model;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast('ok', '已复制批改提示词。请粘贴到其他 AI，再把返回的 JSON 粘贴回来。');
    } catch {
      toast('warn', '复制失败，请手动选择下方提示词复制。');
    }
  };

  const runApi = async () => {
    if (!aiReady) {
      setError('尚未配置 Base URL 与模型名，请先到“AI 设置”填写，或使用下方无 API 流程。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const reply = await callChat({
        settings: data.settings.ai,
        apiKey,
        messages: [
          { role: 'system', content: '你是考研数学一批改辅助助手，只输出严格 JSON。你不是官方阅卷人。' },
          { role: 'user', content: prompt },
        ],
      });
      setRaw(reply);
      const parsed = parseGrading(extractJson(reply));
      if (!parsed.ok || !parsed.value) {
        setIssues(parsed.issues);
        setDraft(null);
        setError('AI 返回的 JSON 未通过校验，请根据下方问题修复，或改用“粘贴导入”。');
        return;
      }
      setIssues([]);
      setDraft(parsed.value);
    } catch (e) {
      setError(e instanceof AiError ? e.message : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const validatePaste = () => {
    setError('');
    try {
      const parsed = parseGrading(extractJson(paste));
      if (!parsed.ok || !parsed.value) {
        setIssues(parsed.issues);
        setDraft(null);
        setError('粘贴内容未通过校验，请按字段提示修复后重试。');
        return;
      }
      setIssues([]);
      setDraft(parsed.value);
    } catch (e) {
      setIssues([{ path: '$', message: e instanceof Error ? e.message : String(e), fix: '只粘贴 JSON 对象本身，不要包含多余文字' }]);
      setDraft(null);
      setError('无法解析为 JSON。');
    }
  };

  const saveReview = async () => {
    if (!draft) return;
    const review: AiReview = {
      model: mode === 'api' ? data.settings.ai.model : '外部 AI（用户粘贴）',
      createdAt: Date.now(),
      clearIssues: draft.clearIssues,
      possibleIssues: draft.possibleIssues,
      unverifiable: draft.unverifiable,
      summary: draft.summary,
      userCorrection: correction.trim() || undefined,
      correctedAt: correction.trim() ? Date.now() : undefined,
    };
    await saveAttemptWithReview(attempt, review);
    toast('ok', 'AI 批改结果已保存到本次作答记录（仅作辅助参考）。');
  };

  const { saveAttempt } = useApp();
  const saveAttemptWithReview = async (a: Attempt, review: AiReview) => {
    await saveAttempt({ ...a, aiReview: review });
    onSaved(review);
  };

  return (
    <div className="card flat" style={{ background: 'var(--surface-2)' }}>
      <div className="row-between">
        <div>
          <strong>AI 批改辅助（可选，不是官方阅卷）</strong>
          <div className="small muted">只在你确认后发送当前这道题的题干、参考答案、你的作答与自评；不会上传题库或全部记录。</div>
        </div>
        <button className="btn sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? '收起' : attempt.aiReview ? '查看/更新 AI 批改' : '打开 AI 批改'}
        </button>
      </div>
      {!open && attempt.aiReview ? (
        <div className="small mt8">
          已保存 AI 批改（{attempt.aiReview.model}，{new Date(attempt.aiReview.createdAt).toLocaleString('zh-CN')}）：{attempt.aiReview.summary}
        </div>
      ) : null}
      {open ? (
        <div className="stack-sm mt12">
          <div className="btn-group" role="group" aria-label="批改方式">
            <button className="btn sm" aria-pressed={mode === 'api'} onClick={() => setMode('api')}>
              已配置 API：直接请求
            </button>
            <button className="btn sm" aria-pressed={mode === 'paste'} onClick={() => setMode('paste')}>
              无 API：复制提示词 / 粘贴 JSON
            </button>
          </div>

          <details>
            <summary style={{ cursor: 'pointer' }}>查看将提交的内容范围（{prompt.length} 字符）</summary>
            <pre className="scroll-x" style={{ whiteSpace: 'pre-wrap', fontSize: '0.78rem', background: 'var(--surface)', padding: 10, borderRadius: 8, border: '1px solid var(--border)', maxHeight: 280, overflow: 'auto' }}>
              {prompt}
            </pre>
          </details>

          {mode === 'api' ? (
            <div className="stack-sm">
              {!aiReady ? (
                <div className="notice warn small">尚未配置 Base URL / 模型名。可到“AI 设置”配置，或切换到无 API 流程。</div>
              ) : null}
              <div className="small muted">
                当前模型：{data.settings.ai.model || '未配置'}；API Key：{apiKey ? '已在内存中' : '未填写'}。浏览器直连可能受 CORS 限制，若失败请看“AI 设置”中的说明。
              </div>
              <div className="row">
                <button className="btn sm primary" onClick={runApi} disabled={busy || !aiReady}>
                  {busy ? '正在请求…' : '发送当前题目的批改请求'}
                </button>
                <button className="btn sm" onClick={() => setShowPayload((v) => !v)}>
                  {showPayload ? '隐藏' : '显示'}实际提示词
                </button>
              </div>
              {showPayload ? (
                <pre className="scroll-x" style={{ whiteSpace: 'pre-wrap', fontSize: '0.78rem', background: 'var(--surface)', padding: 10, borderRadius: 8, border: '1px solid var(--border)', maxHeight: 240, overflow: 'auto' }}>
                  {prompt}
                </pre>
              ) : null}
            </div>
          ) : (
            <div className="stack-sm">
              <div className="row">
                <button className="btn sm" onClick={copy}>
                  复制批改提示词
                </button>
                <span className="small muted">到任意 AI 中粘贴，要求其只输出 JSON，再把结果粘贴到下方。</span>
              </div>
              <textarea
                className="textarea mono"
                rows={6}
                placeholder="粘贴 AI 返回的 JSON（schemaVersion 应为 shujie.ai.grading.v1）"
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                aria-label="粘贴批改 JSON"
              />
              <div className="row">
                <button className="btn sm primary" onClick={validatePaste} disabled={!paste.trim()}>
                  校验粘贴内容
                </button>
                <button className="btn sm ghost" onClick={() => { setPaste(''); setDraft(null); setIssues([]); setError(''); }}>
                  清空
                </button>
              </div>
            </div>
          )}

          {error ? <div className="notice danger small">{error}</div> : null}
          {issues.length > 0 ? (
            <div className="notice danger small">
              <strong>字段问题：</strong>
              <ul>
                {issues.map((it, i) => (
                  <li key={i}>
                    <code>{it.path}</code>：{it.message}
                    {it.fix ? `（修复建议：${it.fix}）` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {draft ? (
            <div className="card stack-sm">
              <div className="notice info small">
                以下为 AI 输出（{AI_GRADING_SCHEMA_VERSION}），仅作辅助参考，不是官方阅卷结论。允许你纠正并保留记录。
              </div>
              <div>
                <h4 className="mb0">可以明确指出的问题</h4>
                {draft.clearIssues.length ? (
                  <ul>{draft.clearIssues.map((s, i) => <li key={i}><MathText text={s} /></li>)}</ul>
                ) : (
                  <p className="small muted mb0">（AI 未指出明确问题）</p>
                )}
              </div>
              <div>
                <h4 className="mb0">可能存在的问题</h4>
                {draft.possibleIssues.length ? (
                  <ul>{draft.possibleIssues.map((s, i) => <li key={i}><MathText text={s} /></li>)}</ul>
                ) : (
                  <p className="small muted mb0">（无）</p>
                )}
              </div>
              <div>
                <h4 className="mb0">暂时无法确认的部分</h4>
                {draft.unverifiable.length ? (
                  <ul>{draft.unverifiable.map((s, i) => <li key={i}><MathText text={s} /></li>)}</ul>
                ) : (
                  <p className="small muted mb0">（无）</p>
                )}
              </div>
              <div>
                <h4 className="mb0">总结</h4>
                <p className="small mb0"><MathText text={draft.summary} /></p>
              </div>
              <div className="field">
                <label htmlFor="ai-correction">你的纠正/补充（可选，会与 AI 结果一起保存）</label>
                <textarea id="ai-correction" className="textarea" rows={2} value={correction} onChange={(e) => setCorrection(e.target.value)} placeholder="例如：AI 指出的第 2 步其实是对的，因为…" />
              </div>
              <div className="row">
                <button className="btn sm primary" onClick={saveReview}>
                  保存到本次作答记录
                </button>
                <button className="btn sm ghost" onClick={() => { setDraft(null); setRaw(''); }}>
                  放弃本次结果
                </button>
              </div>
            </div>
          ) : null}

          {attempt.aiReview ? (
            <details>
              <summary style={{ cursor: 'pointer' }}>已保存的 AI 批改（{new Date(attempt.aiReview.createdAt).toLocaleString('zh-CN')}）</summary>
              <div className="small stack-sm mt8">
                <div>模型：{attempt.aiReview.model}</div>
                <div>可明确指出：{attempt.aiReview.clearIssues.join('；') || '无'}</div>
                <div>可能存在问题：{attempt.aiReview.possibleIssues.join('；') || '无'}</div>
                <div>暂时无法确认：{attempt.aiReview.unverifiable.join('；') || '无'}</div>
                <div>总结：{attempt.aiReview.summary}</div>
                {attempt.aiReview.userCorrection ? <div>用户纠正：{attempt.aiReview.userCorrection}</div> : null}
              </div>
            </details>
          ) : null}
          {raw ? (
            <details>
              <summary style={{ cursor: 'pointer' }}>AI 原始返回</summary>
              <pre className="scroll-x" style={{ whiteSpace: 'pre-wrap', fontSize: '0.78rem', background: 'var(--surface)', padding: 10, borderRadius: 8, border: '1px solid var(--border)', maxHeight: 200, overflow: 'auto' }}>
                {raw}
              </pre>
            </details>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
