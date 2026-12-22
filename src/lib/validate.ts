import type {
  BackupFile,
  DataCollection,
  ValidationIssue,
} from '../types';
import {
  AI_IMAGE_SCHEMA_VERSION,
  AI_QUESTIONS_SCHEMA_VERSION,
  AI_GRADING_SCHEMA_VERSION,
  ANSWER_KINDS,
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  ERROR_CAUSES,
  QUESTION_TYPES,
  TASK_TYPES,
  AI_FLAGS,
  NOTE_KINDS,
} from '../types';
import type { AnswerSpec, Attempt, ErrorCause, HintSet, ImageKind, Question, QuestionOption, QuestionType, Task, VerifyStatus, AiFlag } from '../types';

export interface ValidationResult<T> {
  ok: boolean;
  issues: ValidationIssue[];
  value?: T;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown): v is number => isNum(v) && Number.isInteger(v);

const VERIFY_STATUSES_LIST = ['pending', 'verified', 'unverified'] as const;

// ───────────── 备份文件校验 ─────────────
const COLLECTION_VALIDATORS: Partial<Record<DataCollection, (item: unknown, path: string, issues: ValidationIssue[]) => boolean>> = {
  knowledge: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '知识点记录必须是对象', '检查导出文件是否损坏');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.title), p, 'title 必须是字符串', issues) && ok;
    ok = req(isStr(v.partId), p, 'partId 必须是字符串', issues) && ok;
    return ok;
  },
  questions: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '题目记录必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.stem), p, 'stem 必须是字符串', issues) && ok;
    ok = req(QUESTION_TYPES.includes(v.type as QuestionType), p, `type 必须是 ${QUESTION_TYPES.join('/')} 之一`, issues) && ok;
    ok = req(isObj(v.answer) && isStr((v.answer as Record<string, unknown>).kind), p, 'answer 必须是带 kind 的对象', issues) && ok;
    return ok;
  },
  attempts: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '作答记录必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.questionId), p, 'questionId 必须是字符串', issues) && ok;
    ok = req(isNum(v.finishedAt), p, 'finishedAt 必须是数字时间戳', issues) && ok;
    return ok;
  },
  reviews: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '复习记录必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.questionId), p, 'questionId 必须是字符串', issues) && ok;
    ok = req(isStr(v.dueDate), p, 'dueDate 必须是 YYYY-MM-DD 字符串', issues) && ok;
    return ok;
  },
  tasks: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '任务记录必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.date), p, 'date 必须是 YYYY-MM-DD 字符串', issues) && ok;
    ok = req(isStr(v.title), p, 'title 必须是字符串', issues) && ok;
    return ok;
  },
  formulas: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '公式卡必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.name), p, 'name 必须是字符串', issues) && ok;
    return ok;
  },
  notes: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '笔记必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.title), p, 'title 必须是字符串', issues) && ok;
    ok = req(isStr(v.content), p, 'content 必须是字符串', issues) && ok;
    return ok;
  },
  imageCards: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '图片解析卡必须是对象');
    return req(isStr(v.id), p, 'id 必须是字符串', issues);
  },
  images: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '图片记录必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.dataUrl), p, 'dataUrl 必须是字符串', issues) && ok;
    return ok;
  },
  papers: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '套卷必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(Array.isArray(v.questionIds), p, 'questionIds 必须是数组', issues) && ok;
    return ok;
  },
  exams: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '套卷作答记录必须是对象');
    return req(isStr(v.id), p, 'id 必须是字符串', issues);
  },
  weekly: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '周复盘必须是对象');
    return req(isStr(v.id), p, 'id 必须是字符串', issues);
  },
  books: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '教材索引记录必须是对象');
    let ok = true;
    ok = req(isStr(v.id), p, 'id 必须是字符串', issues) && ok;
    ok = req(isStr(v.title), p, 'title 必须是字符串', issues) && ok;
    ok = req(Array.isArray(v.chapters), p, 'chapters 必须是数组', issues) && ok;
    return ok;
  },
  chat: (v, p, issues) => {
    if (!isObj(v)) return push(issues, p, '对话记录必须是对象');
    return req(Array.isArray(v.messages), p, 'messages 必须是数组', issues);
  },
};

