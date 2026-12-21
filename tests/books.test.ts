import { describe, expect, it } from 'vitest';
import { answerBookQuery, chapterAtPage, buildBookRef, questionLocation } from '../src/lib/books';
import { buildBooksSeed } from '../src/data/booksSeed';

const books = buildBooksSeed(1000);
const kb: Record<string, string> = { 'gs-int-indefinite': '不定积分', 'gs-limits-limit': '极限计算', 'gs-diff-derivative': '导数与微分' };

describe('教材索引：目录与页码偏移', () => {
  it('武忠祥基础篇：12 章，PDF 页码 = 书内页 + 13；660：12 章，+16', () => {
    const wu = books.find((b) => b.id === 'wu-basic-2026')!;
    const q = books.find((b) => b.id === 'q660-basic-2027')!;
    expect(wu.chapters.length).toBe(12);
    expect(wu.pageOffset).toBe(13);
    expect(q.chapters.length).toBe(12);
    expect(q.pageOffset).toBe(16);
    expect(wu.chapters[0].title).toBe('函数、极限与连续');
    expect(wu.chapters[3].title).toBe('不定积分');
    expect(wu.chapters[3].page).toBe(105);
    expect(q.chapters[3].title).toBe('不定积分');
    expect(q.chapters[3].page).toBe(15);
  });

  it('从 660 题号定位：填空题/选择题、章节与页码', () => {
    const q = books.find((b) => b.id === 'q660-basic-2027')!;
    const loc42 = questionLocation(q, 42)!;
    expect(loc42.chapter.title).toBe('不定积分');
    expect(loc42.section.questionType).toBe('fill');
    expect(loc42.printedPage).toBe(15);
    expect(loc42.pdfPage).toBe(31);
    expect(loc42.exact).toBe(true);

    const loc226 = questionLocation(q, 226)!;
    expect(loc226.chapter.title).toBe('不定积分');
    expect(loc226.section.questionType).toBe('choice');
    expect(loc226.printedPage).toBe(77);
    expect(loc226.pdfPage).toBe(93);

    const loc359 = questionLocation(q, 359)!;
    expect(loc359.printedPage).toBe(122);
    expect(loc359.chapter.title).toBe('多元积分学及其应用');
    expect(questionLocation(q, 999)).toBeNull();
  });

  it('从书内页定位章节', () => {
    const wu = books.find((b) => b.id === 'wu-basic-2026')!;
    const hit = chapterAtPage(wu, 105);
    expect(hit.chapter?.title).toBe('不定积分');
    expect(chapterAtPage(wu, 307).chapter?.title).toBe('多元积分学及其应用');
  });
});

describe('书本定位对话解析', () => {
  it('660 第42题 → 书内15页 / PDF31页 / 不定积分', () => {
    const r = answerBookQuery('660 第42题', books, kb);
    expect(r.ok).toBe(true);
    expect(r.bookId).toBe('q660-basic-2027');
    expect(r.printedPage).toBe(15);
    expect(r.pdfPage).toBe(31);
    expect(r.questionNo).toBe('42');
    expect(r.questionType).toBe('填空题');
    expect(r.chapterTitle).toBe('不定积分');
    expect(r.knowledgeId).toBe('gs-int-indefinite');
    expect(r.knowledgeTitle).toBe('不定积分');
  });

  it('660 P15 是页码不是第15题；660 42 是题号', () => {
    const page = answerBookQuery('660 P15', books, kb);
    expect(page.ok).toBe(true);
    expect(page.questionNo).toBeUndefined();
    expect(page.printedPage).toBe(15);
    expect(page.pdfPage).toBe(31);

    const q = answerBookQuery('660 42', books, kb);
    expect(q.questionNo).toBe('42');
    expect(q.printedPage).toBe(15);
  });

  it('基础篇 105 页 / 基础篇 P61 → 武忠祥教材', () => {
    const r = answerBookQuery('基础篇 105 页', books, kb);
    expect(r.ok).toBe(true);
    expect(r.bookId).toBe('wu-basic-2026');
    expect(r.printedPage).toBe(105);
    expect(r.pdfPage).toBe(118);
    expect(r.chapterTitle).toBe('不定积分');

    const p = answerBookQuery('基础篇 P61', books, kb);
    expect(p.bookId).toBe('wu-basic-2026');
    expect(p.printedPage).toBe(61);
    expect(p.pdfPage).toBe(74);
    expect(p.chapterTitle).toBe('导数与微分');
  });

  it('章节关键词与 PDF 页', () => {
    const wu = answerBookQuery('不定积分', books, kb);
    expect(wu.ok).toBe(true);
    expect(wu.bookId).toBe('wu-basic-2026');
    expect(wu.chapterTitle).toBe('不定积分');
    expect(wu.printedPage).toBe(105);

    const pdf = answerBookQuery('基础篇 pdf 第 118 页', books, kb);
    expect(pdf.ok).toBe(true);
    expect(pdf.printedPage).toBe(105);
    expect(pdf.pdfPage).toBe(118);
  });

  it('660 填空题总览、越界与无法识别', () => {
    const all = answerBookQuery('660 填空题', books, kb);
    expect(all.ok).toBe(true);
    expect(all.message).toContain('第 1–17 题');
    expect(all.message).toContain('第 138–160 题');

    const out = answerBookQuery('660 第400题', books, kb);
    expect(out.ok).toBe(false);

    const none = answerBookQuery('今天天气', books, kb);
    expect(none.ok).toBe(false);
    expect(none.message).toContain('没有识别出');
  });

  it('生成 BookRef 标签', () => {
    const r = answerBookQuery('660 第42题', books, kb);
    const book = books.find((b) => b.id === r.bookId)!;
    const ref = buildBookRef(book, r);
    expect(ref.label).toContain('660');
    expect(ref.label).toContain('书内第15页');
    expect(ref.label).toContain('PDF第31页');
    expect(ref.knowledgeId).toBe('gs-int-indefinite');
  });
});
