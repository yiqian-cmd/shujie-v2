import type {
  Attempt,
  BookChatMessage,
  BookRecord,
  ExamAttempt,
  FormulaCard,
  ImageAnalysis,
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
import { uid } from '../lib/date';
import {
  dbDelete,
  dbGet,
  dbGetAll,
  dbGetProfile,
  dbGetSettings,
  dbPut,
  dbPutProfile,
  dbPutSettings,
  getDB,
} from './db';

export async function getProfile(): Promise<Profile | undefined> {
  return dbGetProfile();
}

export async function saveProfile(profile: Profile): Promise<void> {
  await dbPutProfile(profile);
}

export async function getSettings(): Promise<Settings | undefined> {
  return dbGetSettings();
}

export async function saveSettings(settings: Settings): Promise<void> {
  await dbPutSettings(settings);
}

export async function getKnowledge(): Promise<KnowledgeNode[]> {
  return dbGetAll<KnowledgeNode>('knowledge');
}

export async function putKnowledge(node: KnowledgeNode): Promise<void> {
  await dbPut('knowledge', node);
}

export async function getQuestions(): Promise<Question[]> {
  return dbGetAll<Question>('questions');
}

export async function putQuestion(q: Question): Promise<void> {
  await dbPut('questions', q);
}

export async function getAttempts(): Promise<Attempt[]> {
  return dbGetAll<Attempt>('attempts');
}

export async function putAttempt(a: Attempt): Promise<void> {
  await dbPut('attempts', a);
}

export async function getReviews(): Promise<ReviewItem[]> {
  return dbGetAll<ReviewItem>('reviews');
}

export async function putReview(r: ReviewItem): Promise<void> {
  await dbPut('reviews', r);
}

export async function getTasks(): Promise<Task[]> {
  return dbGetAll<Task>('tasks');
}

export async function putTask(t: Task): Promise<void> {
  await dbPut('tasks', t);
}

export async function getFormulas(): Promise<FormulaCard[]> {
  return dbGetAll<FormulaCard>('formulas');
}

export async function putFormula(f: FormulaCard): Promise<void> {
  await dbPut('formulas', f);
}

export async function getNotes(): Promise<Note[]> {
  return dbGetAll<Note>('notes');
}

export async function putNote(n: Note): Promise<void> {
  await dbPut('notes', n);
}

export async function getImageCards(): Promise<ImageCard[]> {
  return dbGetAll<ImageCard>('imageCards');
}

export async function putImageCard(c: ImageCard): Promise<void> {
  await dbPut('imageCards', c);
}

export async function getImages(): Promise<StoredImage[]> {
  return dbGetAll<StoredImage>('images');
}

export async function putImage(img: StoredImage): Promise<void> {
  await dbPut('images', img);
}

export async function getPapers(): Promise<Paper[]> {
  return dbGetAll<Paper>('papers');
}

export async function putPaper(p: Paper): Promise<void> {
  await dbPut('papers', p);
}

export async function getExams(): Promise<ExamAttempt[]> {
  return dbGetAll<ExamAttempt>('exams');
}

export async function putExam(e: ExamAttempt): Promise<void> {
  await dbPut('exams', e);
}

export async function getWeekly(): Promise<WeeklyReview[]> {
  return dbGetAll<WeeklyReview>('weekly');
}

export async function putWeekly(w: WeeklyReview): Promise<void> {
  await dbPut('weekly', w);
}

export async function getBooks(): Promise<BookRecord[]> {
  return dbGetAll<BookRecord>('books');
}

export async function putBook(b: BookRecord): Promise<void> {
  await dbPut('books', b);
}

export async function getBookChat(): Promise<BookChatMessage[]> {
  const rec = await dbGet<{ id: string; messages: BookChatMessage[] }>('chat', 'main');
  return rec?.messages ?? [];
}

export async function saveBookChat(messages: BookChatMessage[]): Promise<void> {
  await dbPut('chat', { id: 'main', messages });
}

// 统一的软删除（回收站）
export async function trashRecord(store: string, id: string): Promise<void> {
  const db = await getDB();
  const rec = (await db.get(store as never, id)) as { deletedAt?: number } | undefined;
  if (!rec) return;
  rec.deletedAt = Date.now();
  await db.put(store as never, rec as never);
}

export async function restoreRecordById(store: string, id: string): Promise<void> {
  const db = await getDB();
  const rec = (await db.get(store as never, id)) as { deletedAt?: number } | undefined;
  if (!rec) return;
  delete rec.deletedAt;
  await db.put(store as never, rec as never);
}

export async function hardDeleteRecord(store: string, id: string): Promise<void> {
  await dbDelete(store, id);
}

export async function getById<T>(store: string, id: string): Promise<T | undefined> {
  return dbGet<T>(store, id);
}

// 删除题目时同步软删除关联的复习项（作答记录保留）
export async function trashQuestionCascade(questionId: string): Promise<void> {
  await trashRecord('questions', questionId);
  const reviews = await getReviews();
  for (const r of reviews) {
    if (r.questionId === questionId && !r.deletedAt) await trashRecord('reviews', r.id);
  }
}

export async function restoreQuestionCascade(questionId: string): Promise<void> {
  await restoreRecordById('questions', questionId);
  const reviews = await getReviews();
  for (const r of reviews) {
    if (r.questionId === questionId && r.deletedAt) await restoreRecordById('reviews', r.id);
  }
}

// 写入图片（dataURL）并返回记录
export async function storeImage(dataUrl: string, mime: string, size: number, width?: number, height?: number, caption?: string): Promise<StoredImage> {
  const img: StoredImage = {
    id: uid('img'),
    dataUrl,
    mime,
    width,
    height,
    size,
    caption,
    createdAt: Date.now(),
  };
  await dbPut('images', img);
  return img;
}

// 创建图片解析卡
export async function createImageCard(imageId: string, caption: string, knowledgeId?: string): Promise<ImageCard> {
  const now = Date.now();
  const card: ImageCard = {
    id: uid('imgcard'),
    imageId,
    caption,
    knowledgeId,
    createdAt: now,
    updatedAt: now,
    linkedNoteIds: [],
    linkedQuestionIds: [],
    status: 'saved',
  };
  await dbPut('imageCards', card);
  return card;
}

export async function saveImageAnalysis(cardId: string, analysis: ImageAnalysis): Promise<ImageCard | undefined> {
  const card = await dbGet<ImageCard>('imageCards', cardId);
  if (!card) return undefined;
  card.analysis = analysis;
  card.status = 'analyzed';
  card.updatedAt = Date.now();
  await dbPut('imageCards', card);
  return card;
}
