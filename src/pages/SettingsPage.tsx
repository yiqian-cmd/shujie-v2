import React, { useEffect, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { todayStr, addDaysStr, daysUntil, formatDateShort, formatMinutes } from '../lib/date';
import { computePhase, PHASE_LABEL, type PhaseKey } from '../lib/plan';
import { DEFAULT_INTERVALS } from '../lib/schedule';
import { SELF_ASSESSMENT_LABEL, type Profile, type SelfAssessment, type TaskType, TASK_TYPE_LABEL } from '../types';
import { parseIntervals } from '../lib/schedule';
import { ConfirmDialog } from '../components/Modal';

export function SettingsPage() {
  const { data, setProfile, updateSettings, toast, saveKnowledge } = useApp();
  const { navigate } = useRouter();
  const profile = data.profile!;
  const [examDate, setExamDate] = useState(profile.examDate);
  const [dailyMinutes, setDailyMinutes] = useState(profile.dailyMinutes);
  const [weeklyDays, setWeeklyDays] = useState(profile.weeklyDays);
  const [selfAssessment, setSelfAssessment] = useState<SelfAssessment>(profile.selfAssessment);
  const [material, setMaterial] = useState(profile.material);
  const [targetScore, setTargetScore] = useState(profile.targetScore === null ? '' : String(profile.targetScore));
  const [needsFoundation, setNeedsFoundation] = useState(profile.needsFoundation);
  const [phase, setPhase] = useState<Profile['phase']>(profile.phase);
  const [learned, setLearned] = useState<string[]>(profile.learnedChapterIds);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseUntil, setPauseUntil] = useState(addDaysStr(todayStr(), 1));
  const [pauseNote, setPauseNote] = useState('');
  const [basic, setBasic] = useState(data.settings.intervals.basic.join(', '));
  const [comp, setComp] = useState(data.settings.intervals.comprehensive.join(', '));
  const [formula, setFormula] = useState(data.settings.intervals.formula.join(', '));
  const [customMinutes, setCustomMinutes] = useState(data.settings.customMinutes);
  const [customTypes, setCustomTypes] = useState<TaskType[]>(data.settings.customTypes);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setExamDate(profile.examDate);
    setDailyMinutes(profile.dailyMinutes);
    setWeeklyDays(profile.weeklyDays);
    setSelfAssessment(profile.selfAssessment);
    setMaterial(profile.material);
    setTargetScore(profile.targetScore === null ? '' : String(profile.targetScore));
    setNeedsFoundation(profile.needsFoundation);
    setPhase(profile.phase);
    setLearned(profile.learnedChapterIds);
  }, [profile]);

  const chapters = data.knowledge.filter((k) => !k.parentId && !k.deletedAt);

  const saveProfile = async () => {
    if (!examDate) {
      toast('warn', '请填写目标考试日期。');
      return;
    }
    const now = Date.now();
    const score = targetScore.trim() === '' ? null : Number(targetScore);
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 150)) {
      toast('warn', '目标分数应为 0–150 之间的数字（或留空）。');
      return;
    }
    const next: Profile = {
      ...profile,
      examDate,
      dailyMinutes: Math.max(15, Math.min(720, Math.round(dailyMinutes))),
      weeklyDays: Math.max(1, Math.min(7, Math.round(weeklyDays))),
      selfAssessment,
      material: material.trim(),
      targetScore: score,
      needsFoundation,
      phase,
      learnedChapterIds: learned,
      updatedAt: now,
    };
    await setProfile(next);
    // 新勾选的已学章节：仅把“未学”更新为“已学但不熟”，不自动提升为掌握
    for (const chId of learned) {
      const ch = data.knowledge.find((k) => k.id === chId);
      if (ch && ch.status === 'unlearned') await saveKnowledge({ ...ch, status: 'learned_unfamiliar', updatedAt: now });
    }
    toast('ok', '备考档案已更新。应用不会根据档案预测考试分数。');
  };

  const saveIntervals = async () => {
    const parse = (s: string) => parseIntervals(s);
    await updateSettings((s) => ({
      ...s,
      intervals: { basic: parse(basic), comprehensive: parse(comp), formula: parse(formula) },
      customMinutes: Math.max(10, Math.min(720, Math.round(customMinutes))),
      customTypes,
    }));
    setBasic(parse(basic).join(', '));
    setComp(parse(comp).join(', '));
    setFormula(parse(formula).join(', '));
    toast('ok', '复习间隔与自定义任务设置已保存。');
  };

  const pause = async () => {
    await setProfile({ ...profile, paused: true, pauseUntil, pauseNote: pauseNote.trim() || '暂停学习', updatedAt: Date.now() });
    setPauseOpen(false);
    toast('ok', `已暂停到 ${pauseUntil}。暂停期间不会自动生成新任务；到期复习仍会在复习队列显示，由你自行决定。`);
  };

  const resume = async () => {
    await setProfile({ ...profile, paused: false, pauseUntil: undefined, pauseNote: '', updatedAt: Date.now() });
    toast('ok', '已恢复学习计划。');
  };

  const phaseNow = computePhase(profile, todayStr());

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>计划与档案</h1>
          <p>修改备考档案、每日学习时间、阶段、复习间隔与自定义日设置。所有修改立即生效；不会根据档案或做题记录声称能准确预测考试成绩。</p>
        </div>
      </div>

      <div className="grid grid-2 section">
        <div className="card stack-sm">
          <h2>当前状态</h2>
          <div className="row">
            <span className="badge accent">考试类型：数学一</span>
            <span className={`badge ${profile.paused ? 'warn' : 'ok'}`}>{profile.paused ? '已暂停' : '学习进行中'}</span>
            <span className="badge">当前阶段：{PHASE_LABEL[phaseNow]}</span>
            <span className="badge">距考试 {daysUntil(profile.examDate)} 天</span>
          </div>
          {profile.paused ? (
            <div className="notice warn small">
              暂停至 {profile.pauseUntil || '手动恢复'}：{profile.pauseNote || '无备注'}。
              <button className="btn sm" style={{ marginLeft: 8 }} onClick={resume}>恢复学习</button>
            </div>
          ) : (
            <div className="row">
              <button className="btn" onClick={() => { setPauseUntil(addDaysStr(todayStr(), 1)); setPauseNote(''); setPauseOpen(true); }}>请假 / 暂停学习</button>
              <span className="small muted">暂停或请假不会自动把任务堆到第二天；恢复后你可以在首页重新生成任务。</span>
            </div>
          )}
          {profile.paused ? null : (
            <div className="row">
              <button className="btn" onClick={() => navigate({ name: 'home' })}>前往今日任务</button>
            </div>
          )}
        </div>
        <div className="card stack-sm">
          <h2>使用说明</h2>
          <p className="small muted mb0">
            阶段由目标日期自动划分（基础/强化/冲刺/考前），也可在下方手动指定。阶段只影响界面提示，不会自动保证复习进度或预测分数。
            需要调整复习节奏时，优先修改每日学习时间与复习间隔，并在首页选择“忙碌日”。
          </p>
        </div>
      </div>

      <div className="card stack section">
        <h2>备考档案</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="set-date">目标考试日期</label>
            <input id="set-date" type="date" className="input" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
            <span className="field-hint">请依据官方公告核对；应用内的初始日期只是占位。</span>
          </div>
          <div className="field">
            <label htmlFor="set-type">考试类型</label>
            <input id="set-type" className="input" value="数学一（固定）" disabled />
          </div>
          <div className="field">
            <label htmlFor="set-min">每天可用学习时间（分钟）</label>
            <input id="set-min" type="number" min={15} max={720} step={15} className="input" value={dailyMinutes} onChange={(e) => setDailyMinutes(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="set-days">每周可学习天数</label>
            <select id="set-days" className="select" value={weeklyDays} onChange={(e) => setWeeklyDays(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{d} 天</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="set-self">基础自评</label>
            <select id="set-self" className="select" value={selfAssessment} onChange={(e) => setSelfAssessment(e.target.value as SelfAssessment)}>
              {(Object.keys(SELF_ASSESSMENT_LABEL) as SelfAssessment[]).map((k) => <option key={k} value={k}>{SELF_ASSESSMENT_LABEL[k]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="set-phase">阶段（auto 为按日期自动）</label>
            <select id="set-phase" className="select" value={phase} onChange={(e) => setPhase(e.target.value as Profile['phase'])}>
              <option value="auto">自动（当前：{PHASE_LABEL[phaseNow]}）</option>
              <option value="foundation">基础阶段</option>
              <option value="strengthen">强化阶段</option>
              <option value="sprint">冲刺阶段</option>
              <option value="final">考前阶段</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="set-material">当前教材/课程（可选）</label>
            <input id="set-material" className="input" value={material} onChange={(e) => setMaterial(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="set-score">目标分数（可选，0–150）</label>
            <input id="set-score" type="number" min={0} max={150} className="input" value={targetScore} onChange={(e) => setTargetScore(e.target.value)} />
            <span className="field-hint">仅作为你的个人目标记录，应用不会据此预测成绩。</span>
          </div>
        </div>
        <div className="field">
          <span className="field-label">已学章节</span>
          <div className="check-list" style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}>
            {chapters.map((ch) => (
              <label key={ch.id} className="check">
                <input type="checkbox" checked={learned.includes(ch.id)} onChange={(e) => setLearned((prev) => (e.target.checked ? [...prev, ch.id] : prev.filter((x) => x !== ch.id)))} />
                {ch.title}
              </label>
            ))}
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={needsFoundation} onChange={(e) => setNeedsFoundation(e.target.checked)} />
          需要补充前置基础
        </label>
        <div className="row">
          <button className="btn primary" onClick={saveProfile}>保存档案</button>
        </div>
      </div>

      <div className="card stack section">
        <h2>复习间隔（初始策略，可修改）</h2>
        <p className="small muted">
          默认 1, 3, 7, 14, 30 天只是初始策略，不是数学学习的唯一科学标准。填写正整数、逗号分隔；程序会去重并升序排列。基础题重做、综合题重做与公式回忆使用不同序列。
        </p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="int-basic">基础题重做间隔（天）</label>
            <input id="int-basic" className="input mono" value={basic} onChange={(e) => setBasic(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="int-comp">综合题重做间隔（天）</label>
            <input id="int-comp" className="input mono" value={comp} onChange={(e) => setComp(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="int-formula">公式回忆间隔（天）</label>
            <input id="int-formula" className="input mono" value={formula} onChange={(e) => setFormula(e.target.value)} />
          </div>
        </div>
        <div className="row">
          <button className="btn primary" onClick={saveIntervals}>保存间隔设置</button>
          <button className="btn ghost" onClick={() => { setBasic(DEFAULT_INTERVALS.basic.join(', ')); setComp(DEFAULT_INTERVALS.comprehensive.join(', ')); setFormula(DEFAULT_INTERVALS.formula.join(', ')); }}>恢复默认值（保存后生效）</button>
        </div>
      </div>

      <div className="card stack section">
        <h2>自定义日默认设置</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="set-custom-min">新任务时间预算（分钟）</label>
            <input id="set-custom-min" type="number" min={10} max={720} className="input" value={customMinutes} onChange={(e) => setCustomMinutes(Number(e.target.value))} />
          </div>
        </div>
        <div className="field">
          <span className="field-label">默认包含的任务类型</span>
          <div className="check-list">
            {(Object.keys(TASK_TYPE_LABEL) as TaskType[]).map((t) => (
              <label key={t} className="check">
                <input type="checkbox" checked={customTypes.includes(t)} onChange={(e) => setCustomTypes((prev) => (e.target.checked ? [...prev, t] : prev.filter((x) => x !== t)))} />
                {TASK_TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </div>
        <div className="row">
          <button className="btn primary" onClick={saveIntervals}>保存自定义日设置</button>
        </div>
      </div>

      <div className="card stack section">
        <h2>危险操作</h2>
        <p className="small muted mb0">以下操作会清除当前备考档案，回到首次使用引导。题目、作答、笔记等数据不会删除；如需彻底清空测试数据，请到“数据管理”。</p>
        <div className="row">
          <button className="btn danger" onClick={() => setConfirmDelete(true)}>重置备考档案</button>
          <button className="btn" onClick={() => navigate({ name: 'data' })}>前往数据管理</button>
        </div>
      </div>

      {pauseOpen ? (
        <ConfirmDialog
          title="请假 / 暂停学习"
          message={
            <div className="stack-sm">
              <div className="field">
                <label htmlFor="pause-until">暂停至</label>
                <input id="pause-until" type="date" className="input" value={pauseUntil} min={todayStr()} onChange={(e) => setPauseUntil(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pause-note">请假/暂停原因（可选）</label>
                <textarea id="pause-note" className="textarea" rows={2} value={pauseNote} onChange={(e) => setPauseNote(e.target.value)} placeholder="例如：学校考试周、身体不适" />
              </div>
              <div className="tiny muted">暂停期间不会自动生成新任务；恢复后你可以重新安排漏学内容，应用不会把全部积压机械堆到第二天。</div>
            </div>
          }
          confirmLabel="确认暂停"
          onCancel={() => setPauseOpen(false)}
          onConfirm={pause}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="重置备考档案"
          message="确定清除当前备考档案并回到首次使用引导吗？题目、作答、笔记与复习数据会保留。"
          confirmLabel="重置档案"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await setProfile({
              ...profile,
              examType: 'math1',
              examDate: addDaysStr(todayStr(), 300),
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
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
            setConfirmDelete(false);
            toast('ok', '已重置备考档案。');
          }}
        />
      ) : null}
    </div>
  );
}