function push(issues: ValidationIssue[], path: string, message: string, fix?: string): false {
  issues.push({ path, message, fix });
  return false;
}
function req(cond: boolean, path: string, message: string, issues: ValidationIssue[], fix?: string): boolean {
  if (!cond) {
    issues.push({ path, message, fix });
    return false;
  }
  return true;
}

export function validateBackupFile(raw: unknown): ValidationResult<BackupFile> {
  const issues: ValidationIssue[] = [];
  if (!isObj(raw)) {
    return { ok: false, issues: [{ path: '$', message: '文件内容不是 JSON 对象', fix: '请确认选择的是本应用导出的完整备份 JSON 文件' }] };
  }
  if (raw.format !== BACKUP_FORMAT) {
    issues.push({
      path: '$.format',
      message: `format 应为 "${BACKUP_FORMAT}"，实际为 ${JSON.stringify(raw.format)}`,
      fix: '请使用“数据管理 → 导出完整 JSON”生成的备份文件；题目导入请使用“题目导入”页面的格式',
    });
  }
  if (!isInt(raw.schemaVersion) || (raw.schemaVersion as number) < 1 || (raw.schemaVersion as number) > BACKUP_SCHEMA_VERSION) {
    issues.push({
      path: '$.schemaVersion',
      message: `schemaVersion 必须是 1 到 ${BACKUP_SCHEMA_VERSION} 之间的整数，实际为 ${JSON.stringify(raw.schemaVersion)}`,
      fix: '当前应用支持的备份格式版本为 1；更高版本的文件请用更新的应用打开',
    });
  }
  if (!isObj(raw.data)) {
    issues.push({ path: '$.data', message: 'data 必须是对象', fix: '完整备份文件应包含 data 字段，且其值为各数据集合的对象' });
    return { ok: false, issues };
  }
  for (const key of Object.keys(raw.data)) {
    if (key === 'profile' || key === 'settings') {
      const val = raw.data[key];
      if (!isObj(val)) {
        issues.push({ path: `$.data.${key}`, message: `${key} 必须是对象`, fix: '重新导出完整备份，不要手动修改结构' });
      }
      continue;
    }
    if (key === 'chat') {
      const val = raw.data[key];
      if (!isObj(val) || !Array.isArray((val as { messages?: unknown }).messages)) {
        issues.push({ path: '$.data.chat', message: 'chat 必须是包含 messages 数组的对象', fix: '重新导出完整备份，不要手动修改结构' });
      }
      continue;
    }
    const validator = COLLECTION_VALIDATORS[key as DataCollection];
    if (!validator) {
      issues.push({ path: `$.data.${key}`, message: `未知的数据集合 "${key}"`, fix: '请检查是否导出了错误文件，或手动移除该字段后重试' });
      continue;
    }
    const arr = raw.data[key];
    if (!Array.isArray(arr)) {
      if (key === 'profile' || key === 'settings') {
        // profile/settings 允许为对象（非数组）
        if (!isObj(arr)) {
          issues.push({ path: `$.data.${key}`, message: `${key} 必须是对象或对象数组`, fix: '重新导出完整备份' });
        }
        continue;
      }
      issues.push({ path: `$.data.${key}`, message: `${key} 必须是数组`, fix: '重新导出完整备份，不要手动修改结构' });
      continue;
    }
    arr.forEach((item, i) => {
      // 备份中 profile/settings 以数组形式出现时，取对象校验（这里宽松处理）
      if (key === 'profile' || key === 'settings') {
        if (!isObj(item)) issues.push({ path: `$.data.${key}[${i}]`, message: '必须是对象' });
        return;
      }
      validator(item, `$.data.${key}[${i}]`, issues);
    });
  }
  return { ok: issues.length === 0, issues };
}

