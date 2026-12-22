// ───────────────────────── 基础枚举与标签 ─────────────────────────
export type ID = string;

export const ERROR_CAUSES = [
  '概念不清',
  '忘记适用条件',
  '公式记错',
  '不会选择方法',
  '建模/列式错误',
  '运算错误',
  '符号或抄写错误',
  '分类讨论遗漏',
  '参数范围遗漏',
  '证明逻辑不完整',
  '时间不足',
  '看懂但不会独立复现',
] as const;
export type ErrorCause = (typeof ERROR_CAUSES)[number];

export const KNOWLEDGE_STATUSES = [
  'unlearned',
  'learned_unfamiliar',
  'can_basic',
  'can_comprehensive',
  'needs_review',
] as const;
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];
export const KNOWLEDGE_STATUS_LABEL: Record<KnowledgeStatus, string> = {
  unlearned: '未学',
  learned_unfamiliar: '已学但不熟',
  can_basic: '可独立完成基础题',
  can_comprehensive: '可完成综合应用',
  needs_review: '需复习',
};

export const QUESTION_TYPES = ['single', 'fill', 'solution', 'text'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  single: '单选',
  fill: '填空',
  solution: '解答题',
  text: '文本作答',
};

export const ANSWER_KINDS = ['single', 'numeric', 'exact', 'open'] as const;
export type AnswerKind = (typeof ANSWER_KINDS)[number];
export const ANSWER_KIND_LABEL: Record<AnswerKind, string> = {
  single: '单选字母',
  numeric: '数值（按精度/容差判定）',
  exact: '固定文本（规范化后比较）',
  open: '开放解答（自评/步骤核对）',
};

export const ATTEMPT_STATUSES = [
  'independent',
  'hint_assisted',
  'after_solution',
  'incomplete',
  'guessed',
] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];
export const ATTEMPT_STATUS_LABEL: Record<AttemptStatus, string> = {
  independent: '独立完成',
  hint_assisted: '看提示后完成',
  after_solution: '看解析后理解',
  incomplete: '未完成',
  guessed: '猜对/结果对但过程不确定',
};

export const VERDICTS = ['correct', 'partial', 'incorrect', 'uncertain', 'format_diff', 'pending'] as const;
export type Verdict = (typeof VERDICTS)[number];
export const VERDICT_LABEL: Record<Verdict, string> = {
  correct: '正确',
  partial: '部分正确',
  incorrect: '错误',
  uncertain: '不确定',
  format_diff: '答案形式不同，待确认',
  pending: '待人工确认',
};

export type AutoGrade = 'correct' | 'incorrect' | 'pending' | 'self' | 'na';
export const AUTO_GRADE_LABEL: Record<AutoGrade, string> = {
  correct: '自动判定：正确',
  incorrect: '自动判定：错误',
  pending: '自动判定：待确认',
  self: '开放题：需自评',
  na: '未作答',
};

export type AttemptMode = 'first' | 'retry' | 'variant' | 'exam';
export const ATTEMPT_MODE_LABEL: Record<AttemptMode, string> = {
  first: '首次作答',
  retry: '重做/复习',
  variant: '变式/不同题',
  exam: '套卷/真题训练',
};

export type QuestionSourceKind = 'demo' | 'user' | 'ai' | 'exam';
export const QUESTION_SOURCE_LABEL: Record<QuestionSourceKind, string> = {
  demo: '内置演示题',
  user: '用户录入',
  ai: 'AI 生成',
  exam: '真题/套卷材料',
};

export type VerifyStatus = 'pending' | 'verified' | 'unverified';
export const VERIFY_STATUS_LABEL: Record<VerifyStatus, string> = {
  pending: '待核验',
  verified: '已核验',
  unverified: '未核验',
};

export const AI_FLAGS = [
  'missing_condition',
  'no_solution',
  'multi_solution',
  'wrong_answer',
  'out_of_scope',
  'ambiguous',
] as const;
export type AiFlag = (typeof AI_FLAGS)[number];
export const AI_FLAG_LABEL: Record<AiFlag, string> = {
  missing_condition: '条件缺失',
  no_solution: '无解',
  multi_solution: '多解未说明',
  wrong_answer: '答案错误',
  out_of_scope: '超出当前范围',
  ambiguous: '表述有歧义',
};

