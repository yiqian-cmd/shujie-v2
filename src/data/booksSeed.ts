import raw from './books.json';
import type { BookChapter, BookRecord } from '../types';

interface RawBook {
  id: string;
  title: string;
  shortName: string;
  author?: string;
  publisher?: string;
  edition?: string;
  kind: 'textbook' | 'exercise';
  pdfFileName?: string;
  pageOffset: number;
  totalPages?: number;
  chapters: BookChapter[];
  questionPages?: { from: number; to: number; pages: number[] };
  note?: string;
}

const RAW = raw as unknown as { wu: RawBook; q660: RawBook };

export const BOOK_IDS = {
  wu: 'wu-basic-2026',
  q660: 'q660-basic-2027',
} as const;

export const BOOK_META = [
  { id: BOOK_IDS.wu, label: '武忠祥高数基础篇', short: '基础篇' },
  { id: BOOK_IDS.q660, label: '基础过关 660（高数）', short: '660' },
];

/** 首次使用时写入的教材记录（结构来自用户提供的两份 PDF 目录页，已人工核对页码偏移） */
export function buildBooksSeed(now: number = Date.now()): BookRecord[] {
  return [RAW.wu, RAW.q660].map((b) => ({ ...b, createdAt: now, updatedAt: now }));
}

export function newCustomBook(title: string, now: number = Date.now()): BookRecord {
  return {
    id: `book_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    shortName: title.slice(0, 12),
    kind: 'textbook',
    pageOffset: 0,
    chapters: [],
    custom: true,
    createdAt: now,
    updatedAt: now,
  };
}
