import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiSettings,
  Attempt,
  BookChatMessage,
  BookRecord,
  ExamAttempt,
  FormulaCard,
  ImageCard,
  KnowledgeNode,
  Note,
  Paper,
  Profile,
  Question,
  ReviewItem,
  Settings,
  StoredImage,
  Task,
  WeeklyReview,
} from '../types';
import * as repo from '../db/repo';
import { dbGet, dbPut, getDB, setDbBlockedHandler } from '../db/db';
import { ensureSeeded, defaultSettings } from '../lib/seed';
import type { TimerState } from '../types';

export interface AppData {
  profile?: Profile;
  settings: Settings;
  knowledge: KnowledgeNode[];
  questions: Question[];
  attempts: Attempt[];
  reviews: ReviewItem[];
  tasks: Task[];
  formulas: FormulaCard[];
  notes: Note[];
  imageCards: ImageCard[];
  images: StoredImage[];
  papers: Paper[];
  exams: ExamAttempt[];
  weekly: WeeklyReview[];
  books: BookRecord[];
  chatMessages: BookChatMessage[];
}

export interface Toast {
  id: number;
  kind: 'ok' | 'warn' | 'danger' | 'info';
  message: string;
}

interface AppContextValue {
  ready: boolean;
  error: string | null;
  data: AppData;
  reload: () => Promise<void>;
  setProfile: (p: Profile) => Promise<void>;
  updateSettings: (updater: (s: Settings) => Settings) => Promise<void>;
  saveQuestion: (q: Question) => Promise<void>;
  saveAttempt: (a: Attempt) => Promise<void>;
  saveReview: (r: ReviewItem) => Promise<void>;
  saveTask: (t: Task) => Promise<void>;
  saveTasks: (t: Task[]) => Promise<void>;
  saveKnowledge: (n: KnowledgeNode) => Promise<void>;
  saveFormula: (f: FormulaCard) => Promise<void>;
  saveNote: (n: Note) => Promise<void>;
  saveImageCard: (c: ImageCard) => Promise<void>;
  saveImage: (img: StoredImage) => Promise<void>;
  savePaper: (p: Paper) => Promise<void>;
  saveExam: (e: ExamAttempt) => Promise<void>;
  saveWeekly: (w: WeeklyReview) => Promise<void>;
  saveBook: (b: BookRecord) => Promise<void>;
  saveBooks: (books: BookRecord[]) => Promise<void>;
  saveChat: (messages: BookChatMessage[]) => Promise<void>;
  trash: (store: string, id: string) => Promise<void>;
  restore: (store: string, id: string) => Promise<void>;
  hardDelete: (store: string, id: string) => Promise<void>;
  setMeta: (key: string, value: unknown) => Promise<void>;
  getMeta: <T>(key: string) => Promise<T | undefined>;
  toast: (kind: Toast['kind'], message: string) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  apiKey: string;
  setApiKey: (key: string) => void;
  savedKey: string;
  saveKeyPersistently: (key: string, remember: boolean) => void;
  storageWarning: string | null;
  dbBlocked: 'blocked' | 'blocking' | null;
}

const AppContext = createContext<AppContextValue | null>(null);

const EMPTY_DATA: AppData = {
  settings: defaultSettings(),
  knowledge: [],
  questions: [],
  attempts: [],
  reviews: [],
  tasks: [],
  formulas: [],
  notes: [],
  imageCards: [],
  images: [],
  papers: [],
  exams: [],
  weekly: [],
  books: [],
  chatMessages: [],
};