// ───────────── 题目导入（用户 JSON / AI JSON）─────────────
export interface ImportQuestionDraft {
  stem: string;
  type: QuestionType;
  sourceKind: 'user' | 'ai';
  source: string;
  year?: number;
  questionNo?: string;
  knowledgeIds: string[];
  difficulty: number;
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
  hints: HintSet;
  hintsAiGenerated?: boolean;
  verificationMethod?: string;
  ambiguity?: string;
  title?: string;
  variantOf?: string;
  tags?: string[];
  warnings: string[];
}

export interface ImportPreview {
  drafts: ImportQuestionDraft[];
  issues: ValidationIssue[];
  warnings: string[];
  valid: boolean;
  schemaVersion?: string;
}

export interface RawImportOptions {
  /** 是否要求 schemaVersion 等于 AI_QUESTIONS_SCHEMA_VERSION（AI 粘贴模式） */
  requireAiSchema?: boolean;
  defaultSourceKind?: 'user' | 'ai';
  defaultSource?: string;
  /** 导入时不允许声称是真题，除非明确带 sourceKind=exam 且用户自填来源 */
  forbidExamClaim?: boolean;
  maxQuestions?: number;
}

function asStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter(isStr).map((s) => s.trim()).filter(Boolean);
  if (isStr(v) && v.trim()) return [v.trim()];
  return [];
}

function validateAnswerSpec(raw: unknown, type: QuestionType, p: string, issues: ValidationIssue[]): AnswerSpec | null {
  if (!isObj(raw)) {
    issues.push({ path: `${p}.answer`, message: 'answer 必须是对象', fix: '提供 {"kind":"single|numeric|exact|open", ...}' });
    return null;
  }
  const kind = raw.kind;
  if (!isStr(kind) || !ANSWER_KINDS.includes(kind as never)) {
    issues.push({ path: `${p}.answer.kind`, message: `answer.kind 必须是 ${ANSWER_KINDS.join('/')} 之一`, fix: '单选用 single，数值用 numeric，固定文本用 exact，开放题用 open' });
    return null;
  }
  if (kind === 'single') {
    if (!isStr(raw.value) || !raw.value.trim()) {
      issues.push({ path: `${p}.answer.value`, message: 'single 类型的 answer.value 必须是非空字符串（如 "A"）', fix: '填写正确选项字母' });
      return null;
    }
    if (type !== 'single') {
      issues.push({ path: `${p}.type`, message: 'answer.kind=single 要求 type=single', fix: '把 type 改为 "single"' });
      return null;
    }
    return { kind: 'single', value: raw.value.trim().toUpperCase() };
  }
  if (kind === 'numeric') {
    if (!isNum(raw.value)) {
      issues.push({ path: `${p}.answer.value`, message: 'numeric 类型的 answer.value 必须是有限数字', fix: '例如 0.5、1.732；不要写成分数字符串' });
      return null;
    }
    const out: AnswerSpec = { kind: 'numeric', value: raw.value };
    if (isNum(raw.tolerance) && raw.tolerance >= 0) out.tolerance = raw.tolerance;
    if (isInt(raw.decimals) && raw.decimals >= 0) out.decimals = raw.decimals;
    if (out.tolerance === undefined && out.decimals === undefined) {
      issues.push({ path: `${p}.answer`, message: 'numeric 类型必须提供 tolerance（容差）或 decimals（小数位数）之一', fix: '例如 "decimals": 4 表示四舍五入到 4 位小数' });
      return null;
    }
    return out;
  }
  if (kind === 'exact') {
    if (!isStr(raw.value) || !raw.value.trim()) {
      issues.push({ path: `${p}.answer.value`, message: 'exact 类型的 answer.value 必须是非空字符串', fix: '提供标准文本答案' });
      return null;
    }
    return { kind: 'exact', value: raw.value };
  }
  // open
  if (!isStr(raw.reference) || !raw.reference.trim()) {
    issues.push({ path: `${p}.answer.reference`, message: 'open 类型的 answer.reference 必须是非空字符串', fix: '填写参考答案或评分要点' });
    return null;
  }
  return { kind: 'open', reference: raw.reference };
}

