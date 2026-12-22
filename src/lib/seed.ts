import type {
  Attempt,
  FormulaCard,
  ImageCard,
  KnowledgeNode,
  Note,
  Profile,
  Question,
  ReviewItem,
  Settings,
  StoredImage,
  Task,
} from '../types';
import { buildKnowledgeSeed, KNOWLEDGE_PARTS } from '../data/knowledgeSeed';
import { buildQuestionSeed } from '../data/questionSeed';
import { buildFormulaSeed } from '../data/formulaSeed';
import { buildBooksSeed } from '../data/booksSeed';
import { DEFAULT_INTERVALS } from './schedule';
import { getDB } from '../db/db';
import { DEMO_NOTE_IMAGE_DATA_URL } from '../data/demoNote';
import { dbGetProfile, dbGetSettings, dbPutProfile, dbPutSettings } from '../db/db';

export const DEFAULT_PROFILE: Omit<Profile, 'examDate' | 'createdAt' | 'updatedAt'> = {
  examType: 'math1',
  dailyMinutes: 120,
  weeklyDays: 6,
  selfAssessment: 'skipped',
  learnedChapterIds: [],
  material: '',
  targetScore: null,
  needsFoundation: false,
  paused: false,
  pauseNote: '',
  phase: 'auto',
};

export function defaultSettings(): Settings {
  return {
    ai: {
      baseUrl: '',
      model: '',
      rememberKey: false,
      timeoutMs: 60000,
      maxRetries: 1,
      supportsVision: false,
    },
    intervals: { ...DEFAULT_INTERVALS },
    defaultMode: 'standard',
    customMinutes: 60,
    customTypes: ['formula_recall', 'new_learning', 'basic_practice', 'daily_review'],
    seeded: false,
  };
}

