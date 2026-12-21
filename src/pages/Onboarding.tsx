import React, { useState } from 'react';
import { useApp } from '../state/store';
import { todayStr, addDaysStr, daysUntil, formatDateShort } from '../lib/date';
import type { Profile, SelfAssessment } from '../types';
import { SELF_ASSESSMENT_LABEL } from '../types';

function defaultExamDate(): string {
  // 仅给一个“约一年后”的初始日期，不声称是官方考试日期；用户必须自行核对并修改。
  const today = todayStr();
  const d = addDaysStr(today, 300);
  return d;
}

export function Onboarding() {
  const { data, setProfile, saveKnowledge, toast } = useApp();
  const chapters = data.knowledge.filter((k) => !k.parentId && !k.deletedAt);
  const [examDate, setExamDate] = useState(defaultExamDate());
  const [dailyMinutes, setDailyMinutes] = useState(120);
  const [weeklyDays, setWeeklyDays] = useState(6);
  const [selfAssessment, setSelfAssessment] = useState<SelfAssessment>('skipped');
  const [learned, setLearned] = useState<string[]>([]);
  const [material, setMaterial] = useState('');
  const [targetScore, setTargetScore] = useState('');
  const [needsFoundation, setNeedsFoundation] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const now = Date.now();
      const profile: Profile = {
        examType: 'math1',
        examDate,
        dailyMinutes: Math.max(15, Math.min(720, Math.round(dailyMinutes))),
        weeklyDays: Math.max(1, Math.min(7, Math.round(weeklyDays))),
        selfAssessment,
        learnedChapterIds: learned,
        material: material.trim(),
        targetScore: targetScore.trim() === '' ? null : Number(targetScore),
        needsFoundation,
        paused: false,
        pauseNote: '',
        phase: 'auto',
        createdAt: now,
        updatedAt: now,
      };
      await setProfile(profile);
      // 把已学章节对应节点状态设为“已学但不熟”（不自动判为掌握）
      for (const chId of learned) {
        const ch = data.knowledge.find((k) => k.id === chId);
        if (ch && ch.status === 'unlearned') {
          await saveKnowledge({ ...ch, status: 'learned_unfamiliar', updatedAt: now });
        }
      }
      toast('ok', '备考档案已建立。可在“计划与档案”中随时修改。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '24px 0' }}>
      <h1>先建立备考档案</h1>
      <p className="muted">
        这些信息用于安排每日任务与复习节奏，不会用于“预测分数”。所有数据只保存在当前浏览器（IndexedDB）。
        你可以跳过自评直接使用，之后随时修改。
      </p>
      <div className="card stack">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="ob-exam">目标考试日期</label>
            <input id="ob-exam" type="date" className="input" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
            <span className="field-hint">请依据官方公告核对。当前是占位日期（{formatDateShort(examDate)}，约 {daysUntil(examDate)} 天后），不代表官方考试安排。</span>
          </div>
          <div className="field">
            <label htmlFor="ob-type">考试类型</label>
            <input id="ob-type" className="input" value="数学一（固定）" disabled />
          </div>
          <div className="field">
            <label htmlFor="ob-min">每天可用学习时间（分钟）</label>
            <input id="ob-min" type="number" min={15} max={720} step={15} className="input" value={dailyMinutes} onChange={(e) => setDailyMinutes(Number(e.target.value))} />
            <span className="field-hint">用于估算任务量，可在忙碌日或之后修改。</span>
          </div>
          <div className="field">
            <label htmlFor="ob-days">每周可学习天数</label>
            <select id="ob-days" className="select" value={weeklyDays} onChange={(e) => setWeeklyDays(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{d} 天</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ob-self">基础自评（可跳过）</label>
            <select id="ob-self" className="select" value={selfAssessment} onChange={(e) => setSelfAssessment(e.target.value as SelfAssessment)}>
              {(Object.keys(SELF_ASSESSMENT_LABEL) as SelfAssessment[]).map((k) => <option key={k} value={k}>{SELF_ASSESSMENT_LABEL[k]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ob-material">当前教材/课程（可选）</label>
            <input id="ob-material" className="input" value={material} placeholder="例如：某老师基础班 + 同济高数" onChange={(e) => setMaterial(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ob-score">目标分数（可选）</label>
            <input id="ob-score" type="number" min={0} max={150} className="input" value={targetScore} placeholder="0–150" onChange={(e) => setTargetScore(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <span className="field-label">已学章节（可多选；只用于初始状态，不代表已掌握）</span>
          <div className="check-list" style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}>
            {chapters.map((ch) => (
              <label key={ch.id} className="check">
                <input
                  type="checkbox"
                  checked={learned.includes(ch.id)}
                  onChange={(e) => setLearned((prev) => (e.target.checked ? [...prev, ch.id] : prev.filter((x) => x !== ch.id)))}
                />
                {ch.title}
              </label>
            ))}
          </div>
          <span className="field-hint">章节为项目内置分类示例，不是已核验的官方考纲；知识树中每个节点都标注“考纲待核对”。</span>
        </div>
        <label className="check">
          <input type="checkbox" checked={needsFoundation} onChange={(e) => setNeedsFoundation(e.target.checked)} />
          需要补充前置基础（如极限、导数、积分的基本运算）
        </label>
        <div className="notice info">
          <strong>说明：</strong>跳过自评不影响使用。所有知识点的初始状态为“未学”，需要你通过做题记录逐步更新；应用不会仅凭一道题就标为“完全掌握”。
        </div>
        <div className="row">
          <button className="btn primary" onClick={submit} disabled={saving || !examDate}>{saving ? '正在保存…' : '保存并进入工作台'}</button>
          <button className="btn ghost" onClick={() => { setSelfAssessment('skipped'); setLearned([]); setNeedsFoundation(false); setMaterial(''); setTargetScore(''); }}>清空自评与已学章节</button>
        </div>
      </div>
    </div>
  );
}
