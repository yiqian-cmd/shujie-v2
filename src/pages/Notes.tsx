import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { formatDateTime } from '../lib/date';
import { NOTE_KIND_LABEL, NOTE_KINDS, type Note, type NoteKind } from '../types';
import { MathText, MathPreview } from '../components/MathText';
import { Modal, ConfirmDialog } from '../components/Modal';

const PAGE_SIZE = 20;

function emptyNote(kind: NoteKind): Note {
  const now = Date.now();
  return { id: `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`, kind, title: '', content: '', createdAt: now, updatedAt: now };
}

export function Notes() {
  const { data, saveNote, trash, toast } = useApp();
  const { navigate } = useRouter();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<string>('all');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Note | null>(null);
  const [preview, setPreview] = useState(false);
  const [trashTarget, setTrashTarget] = useState<Note | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const notes = useMemo(
    () => data.notes.filter((n) => !n.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt),
    [data.notes],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (kind !== 'all' && n.kind !== kind) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    });
  }, [notes, query, kind]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const save = async () => {
    if (!editing) return;
    if (!editing.title.trim() || !editing.content.trim()) {
      toast('warn', '标题和内容都不能为空。');
      return;
    }
    await saveNote({ ...editing, title: editing.title.trim(), updatedAt: Date.now() });
    setEditing(null);
    toast('ok', '笔记已保存。');
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>笔记与搜索</h1>
          <p>支持知识点笔记、题目笔记、解题方法总结、公式笔记、个人易错清单与复盘反思；支持 LaTeX；历史笔记不限制 30 条，使用分页展示。</p>
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => setEditing(emptyNote('knowledge'))}>新建笔记</button>
          <button className="btn ghost" onClick={() => navigate({ name: 'photos' })}>拍照解析记录</button>
        </div>
      </div>

      <div className="card stack-sm" style={{ marginBottom: 14 }}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="note-q">搜索标题与内容</label>
            <input id="note-q" className="input" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="例如：分部积分、全概率" />
          </div>
          <div className="field">
            <label htmlFor="note-kind">类型</label>
            <select id="note-kind" className="select" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); }}>
              <option value="all">全部</option>
              {NOTE_KINDS.map((k) => <option key={k} value={k}>{NOTE_KIND_LABEL[k]}</option>)}
            </select>
          </div>
        </div>
        <div className="small muted">共 {filtered.length} 条（全部 {notes.length} 条）</div>
      </div>

      {pageItems.length === 0 ? (
        <div className="card"><p className="mb0 muted">还没有笔记。可以在知识点、作答页记录笔记，或点击“新建笔记”。</p></div>
      ) : (
        <div className="stack">
          {pageItems.map((n) => (
            <div className="card" key={n.id}>
              <div className="row-between">
                <div className="min0">
                  <div className="card-title" style={{ marginBottom: 2 }}>
                    <span className="wrap-any">{n.title}</span>
                  </div>
                  <div className="row">
                    <span className="badge">{NOTE_KIND_LABEL[n.kind]}</span>
                    <span className="small muted">更新于 {formatDateTime(n.updatedAt)}</span>
                    {n.knowledgeId ? <span className="badge info">{data.knowledge.find((k) => k.id === n.knowledgeId)?.title ?? n.knowledgeId}</span> : null}
                    {n.questionId ? <span className="badge info">关联题目</span> : null}
                  </div>
                </div>
                <div className="row">
                  <button className="btn sm ghost" onClick={() => setExpanded(expanded === n.id ? null : n.id)} aria-expanded={expanded === n.id}>
                    {expanded === n.id ? '收起' : '展开'}
                  </button>
                  <button className="btn sm" onClick={() => { setEditing({ ...n }); setPreview(false); }}>编辑</button>
                  <button className="btn sm ghost" onClick={() => setTrashTarget(n)}>删除</button>
                </div>
              </div>
              {expanded === n.id ? (
                <div className="mt12 pre-wrap"><MathText text={n.content} /></div>
              ) : (
                <p className="small muted mt8 mb0 wrap-any">{n.content.replace(/[#*`$\\]/g, '').slice(0, 120)}{n.content.length > 120 ? '…' : ''}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {filtered.length > PAGE_SIZE ? (
        <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <span className="small muted">第 {safePage + 1} / {totalPages} 页</span>
          <div className="row">
            <button className="btn sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>上一页</button>
            <button className="btn sm" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)}>下一页</button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <Modal
          title={data.notes.some((n) => n.id === editing.id) ? '编辑笔记' : '新建笔记'}
          onClose={() => setEditing(null)}
          wide
          footer={
            <>
              <button className="btn" onClick={() => setEditing(null)}>取消</button>
              <button className="btn" onClick={() => setPreview((v) => !v)}>{preview ? '继续编辑' : '预览'}</button>
              <button className="btn primary" onClick={save}>保存</button>
            </>
          }
        >
          <div className="stack">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="note-title">标题</label>
                <input id="note-title" className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="note-kind-edit">类型</label>
                <select id="note-kind-edit" className="select" value={editing.kind} onChange={(e) => setEditing({ ...editing, kind: e.target.value as NoteKind })}>
                  {NOTE_KINDS.map((k) => <option key={k} value={k}>{NOTE_KIND_LABEL[k]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="note-kn">关联知识点（可选）</label>
                <select id="note-kn" className="select" value={editing.knowledgeId ?? ''} onChange={(e) => setEditing({ ...editing, knowledgeId: e.target.value || undefined })}>
                  <option value="">不关联</option>
                  {data.knowledge.filter((k) => !k.deletedAt).map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="note-question">关联题目（可选）</label>
                <select id="note-question" className="select" value={editing.questionId ?? ''} onChange={(e) => setEditing({ ...editing, questionId: e.target.value || undefined })}>
                  <option value="">不关联</option>
                  {data.questions.filter((q) => !q.deletedAt).map((q) => <option key={q.id} value={q.id}>{q.title || q.stem.slice(0, 36)}</option>)}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="note-content">内容（支持 $...$、$$...$$、\(...\) 等 LaTeX 写法）</label>
              {preview ? (
                <div className="solution-box"><MathText text={editing.content} /></div>
              ) : (
                <textarea id="note-content" className="textarea mono" rows={10} value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} />
              )}
            </div>
            {!preview && editing.content.trim() ? (
              <details>
                <summary style={{ cursor: 'pointer' }}>实时预览</summary>
                <div className="solution-box mt8"><MathText text={editing.content} /></div>
              </details>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {trashTarget ? (
        <ConfirmDialog
          title="删除笔记"
          message={`确定把“${trashTarget.title}”移入回收站吗？可在“数据管理 → 回收站”恢复。`}
          confirmLabel="移入回收站"
          danger
          onCancel={() => setTrashTarget(null)}
          onConfirm={async () => {
            await trash('notes', trashTarget.id);
            setTrashTarget(null);
            toast('ok', '笔记已移入回收站。');
          }}
        />
      ) : null}
    </div>
  );
}
