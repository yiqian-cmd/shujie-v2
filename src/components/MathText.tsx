import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { splitMath } from '../lib/sanitize';

/**
 * 安全的数学文本渲染：
 * - 文本片段由 React 作为纯文本节点渲染（自动转义，不使用 dangerouslySetInnerHTML）；
 * - 公式片段交给 KaTeX（trust:false, strict:'ignore'），输出由 KaTeX 自身转义；
 * - 行内公式过长时允许换行/滚动，块级公式放入可横向滚动容器，避免撑破布局。
 */
export function MathText({ text, className }: { text: string; className?: string }) {
  const segments = useMemo(() => splitMath(text ?? ''), [text]);
  if (!text) return null;
  return (
    <span className={`math-text ${className ?? ''}`}>
      {segments.map((seg, i) => {
        if (seg.type === 'text') {
          // 保留换行，文本由 React 自动转义
          return (
            <React.Fragment key={i}>
              {seg.value.split('\n').map((line, j, arr) => (
                <React.Fragment key={j}>
                  {line}
                  {j < arr.length - 1 ? <br /> : null}
                </React.Fragment>
              ))}
            </React.Fragment>
          );
        }
        let html = '';
        try {
          html = katex.renderToString(seg.value, {
            displayMode: seg.display,
            throwOnError: false,
            strict: 'ignore',
            trust: false,
            output: 'htmlAndMathml',
          });
        } catch {
          html = '';
        }
        if (!html) {
          return (
            <code key={i} className="katex-error">
              {seg.display ? `$$${seg.value}$$` : `$${seg.value}$`}
            </code>
          );
        }
        if (seg.display) {
          return (
            <span key={i} className="math-block" role="math" aria-label={seg.value}>
              <span dangerouslySetInnerHTML={{ __html: html }} />
            </span>
          );
        }
        return <span key={i} className="math-inline" role="math" aria-label={seg.value} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </span>
  );
}

/** 纯公式渲染（LaTeX 预览用）；空内容返回提示 */
export function MathPreview({ latex, display = true }: { latex: string; display?: boolean }) {
  const html = useMemo(() => {
    if (!latex.trim()) return '';
    try {
      return katex.renderToString(latex, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, output: 'htmlAndMathml' });
    } catch (e) {
      return '';
    }
  }, [latex, display]);
  if (!latex.trim()) return <p className="muted small mb0">输入 LaTeX 后在此预览。</p>;
  if (!html) return <p className="katex-error small">无法渲染这段 LaTeX，请检查括号与命令。</p>;
  return (
    <div className={display ? 'math-block' : 'math-inline'} role="math" aria-label={latex}>
      <span dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