export const TASK_TYPES = [
  'concept_recall',
  'formula_recall',
  'new_learning',
  'basic_practice',
  'comprehensive_practice',
  'error_redo',
  'timed_practice',
  'paper',
  'daily_review',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  concept_recall: '概念/定理条件回忆',
  formula_recall: '公式主动回忆',
  new_learning: '新知识点学习',
  basic_practice: '基础题训练',
  comprehensive_practice: '综合题训练',
  error_redo: '错题重做',
  timed_practice: '限时训练',
  paper: '套卷',
  daily_review: '当日复盘',
};

export const FORMULA_MODES = ['write', 'conditions', 'judge', 'method', 'find_error'] as const;
export type FormulaPracticeMode = (typeof FORMULA_MODES)[number];
export const FORMULA_MODE_LABEL: Record<FormulaPracticeMode, string> = {
  write: '写公式',
  conditions: '补适用条件',
  judge: '判断能否使用',
  method: '选择方法',
  find_error: '找出错误推导',
};

export const NOTE_KINDS = ['knowledge', 'question', 'method', 'formula', 'mistake', 'reflection'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_KIND_LABEL: Record<NoteKind, string> = {
  knowledge: '知识点笔记',
  question: '题目笔记',
  method: '解题方法总结',
  formula: '公式笔记',
  mistake: '个人易错清单',
  reflection: '复盘/反思',
};

// ───────────────────────── 备考档案 ─────────────────────────
export type SelfAssessment = 'skipped' | 'weak' | 'basic' | 'good';
export const SELF_ASSESSMENT_LABEL: Record<SelfAssessment, string> = {
  skipped: '跳过自评',
  weak: '基础薄弱',
  basic: '基础一般',
  good: '基础较好',
};

export interface Profile {
  examType: 'math1';
  examDate: string; // YYYY-MM-DD
  dailyMinutes: number;
  weeklyDays: number;
  selfAssessment: SelfAssessment;
  learnedChapterIds: string[];
  material: string;
  targetScore: number | null;
  needsFoundation: boolean;
  paused: boolean;
  pauseUntil?: string;
  pauseNote: string;
  phase: 'auto' | 'foundation' | 'strengthen' | 'sprint' | 'final';
  createdAt: number;
  updatedAt: number;
}

// ───────────────────────── 知识树 ─────────────────────────
export interface SyllabusInfo {
  version: string;
  source: string;
  status: 'pending' | 'verified';
}

export interface KnowledgePart {
  id: string;
  title: string;
  order: number;
}

export interface KnowledgeNode {
  id: string;
  partId: string;
  parentId?: string;
  title: string;
  order: number;
  status: KnowledgeStatus;
  concepts: string;
  conditions: string;
  note: string;
  nextAction: string;
  syllabus: SyllabusInfo;
  /** 教材定位（可选）：该知识点对应的教材与页码 */
  bookId?: string;
  printedPage?: number;
  pdfPage?: number;
  /** 该教材节点对应的已有知识点（例如“不定积分”节点 id） */
  relatedKnowledgeIds?: string[];
  /** 用户在对话中标注过的教材位置 */
  bookRefs?: BookRef[];
  custom?: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

// ───────────────────────── 题目与作答 ─────────────────────────
export type AnswerSpec =
  | { kind: 'single'; value: string }
  | { kind: 'numeric'; value: number; tolerance?: number; decimals?: number }
  | { kind: 'exact'; value: string }
  | { kind: 'open'; reference: string };

export interface QuestionOption {
  key: string;
  text: string;
}

export interface HintSet {
  level1?: string;
  level2?: string;
  level3?: string;
  level4?: string;
}

export interface QuestionVersionSnapshot {
  version: number;
  stem: string;
  answer: AnswerSpec;
  solution: string;
  options?: QuestionOption[];
  changedAt: number;
  note?: string;
}

export interface Question {
  id: string;
  title?: string;
  stem: string;
  type: QuestionType;
  sourceKind: QuestionSourceKind;
  source: string;
  year?: number;
  questionNo?: string;
  knowledgeIds: string[];
  difficulty: number; // 1..5
  estimatedMinutes: number;
  options?: QuestionOption[];
  answer: AnswerSpec;
  solution: string;
  steps?: string[];
  commonErrors: string[];
  conditions?: string;
  verifyStatus: VerifyStatus;
  aiGenerated: boolean;
  aiModel?: string;
  aiFlag?: AiFlag | null;
  aiFlagNote?: string;
  favorite?: boolean;
  variantOf?: string;
  hints: HintSet;
  hintsAiGenerated?: boolean;
  verificationMethod?: string;
  ambiguity?: string;
  version: number;
  history?: QuestionVersionSnapshot[];
  tags?: string[];
  builtinKey?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface AiReview {
  model: string;
  createdAt: number;
  clearIssues: string[];
  possibleIssues: string[];
  unverifiable: string[];
  summary: string;
  userCorrection?: string;
  correctedAt?: number;
}

export interface Attempt {
  id: string;
  questionId: string;
  questionVersion: number;
  mode: AttemptMode;
  startedAt: number;
  finishedAt: number;
  elapsedMs: number;
  activeMs: number;
  pausedMs: number;
  answer: string;
  answerLatex?: string;
  imageIds: string[];
  hintLevelUsed: number;
  sawSolution: boolean;
  status: AttemptStatus;
  autoGrade: AutoGrade;
  autoGradeNote?: string;
  selfVerdict: Verdict;
  errorCauses: ErrorCause[];
  tooLong: boolean;
  note: string;
  stepChecks?: boolean[];
  aiReview?: AiReview;
  paperId?: string;
  examId?: string;
  reviewItemId?: string;
  flagged?: boolean;
  createdAt: number;
}

// ───────────────────────── 复习调度 ─────────────────────────
export type ReviewStrategy = 'basic' | 'comprehensive';
export const REVIEW_STRATEGY_LABEL: Record<ReviewStrategy, string> = {
  basic: '基础题重做',
  comprehensive: '综合题重做',
};

export interface ReviewItem {
  id: string;
  questionId: string;
  strategy: ReviewStrategy;
  stage: number;
  dueDate: string;
  intervalDays: number;
  lapses: number;
  repetitions: number;
  lastResult?: Verdict;
  lastAttemptId?: string;
  lastReviewedAt?: number;
  manual: boolean;
  manualReason?: string;
  lastReason?: string;
  archived?: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

// ───────────────────────── 任务 ─────────────────────────
export type TaskMode = 'standard' | 'busy' | 'custom' | 'manual';

export interface Task {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  type: TaskType;
  estimatedMinutes: number;
  order: number;
  knowledgeIds: string[];
  questionId?: string;
  reviewItemId?: string;
  formulaId?: string;
  paperId?: string;
  mode: TaskMode;
  done: boolean;
  doneAt?: number;
  skipped: boolean;
  skipReason?: string;
  deferredTo?: string;
  deferredReason?: string;
  deferredAt?: number;
  originalDate?: string;
  generated: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

// ───────────────────────── 公式卡 ─────────────────────────
export interface FormulaPractice {
  mode: FormulaPracticeMode;
  prompt: string;
  answer: string;
}

export interface FormulaRecallRecord {
  at: number;
  mode: FormulaPracticeMode;
  rating: 'again' | 'hard' | 'good';
}

export interface FormulaCard {
  id: string;
  name: string;
  knowledgeId?: string;
  conditions: string;
  conclusion: string;
  commonMisuse: string;
  example: string;
  counterexample?: string;
  practice: FormulaPractice[];
  recall: FormulaRecallRecord[];
  stage: number;
  dueDate: string;
  intervalDays: number;
  builtinKey?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

// ───────────────────────── 笔记 ─────────────────────────
export interface Note {
  id: string;
  kind: NoteKind;
  title: string;
  content: string;
  knowledgeId?: string;
  questionId?: string;
  formulaId?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

// ───────────────────────── 图片与拍照解析 ─────────────────────────
export interface StoredImage {
  id: string;
  dataUrl: string;
  mime: string;
  width?: number;
  height?: number;
  size: number;
  caption?: string;
  createdAt: number;
}

export interface StuckPoint {
  title: string;
  detail: string;
  evidence?: string;
}

/** 图片内容类型：学习笔记 / 错题（做题过程）/ 混合 */
export type ImageKind = 'note' | 'mistake' | 'mixed';

export interface KnowledgeSummaryItem {
  title: string;
  points: string[];
  formulas?: string[];
  conditions?: string[];
}

export interface AnalyzedProblem {
  stem: string;
  type: QuestionType;
  knowledgeIds: string[];
  method: string;
  note: string;
  answer?: string;
  solution?: string;
  difficulty?: number;
  estimatedMinutes?: number;
}

export interface ImageAnalysis {
  schemaVersion: string;
  /** 根据图片内容判断的类型：学习笔记 / 错题（做题过程）/ 混合；旧数据可能没有 */
  imageKind?: ImageKind;
  summary: string;
  stuckPoints: StuckPoint[];
  knowledgeSummary: KnowledgeSummaryItem[];
  problems: AnalyzedProblem[];
  errorCauses: ErrorCause[];
  nextActions: string[];
  uncertainties: string[];
  source: 'ai' | 'manual';
  model?: string;
  createdAt: number;
  raw?: string;
}

export interface ImageCard {
  id: string;
  imageId: string;
  caption: string;
  knowledgeId?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
  analysis?: ImageAnalysis;
  linkedNoteIds: string[];
  linkedQuestionIds: string[];
  status: 'saved' | 'analyzed' | 'imported';
  /** 根据该图片卡自动生成明日计划的日期（YYYY-MM-DD），避免重复生成 */
  autoPlanDate?: string;
  autoPlanTaskIds?: string[];
  autoPlanReviewIds?: string[];
  autoPlanNote?: string;
  autoWriteAt?: number;
  source?: 'upload' | 'demo' | 'book';
  /** 图片类型：笔记 / 错题 / 混合；上传时可留空自动判断，解析后以图片内容识别结果为准 */
  cardType?: ImageKind | 'auto';
}

// ───────────────────────── 教材索引与对话定位 ─────────────────────────
export interface BookSection {
  title: string;
  page: number;
  knowledgeId?: string;
  questionType?: 'fill' | 'choice';
  questionStart?: number;
  questionEnd?: number;
}

export interface BookChapter {
  id: string;
  title: string;
  page: number;
  endPage?: number;
  knowledgeId?: string;
  knowledgeIds?: string[];
  /** 660 的“填空题 / 选择题”或其它子分区；也可作为详细目录条目 */
  sections: BookSection[];
}

export interface BookRecord {
  id: string;
  title: string;
  shortName: string;
  author?: string;
  publisher?: string;
  edition?: string;
  kind: 'textbook' | 'exercise';
  pdfFileName?: string;
  /** PDF 页码 = 书内页码 + pageOffset（用于用户在自己的 PDF 中定位） */
  pageOffset: number;
  totalPages?: number;
  chapters: BookChapter[];
  /** 习题册的题号 → 书内页码索引（pages[i] 对应题号 from+i） */
  questionPages?: { from: number; to: number; pages: number[] };
  note?: string;
  custom?: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface BookRef {
  id: string;
  bookId: string;
  printedPage: number;
  pdfPage: number;
  chapterTitle: string;
  sectionTitle?: string;
  questionType?: string;
  questionNo?: string;
  knowledgeId?: string;
  label: string;
  createdAt: number;
}

export interface BookQueryResult {
  ok: boolean;
  bookId?: string;
  printedPage?: number;
  pdfPage?: number;
  chapterTitle?: string;
  sectionTitle?: string;
  questionType?: string;
  questionNo?: string;
  knowledgeId?: string;
  knowledgeTitle?: string;
  confidence: number;
  message: string;
  suggestions?: string[];
}

export interface BookChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  result?: BookQueryResult;
  applied?: {
    noteIds?: string[];
    taskIds?: string[];
    questionIds?: string[];
    knowledgeId?: string;
  };
}

// ───────────────────────── 套卷 ─────────────────────────
export interface Paper {
  id: string;
  title: string;
  year?: number;
  source?: string;
  questionIds: string[];
  durationMinutes?: number;
  totalScore?: number;
  scoringNote?: string;
  structureNote?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface ExamPerQuestion {
  questionId: string;
  firstAnswer: string;
  finalAnswer: string;
  modified: boolean;
  skipped: boolean;
  timeMs: number;
  completed: boolean;
}

export interface ExamAttempt {
  id: string;
  paperId: string;
  title: string;
  startedAt: number;
  finishedAt: number;
  perQuestion: ExamPerQuestion[];
  userScore: number | null;
  scoreBasis: string;
  createdAt: number;
}

// ───────────────────────── 周复盘 ─────────────────────────
export interface WeeklyReview {
  id: string; // weekStart YYYY-MM-DD
  weekStart: string;
  progress: string;
  recurring: string;
  reduce: string;
  increase: string;
  tasks: string;
  updatedAt: number;
}

// ───────────────────────── 设置与草稿 ─────────────────────────
export interface AiSettings {
  baseUrl: string;
  model: string;
  rememberKey: boolean;
  timeoutMs: number;
  maxRetries: number;
  supportsVision: boolean;
}

export interface IntervalSettings {
  basic: number[];
  comprehensive: number[];
  formula: number[];
}

export interface Settings {
  ai: AiSettings;
  intervals: IntervalSettings;
  defaultMode: 'standard' | 'busy' | 'custom';
  customMinutes: number;
  customTypes: TaskType[];
  lastBackupAt?: number;
  seeded: boolean;
  lastTaskId?: string;
  lastPracticeQuestionId?: string;
}

export interface PracticeDraft {
  questionId: string;
  taskId?: string;
  mode: AttemptMode;
  reviewItemId?: string;
  paperId?: string;
  examId?: string;
  timed?: boolean;
  startedAt: number;
  /** 当前连续计时段的开始时间；暂停时为 null */
  runningSince: number | null;
  /** 已累计的有效学习时间（不含当前段） */
  activeMs: number;
  /** 累计暂停时间（用于展示总经过时间口径） */
  pausedTotalMs: number;
  pausedAt: number | null;
  answer: string;
  answerLatex: string;
  note: string;
  hintLevel: number;
  sawSolution: boolean;
  imageIds: string[];
  stepChecks: boolean[];
  errorCauses: ErrorCause[];
  selfVerdict?: Verdict;
  status?: AttemptStatus;
  savedAt: number;
}

/** 计时状态（独立于作答草稿，刷新后恢复） */
export interface TimerState {
  startedAt: number;
  runningSince: number | null;
  activeMs: number;
  pausedTotalMs: number;
  pausedAt: number | null;
}

// ───────────────────────── 导入导出 ─────────────────────────
export const BACKUP_FORMAT = 'shujie.backup';
export const BACKUP_SCHEMA_VERSION = 1;
export const AI_QUESTIONS_SCHEMA_VERSION = 'shujie.ai.questions.v1';
export const AI_IMAGE_SCHEMA_VERSION = 'shujie.ai.image-analysis.v1';
export const AI_GRADING_SCHEMA_VERSION = 'shujie.ai.grading.v1';

export const DATA_COLLECTIONS = [
  'profile',
  'settings',
  'knowledge',
  'questions',
  'attempts',
  'reviews',
  'tasks',
  'formulas',
  'notes',
  'imageCards',
  'images',
  'papers',
  'exams',
  'weekly',
  'books',
  'chat',
] as const;
export type DataCollection = (typeof DATA_COLLECTIONS)[number];

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  app: string;
  includesImages?: boolean;
  data: Partial<Record<DataCollection, unknown>>;
}

export interface ValidationIssue {
  path: string;
  message: string;
  fix?: string;
}
