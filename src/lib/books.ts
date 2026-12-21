import type { BookChapter, BookQueryResult, BookRecord, BookRef, BookSection } from '../types';
import { BOOK_IDS } from '../data/booksSeed';

export interface QuestionLocation {
  printedPage: number;
  pdfPage: number;
  chapter: BookChapter;
  section: BookSection;
  exact: boolean;
}

export function pdfPageOf(book: BookRecord, printedPage: number): number {
  return printedPage + (book.pageOffset || 0);
}

/** 找到包含某书内页码的章节（含章末页） */
export function chapterAtPage(book: BookRecord, printedPage: number): { chapter?: BookChapter; section?: BookSection } {
  const chapters = [...book.chapters].sort((a, b) => a.page - b.page);
  let chapter: BookChapter | undefined;
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    const end = c.endPage ?? (chapters[i + 1]?.page ?? 99999) - 1;
    if (printedPage >= c.page && printedPage <= end) {
      chapter = c;
      break;
    }
  }
  if (!chapter) return {};
  const sections = [...chapter.sections].sort((a, b) => a.page - b.page);
  let section: BookSection | undefined;
  for (const s of sections) {
    if (s.page <= printedPage) section = s;
  }
  return { chapter, section };
}

/** 找到包含某书内页码的 660 小题型（填空/选择） */
export function sectionAtPage(chapter: BookChapter, printedPage: number): BookSection | undefined {
  const sections = chapter.sections.filter((s) => s.page <= printedPage).sort((a, b) => a.page - b.page);
  return sections[sections.length - 1];
}

/** 660 题号 → 书内页码（pages 索引；章首页码与章首题号已核对，章内为按页题数估算） */
export function questionLocation(book: BookRecord, questionNo: number): QuestionLocation | null {
  const index = book.questionPages;
  if (!index || questionNo < index.from || questionNo > index.to) return null;
  const sectionHit = findSectionByQuestion(book, questionNo);
  let printedPage = index.pages[questionNo - index.from] || 0;
  let exact = false;
  if (sectionHit && sectionHit.section.questionStart === questionNo) {
    printedPage = sectionHit.section.page;
    exact = true;
  }
  if (!printedPage) return null;
  const chapter = sectionHit?.chapter ?? chapterAtPage(book, printedPage).chapter;
  if (!chapter) return null;
  const section = sectionHit?.section ?? sectionAtPage(chapter, printedPage) ?? chapter.sections[0];
  return { printedPage, pdfPage: pdfPageOf(book, printedPage), chapter, section, exact };
}

function findSectionByQuestion(book: BookRecord, questionNo: number): { chapter: BookChapter; section: BookSection } | null {
  for (const ch of book.chapters) {
    for (const s of ch.sections) {
      if (typeof s.questionStart === 'number' && typeof s.questionEnd === 'number' && questionNo >= s.questionStart && questionNo <= s.questionEnd) {
        return { chapter: ch, section: s };
      }
    }
  }
  return null;
}

const strip = (s: string) => s.replace(/[\s，。、,.：:；;（）()【】\[\]「」\-—_·第章节]/g, '');

function matchChapterByKeyword(book: BookRecord, keyword: string): { chapter?: BookChapter; section?: BookSection; score: number } {
  const k = strip(keyword);
  if (!k) return { score: 0 };
  let best: { chapter?: BookChapter; section?: BookSection; score: number } = { score: 0 };
  for (const ch of book.chapters) {
    const ct = strip(ch.title);
    if (ct.includes(k) || k.includes(ct)) {
      const score = Math.min(ct.length, k.length) / Math.max(ct.length, k.length);
      if (score > best.score) best = { chapter: ch, score };
    }
    for (const s of ch.sections) {
      const st = strip(s.title);
      if (st && (st.includes(k) || k.includes(st))) {
        const score = (Math.min(st.length, k.length) / Math.max(st.length, k.length)) + 0.05;
        if (score > best.score) best = { chapter: ch, section: s, score };
      }
    }
  }
  return best;
}

function detectBook(input: string, books: BookRecord[]): BookRecord | undefined {
  const s = input.toLowerCase();
  if (/(660|过关|基础过关)/.test(s)) return books.find((b) => b.id === BOOK_IDS.q660);
  if (/(武忠祥|基础篇|高数基础|高等数学基础)/.test(s)) return books.find((b) => b.id === BOOK_IDS.wu);
  return undefined;
}

function cleanInput(input: string): string {
  return input.replace(/[？?！!。]/g, ' ').trim();
}

/**
 * 解析用户输入的书本定位对话：
 * 支持“660 第42题”“660 42题”“基础篇 105 页”“基础篇 P61”“第61页 导数与微分”“660 填空题”“不定积分”等。
 * 纯本地解析，不调用 AI；模糊/无法确定时明确返回未找到与建议。
 */
