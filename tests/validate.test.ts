import { describe, expect, it } from 'vitest';
import { splitMath, neutralizeExternalText } from '../src/lib/sanitize';
import { parseGrading, parseImageAnalysis, parseQuestionImport, validateBackupFile } from '../src/lib/validate';
import { AI_GRADING_SCHEMA_VERSION, AI_IMAGE_SCHEMA_VERSION, AI_QUESTIONS_SCHEMA_VERSION, BACKUP_FORMAT } from '../src/types';

describe('文本与公式拆分', () => {
  it('拆分行内/块级公式与纯文本', () => {
    const segs = splitMath('求 $\\int x dx$ 与 $$a^2+b^2$$ 的值');
    expect(segs.map((s) => s.type)).toEqual(['text', 'math', 'text', 'math', 'text']);
    expect(segs[1]).toMatchObject({ type: 'math', display: false, value: '\\int x dx' });
    expect(segs[3]).toMatchObject({ type: 'math', display: true, value: 'a^2+b^2' });
  });

  it('不完整或危险内容作为纯文本/移除协议', () => {
    expect(splitMath('<script>alert(1)</script>')[0]).toEqual({ type: 'text', value: '<script>alert(1)</script>' });
    expect(neutralizeExternalText('javascript:alert(1)')).toContain('已移除链接协议');
  });
});

describe('题目 JSON 导入校验', () => {
  const valid = {
    schemaVersion: AI_QUESTIONS_SCHEMA_VERSION,
    questions: [{
      stem: '求 $\\int_0^1 x dx$', type: 'fill', sourceKind: 'ai', source: 'AI 生成（未人工核验）',
      answer: { kind: 'numeric', value: 0.5, decimals: 2 }, solution: '1/2', hints: { level1: '定积分' },
      verifyStatus: 'verified',
    }],
  };

  it('合法题目通过校验，验证状态重置为待核验', () => {
    const r = parseQuestionImport(valid, { requireAiSchema: true, defaultSourceKind: 'ai', forbidExamClaim: true });
    expect(r.valid).toBe(true);
    expect(r.drafts).toHaveLength(1);
    expect(r.drafts[0].verifyStatus).toBe('pending');
    expect(r.drafts[0].aiGenerated).toBe(true);
    expect(r.warnings.join(' ')).toContain('待核验');
  });

  it('字段错误会给出路径与修复建议', () => {
    const r = parseQuestionImport({ schemaVersion: AI_QUESTIONS_SCHEMA_VERSION, questions: [{ stem: '', type: 'x', answer: { kind: 'numeric', value: '1' }, solution: '' }] });
    expect(r.valid).toBe(false);
    const paths = r.issues.map((i) => i.path);
    expect(paths).toContain('$.questions[0].stem');
    expect(paths).toContain('$.questions[0].type');
    expect(paths).toContain('$.questions[0].solution');
    expect(r.issues.every((i) => !!i.fix)).toBe(true);
  });

  it('数值题必须提供 tolerance 或 decimals', () => {
    const r = parseQuestionImport({ schemaVersion: AI_QUESTIONS_SCHEMA_VERSION, questions: [{ stem: 's', type: 'fill', answer: { kind: 'numeric', value: 0.5 }, solution: 'x' }] });
    expect(r.valid).toBe(false);
    expect(r.issues.some((i) => i.path.endsWith('.answer'))).toBe(true);
  });

  it('单选题答案必须在选项中', () => {
    const r = parseQuestionImport({ questions: [{ stem: 's', type: 'single', options: [{ key: 'A', text: '1' }, { key: 'B', text: '2' }], answer: { kind: 'single', value: 'C' }, solution: 'x' }] });
    expect(r.valid).toBe(false);
    expect(r.issues.some((i) => i.path.endsWith('.answer.value'))).toBe(true);
  });

  it('AI 题不得声称真题来源或声明 exam/demo 来源', () => {
    const r = parseQuestionImport({
      schemaVersion: AI_QUESTIONS_SCHEMA_VERSION,
      questions: [{ stem: 's', type: 'fill', sourceKind: 'ai', source: '2024 年数学一真题', answer: { kind: 'exact', value: '1' }, solution: 'x' }],
    }, { requireAiSchema: true, forbidExamClaim: true });
    expect(r.valid).toBe(false);
    expect(r.issues.some((i) => i.path.endsWith('.source'))).toBe(true);
  });

  it('AI 模式要求 schemaVersion；题目数量与空数组校验', () => {
    expect(parseQuestionImport({ questions: [] }, { requireAiSchema: true }).valid).toBe(false);
    const r = parseQuestionImport({ schemaVersion: 'wrong', questions: [] }, { requireAiSchema: true });
    expect(r.issues.some((i) => i.path === '$.schemaVersion')).toBe(true);
    const tooMany = parseQuestionImport({ questions: Array.from({ length: 3 }, () => ({ stem: 's', type: 'fill', answer: { kind: 'exact', value: '1' }, solution: 'x' })) }, { maxQuestions: 2 });
    expect(tooMany.valid).toBe(false);
  });
});

describe('图片解析与批改结果校验', () => {
  it('图片解析结构校验通过', () => {
    const r = parseImageAnalysis({
      schemaVersion: AI_IMAGE_SCHEMA_VERSION,
      summary: '今天学了不定积分',
      stuckPoints: [{ title: '分部积分选 u', detail: '不知道 u 选谁' }],
      knowledgeSummary: [{ title: '不定积分', points: ['原函数'], formulas: ['∫u dv=uv−∫v du'] }],
      problems: [{ stem: '求 ∫x e^x dx', type: 'fill', knowledgeIds: ['gs-int-indefinite'], method: '分部积分', note: '注意 +C' }],
      errorCauses: ['不会选择方法'],
      nextActions: ['做 3 道分部积分题'],
      uncertainties: ['手写符号不清'],
    });
    expect(r.ok).toBe(true);
    expect(r.value?.stuckPoints).toHaveLength(1);
  });

  it('图片解析缺字段时返回错误', () => {
    const r = parseImageAnalysis({ schemaVersion: 'x', summary: '', stuckPoints: [{ title: 'a' }], knowledgeSummary: [{ title: 'k', points: 'not-array' }], problems: [] });
    expect(r.ok).toBe(false);
    expect(r.issues.length).toBeGreaterThan(0);
  });

  it('批改结果必须包含三类问题数组', () => {
    const ok = parseGrading({ schemaVersion: AI_GRADING_SCHEMA_VERSION, clearIssues: [], possibleIssues: [], unverifiable: ['过程未展示'], summary: '需补充步骤' });
    expect(ok.ok).toBe(true);
    const bad = parseGrading({ schemaVersion: AI_GRADING_SCHEMA_VERSION, clearIssues: 'x', summary: '' });
    expect(bad.ok).toBe(false);
  });
});

describe('备份文件校验', () => {
  it('合法备份通过，未知集合与错误版本被拒绝', () => {
    const good = validateBackupFile({ format: BACKUP_FORMAT, schemaVersion: 1, exportedAt: new Date().toISOString(), app: 'x', data: { notes: [{ id: 'n1', title: 't', content: 'c' }] } });
    expect(good.ok).toBe(true);
    const bad = validateBackupFile({ format: BACKUP_FORMAT, schemaVersion: 99, app: 'x', data: { mystery: [] } });
    expect(bad.ok).toBe(false);
    expect(bad.issues.map((i) => i.path)).toContain('$.schemaVersion');
    expect(bad.issues.map((i) => i.path)).toContain('$.data.mystery');
    expect(validateBackupFile({ format: 'other' }).ok).toBe(false);
  });
});
