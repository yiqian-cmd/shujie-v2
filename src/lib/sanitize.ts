// 数学文本解析辅助：
// 1. 将 LaTeX 定界符 \\(...\\)、\\[...\\]、$$...$$ 拆出，交给 KaTeX 渲染；
// 2. 其余文本一律作为纯文本节点交给 React 渲染，绝不使用 dangerouslySetInnerHTML 注入原文；
// 3. 渲染 KaTeX 时启用 trust:false，且只对解析出的公式片段渲染。

export type MathSegment =
  | { type: 'text'; value: string }
  | { type: 'math'; value: string; display: boolean };

const MATH_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;

export function splitMath(input: string): MathSegment[] {
  const out: MathSegment[] = [];
  if (!input) return out;
  let last = 0;
  let m: RegExpExecArray | null;
  MATH_RE.lastIndex = 0;
  while ((m = MATH_RE.exec(input)) !== null) {
    if (m.index > last) out.push({ type: 'text', value: input.slice(last, m.index) });
    const raw = m[0];
    if (raw.startsWith('$$')) {
      out.push({ type: 'math', value: raw.slice(2, -2).trim(), display: true });
    } else if (raw.startsWith('\\[')) {
      out.push({ type: 'math', value: raw.slice(2, -2).trim(), display: true });
    } else if (raw.startsWith('\\(')) {
      out.push({ type: 'math', value: raw.slice(2, -2).trim(), display: false });
    } else {
      out.push({ type: 'math', value: raw.slice(1, -1).trim(), display: false });
    }
    last = m.index + raw.length;
  }
  if (last < input.length) out.push({ type: 'text', value: input.slice(last) });
  return out;
}

// 从用户粘贴的 LaTeX 中提取公式主体（去掉 $$、$、\(...\)）
export function stripMathDelimiters(input: string): string {
  const s = input.trim();
  if (s.startsWith('$$') && s.endsWith('$$') && s.length >= 4) return s.slice(2, -2).trim();
  if (s.startsWith('$') && s.endsWith('$') && s.length >= 2) return s.slice(1, -1).trim();
  if (s.startsWith('\\(') && s.endsWith('\\)')) return s.slice(2, -2).trim();
  if (s.startsWith('\\[') && s.endsWith('\\]')) return s.slice(2, -2).trim();
  return s;
}

// 去除危险协议链接，并避免自动加载外部资源。仅用于展示“来源”等短文本时去掉 scheme。
export function neutralizeExternalText(input: string): string {
  return input.replace(/\b(javascript|data|vbscript|file):/gi, '[已移除链接协议]');
}
