import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { pdfPageOf } from '../lib/books';
import { todayStr, uid } from '../lib/date';
import { KnowledgeStatusBadge } from './Badges';
import { BookChat } from './BookChat';
import { BOOK_IDS } from '../data/booksSeed';

interface Selection {
  bookId: string;
  chapterId: string;
  sectionTitle?: string;
}

/**
 * 基础篇教材：展示《武忠祥高数基础篇》与《基础过关 660（高数）》的章节/页码结构，
 * 把每个章节对应到知识树中的知识点；支持添加笔记、加入任务、打开知识点详情。
 */
export function BookLibrary() {
  const { data, saveKnowledge, saveNote, saveTask, toast } = useApp();
  const { navigate } = useRouter();
  const [openBooks, setOpenBooks] = useState<string[]>(() => data.books.map((b) => b.id));
  const [openChapters, setOpenChapters] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteTargetKid, setNoteTargetKid] = useState('');

  const books = useMemo(() => {
    const order: string[] = [BOOK_IDS.wu, BOOK_IDS.q660];
    return data.books
      .filter((b) => !b.deletedAt)
      .sort((a, b) => {
        const ia = order.indexOf(a.id);
        const ib = order.indexOf(b.id);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
  }, [data.books]);
  const activeKnowledge = useMemo(() => data.knowledge.filter((k) => !k.deletedAt), [data.knowledge]);

  const selBook = selection ? books.find((b) => b.id === selection.bookId) : undefined;
  const selChapter = selBook && selection ? selBook.chapters.find((c) => c.id === selection.chapterId) : undefined;
  const selPage = selChapter && selection?.sectionTitle ? selChapter.sections.find((s) => s.title === selection.sectionTitle)?.page : selChapter?.page;
  const knowledgeIds = useMemo(() => {
    const ids = new Set<string>();
    selChapter?.knowledgeIds?.forEach((id) => ids.add(id));
    if (selChapter?.knowledgeId) ids.add(selChapter.knowledgeId);
    // 该章节范围内的知识点（按标题匹配不到，直接采用 knowledgeIds）
    return Array.from(ids).filter((id) => activeKnowledge.some((k) => k.id === id));
  }, [selChapter, activeKnowledge]);
  const relatedQuestions = useMemo(
    () => (selection && selChapter && selPage
      ? data.questions.filter((q) => !q.deletedAt && q.knowledgeIds.some((id) => knowledgeIds.includes(id))).slice(0, 5)
      : []),
    [data.questions, knowledgeIds, selection, selChapter, selPage],
  );

  const openInTree = (kid: string) => {
    try {
      sessionStorage.setItem('shujie.selectedKnowledge', kid);
      sessionStorage.setItem('shujie.knowledgeTab', 'tree');
    } catch {
      /* ignore */
    }
    navigate({ name: 'knowledge', tab: 'tree' });
  };

  const addTask = async () => {
    if (!selBook || !selChapter || !selPage) return;
    const now = Date.now();
    const today = todayStr(new Date(now));
    const sameDay = data.tasks.filter((t) => t.date === today && !t.deletedAt);
    const title = `教材：${selBook.shortName} 第${selPage}页 · ${selChapter.title}${selection?.sectionTitle ? ` · ${selection.sectionTitle}` : ''}`;
    await saveTask({
      id: uid('task'),
      date: today,
      title,
      type: knowledgeIds.length ? 'concept_recall' : 'new_learning',
      estimatedMinutes: 15,
      order: sameDay.reduce((m, t) => Math.max(m, t.order), -1) + 1,
      knowledgeIds,
      mode: 'manual',
      done: false,
      skipped: false,
      generated: false,
      createdAt: now,
      updatedAt: now,
    });
    toast('ok', '已加入今日任务（可在“今日计划”中调整）。');
  };

  const addNote = async () => {
    const kid = noteTargetKid || knowledgeIds[0];
    if (!selBook || !noteText.trim()) return;
    const now = Date.now();
    const kn = kid ? activeKnowledge.find((k) => k.id === kid) : undefined;
    const content = [
      `教材：${selBook.title}`,
      `位置：书内第 ${selPage ?? '?'} 页 / PDF 第 ${selPage ? selPage + selBook.pageOffset : '?'} 页 · ${selChapter?.title ?? ''}${selection?.sectionTitle ? ` / ${selection.sectionTitle}` : ''}`,
      '',
      noteText.trim(),
    ].join('\n');
    await saveNote({
      id: `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      kind: kn ? 'knowledge' : 'method',
      title: `教材笔记：${selBook.shortName} P${selPage ?? '?'}${selChapter ? ` · ${selChapter.title.slice(0, 16)}` : ''}`,
      content,
      knowledgeId: kn?.id,
      createdAt: now,
      updatedAt: now,
    });
    if (kn) {
      await saveKnowledge({ ...kn, note: `${kn.note}${kn.note ? '\n\n' : ''}${content}`, updatedAt: now });
    }
    setNoteText('');
    toast('ok', kn ? `已记录为笔记并追加到“${kn.title}”的用户笔记。` : '已记录为教材笔记。');
  };

  return (
    <div className="stack">
      <div className="notice info small">
        这里保存两本教材的章节目录、书内页码、PDF 页码与知识点映射（来自你提供的 PDF 目录，已核对页码偏移）。
        目录内容不替代原书：应用不内置扫描件；知识点概念与页面内容可在这里补充笔记，或用“拍照解析”把学习记录对应到知识树。
      </div>
      <BookChat />

      {books.length === 0 ? (
        <div className="card">
          <p className="small muted mb0">还没有教材索引。请刷新页面（应用会自动补写）或在数据管理中恢复包含 books 的备份。</p>
        </div>
      ) : null}

      {books.map((book) => {
        const open = openBooks.includes(book.id);
        return (
          <div className="card" key={book.id}>
            <div className="row-between">
              <div className="min0">
                <h2 className="mb0">{book.title}</h2>
                <div className="row" style={{ marginTop: 6 }}>
                  <span className="badge accent">{book.kind === 'textbook' ? '基础教材' : '习题册'}</span>
                  {book.author ? <span className="badge outline">{book.author}</span> : null}
                  {book.edition ? <span className="badge outline">{book.edition}</span> : null}
                  <span className="badge info">PDF 页 = 书内页 + {book.pageOffset}</span>
                  <span className="badge outline">{book.chapters.length} 章</span>
                </div>
                <div className="small muted mt8">{book.note}</div>
              </div>
              <button className="btn sm" onClick={() => setOpenBooks((prev) => (open ? prev.filter((id) => id !== book.id) : [...prev, book.id]))} aria-expanded={open}>
                {open ? '收起目录' : '展开目录'}
              </button>
            </div>

            {open ? (
              <div className="mt12 stack-sm">
                {book.chapters.map((ch) => {
                  const chOpen = openChapters.includes(ch.id);
                  return (
                    <div className="chapter" key={ch.id}>
                      <div
                        className={`chapter-head ${selection?.chapterId === ch.id ? 'selected' : ''}`}
                        style={{ background: selection?.chapterId === ch.id ? 'var(--accent-soft)' : undefined }}
                      >
                        <button
                          className="btn ghost sm"
                          style={{ padding: 4 }}
                          onClick={() => setOpenChapters((prev) => (prev.includes(ch.id) ? prev.filter((x) => x !== ch.id) : [...prev, ch.id]))}
                          aria-expanded={chOpen}
                          aria-label={`展开或收起 ${ch.title} 的小节`}
                        >
                          <span className={`chev ${chOpen ? 'open' : ''}`}>▸</span>
                        </button>
                        <button
                          className="chapter-title"
                          style={{ background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                          onClick={() => {
                            setSelection({ bookId: book.id, chapterId: ch.id });
                            setOpenChapters((prev) => (prev.includes(ch.id) ? prev : [...prev, ch.id]));
                            setNoteTargetKid('');
                          }}
                        >
                          {ch.title}
                        </button>
                        <span className="badge outline">书内 P{ch.page}–{typeof ch.endPage === 'number' ? ch.endPage : '?'}</span>
                        {ch.sections.length > 0 ? (
                          <span className="tiny muted">{ch.sections.length} 个小节</span>
                        ) : null}
                      </div>
                      {chOpen ? (
                        <div className="chapter-body">
                          {ch.sections.length === 0 ? <p className="small muted">该章没有更细的目录条目。</p> : (
                            <div className="stack-sm">
                              {ch.sections.map((s) => {
                                const active = selection?.chapterId === ch.id && selection?.sectionTitle === s.title;
                                return (
                                  <button
                                    key={s.title}
                                    className={`node-row ${active ? 'selected' : ''}`}
                                    onClick={() => { setSelection({ bookId: book.id, chapterId: ch.id, sectionTitle: s.title }); setNoteTargetKid(''); }}
                                  >
                                    <span className="node-title">{s.title}</span>
                                    {s.questionType ? (
                                      <span className="badge">{s.questionType === 'fill' ? '填空题' : '选择题'} {s.questionStart}–{s.questionEnd} 题</span>
                                    ) : null}
                                    <span className="badge outline">书内 P{s.page}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}

      {selBook && selChapter && selPage ? (
        <div className="card stack">
          <div className="row-between">
            <div>
              <h2 className="mb0">{selChapter.title}{selection?.sectionTitle ? ` · ${selection.sectionTitle}` : ''}</h2>
              <div className="row" style={{ marginTop: 6 }}>
                <span className="badge accent">书内第 {selPage} 页</span>
                <span className="badge info">PDF 第 {pdfPageOf(selBook, selPage)} 页</span>
                <span className="badge outline">{selBook.shortName}</span>
                {selBook.pdfFileName ? <span className="tiny muted">{selBook.pdfFileName}</span> : null}
              </div>
            </div>
            <div className="row">
              <button className="btn sm primary" onClick={addTask}>加入今日任务</button>
            </div>
          </div>

          {selChapter.sections.some((s) => s.questionType) ? (
            <div className="notice info small">
              {selChapter.sections.filter((s) => s.questionType).map((s) => (
                <div key={s.title}>
                  {s.questionType === 'fill' ? '填空题' : '选择题'} 第 {s.questionStart}–{s.questionEnd} 题：书内第 {s.page} 页起（PDF 第 {pdfPageOf(selBook, s.page)} 页）
                </div>
              ))}
              <div className="tiny muted">题号 → 页码可按页题数定位；可以在拍照解析页的“教材定位对话”输入“660 第 42 题”直接查询。</div>
            </div>
          ) : null}

          <div>
            <h3>对应知识点</h3>
            {knowledgeIds.length === 0 ? (
              <p className="small muted">该章还没有关联知识点。</p>
            ) : (
              <div className="stack-sm">
                {knowledgeIds.map((kid) => {
                  const kn = activeKnowledge.find((k) => k.id === kid)!;
                  return (
                    <div key={kid} className="card flat">
                      <div className="row-between">
                        <div className="row">
                          <strong>{kn.title}</strong>
                          <KnowledgeStatusBadge status={kn.status} />
                          {kn.bookRefs?.length ? <span className="badge">已记录 {kn.bookRefs.length} 处教材定位</span> : null}
                        </div>
                        <div className="row">
                          <button className="btn sm" onClick={() => openInTree(kn.id)}>打开知识树详情</button>
                        </div>
                      </div>
                      {kn.concepts ? <div className="small mt8 pre-wrap"><span className="muted">概念：</span>{kn.concepts.slice(0, 220)}{kn.concepts.length > 220 ? '…' : ''}</div> : null}
                      {kn.conditions ? <div className="small mt8 pre-wrap"><span className="muted">适用条件：</span>{kn.conditions.slice(0, 160)}</div> : null}
                      {kn.nextAction ? <div className="small mt8"><span className="muted">下一步：</span>{kn.nextAction}</div> : null}
                      {kn.note ? (
                        <details className="mt8">
                          <summary className="small" style={{ cursor: 'pointer' }}>用户笔记（{kn.note.length} 字）</summary>
                          <div className="small pre-wrap mt8">{kn.note.slice(-1400)}</div>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {relatedQuestions.length > 0 ? (
            <details>
              <summary className="small" style={{ cursor: 'pointer' }}>相关题目（{relatedQuestions.length}）</summary>
              <ul className="list-plain mt8">
                {relatedQuestions.map((q) => (
                  <li key={q.id} className="list-item">
                    <div className="row-between">
                      <span className="small wrap-any">{q.title || q.stem.slice(0, 40)}</span>
                      <button className="btn sm" onClick={() => navigate({ name: 'practice', questionId: q.id, mode: 'first' })}>去做</button>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <div className="card flat stack-sm">
            <h3 className="mb0">给这页/这个知识点添加笔记</h3>
            <div className="row">
              <select className="select" style={{ maxWidth: 260 }} value={noteTargetKid || knowledgeIds[0] || ''} onChange={(e) => setNoteTargetKid(e.target.value)} aria-label="笔记关联知识点">
                <option value="">不关联知识点（只存教材笔记）</option>
                {activeKnowledge.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
              </select>
              <span className="tiny muted">默认关联到左侧章节对应的知识点。</span>
            </div>
            <textarea className="textarea" rows={3} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder={`记录第 ${selPage} 页的重点、例题思路、卡点（支持 LaTeX）`} />
            <div className="row">
              <button className="btn primary" onClick={addNote} disabled={!noteText.trim()}>保存笔记</button>
              <button className="btn ghost" onClick={() => setSelection(null)}>关闭详情</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