const KEY_STORAGE = 'shujie.apiKey';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [apiKey, setApiKeyState] = useState<string>('');
  const [savedKey, setSavedKey] = useState<string>('');
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [dbBlocked, setDbBlocked] = useState<'blocked' | 'blocking' | null>(null);
  const toastId = useRef(1);

  const reload = useCallback(async () => {
    const db = await getDB();
    const [profile, settings, knowledge, questions, attempts, reviews, tasks, formulas, notes, imageCards, images, papers, exams, weekly, books, chatRec] = await Promise.all([
      dbGet<Profile>('profile', 'profile'),
      dbGet<Settings>('settings', 'settings'),
      db.getAll('knowledge'),
      db.getAll('questions'),
      db.getAll('attempts'),
      db.getAll('reviews'),
      db.getAll('tasks'),
      db.getAll('formulas'),
      db.getAll('notes'),
      db.getAll('imageCards'),
      db.getAll('images'),
      db.getAll('papers'),
      db.getAll('exams'),
      db.getAll('weekly'),
      db.getAll('books'),
      dbGet<{ id: string; messages: BookChatMessage[] }>('chat', 'main'),
    ]);
    setData({
      profile,
      settings: settings ?? defaultSettings(),
      knowledge,
      questions,
      attempts,
      reviews,
      tasks,
      formulas,
      notes,
      imageCards,
      images,
      papers,
      exams,
      weekly,
      books,
      chatMessages: chatRec?.messages ?? [],
    });
  }, []);

  const toast = useCallback((kind: Toast['kind'], message: string) => {
    const id = toastId.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    if (kind !== 'danger') {
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
    }
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  useEffect(() => {
    setDbBlockedHandler((kind) => setDbBlocked(kind));
    return () => setDbBlockedHandler(null);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await ensureSeeded();
        await reload();
        // 读取已保存的 Key（仅当用户主动选择保存）
        try {
          const k = localStorage.getItem(KEY_STORAGE);
          if (k) {
            setApiKeyState(k);
            setSavedKey(k);
          }
        } catch {
          /* localStorage 不可用 */
        }
        if (navigator.storage && navigator.storage.persist) {
          try {
            await navigator.storage.persist();
          } catch {
            /* 忽略 */
          }
        }
        setReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [reload]);

  const guard = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        const v = await fn();
        return v;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const quota = /quota|exceeded|storage/i.test(msg);
        toast('danger', quota ? `存储空间不足或写入失败：${msg}。请先导出备份并清理图片/回收站。` : `保存失败：${msg}`);
        setStorageWarning(quota ? '浏览器存储空间不足，最近一次写入失败。请导出备份，并在“数据管理 → 回收站”清理不再需要的内容。' : null);
        return undefined;
      }
    },
    [toast],
  );

  const setProfile = useCallback(async (p: Profile) => {
    await guard(async () => {
      await repo.saveProfile(p);
      await reload();
    });
  }, [guard, reload]);

  const updateSettings = useCallback(async (updater: (s: Settings) => Settings) => {
    await guard(async () => {
      const cur = (await repo.getSettings()) ?? defaultSettings();
      const next = updater(cur);
      await repo.saveSettings(next);
      await reload();
    });
  }, [guard, reload]);

  const makeSaver = <T extends object>(store: string, reloadAfter = false) => async (item: T) => {
    await guard(async () => {
      await dbPut(store, item as never);
      if (reloadAfter) await reload();
      else setData((prev) => {
        const arrKey = ({
          questions: 'questions', attempts: 'attempts', reviews: 'reviews', tasks: 'tasks', knowledge: 'knowledge',
          formulas: 'formulas', notes: 'notes', imageCards: 'imageCards', images: 'images', papers: 'papers', exams: 'exams', weekly: 'weekly',
          books: 'books',
        } as Record<string, keyof AppData>)[store];
        if (!arrKey) return prev;
        const arr = prev[arrKey] as unknown as T[];
        if (!Array.isArray(arr)) return prev;
        const idx = arr.findIndex((x) => (x as { id?: string }).id === (item as { id?: string }).id);
        const next = idx >= 0 ? arr.map((x, i) => (i === idx ? item : x)) : [...arr, item];
        return { ...prev, [arrKey]: next } as AppData;
      });
    });
  };

  const saveQuestion = useCallback(makeSaver<Question>('questions'), [guard]);
  const saveAttempt = useCallback(makeSaver<Attempt>('attempts'), [guard]);
  const saveReview = useCallback(makeSaver<ReviewItem>('reviews'), [guard]);
  const saveTask = useCallback(makeSaver<Task>('tasks'), [guard]);
  const saveFormula = useCallback(makeSaver<FormulaCard>('formulas'), [guard]);
  const saveNote = useCallback(makeSaver<Note>('notes'), [guard]);
  const saveImageCard = useCallback(makeSaver<ImageCard>('imageCards'), [guard]);
  const saveImage = useCallback(makeSaver<StoredImage>('images'), [guard]);
  const savePaper = useCallback(makeSaver<Paper>('papers'), [guard]);
  const saveExam = useCallback(makeSaver<ExamAttempt>('exams'), [guard]);
  const saveWeekly = useCallback(makeSaver<WeeklyReview>('weekly'), [guard]);
  const saveKnowledge = useCallback(makeSaver<KnowledgeNode>('knowledge'), [guard]);
  const saveBook = useCallback(makeSaver<BookRecord>('books'), [guard]);

  const saveBooks = useCallback(async (items: BookRecord[]) => {
    await guard(async () => {
      for (const b of items) await dbPut('books', b);
      setData((prev) => {
        const map = new Map(prev.books.map((b) => [b.id, b]));
        for (const b of items) map.set(b.id, b);
        return { ...prev, books: Array.from(map.values()) };
      });
    });
  }, [guard]);

  const saveChat = useCallback(async (messages: BookChatMessage[]) => {
    await guard(async () => {
      await dbPut('chat', { id: 'main', messages });
      setData((prev) => ({ ...prev, chatMessages: messages }));
    });
  }, [guard]);

  const saveTasks = useCallback(async (items: Task[]) => {
    await guard(async () => {
      for (const t of items) await dbPut('tasks', t);
      setData((prev) => {
        const map = new Map(prev.tasks.map((t) => [t.id, t]));
        for (const t of items) map.set(t.id, t);
        return { ...prev, tasks: Array.from(map.values()) };
      });
    });
  }, [guard]);

  const trash = useCallback(async (store: string, id: string) => {
    await guard(async () => {
      await repo.trashRecord(store, id);
      await reload();
    });
  }, [guard, reload]);

  const restore = useCallback(async (store: string, id: string) => {
    await guard(async () => {
      await repo.restoreRecordById(store, id);
      await reload();
    });
  }, [guard, reload]);

  const hardDelete = useCallback(async (store: string, id: string) => {
    await guard(async () => {
      await repo.hardDeleteRecord(store, id);
      await reload();
    });
  }, [guard, reload]);

  const setMeta = useCallback(async (key: string, value: unknown) => {
    await guard(async () => {
      await dbPut('meta', { key, value });
    });
  }, [guard]);

  const getMeta = useCallback(async <T,>(key: string): Promise<T | undefined> => {
    const rec = await dbGet<{ key: string; value: T }>('meta', key);
    return rec?.value;
  }, []);

  const setApiKey = useCallback((key: string) => {
    setApiKeyState(key);
  }, []);

  const saveKeyPersistently = useCallback((key: string, remember: boolean) => {
    try {
      if (remember && key) {
        localStorage.setItem(KEY_STORAGE, key);
        setSavedKey(key);
      } else {
        localStorage.removeItem(KEY_STORAGE);
        setSavedKey('');
      }
    } catch {
      // localStorage 不可用时忽略，Key 仅保留在内存
    }
    setApiKeyState(key);
  }, []);

  const value = useMemo<AppContextValue>(() => ({
    ready, error, data, reload,
    setProfile, updateSettings, saveQuestion, saveAttempt, saveReview, saveTask, saveTasks,
    saveKnowledge, saveFormula, saveNote, saveImageCard, saveImage, savePaper, saveExam, saveWeekly,
    saveBook, saveBooks, saveChat,
    trash, restore, hardDelete, setMeta, getMeta, toast, toasts, dismissToast,
    apiKey, setApiKey, savedKey, saveKeyPersistently, storageWarning, dbBlocked,
  }), [
    ready, error, data, reload, setProfile, updateSettings, saveQuestion, saveAttempt, saveReview, saveTask, saveTasks,
    saveKnowledge, saveFormula, saveNote, saveImageCard, saveImage, savePaper, saveExam, saveWeekly,
    saveBook, saveBooks, saveChat,
    trash, restore, hardDelete, setMeta, getMeta, toast, toasts, dismissToast, apiKey, setApiKey, savedKey, saveKeyPersistently, storageWarning, dbBlocked,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用');
  return ctx;
}

// 计时器持久化：独立于作答草稿，存在 meta.timer，按时间戳恢复
export async function loadTimer(): Promise<TimerState | null> {
  const rec = await dbGet<{ key: string; value: TimerState }>('meta', 'timer');
  return rec?.value ?? null;
}
export async function saveTimer(t: TimerState | null): Promise<void> {
  if (t === null) {
    const db = await getDB();
    await db.delete('meta', 'timer');
    return;
  }
  await dbPut('meta', { key: 'timer', value: t });
}