export function answerBookQuery(
  rawInput: string,
  books: BookRecord[],
  knowledgeTitles: Record<string, string>,
  defaultBookId?: string,
): BookQueryResult {
  const input = cleanInput(rawInput);
  if (!input) return { ok: false, confidence: 0, message: '请输入页码、题号或章节名，例如：660 第 42 题、基础篇 105 页、不定积分。' };
  const active = books.filter((b) => !b.deletedAt);
  if (active.length === 0) return { ok: false, confidence: 0, message: '还没有教材索引，请先到“知识树 → 基础篇教材”或数据管理中初始化教材。' };

  const book = detectBook(input, active) ?? active.find((b) => b.id === defaultBookId) ?? active.find((b) => b.id === BOOK_IDS.wu) ?? active[0];

  // 题号
  const qMatches = [
    ...Array.from(input.matchAll(/第?\s*(\d{1,3})\s*题/g)).map((m) => Number(m[1])),
    ...(book.id === BOOK_IDS.q660
      ? [...Array.from(input.matchAll(/(?:660|过关)\s*(?:第\s*)?(\d{1,3})(?!\d|\s*[页题pP])/g)).map((m) => Number(m[1])),
         ...Array.from(input.matchAll(/[（(]\s*(\d{1,3})\s*[)）]\s*题?/g)).map((m) => Number(m[1]))]
      : []),
  ];
  // PDF 页码（先于书内页码判断）
  const pdfMatch = input.match(/pdf\s*[第pP.]?\s*(\d{1,4})\s*页?/i);
  const pageMatch = !pdfMatch
    ? input.match(/(?:第\s*)?(\d{1,4})\s*页/) ?? input.match(/(?:^|[\s，,；;、])[pP]\.?\s*(\d{1,4})(?!\d)/) ?? input.match(/page\s*(\d{1,4})/i)
    : null;

  let questionNo: number | undefined;
  for (const n of qMatches) {
    if (book.questionPages && n >= book.questionPages.from && n <= book.questionPages.to) {
      questionNo = n;
      break;
    }
  }

  if (questionNo !== undefined) {
    const loc = questionLocation(book, questionNo);
    if (!loc) {
      return { ok: false, bookId: book.id, confidence: 0, message: `在“${book.shortName}”中没有找到第 ${questionNo} 题。` };
    }
    const primaryKid = loc.chapter.knowledgeIds?.[0] ?? loc.chapter.knowledgeId;
    const qt = loc.section.questionType === 'fill' ? '填空题' : loc.section.questionType === 'choice' ? '选择题' : undefined;
    const message = [
      `在《${book.title}》中，第 ${questionNo} 题属于【${loc.chapter.title}】${qt ? `（${qt}）` : ''}。`,
      `书内第 ${loc.printedPage} 页，PDF 第 ${loc.pdfPage} 页。`,
      `${loc.exact ? '题号位于小节起始页（已核对）。' : '题号到页码为按每页题数估算，个别题可能相差 1 页；所在章节与题型已核对。'}`,
    ].join('\n');
    return {
      ok: true,
      bookId: book.id,
      printedPage: loc.printedPage,
      pdfPage: loc.pdfPage,
      chapterTitle: loc.chapter.title,
      sectionTitle: loc.section.title,
      questionType: qt,
      questionNo: String(questionNo),
      knowledgeId: primaryKid,
      knowledgeTitle: primaryKid ? knowledgeTitles[primaryKid] : undefined,
      confidence: loc.exact ? 1 : 0.8,
      message,
    };
  }

  // 660 填空题/选择题总览
  if (book.id === BOOK_IDS.q660 && /填空题|选择题/.test(input) && !/第\s*\d/.test(input)) {
    const wantType = /填空题/.test(input) && !/选择题/.test(input) ? 'fill' : /选择题/.test(input) && !/填空题/.test(input) ? 'choice' : null;
    if (wantType) {
      const lines = book.chapters
        .map((ch) => {
          const s = ch.sections.find((x) => x.questionType === wantType);
          return s ? `${ch.title}：第 ${s.questionStart}–${s.questionEnd} 题（书内第 ${s.page} 页起，PDF 第 ${pdfPageOf(book, s.page)} 页起）` : null;
        })
        .filter(Boolean);
      return {
        ok: true,
        bookId: book.id,
        questionType: wantType === 'fill' ? '填空题' : '选择题',
        confidence: 0.9,
        message: `《${book.title}》${wantType === 'fill' ? '填空题' : '选择题'}分布：\n${lines.join('\n')}`,
      };
    }
  }

  if (pdfMatch || pageMatch) {
    const raw = Number((pdfMatch ?? pageMatch)![1]);
    const printed = pdfMatch ? raw - book.pageOffset : raw;
    if (printed < 1 || (book.totalPages && printed > book.totalPages)) {
      return {
        ok: false,
        bookId: book.id,
        confidence: 0,
        message: `页码超出范围：${book.shortName} 的书内页码应在 1–${book.totalPages ?? '?'} 之间${pdfMatch ? `（PDF 第 ${raw} 页对应书内第 ${printed} 页）` : ''}。`,
      };
    }
    const { chapter, section } = chapterAtPage(book, printed);
    if (!chapter) {
      return { ok: false, bookId: book.id, printedPage: printed, pdfPage: pdfPageOf(book, printed), confidence: 0.2, message: `书内第 ${printed} 页没有匹配到已知章节（可能在目录/前言/答案页）。` };
    }
    const sec = section ?? sectionAtPage(chapter, printed);
    const primaryKid = sec?.knowledgeId ?? chapter.knowledgeIds?.[0] ?? chapter.knowledgeId;
    const message = [
      `《${book.title}》书内第 ${printed} 页（PDF 第 ${pdfPageOf(book, printed)} 页）属于【${chapter.title}】${sec?.title ? ` · ${sec.title}` : ''}。`,
      `本章从书内第 ${chapter.page} 页开始${chapter.endPage ? `，到第 ${chapter.endPage} 页` : ''}。`,
    ].join('\n');
    return {
      ok: true,
      bookId: book.id,
      printedPage: printed,
      pdfPage: pdfPageOf(book, printed),
      chapterTitle: chapter.title,
      sectionTitle: sec?.title,
      knowledgeId: primaryKid,
      knowledgeTitle: primaryKid ? knowledgeTitles[primaryKid] : undefined,
      confidence: 0.9,
      message,
    };
  }

  // 章节/小节/知识点关键词
  const keyword = input.replace(/(660|过关|武忠祥|基础篇|高等数学基础|基础过关)/g, '').trim();
  const hit = matchChapterByKeyword(book, keyword);
  if (hit.chapter && hit.score > 0) {
    const primaryKid = hit.section?.knowledgeId ?? hit.chapter.knowledgeIds?.[0] ?? hit.chapter.knowledgeId;
    const page = hit.section?.page ?? hit.chapter.page;
    let extra = '';
    if (hit.chapter.sections.some((s) => s.questionType)) {
      const fill = hit.chapter.sections.find((s) => s.questionType === 'fill');
      const choice = hit.chapter.sections.find((s) => s.questionType === 'choice');
      extra = fill && choice ? `填空题第 ${fill.questionStart}–${fill.questionEnd} 题（书内第 ${fill.page} 页起），选择题第 ${choice.questionStart}–${choice.questionEnd} 题（书内第 ${choice.page} 页起）。` : '';
    }
    return {
      ok: true,
      bookId: book.id,
      printedPage: page,
      pdfPage: pdfPageOf(book, page),
      chapterTitle: hit.chapter.title,
      sectionTitle: hit.section?.title,
      knowledgeId: primaryKid,
      knowledgeTitle: primaryKid ? knowledgeTitles[primaryKid] : undefined,
      confidence: hit.score,
      message: [
        `《${book.title}》中的【${hit.chapter.title}】${hit.section ? ` · ${hit.section.title}` : ''}从书内第 ${hit.chapter.page} 页开始（PDF 第 ${pdfPageOf(book, hit.chapter.page)} 页）。`,
        extra,
      ].filter(Boolean).join('\n'),
    };
  }

  // 跨书列出匹配章节，便于选择
  const suggestions = active.flatMap((b) => b.chapters.filter((c) => strip(keyword) && strip(c.title).includes(strip(keyword))).map((c) => `${b.shortName}：${c.title}（书内第 ${c.page} 页）`));
  return {
    ok: false,
    bookId: book.id,
    confidence: 0,
    message: suggestions.length
      ? `匹配到这些章节：${suggestions.join('；')}`
      : '没有识别出页码、题号或章节。可以输入例如：660 第 42 题 / 基础篇 105 页 / 基础篇 P61 / 660 填空题 / 不定积分。也可以在知识树 → 基础篇教材中浏览目录。',
    suggestions: suggestions.length ? suggestions : undefined,
  };
}

export function buildBookRef(book: BookRecord, result: BookQueryResult): BookRef {
  const now = Date.now();
  const parts = [book.shortName];
  if (result.questionNo) parts.push(`第${result.questionNo}题`);
  if (result.printedPage) parts.push(`书内第${result.printedPage}页`);
  if (result.pdfPage) parts.push(`PDF第${result.pdfPage}页`);
  return {
    id: `bref_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    bookId: book.id,
    printedPage: result.printedPage ?? 0,
    pdfPage: result.pdfPage ?? 0,
    chapterTitle: result.chapterTitle ?? '',
    sectionTitle: result.sectionTitle,
    questionType: result.questionType,
    questionNo: result.questionNo,
    knowledgeId: result.knowledgeId,
    label: parts.join(' · '),
    createdAt: now,
  };
}

/** 用于在知识树/聊天中展示一本书的检索信息 */
export function bookSummary(book: BookRecord): string {
  return `${book.title}｜PDF 页码 = 书内页码 + ${book.pageOffset}｜${book.chapters.length} 章`;
}
