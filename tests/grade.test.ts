import { describe, expect, it } from 'vitest';
import { autoGradeAnswer, normalizeExact, parseNumeric, numericTolerance } from '../src/lib/grade';

describe('单选/数值/文本判定', () => {
  it('单选题严格比较字母', () => {
    const q = { type: 'single' as const, answer: { kind: 'single' as const, value: 'A' } };
    expect(autoGradeAnswer(q, 'a').autoGrade).toBe('correct');
    expect(autoGradeAnswer(q, 'B').autoGrade).toBe('incorrect');
    expect(autoGradeAnswer(q, '').autoGrade).toBe('na');
  });

  it('数值题按小数位精度判定', () => {
    const q = { type: 'fill' as const, answer: { kind: 'numeric' as const, value: 1 / 3, decimals: 4 } };
    expect(autoGradeAnswer(q, '0.3333').autoGrade).toBe('correct');
    expect(autoGradeAnswer(q, '1/3').autoGrade).toBe('correct');
    expect(autoGradeAnswer(q, '0.333').autoGrade).toBe('incorrect');
    expect(autoGradeAnswer(q, '约等于三分之一').autoGrade).toBe('pending');
  });

  it('数值解析支持有限形式，不支持表达式', () => {
    expect(parseNumeric('1,234.5')).toBe(1234.5);
    expect(parseNumeric('-3')).toBe(-3);
    expect(parseNumeric('50%')).toBe(0.5);
    expect(parseNumeric('3/4')).toBe(0.75);
    expect(parseNumeric('sqrt(9)')).toBe(3);
    expect(parseNumeric('sin(1)')).toBeNull();
    expect(parseNumeric('1/0')).toBeNull();
  });

  it('容差判定', () => {
    const q = { type: 'fill' as const, answer: { kind: 'numeric' as const, value: Math.PI / 2, tolerance: 0.0005 } };
    expect(numericTolerance(q.answer)).toBe(0.0005);
    expect(autoGradeAnswer(q, '1.5708').autoGrade).toBe('correct');
    expect(autoGradeAnswer(q, '1.57').autoGrade).toBe('incorrect');
  });

  it('开放题不自动判分', () => {
    const q = { type: 'solution' as const, answer: { kind: 'open' as const, reference: '最大值为 5' } };
    const r = autoGradeAnswer(q, '最大值为 5');
    expect(r.autoGrade).toBe('self');
    expect(r.verdict).toBe('pending');
  });

  it('固定文本规范化：忽略空格、大小写与定界符；不做数学等价推断', () => {
    const q = { type: 'fill' as const, answer: { kind: 'exact' as const, value: '(x-1)e^x+C' } };
    expect(autoGradeAnswer(q, ' (x-1)e^x + C ').autoGrade).toBe('correct');
    expect(autoGradeAnswer(q, '$ (x-1)e^x+C $').autoGrade).toBe('correct');
    expect(autoGradeAnswer(q, 'e^x(x-1)+C').autoGrade).toBe('incorrect');
    expect(normalizeExact('（x−1）e^x+C。')).toBe('(x-1)e^x+c');
  });
});
