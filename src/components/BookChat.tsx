import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { answerBookQuery, buildBookRef } from '../lib/books';
import { addDaysStr, todayStr, uid } from '../lib/date';
import type { BookChatMessage, BookRecord, BookRef } from '../types';
import { MathText } from './MathText';

/**
 * 书本定位对话框：输入页码、题号或章节，定位到《基础篇》/《660》并关联知识树。
 * 纯本地解析（不调用 AI）；支持再次打开对话记录并一键写入知识树/今日任务。
 */
export function BookChat({ onLocated }: { onLocated?: (result: ReturnType<typeof answerBookQuery>, book?: BookRecord) => void }) {
  const { data, saveChat, saveNote, saveKnowledge, saveTask, toast } = useApp();
  const { navigate } = useRouter();
  const [input, setInput] = useState('');
  const [bookId, setBookId] = useState<string>('');
  const [applying, setApplying] = useState<string | null>(null);

  const messages = useMemo(
    () => data.chatMessages.filter((m) => !m.text.startsWith('[system]')).slice(-40),
    [data.chatMessages],
  );

  const send = async (text?: string) => {
    const q = (text ?? input).trim();
    if (!q) return;
    setInput('');
    const titles: Record<string, string> = {};
    for (const k of data.knowledge) titles[k.id] = k.title;
    const result = answerBookQuery(q, data.books, titles, bookId || undefined);
    const book = data.books.find((b) => b.id === result.bookId);
    const now = Date.now();
    const userMsg: BookChatMessage = { id: uid('chat'), role: 'user', text: q, createdAt: now };
    const aiMsg: BookChatMessage = { id: uid('chat'), role: 'assistant', text: result.message, createdAt: now + 1, result };
    const next = [...data.chatMessages.slice(-40), userMsg, aiMsg];
    await saveChat(next);
    onLocated?.(result, book);
  };

  const applyToKnowledge = async (msg: BookChatMessage) => {
    const r = msg.result;
    if (!r?.ok || !r.bookId) return;
    const book = data.books.find((b) => b.id === r.bookId);
    if (!book) return;
    setApplying(msg.id);
    try {
      const kid = r.knowledgeId;
      const kn = kid ? data.knowledge.find((k) => k.id === kid && !k.deletedAt) : undefined;
      const now = Date.now();
      const ref: BookRef = buildBookRef(book, r);
      const content = [
        `教材定位：${book.title}`,
        r.message,
        kn ? `对应知识点：${kn.title}` : '',
        '',
        `书内第 ${r.printedPage ?? '?'} 页 / PDF 第 ${r.pdfPage ?? '?'} 页${r.questionNo ? ` / 第 ${r.questionNo} 题` : ''}`,
      ].filter(Boolean).join('\n');
      await saveNote({
        id: `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'knowledge',
        title: `教材定位：${book.shortName}${r.printedPage ? ` P${r.printedPage}` : ''}${r.chapterTitle ? ` · ${r.chapterTitle}` : ''}`,
        content,
        knowledgeId: kn?.id,
        createdAt: now,
        updatedAt: now,
      });
      if (kn) {
        await saveKnowledge({
          ...kn,
          bookId: book.id,
          printedPage: r.printedPage ?? kn.printedPage,
          pdfPage: r.pdfPage ?? kn.pdfPage,
          bookRefs: [...(kn.bookRefs ?? []), ref],
          note: `${kn.note}${kn.note ? '\n\n' : ''}${content}`,
          updatedAt: now,
        });
        toast('ok', `已把页码/题号记录到“${kn.title}”的笔记与教材定位，（可在知识树中查看）。`);
      } else {
        toast('ok', '已记录为知识点笔记。');
      }
      await saveChat(data.chatMessages.map((m) => (m.id === msg.id ? { ...m, applied: { ...(m.applied ?? {}), knowledgeId: kn?.id } } : m)));
    } finally {
      setApplying(null);
    }
  };

  const applyTask = async (msg: BookChatMessage) => {
    const r = msg.result;
    if (!r?.ok || !r.bookId) return;
    const book = data.books.find((b) => b.id === r.bookId);
    if (!book) return;
    setApplying(msg.id + ':task');
    try {
      const now = Date.now();
      const today = todayStr(new Date(now));
      const sameDay = data.tasks.filter((t) => t.date === today && !t.deletedAt);
      const title = `教材：${book.shortName}${r.questionNo ? ` 第${r.questionNo}题` : ` 第${r.printedPage}页`}${r.chapterTitle ? ` · ${r.chapterTitle}` : ''}`;
      const task = {
        id: uid('task'),
        date: today,
        title,
        type: (r.knowledgeId ? 'concept_recall' : 'new_learning') as 'concept_recall' | 'new_learning',
        estimatedMinutes: 10,
        order: sameDay.reduce((m, t) => Math.max(m, t.order), -1) + 1,
        knowledgeIds: r.knowledgeId ? [r.knowledgeId] : [],
        mode: 'manual' as const,
        done: false,
        skipped: false,
        generated: false,
        createdAt: now,
        updatedAt: now,
      };
      await saveTask(task);
      await saveChat(data.chatMessages.map((m) => (m.id === msg.id ? { ...m, applied: { ...(m.applied ?? {}), taskIds: [task.id] } } : m)));
      toast('ok', '已加入今日任务；可在“今日计划”中调整顺序或延期。');
    } finally {
      setApplying(null);
    }
  };

  const openKnowledge = (kid?: string) => {
    if (!kid) {
      navigate({ name: 'knowledge', tab: 'books' });
      return;
    }
    try {
      sessionStorage.setItem('shujie.selectedKnowledge', kid);
      sessionStorage.setItem('shujie.knowledgeTab', 'tree');
    } catch {
      /* ignore */
    }
    navigate({ name: 'knowledge', tab: 'tree' });
  };

  const clearChat = async () => {
    await saveChat([]);
    toast('ok', '已清空书本定位对话（不影响已保存的笔记和任务）。');
  };

  return (
    <div className="card stack-sm" style={{ marginBottom: 12 }}>
      <div className="row-between">
        <div>
          <strong style={{ fontSize: '0.98rem' }}>教材定位对话</strong>
          <div className="tiny muted">输入页码、题号或章节，例如：660 第 42 题 / 基础篇 105 页 / 基础篇 P61 / 不定积分</div>
        </div>
        <div className="row">
          <select className="select" style={{ width: 150, minHeight: 32, padding: '4px 6px', fontSize: '0.82rem' }} value={bookId} onChange={(e) => setBookId(e.target.value)} aria-label="默认教材">
            <option value="">自动识别教材</option>
            {data.books.filter((b) => !b.deletedAt).map((b) => (
              <option key={b.id} value={b.id}>{b.shortName}</option>
            ))}
          </select>
        </div>
      </div>

      {messages.length > 0 ? (
        <div className="stack-sm" style={{ maxHeight: 300, overflowY: 'auto', paddingRight: 4 }}>
          {messages.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'chat-bubble user' : 'chat-bubble assistant'}>
              {m.role === 'user' ? (
                <span>{m.text}</span>
              ) : (
                <>
                  <div className="pre-wrap"><MathText text={m.text} /></div>
                  {m.result?.ok ? (
                    <div className="row" style={{ marginTop: 8 }}>
                      {m.result.knowledgeId ? (
                        <>
                          <button className="btn sm primary" onClick={() => openKnowledge(m.result!.knowledgeId)}>打开知识点：{m.result.knowledgeTitle ?? m.result.knowledgeId}</button>
                          <button className="btn sm" disabled={applying === m.id || !!m.applied?.knowledgeId} onClick={() => applyToKnowledge(m)}>
                            {m.applied?.knowledgeId ? '已记录到知识树' : applying === m.id ? '记录中…' : '记录到知识树'}
                          </button>
                        </>
                      ) : (
                        <button className="btn sm" onClick={() => openKnowledge()}>查看教材目录</button>
                      )}
                      <button className="btn sm" disabled={applying === m.id + ':task' || !!m.applied?.taskIds?.length} onClick={() => applyTask(m)}>
                        {m.applied?.taskIds?.length ? '已加入今日任务' : applying === m.id + ':task' ? '添加中…' : '加入今日任务'}
                      </button>
                    </div>
                  ) : (
                    <div className="row" style={{ marginTop: 8 }}>
                      <button className="btn sm" onClick={() => openKnowledge()}>打开基础篇教材目录</button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      ) : null}

      <div className="row" style={{ alignItems: 'stretch' }}>
        <input
          className="input grow"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) send(); }}
          placeholder="例如：660 第42题 / 基础篇 105 页 / 基础篇 P61 / 660 填空题"
          aria-label="输入页码题号或章节"
          style={{ minHeight: 36 }}
        />
        <button className="btn primary" onClick={() => send()} disabled={!input.trim()}>定位</button>
        {messages.length > 0 ? <button className="btn sm ghost" onClick={clearChat}>清空对话</button> : null}
      </div>
      <div className="row" style={{ gap: 6 }}>
        {['660 第42题', '660 第226题', '基础篇 105 页', '基础篇 P61', '660 填空题', '不定积分'].map((s) => (
          <button key={s} className="btn sm ghost" style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.76rem' }} onClick={() => send(s)}>{s}</button>
        ))}
      </div>
    </div>
  );
}
