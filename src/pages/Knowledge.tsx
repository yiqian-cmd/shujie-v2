import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { KNOWLEDGE_PARTS } from '../data/knowledgeSeed';
import { newKnowledgeNode } from '../data/knowledgeSeed';
import { KNOWLEDGE_STATUS_LABEL, KNOWLEDGE_STATUSES, type KnowledgeNode, type KnowledgeStatus, type SyllabusInfo } from '../types';
import { KnowledgeStatusBadge } from '../components/Badges';
import { MathText } from '../components/MathText';
import { Modal, ConfirmDialog } from '../components/Modal';
import { formatDateTime } from '../lib/date';
import { BookLibrary } from '../components/BookLibrary';

export function Knowledge({ initialTab = 'tree' }: { initialTab?: 'tree' | 'books' }) {
  const { data, saveKnowledge, saveNote, trash, toast } = useApp();
  const { navigate } = useRouter();
  const [tab, setTab] = useState<'tree' | 'books'>(initialTab);
  const [openParts, setOpenParts] = useState<string[]>(() => KNOWLEDGE_PARTS.map((p) => p.id));
  const [openChapters, setOpenChapters] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<KnowledgeNode | null>(null);
  const [addOpen, setAddOpen] = useState<{ partId: string; parentId?: string } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [syllabusEdit, setSyllabusEdit] = useState(false);
  const [syllabus, setSyllabus] = useState<SyllabusInfo>({ version: '', source: '', status: 'pending' });
  const [trashTarget, setTrashTarget] = useState<KnowledgeNode | null>(null);
  const [noteText, setNoteText] = useState('');

  const active = useMemo(() => data.knowledge.filter((k) => !k.deletedAt), [data.knowledge]);
  // 若从“概念回忆”任务跳转过来，自动选中对应知识点并展开其章节
  React.useEffect(() => {
    try {
      const wantedTab = sessionStorage.getItem('shujie.knowledgeTab');
      if (wantedTab === 'tree' || wantedTab === 'books') {
        sessionStorage.removeItem('shujie.knowledgeTab');
        setTab(wantedTab);
      }
      const wanted = sessionStorage.getItem('shujie.selectedKnowledge');
      if (wanted) {
        sessionStorage.removeItem('shujie.selectedKnowledge');
        const node = data.knowledge.find((k) => k.id === wanted && !k.deletedAt);
        if (node) {
          setSelectedId(node.id);
          if (node.parentId) setOpenChapters((prev) => Array.from(new Set([...prev, node.parentId as string])));
        }
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const parts = useMemo(() => {
    const fromData = Array.from(new Set(active.map((k) => k.partId))).map((id) => ({
      id,
      title: KNOWLEDGE_PARTS.find((p) => p.id === id)?.title ?? id,
      order: KNOWLEDGE_PARTS.find((p) => p.id === id)?.order ?? 99,
    }));
    return fromData.sort((a, b) => a.order - b.order);
  }, [active]);

  const q = query.trim().toLowerCase();
  const matchNode = (k: KnowledgeNode) => !q || k.title.toLowerCase().includes(q) || k.concepts.toLowerCase().includes(q) || k.conditions.toLowerCase().includes(q) || k.note.toLowerCase().includes(q);
  const selected = selectedId ? active.find((k) => k.id === selectedId) : undefined;

  const relatedQuestions = selected ? data.questions.filter((x) => !x.deletedAt && x.knowledgeIds.includes(selected.id)) : [];
  const relatedQuestionIds = new Set(relatedQuestions.map((x) => x.id));
  const relatedAttempts = data.attempts
    .filter((a) => relatedQuestionIds.has(a.questionId))
    .sort((a, b) => b.finishedAt - a.finishedAt);
  const relatedReviews = selected ? data.reviews.filter((r) => !r.deletedAt && relatedQuestionIds.has(r.questionId)) : [];
  const errorCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of relatedAttempts) for (const c of a.errorCauses) m.set(c, (m.get(c) ?? 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [relatedAttempts]);

  const updateNode = async (patch: Partial<KnowledgeNode>) => {
    if (!selected) return;
    await saveKnowledge({ ...selected, ...patch, updatedAt: Date.now() });
  };

  const addNode = async () => {
    if (!addOpen || !newTitle.trim()) return;
    const siblings = active.filter((k) => k.partId === addOpen.partId && k.parentId === addOpen.parentId);
    const node = newKnowledgeNode(addOpen.partId, addOpen.parentId, newTitle.trim(), siblings.length + 1);
    await saveKnowledge(node);
    setNewTitle('');
    setAddOpen(null);
    if (addOpen.parentId) setOpenChapters((prev) => Array.from(new Set([...prev, addOpen.parentId as string])));
    toast('ok', '已添加知识点（自定义分类，考纲状态为“待核对”）。');
  };

  const saveSyllabus = async () => {
    if (!selected) return;
    await updateNode({ syllabus: { ...syllabus, status: syllabus.status } });
    setSyllabusEdit(false);
    toast('ok', '考纲信息已保存。');
  };

  const addNoteFromNode = async () => {
    if (!selected || !noteText.trim()) return;
    const now = Date.now();
    await saveNote({
      id: `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      kind: 'knowledge',
      title: `笔记：${selected.title}`,
      content: noteText.trim(),
      knowledgeId: selected.id,
      createdAt: now,
      updatedAt: now,
    });
    await updateNode({ note: `${selected.note}${selected.note ? '\n' : ''}${noteText.trim()}` });
    setNoteText('');
    toast('ok', '已添加笔记。');
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{tab === 'tree' ? '知识树' : '基础篇教材'}</h1>
          <p>
            {tab === 'tree'
              ? '按高等数学 / 线性代数 / 概率论与数理统计组织，章节结构来自可编辑的数据。初始分类只是示例，不代表已核验的官方考纲；每个知识点都带有“考纲版本、来源、核验状态”字段，默认“待核对”。'
              : '《2026 考研数学高等数学·基础篇（武忠祥）》与《数学基础过关 660 题·数学一（高数篇）》的章节目录、页码与知识点映射；可添加笔记、加入任务，或用下方“教材定位对话”按页码/题号定位。'}
          </p>
        </div>
        <div className="row">
          <div className="btn-group" role="group" aria-label="知识视图">
            <button className="btn sm" aria-pressed={tab === 'tree'} onClick={() => setTab('tree')}>知识树</button>
            <button className="btn sm" aria-pressed={tab === 'books'} onClick={() => setTab('books')}>基础篇教材（2 本）</button>
          </div>
          {tab === 'tree' ? <input className="input" style={{ width: 220 }} placeholder="搜索知识点/概念/笔记" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="搜索知识点" /> : null}
        </div>
      </div>

      {tab === 'books' ? <BookLibrary /> : null}

      {tab === 'tree' ? (
      <>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
        {parts.map((part) => {
          const chapters = active.filter((k) => k.partId === part.id && !k.parentId).sort((a, b) => a.order - b.order);
          const isOpen = openParts.includes(part.id);
          return (
            <div className="part-block" key={part.id}>
              <div className="part-head">
                <h2 className="part-title">
                  <button className="btn ghost sm" onClick={() => setOpenParts((prev) => (isOpen ? prev.filter((x) => x !== part.id) : [...prev, part.id]))} aria-expanded={isOpen}>
                    <span className={`chev ${isOpen ? 'open' : ''}`}>▸</span> {part.title}
                  </button>
                </h2>
                <button className="btn sm ghost" onClick={() => setAddOpen({ partId: part.id })}>添加章节</button>
              </div>
              {isOpen
                ? chapters.map((ch) => {
                    const children = active.filter((k) => k.parentId === ch.id).sort((a, b) => a.order - b.order);
                    const chOpen = openChapters.includes(ch.id) || !!q;
                    const visibleChildren = children.filter((c) => matchNode(c) || matchNode(ch));
                    if (q && !matchNode(ch) && visibleChildren.length === 0) return null;
                    return (
                      <div className="chapter" key={ch.id}>
                        <div className="chapter-head">
                          <button
                            className="btn ghost sm"
                            style={{ padding: 4 }}
                            onClick={() => setOpenChapters((prev) => (chOpen ? prev.filter((x) => x !== ch.id) : [...prev, ch.id]))}
                            aria-expanded={chOpen}
                            aria-label={`展开或收起 ${ch.title}`}
                          >
                            <span className={`chev ${chOpen ? 'open' : ''}`}>▸</span>
                          </button>
                          <button className="chapter-title" style={{ background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer' }} onClick={() => { setSelectedId(ch.id); setSyllabusEdit(false); }}>
                            {ch.title}
                          </button>
                          <KnowledgeStatusBadge status={ch.status} />
                          <span className="badge outline">考纲：{ch.syllabus.status === 'verified' ? '已核验' : '待核对'}</span>
                        </div>
                        {chOpen ? (
                          <div className="chapter-body">
                            {visibleChildren.length === 0 && !q ? <p className="small muted">该章节下暂无知识点，可点击“添加子知识点”。</p> : null}
                            {visibleChildren.map((node) => (
                              <button key={node.id} className={`node-row ${selectedId === node.id ? 'selected' : ''}`} onClick={() => { setSelectedId(node.id); setSyllabusEdit(false); }}>
                                <span className="node-title">{node.title}</span>
                                <KnowledgeStatusBadge status={node.status} />
                              </button>
                            ))}
                            <div className="row mt8">
                              <button className="btn sm ghost" onClick={() => setAddOpen({ partId: part.id, parentId: ch.id })}>添加子知识点</button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                : null}
            </div>
          );
        })}
      </div>

      {selected ? (
        <div className="card stack" style={{ marginTop: 16 }}>
          <div className="row-between">
            <div>
              <h2 className="mb0">{selected.title}</h2>
              <div className="small muted">
                {parts.find((p) => p.id === selected.partId)?.title ?? selected.partId}
                {selected.parentId ? ` · ${active.find((k) => k.id === selected.parentId)?.title ?? ''}` : ''}
                {selected.custom ? ' · 自定义节点' : ''}
              </div>
            </div>
            <div className="row">
              <button className="btn sm" onClick={() => setEditing(selected)}>编辑知识点</button>
              <button className="btn sm danger" onClick={() => setTrashTarget(selected)}>移入回收站</button>
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="kn-status">学习状态（手动维护，不凭单题自动判定完全掌握）</label>
              <select id="kn-status" className="select" value={selected.status} onChange={(e) => updateNode({ status: e.target.value as KnowledgeStatus })}>
                {KNOWLEDGE_STATUSES.map((s) => (
                  <option key={s} value={s}>{KNOWLEDGE_STATUS_LABEL[s]}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="kn-next">建议下一步行动</label>
              <input id="kn-next" className="input" value={selected.nextAction} onChange={(e) => updateNode({ nextAction: e.target.value })} placeholder="例如：先补不定积分的换元法，再做 2 道基础题" />
            </div>
          </div>

          <div className="grid grid-2">
            <div className="field">
              <label htmlFor="kn-concepts">概念与定理</label>
              <textarea id="kn-concepts" className="textarea" rows={4} value={selected.concepts} onChange={(e) => updateNode({ concepts: e.target.value })} placeholder="用自己的话写出概念、定理及其含义（支持 LaTeX）" />
              {selected.concepts ? <div className="card flat small"><MathText text={selected.concepts} /></div> : null}
            </div>
            <div className="field">
              <label htmlFor="kn-cond">适用条件</label>
              <textarea id="kn-cond" className="textarea" rows={4} value={selected.conditions} onChange={(e) => updateNode({ conditions: e.target.value })} placeholder="使用该定理/公式需要满足什么条件？" />
              {selected.conditions ? <div className="card flat small"><MathText text={selected.conditions} /></div> : null}
            </div>
          </div>

          <div className="field">
            <label htmlFor="kn-note">用户笔记</label>
            <textarea id="kn-note" className="textarea" rows={4} value={selected.note} onChange={(e) => updateNode({ note: e.target.value })} placeholder="记录自己的理解、易错点、待确认的问题（支持 LaTeX）" />
            {selected.note ? <div className="card flat small"><MathText text={selected.note} /></div> : null}
          </div>

          <div className="field">
            <label htmlFor="kn-addnote">追加到“笔记与搜索”（同时追加到用户笔记）</label>
            <div className="row">
              <textarea id="kn-addnote" className="textarea" rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="输入一段新笔记" style={{ flex: '1 1 260px' }} />
              <button className="btn" onClick={addNoteFromNode} disabled={!noteText.trim()}>保存笔记</button>
            </div>
          </div>

          <hr className="divider" />
          <div>
            <h3>考纲信息（版本 / 来源 / 核验状态）</h3>
            {!syllabusEdit ? (
              <div className="row">
                <span className="badge outline">版本：{selected.syllabus.version || '未填写'}</span>
                <span className="badge outline">来源：{selected.syllabus.source || '未填写'}</span>
                <span className={`badge ${selected.syllabus.status === 'verified' ? 'ok' : 'warn'}`}>状态：{selected.syllabus.status === 'verified' ? '已核验' : '待核对'}</span>
                <button className="btn sm ghost" onClick={() => { setSyllabus(selected.syllabus); setSyllabusEdit(true); }}>编辑</button>
              </div>
            ) : (
              <div className="stack-sm">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="syl-ver">考纲版本</label>
                    <input id="syl-ver" className="input" value={syllabus.version} onChange={(e) => setSyllabus({ ...syllabus, version: e.target.value })} placeholder="例如：2027 年全国硕士研究生招生考试数学一考试大纲" />
                  </div>
                  <div className="field">
                    <label htmlFor="syl-src">来源</label>
                    <input id="syl-src" className="input" value={syllabus.source} onChange={(e) => setSyllabus({ ...syllabus, source: e.target.value })} placeholder="例如：教育部教育考试院官方公告链接/文件" />
                  </div>
                  <div className="field">
                    <label htmlFor="syl-status">核验状态</label>
                    <select id="syl-status" className="select" value={syllabus.status} onChange={(e) => setSyllabus({ ...syllabus, status: e.target.value as SyllabusInfo['status'] })}>
                      <option value="pending">待核对</option>
                      <option value="verified">已核验</option>
                    </select>
                  </div>
                </div>
                <div className="row">
                  <button className="btn primary sm" onClick={saveSyllabus}>保存考纲信息</button>
                  <button className="btn sm" onClick={() => setSyllabusEdit(false)}>取消</button>
                </div>
              </div>
            )}
          </div>

          <hr className="divider" />
          <div className="grid grid-2">
            <div>
              <h3>关联题目（{relatedQuestions.length}）</h3>
              {relatedQuestions.length === 0 ? (
                <p className="small muted">暂无关联题目。可在“导入与题库”中为题目填写该知识点的 id：<code>{selected.id}</code>。</p>
              ) : (
                <ul className="list-plain">
                  {relatedQuestions.slice(0, 8).map((q) => (
                    <li key={q.id} className="list-item">
                      <div className="row-between">
                        <span className="wrap-any">{q.title || q.stem.slice(0, 36)}</span>
                        <button className="btn sm" onClick={() => navigate({ name: 'practice', questionId: q.id, mode: 'first' })}>去做</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3>关联错因与最近训练（{relatedAttempts.length} 次作答）</h3>
              {errorCounts.length > 0 ? (
                <div className="row" style={{ marginBottom: 8 }}>
                  {errorCounts.map(([c, n]) => <span key={c} className="badge danger">{c} ×{n}</span>)}
                </div>
              ) : (
                <p className="small muted">暂无错因记录。</p>
              )}
              {relatedAttempts.length > 0 ? (
                <ul className="list-plain">
                  {relatedAttempts.slice(0, 6).map((a) => (
                    <li key={a.id} className="list-item small">
                      {formatDateTime(a.finishedAt)} · 提示 {a.hintLevelUsed} 级 · 有效 {Math.round(a.activeMs / 60000)} 分钟 · {a.autoGrade === 'correct' ? '自动判定正确' : a.autoGrade === 'incorrect' ? '自动判定错误' : '待确认/自评'}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="small muted">暂无训练记录。</p>
              )}
              {relatedReviews.length > 0 ? <p className="small muted">复习队列中：{relatedReviews.length} 项</p> : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="card" style={{ marginTop: 16 }}>
          <p className="mb0 muted">点击章节或知识点查看详情、编辑状态、概念、适用条件、关联题目与错因。</p>
        </div>
      )}

      {selected?.bookRefs?.length ? (
        <div className="card" style={{ marginTop: 12 }}>
          <h3>教材定位记录（{selected.bookRefs.length}）</h3>
          <ul className="list-plain">
            {selected.bookRefs.slice(-6).reverse().map((r) => (
              <li key={r.id} className="list-item small">
                {r.label} · {r.chapterTitle}{r.sectionTitle ? ` / ${r.sectionTitle}` : ''}
                <span className="tiny muted">（{formatDateTime(r.createdAt)}）</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {editing ? (
        <EditNodeModal
          node={editing}
          onClose={() => setEditing(null)}
          onSave={async (patch) => {
            await saveKnowledge({ ...editing, ...patch, updatedAt: Date.now() });
            setEditing(null);
            toast('ok', '知识点已更新。');
          }}
        />
      ) : null}

      {addOpen ? (
        <Modal
          title={addOpen.parentId ? '添加子知识点' : '添加章节'}
          onClose={() => setAddOpen(null)}
          footer={
            <>
              <button className="btn" onClick={() => setAddOpen(null)}>取消</button>
              <button className="btn primary" onClick={addNode} disabled={!newTitle.trim()}>添加</button>
            </>
          }
        >
          <div className="field">
            <label htmlFor="new-kn-title">名称</label>
            <input id="new-kn-title" className="input" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="例如：换元积分法" autoFocus />
            <span className="field-hint">自定义节点同样需要自行核对考纲；默认标注“待核对”。</span>
          </div>
        </Modal>
      ) : null}

      {trashTarget ? (
        <ConfirmDialog
          title="移入回收站"
          message={`确定把“${trashTarget.title}”移入回收站吗？其子知识点与关联题目不会被删除；可在“数据管理 → 回收站”恢复。`}
          confirmLabel="移入回收站"
          danger
          onCancel={() => setTrashTarget(null)}
          onConfirm={async () => {
            // 同时软删除子知识点（作答记录保留）；恢复时一并恢复
            const collectChildren = (parentId: string): KnowledgeNode[] => {
              const direct = active.filter((k) => k.parentId === parentId);
              return [...direct, ...direct.flatMap((c) => collectChildren(c.id))];
            };
            const children = collectChildren(trashTarget.id);
            for (const c of children) await trash('knowledge', c.id);
            await trash('knowledge', trashTarget.id);
            setTrashTarget(null);
            if (selectedId === trashTarget.id) setSelectedId(null);
            toast('ok', children.length ? `已连同 ${children.length} 个子知识点一起移入回收站，可在“数据管理 → 回收站”恢复。` : '已移入回收站，可在“数据管理 → 回收站”恢复。');
          }}
        />
      ) : null}
      </>
      ) : null}
    </div>
  );
}

function EditNodeModal({
  node,
  onClose,
  onSave,
}: {
  node: KnowledgeNode;
  onClose: () => void;
  onSave: (patch: Partial<KnowledgeNode>) => Promise<void>;
}) {
  const [title, setTitle] = useState(node.title);
  const [concepts, setConcepts] = useState(node.concepts);
  const [conditions, setConditions] = useState(node.conditions);
  const [status, setStatus] = useState<KnowledgeStatus>(node.status);
  const [nextAction, setNextAction] = useState(node.nextAction);
  const [saving, setSaving] = useState(false);
  return (
    <Modal
      title="编辑知识点"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button
            className="btn primary"
            disabled={saving || !title.trim()}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave({ title: title.trim(), concepts, conditions, status, nextAction });
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="edit-kn-title">名称</label>
          <input id="edit-kn-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="edit-kn-status">学习状态</label>
          <select id="edit-kn-status" className="select" value={status} onChange={(e) => setStatus(e.target.value as KnowledgeStatus)}>
            {KNOWLEDGE_STATUSES.map((s) => <option key={s} value={s}>{KNOWLEDGE_STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="edit-kn-concepts">概念与定理</label>
          <textarea id="edit-kn-concepts" className="textarea" rows={3} value={concepts} onChange={(e) => setConcepts(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="edit-kn-cond">适用条件</label>
          <textarea id="edit-kn-cond" className="textarea" rows={3} value={conditions} onChange={(e) => setConditions(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="edit-kn-next">建议下一步行动</label>
          <input id="edit-kn-next" className="input" value={nextAction} onChange={(e) => setNextAction(e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}