// 获取或初始化全部数据；仅在首次使用时写入示例数据，不覆盖已有数据。
export async function ensureSeeded(now: number = Date.now()): Promise<{ seededNow: boolean; profile?: Profile; settings: Settings }> {
  const db = await getDB();
  let profile = await dbGetProfile();
  let settings = (await dbGetSettings()) ?? defaultSettings();
  // 教材索引（武忠祥基础篇 / 660）对老用户也补齐；只新增，不覆盖已有数据
  if ((await db.getAll('books')).length === 0) {
    for (const b of buildBooksSeed(now)) await db.put('books', b);
  }
  // 老用户：把内置示例解析卡标记为 demo，避免“未生成明日计划”提示一直出现
  const cardsNow = await db.getAll('imageCards');
  for (const c of cardsNow) {
    if (c.id === 'demo-imgcard-indefinite' && !c.source) {
      await db.put('imageCards', { ...c, source: 'demo' });
    }
  }
  if (!settings.seeded) {
    const existingKnowledge = await db.getAll('knowledge');
    const existingQuestions = await db.getAll('questions');
    const existingFormulas = await db.getAll('formulas');
    if (existingKnowledge.length === 0) {
      for (const node of buildKnowledgeSeed(now)) await db.put('knowledge', node);
    }
    if (existingQuestions.length === 0) {
      for (const q of buildQuestionSeed()) await db.put('questions', { ...q, createdAt: now, updatedAt: now });
    }
    if (existingFormulas.length === 0) {
      for (const f of buildFormulaSeed()) await db.put('formulas', { ...f, dueDate: '', createdAt: now, updatedAt: now });
    }
    // 首次使用时加入一张“不定积分”内置示例解析卡（图片 + 解析结果），便于直接体验拍照解析流程
    const existingCards = await db.getAll('imageCards');
    if (existingCards.length === 0) {
      const imageId = 'demo-img-indefinite';
      await db.put('images', {
        id: imageId,
        dataUrl: DEMO_NOTE_IMAGE_DATA_URL,
        mime: 'image/svg+xml',
        size: DEMO_NOTE_IMAGE_DATA_URL.length,
        width: 900,
        height: 620,
        caption: '内置示例：今天学到不定积分',
        createdAt: now,
      });
      await db.put('imageCards', {
        id: 'demo-imgcard-indefinite',
        imageId,
        caption: '内置示例：今天学到不定积分（分部积分卡点）',
        knowledgeId: 'gs-int-indefinite',
        createdAt: now,
        updatedAt: now,
        linkedNoteIds: [],
        linkedQuestionIds: [],
          status: 'analyzed',
          source: 'demo' as const,
          cardType: 'mixed' as const,
          analysis: {
            schemaVersion: 'shujie.ai.image-analysis.v1',
            imageKind: 'mixed' as const,
          summary:
            '图片记录了不定积分中分部积分的推导：∫x e^x dx=(x−1)e^x+C；用户卡在“u 与 dv 如何选择”，以及遇到 x·ln x 时如何迁移方法。',
          stuckPoints: [
            {
              title: '分部积分中 u 与 dv 的选择',
              detail: '看到 x·e^x 时不知道把谁当 u。可从“求导后变简单的部分作 u”判断：x 求导变成 1，而 e^x 求导仍是 e^x，所以选 u=x、dv=e^x dx。',
              evidence: '笔记中写有“令 u=x，dv=e^x dx”，并标注“为什么 u 要选 x”。',
            },
            {
              title: '方法迁移：x·ln x 型',
              detail: '被积函数换成幂函数×对数函数时，应优先让对数函数作 u（求导后变成 1/x，去掉对数），幂函数作 dv。',
              evidence: '笔记中提问“∫x·ln x dx 时 u、dv 又怎么选”。',
            },
          ],
          knowledgeSummary: [
            {
              title: '不定积分与分部积分',
              points: [
                '原函数与不定积分：若 F′(x)=f(x)，则 ∫f(x)dx=F(x)+C。',
                '第一类换元（凑微分）与第二类换元（三角代换、根式代换）。',
                '分部积分：∫u dv = uv − ∫v du。',
                'u、dv 选取经验：幂×指/三 → 幂作 u；幂×对/反三角 → 对/反三角作 u。',
              ],
              formulas: ['$\\int u\\,dv=uv-\\int v\\,du$', '$\\int x e^x dx=(x-1)e^x+C$'],
              conditions: ['不定积分结果必须带任意常数 C。', '换元后要回代原变量。', '定积分换元需同时更换积分上下限。'],
            },
            {
              title: '常见易错点',
              points: ['漏写 +C。', 'u、dv 选反导致越积越复杂。', '符号错误：∫x e^x dx 的结果是 (x−1)e^x+C，而不是 (x+1)e^x+C。'],
            },
          ],
          problems: [
            {
              stem: '求不定积分 $\\int x e^{x}\\,dx$。',
              type: 'fill',
              knowledgeIds: ['gs-int-indefinite'],
              method: '分部积分：取 u=x，dv=e^x dx。',
              note: '常见错误：漏写 +C、u 与 dv 选反。',
              answer: '(x-1)e^x+C',
              solution: '∫x e^x dx = x e^x − ∫e^x dx = (x−1)e^x+C。',
              difficulty: 1,
              estimatedMinutes: 3,
            },
            {
              stem: '求不定积分 $\\int x\\ln x\\,dx$（x>0）。',
              type: 'fill',
              knowledgeIds: ['gs-int-indefinite'],
              method: '分部积分：取 u=ln x，dv=x dx，再回代。',
              note: '变式：对数函数作 u；注意定义域 x>0 与 +C。',
              answer: '$\\frac{x^2}{2}\\ln x-\\frac{x^2}{4}+C$',
              solution: '令 u=ln x，dv=x dx，则 du=dx/x，v=x²/2；原式 = (x²/2)ln x − ∫(x/2)dx = (x²/2)ln x − x²/4 + C。',
              difficulty: 2,
              estimatedMinutes: 5,
            },
          ],
          errorCauses: ['不会选择方法', '公式记错'],
          nextActions: [
            '先用自己的话复述“幂×指 → 幂作 u；幂×对 → 对作 u”的判断依据。',
            '完成 2 道分部积分基础题（如 ∫x e^x dx、∫x cos x dx），不看提示独立完成。',
            '再练 1 道变式（∫x ln x dx），完成后对照“u、dv 选择”的错因。',
          ],
          uncertainties: ['图片中的手写题目是否还有遗漏的附加条件（如 x>0），请自行核对。'],
          source: 'manual',
          model: '内置示例（人工编写，非 AI 实时生成）',
          createdAt: now,
        },
      });
    }
    settings = { ...settings, seeded: true };
    await dbPutSettings(settings);
    return { seededNow: true, profile, settings };
  }
  return { seededNow: false, profile, settings };
}

// 清空所有数据（测试用；应用内请使用数据管理页的“清空”，需二次确认）
export async function clearAllData(): Promise<void> {
  const db = await getDB();
  for (const store of ['profile', 'settings', 'knowledge', 'questions', 'attempts', 'reviews', 'tasks', 'formulas', 'notes', 'imageCards', 'images', 'papers', 'exams', 'weekly', 'books', 'chat', 'meta'] as const) {
    await db.clear(store);
  }
}

export async function resetToDemo(now: number = Date.now()): Promise<void> {
  await clearAllData();
  await ensureSeeded(now);
}

export function buildStarterTasks(date: string, now: number = Date.now()): Task[] {
  // 引导完成后，为用户创建今天的起步任务（后续由今日计划页继续补充）
  const make = (title: string, type: Task['type'], minutes: number, order: number, questionId?: string): Task => ({
    id: `${type}_${order}_${now}`,
    date,
    title,
    type,
    estimatedMinutes: minutes,
    order,
    knowledgeIds: [],
    questionId,
    mode: 'manual',
    done: false,
    skipped: false,
    generated: false,
    createdAt: now,
    updatedAt: now,
  });
  return [
    make('今日复盘：整理错因与明日重点', 'daily_review', 5, 0),
    make('基础题：内置演示题（极限计算）', 'basic_practice', 4, 1, 'demo-gs-limit-1'),
    make('基础题：内置演示题（不定积分）', 'basic_practice', 3, 2, 'demo-gs-indef-1'),
  ];
}

export const SEEDED_PART_TITLES = KNOWLEDGE_PARTS;
export type { FormulaCard, KnowledgeNode, Note, Question, ReviewItem, StoredImage, Attempt, ImageCard };