function validateHints(raw: unknown, p: string, issues: ValidationIssue[]): HintSet {
  if (raw === undefined || raw === null) return {};
  if (!isObj(raw)) {
    issues.push({ path: `${p}.hints`, message: 'hints 必须是对象', fix: '提供 level1..level4 四个字符串字段' });
    return {};
  }
  const out: HintSet = {};
  for (const k of ['level1', 'level2', 'level3', 'level4'] as const) {
    if (raw[k] !== undefined && !isStr(raw[k])) {
      issues.push({ path: `${p}.hints.${k}`, message: `${k} 必须是字符串`, fix: '去掉非字符串内容，或改为字符串' });
    } else if (isStr(raw[k])) {
      out[k] = raw[k] as string;
    }
  }
  return out;
}

export function parseQuestionImport(raw: unknown, opts: RawImportOptions = {}): ImportPreview {
  const issues: ValidationIssue[] = [];
  const warnings: string[] = [];
  const drafts: ImportQuestionDraft[] = [];

  let schemaVersion: string | undefined;
  let list: unknown;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (isObj(raw)) {
    if (isStr(raw.schemaVersion)) schemaVersion = raw.schemaVersion;
    list = raw.questions;
    if (opts.requireAiSchema && raw.schemaVersion !== AI_QUESTIONS_SCHEMA_VERSION) {
      issues.push({
        path: '$.schemaVersion',
        message: `AI 题目导入要求 schemaVersion = "${AI_QUESTIONS_SCHEMA_VERSION}"，实际为 ${JSON.stringify(raw.schemaVersion)}`,
        fix: '把提示词中的 schemaVersion 原样保留，不要删除或改写',
      });
    }
    if (raw.source !== undefined && isObj(raw.source) && raw.source.kind === 'exam' && opts.forbidExamClaim) {
      issues.push({ path: '$.source', message: 'AI 生成题不允许标记为真题来源', fix: '把来源类型改为 ai 或 user，来源文字中也不要声称是某年真题' });
    }
  } else {
    return {
      drafts: [],
      issues: [{ path: '$', message: '导入内容必须是 JSON 数组，或包含 questions 数组的对象', fix: '检查是否完整粘贴了 AI 返回的 JSON，且没有多余的说明文字' }],
      warnings,
      valid: false,
    };
  }

  if (!Array.isArray(list)) {
    issues.push({ path: '$.questions', message: 'questions 必须是数组', fix: '确保 questions 字段的值是 [...]' });
    return { drafts, issues, warnings, valid: false, schemaVersion };
  }
  if (list.length === 0) {
    issues.push({ path: '$.questions', message: 'questions 不能为空数组', fix: '至少提供 1 道题' });
  }
  const max = opts.maxQuestions ?? 50;
  if (list.length > max) {
    issues.push({ path: '$.questions', message: `题目数量为 ${list.length}，超过单次导入上限 ${max}`, fix: `分批导入，每批不超过 ${max} 道` });
  }

  list.forEach((item, i) => {
    const p = `$.questions[${i}]`;
    if (!isObj(item)) {
      issues.push({ path: p, message: '每道题必须是对象', fix: '检查数组元素是否有多余的嵌套或字符串' });
      return;
    }
    const before = issues.length;
    const stem = item.stem;
    if (!isStr(stem) || !stem.trim()) {
      issues.push({ path: `${p}.stem`, message: 'stem 必须是非空字符串', fix: '提供完整题干（可用 $...$ 写 LaTeX）' });
    }
    const type = item.type;
    if (!isStr(type) || !QUESTION_TYPES.includes(type as QuestionType)) {
      issues.push({ path: `${p}.type`, message: `type 必须是 ${QUESTION_TYPES.join('/')} 之一`, fix: '单选 single，填空 fill，解答 solution，文本 text' });
    }
    const answer = validateAnswerSpec(item.answer, (type as QuestionType) ?? 'fill', p, issues);
    const hints = validateHints(item.hints, p, issues);
    if (!isStr(item.solution) || !item.solution.trim()) {
      issues.push({ path: `${p}.solution`, message: 'solution 必须是非空字符串', fix: '提供解题步骤或参考解答' });
    }
    let options: QuestionOption[] | undefined;
    if (type === 'single') {
      if (!Array.isArray(item.options) || item.options.length < 2) {
        issues.push({ path: `${p}.options`, message: '单选题必须提供至少 2 个选项', fix: '提供 [{"key":"A","text":"..."}, ...]' });
      } else {
        options = [];
        item.options.forEach((o, j) => {
          if (!isObj(o) || !isStr(o.key) || !isStr(o.text)) {
            issues.push({ path: `${p}.options[${j}]`, message: '选项必须包含字符串 key 和 text', fix: '例如 {"key":"A","text":"$x=1$"}' });
          } else {
            options!.push({ key: o.key.trim().toUpperCase(), text: o.text });
          }
        });
        if (answer?.kind === 'single' && options && !options.some((o) => o.key === answer.value)) {
          issues.push({ path: `${p}.answer.value`, message: `answer.value="${answer.value}" 不在 options 的 key 中`, fix: `把 answer.value 改成 ${options.map((o) => o.key).join('/')} 之一` });
        }
      }
    }
    if (item.sourceKind === 'exam' || item.sourceKind === 'demo') {
      issues.push({ path: `${p}.sourceKind`, message: `导入时不允许声明 sourceKind=${item.sourceKind}`, fix: 'AI/用户导入的题目请使用 ai 或 user；真题请使用专门的“真题与套卷”录入并填写来源' });
    }
    if (isStr(item.source) && /(真题|年.*(考研|全国|数学一)|数学一.*年)/.test(item.source) && !opts.requireAiSchema) {
      warnings.push(`第 ${i + 1} 题来源“${item.source}”可能声称真题；请确认你有权使用该材料，且来源真实。`);
    }
    if (opts.requireAiSchema && isStr(item.source) && /(真题|数学一.*年|年.*数学一)/.test(item.source)) {
      issues.push({ path: `${p}.source`, message: 'AI 生成题不得伪称为真题或教材原题', fix: '把来源改为“AI 生成（未人工核验）”' });
    }
    const knowledgeIds = asStringArray(item.knowledgeIds);
    if (knowledgeIds.length === 0) {
      warnings.push(`第 ${i + 1} 题没有关联知识点（knowledgeIds 为空），导入后可在题目编辑中补充。`);
    }
    const difficulty = isInt(item.difficulty) && item.difficulty >= 1 && item.difficulty <= 5 ? item.difficulty : 2;
    if (item.difficulty !== undefined && difficulty !== item.difficulty) {
      warnings.push(`第 ${i + 1} 题 difficulty 不在 1–5，已按 ${difficulty} 处理。`);
    }
    const estimatedMinutes = isNum(item.estimatedMinutes) && item.estimatedMinutes > 0 ? Math.round(item.estimatedMinutes) : 5;
    const commonErrors = asStringArray(item.commonErrors);
    const aiGenerated = opts.defaultSourceKind === 'ai' || item.aiGenerated === true || item.sourceKind === 'ai';
    const verifyStatus: VerifyStatus = 'pending';
    if (item.verifyStatus === 'verified') {
      warnings.push(`第 ${i + 1} 题声明 verifyStatus=verified；导入时统一重置为“待核验”，请人工复核后再手动改为已核验。`);
    }
    const sourceKind: 'user' | 'ai' = aiGenerated ? 'ai' : 'user';
    const source = isStr(item.source) && item.source.trim() ? item.source.trim() : aiGenerated ? 'AI 生成（未人工核验）' : opts.defaultSource || '用户导入';

    if (issues.length === before && isStr(stem) && answer && isStr(item.solution)) {
      drafts.push({
        stem: stem.trim(),
        type: type as QuestionType,
        sourceKind,
        source,
        year: isInt(item.year) ? item.year : undefined,
        questionNo: isStr(item.questionNo) ? item.questionNo : undefined,
        knowledgeIds,
        difficulty,
        estimatedMinutes,
        options,
        answer,
        solution: item.solution,
        steps: asStringArray(item.steps),
        commonErrors,
        conditions: isStr(item.conditions) ? item.conditions : undefined,
        verifyStatus,
        aiGenerated,
        aiModel: isStr(item.aiModel) ? item.aiModel : undefined,
        hints,
        hintsAiGenerated: item.hintsAiGenerated === true || aiGenerated,
        verificationMethod: isStr(item.verificationMethod) ? item.verificationMethod : undefined,
        ambiguity: isStr(item.ambiguity) ? item.ambiguity : undefined,
        title: isStr(item.title) ? item.title : undefined,
        variantOf: isStr(item.variantOf) ? item.variantOf : undefined,
        tags: asStringArray(item.tags),
        warnings: [],
      });
    }
  });

  return { drafts, issues, warnings, valid: issues.length === 0 && drafts.length > 0, schemaVersion };
}

