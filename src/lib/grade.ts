import type { AnswerSpec, Attempt, AutoGrade, Question } from '../types';

export interface GradeResult {
  autoGrade: AutoGrade;
  verdict: 'correct' | 'incorrect' | 'pending';
  note: string;
}

// 数值规范化：支持 1,234.5、科学计数法、分数 a/b、百分数、常见常数 pi/π、sqrt 形式仅作有限支持
export function parseNumeric(input: string): number | null {
  let s = (input ?? '').trim();
  if (!s) return null;
  s = s.replace(/\s+/g, '').replace(/,/g, '');
  // 全角符号
  s = s.replace(/[＋]/g, '+').replace(/[－−]/g, '-').replace(/[×]/g, '*').replace(/[÷]/g, '/');
  s = s.replace(/π/g, 'PI').replace(/\\pi/g, 'PI');
  if (/^[+-]?\d+(\.\d+)?%$/.test(s)) return Number(s.slice(0, -1)) / 100;
  // 分数 a/b（仅纯数字）
  const frac = s.match(/^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/);
  if (frac) {
    const den = Number(frac[2]);
    if (den === 0) return null;
    return Number(frac[1]) / den;
  }
  // 简单常数组合：a*pi/b、pi/a、a*pi
  const piRe = /^([+-]?\d+(?:\.\d+)?)?\*?PI(?:\/([+-]?\d+(?:\.\d+)?))?$/;
  const pm = s.match(piRe);
  if (pm) {
    const a = pm[1] ? Number(pm[1]) : 1;
    const b = pm[2] ? Number(pm[2]) : 1;
    if (b === 0) return null;
    return (a * Math.PI) / b;
  }
  const sqrtRe = /^sqrt\(([^()]+)\)$/;
  const sm = s.match(sqrtRe);
  if (sm) {
    const inner = parseNumeric(sm[1]);
    return inner === null || inner < 0 ? null : Math.sqrt(inner);
  }
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function normalizeExact(input: string): string {
  return (input ?? '')
    .trim()
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/^\$|\$$/g, '')
    .replace(/^\\\(|\\\)$/g, '')
    .replace(/^\\\[|\\\]$/g, '')
    .replace(/\s+/g, '')
    .replace(/，/g, ',')
    .replace(/；/g, ';')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/−/g, '-')
    .replace(/[。.]$/g, '')
    .toLowerCase();
}

export function numericTolerance(spec: Extract<AnswerSpec, { kind: 'numeric' }>): number {
  if (typeof spec.tolerance === 'number') return spec.tolerance;
  if (typeof spec.decimals === 'number') return 0.5 * Math.pow(10, -spec.decimals) + 1e-12;
  return 1e-6 * Math.max(1, Math.abs(spec.value));
}

/**
 * 自动判定：
 * - single: 严格比较选项字母；
 * - numeric: 用户答案必须能解析为数值，按题目定义的 tolerance / decimals 比较；
 * - exact: 规范化后严格比较（不做“数学等价”推断）；
 * - open: 交给自评/步骤核对。
 * 任何无法安全判定的情况返回 pending（待人工确认），绝不猜测。
 */
export function autoGradeAnswer(question: Pick<Question, 'type' | 'answer'>, userAnswer: string): GradeResult {
  const answer = question.answer;
  if (answer.kind === 'open') {
    return { autoGrade: 'self', verdict: 'pending', note: '开放解答：不自动判定，请自评并逐步骤核对' };
  }
  const raw = (userAnswer ?? '').trim();
  if (!raw) {
    return { autoGrade: 'na', verdict: 'pending', note: '未填写答案' };
  }
  if (answer.kind === 'single') {
    const u = raw.toUpperCase().replace(/[^A-Z]/g, '');
    const c = answer.value.toUpperCase().trim();
    if (!u) return { autoGrade: 'pending', verdict: 'pending', note: '无法识别选项，请填写 A/B/C/D 或选择选项' };
    return u === c
      ? { autoGrade: 'correct', verdict: 'correct', note: `选项 ${u} 与标准答案一致` }
      : { autoGrade: 'incorrect', verdict: 'incorrect', note: `你选择了 ${u}，标准答案为 ${c}` };
  }
  if (answer.kind === 'numeric') {
    const n = parseNumeric(raw);
    if (n === null) {
      return { autoGrade: 'pending', verdict: 'pending', note: '无法解析为数值（支持小数、分数 a/b、百分数、aπ/b、sqrt(x) 等有限形式），请改为数值或人工确认' };
    }
    const tol = numericTolerance(answer);
    if (Math.abs(n - answer.value) <= tol + 1e-12) {
      return { autoGrade: 'correct', verdict: 'correct', note: `数值在容差 ${tol.toExponential(2)} 内（标准值 ${answer.value}）` };
    }
    return { autoGrade: 'incorrect', verdict: 'incorrect', note: `你的数值 ${n} 与标准值 ${answer.value} 相差超过容差 ${tol.toExponential(2)}` };
  }
  // exact
  const ok = normalizeExact(raw) === normalizeExact(answer.value);
  return ok
    ? { autoGrade: 'correct', verdict: 'correct', note: '规范化后与标准文本一致' }
    : { autoGrade: 'incorrect', verdict: 'incorrect', note: '与标准文本不一致；若为等价形式请使用“答案形式不同，待确认”' };
}

// 数据来源对统计的影响：AI 题被标记问题后不计入可靠正确率
export function isReliableQuestion(q: Pick<Question, 'aiFlag' | 'verifyStatus' | 'sourceKind'>): boolean {
  if (q.aiFlag) return false;
  if (q.sourceKind === 'ai' && q.verifyStatus === 'unverified') return true; // 未标记问题的 AI 题仍可统计，但会单列
  return true;
}

/**
 * 是否算“独立做对”：
 * - 必须未使用提示、未看完整解析、非超时、作答状态为独立完成；
 * - 单选/数值/固定文本：自动判定正确；
 * - 开放解答：自动判定为 self，此时以用户自评“正确”为准（应用不做自动阅卷，统计中会单列说明）；
 * - “看解析后理解”“猜对/过程不确定”“未完成”一律不算。
 */
export function isIndependentCorrectAttempt(a: Attempt): boolean {
  if (a.status !== 'independent' || a.hintLevelUsed > 0 || a.sawSolution || a.tooLong) return false;
  if (a.autoGrade === 'correct') return true;
  if (a.autoGrade === 'self' && a.selfVerdict === 'correct') return true;
  return false;
}