export function questionDraftToQuestion(d: ImportQuestionDraft, id: string, now: number = Date.now()): Question {
  return {
    id,
    title: d.title,
    stem: d.stem,
    type: d.type,
    sourceKind: d.sourceKind,
    source: d.source,
    year: d.year,
    questionNo: d.questionNo,
    knowledgeIds: d.knowledgeIds,
    difficulty: d.difficulty,
    estimatedMinutes: d.estimatedMinutes,
    options: d.options,
    answer: d.answer,
    solution: d.solution,
    steps: d.steps,
    commonErrors: d.commonErrors,
    conditions: d.conditions,
    verifyStatus: 'pending',
    aiGenerated: d.aiGenerated,
    aiModel: d.aiModel,
    hints: d.hints,
    hintsAiGenerated: d.hintsAiGenerated,
    verificationMethod: d.verificationMethod,
    ambiguity: d.ambiguity,
    variantOf: d.variantOf,
    tags: d.tags,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

// 重复检测：按规范化题干 + 类型
export function dedupeKey(q: { stem: string; type: string }): string {
  return `${q.type}::${q.stem.replace(/\s+/g, '').replace(/[，。；：、]/g, '').toLowerCase()}`;
}

// ───────────── AI 图片解析结果校验 ─────────────
export interface ImageAnalysisDraft {
  schemaVersion: string;
  /** 根据图片实际内容判断的类型（note / mistake / mixed） */
  imageKind: ImageKind;
  summary: string;
  stuckPoints: { title: string; detail: string; evidence?: string }[];
  knowledgeSummary: { title: string; points: string[]; formulas?: string[]; conditions?: string[] }[];
  problems: {
    stem: string;
    type: QuestionType;
    knowledgeIds: string[];
    method: string;
    note: string;
    answer?: string;
    solution?: string;
    difficulty?: number;
    estimatedMinutes?: number;
  }[];
  errorCauses: ErrorCause[];
  nextActions: string[];
  uncertainties: string[];
  warnings: string[];
}

export function parseImageAnalysis(raw: unknown): { ok: boolean; issues: ValidationIssue[]; value?: ImageAnalysisDraft } {
  const issues: ValidationIssue[] = [];
  const warnings: string[] = [];
  if (!isObj(raw)) {
    return { ok: false, issues: [{ path: '$', message: '解析结果必须是 JSON 对象', fix: '请完整粘贴 AI 返回的 JSON' }] };
  }
  if (raw.schemaVersion !== AI_IMAGE_SCHEMA_VERSION) {
    issues.push({ path: '$.schemaVersion', message: `schemaVersion 应为 "${AI_IMAGE_SCHEMA_VERSION}"`, fix: '保留提示词中的 schemaVersion 原值' });
  }
  const summary = raw.summary;
  if (!isStr(summary) || !summary.trim()) issues.push({ path: '$.summary', message: 'summary 必须是非空字符串', fix: '用 1–3 句话概括这张图片中的学习内容' });
  const stuckPointsRaw = Array.isArray(raw.stuckPoints) ? raw.stuckPoints : [];
  if (!Array.isArray(raw.stuckPoints)) issues.push({ path: '$.stuckPoints', message: 'stuckPoints 必须是数组', fix: '没有卡点时用 []，不要省略' });
  const stuckPoints = stuckPointsRaw.flatMap((s, i) => {
    if (!isObj(s) || !isStr(s.title) || !isStr(s.detail)) {
      issues.push({ path: `$.stuckPoints[${i}]`, message: '每个卡点必须包含字符串 title 和 detail', fix: '例如 {"title":"分部积分选 u/dv","detail":"...","evidence":"..."}' });
      return [];
    }
    return [{ title: s.title, detail: s.detail, evidence: isStr(s.evidence) ? s.evidence : undefined }];
  });
  const ksRaw = Array.isArray(raw.knowledgeSummary) ? raw.knowledgeSummary : [];
  if (!Array.isArray(raw.knowledgeSummary)) issues.push({ path: '$.knowledgeSummary', message: 'knowledgeSummary 必须是数组', fix: '没有知识点总结时用 []' });
  const knowledgeSummary = ksRaw.flatMap((k, i) => {
    if (!isObj(k) || !isStr(k.title) || !Array.isArray(k.points) || !k.points.every(isStr)) {
      issues.push({ path: `$.knowledgeSummary[${i}]`, message: '每条知识点总结必须包含字符串 title 和字符串数组 points', fix: '例如 {"title":"不定积分","points":["..."],"formulas":["..."]}' });
      return [];
    }
    return [{
      title: k.title,
      points: k.points as string[],
      formulas: Array.isArray(k.formulas) ? (k.formulas as unknown[]).filter(isStr) : undefined,
      conditions: Array.isArray(k.conditions) ? (k.conditions as unknown[]).filter(isStr) : undefined,
    }];
  });
  const probsRaw = Array.isArray(raw.problems) ? raw.problems : [];
  if (!Array.isArray(raw.problems)) issues.push({ path: '$.problems', message: 'problems 必须是数组', fix: '没有可归纳的题目时用 []' });
  const problems = probsRaw.flatMap((p, i) => {
    if (!isObj(p) || !isStr(p.stem) || !isStr(p.method) || !isStr(p.note)) {
      issues.push({ path: `$.problems[${i}]`, message: '每道题必须包含字符串 stem、method、note', fix: '例如 {"stem":"...","type":"fill","knowledgeIds":["gs-int-indefinite"],"method":"...","note":"..."}' });
      return [];
    }
    const type = isStr(p.type) && QUESTION_TYPES.includes(p.type as QuestionType) ? (p.type as QuestionType) : 'fill';
    return [{
      stem: p.stem,
      type,
      knowledgeIds: asStringArray(p.knowledgeIds),
      method: p.method,
      note: p.note,
      answer: isStr(p.answer) ? p.answer : undefined,
      solution: isStr(p.solution) ? p.solution : undefined,
      difficulty: isInt(p.difficulty) && p.difficulty >= 1 && p.difficulty <= 5 ? p.difficulty : undefined,
      estimatedMinutes: isNum(p.estimatedMinutes) && p.estimatedMinutes > 0 ? Math.round(p.estimatedMinutes) : undefined,
    }];
  });
  const errorCauses = (Array.isArray(raw.errorCauses) ? raw.errorCauses : []).filter(
    (c): c is ErrorCause => isStr(c) && (ERROR_CAUSES as readonly string[]).includes(c),
  );
  if (Array.isArray(raw.errorCauses) && errorCauses.length !== raw.errorCauses.length) {
    warnings.push('部分 errorCauses 不在预设错因列表中，已忽略；请手动在错因记录中选择。');
  }
  const nextActions = asStringArray(raw.nextActions);
  const uncertainties = asStringArray(raw.uncertainties);
  // 图片类型：优先使用模型按图片内容判断的 imageKind；旧版本/旧提示词没有该字段时按内容推断
  let imageKind: ImageKind;
  if (raw.imageKind === 'note' || raw.imageKind === 'mistake' || raw.imageKind === 'mixed') {
    imageKind = raw.imageKind;
  } else {
    const looksLikeMistake =
      (Array.isArray(raw.errorCauses) && raw.errorCauses.length > 0) ||
      stuckPoints.length > 0 ||
      (problems.length > 0 && /错|误|批改|订正|卡住|不会|卡在/.test(String(summary)));
    imageKind = looksLikeMistake ? 'mistake' : 'note';
    warnings.push(`图片没有提供 imageKind，已按内容推断为“${imageKind === 'note' ? '学习笔记' : '错题'}”。`);
  }
  // 硬性要求：学习笔记不生成“卡住的部分”与“错因”
  let effectiveStuck = stuckPoints;
  let effectiveErrorCauses = errorCauses;
  if (imageKind === 'note') {
    if (stuckPoints.length > 0) {
      warnings.push('图片判定为学习笔记：已忽略 stuckPoints（笔记不生成“卡住的部分”）。');
      effectiveStuck = [];
    }
    if (errorCauses.length > 0) {
      warnings.push('图片判定为学习笔记：已忽略 errorCauses（笔记不记录错因）。');
      effectiveErrorCauses = [];
    }
  } else if (stuckPoints.length === 0) {
    warnings.push('未识别到明确的卡点；可手动补充。');
  }
  if (issues.length === 0) {
    return {
      ok: true,
      issues,
      value: {
        schemaVersion: AI_IMAGE_SCHEMA_VERSION,
        imageKind,
        summary: summary as string,
        stuckPoints: effectiveStuck,
        knowledgeSummary,
        problems,
        errorCauses: effectiveErrorCauses,
        nextActions,
        uncertainties,
        warnings,
      },
    };
  }
  return { ok: false, issues };
}

// ───────────── AI 批改结果校验 ─────────────
export interface GradingDraft {
  clearIssues: string[];
  possibleIssues: string[];
  unverifiable: string[];
  summary: string;
}

export function parseGrading(raw: unknown): { ok: boolean; issues: ValidationIssue[]; value?: GradingDraft } {
  const issues: ValidationIssue[] = [];
  if (!isObj(raw)) {
    return { ok: false, issues: [{ path: '$', message: '批改结果必须是 JSON 对象', fix: '请完整粘贴 AI 返回的 JSON' }] };
  }
  if (raw.schemaVersion !== AI_GRADING_SCHEMA_VERSION) {
    issues.push({ path: '$.schemaVersion', message: `schemaVersion 应为 "${AI_GRADING_SCHEMA_VERSION}"`, fix: '保留提示词中的 schemaVersion 原值' });
  }
  for (const key of ['clearIssues', 'possibleIssues', 'unverifiable'] as const) {
    if (!Array.isArray(raw[key]) || !(raw[key] as unknown[]).every(isStr)) {
      issues.push({ path: `$.${key}`, message: `${key} 必须是字符串数组`, fix: '没有内容时用 []，不要省略' });
    }
  }
  if (!isStr(raw.summary) || !raw.summary.trim()) {
    issues.push({ path: '$.summary', message: 'summary 必须是非空字符串', fix: '用一句话概括批改结论' });
  }
  if (issues.length === 0) {
    return {
      ok: true,
      issues,
      value: {
        clearIssues: raw.clearIssues as string[],
        possibleIssues: raw.possibleIssues as string[],
        unverifiable: raw.unverifiable as string[],
        summary: raw.summary as string,
      },
    };
  }
  return { ok: false, issues };
}

export { VERIFY_STATUSES_LIST, AI_FLAGS, NOTE_KINDS, TASK_TYPES };
