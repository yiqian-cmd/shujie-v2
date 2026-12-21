import React, { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { useRouter } from '../state/router';
import { formatDateTime } from '../lib/date';
import { NOTE_KIND_LABEL, VERDICT_LABEL } from '../types';
import { Modal } from '../components/Modal';

export function Help() {
  const { data, toast } = useApp();
  const { navigate } = useRouter();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const notes = useMemo(() => {
    const list = data.notes.filter((n) => !n.deletedAt);
    if (!q) return [];
    return list
      .filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20);
  }, [data.notes, q]);
  const questions = useMemo(() => {
    if (!q) return [];
    return data.questions
      .filter((x) => !x.deletedAt && ((x.title ?? '').toLowerCase().includes(q) || x.stem.toLowerCase().includes(q)))
      .slice(0, 10);
  }, [data.questions, q]);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>使用说明与验收对照</h1>
          <p>本页说明运行方式、数据备份、已实现/需配置 API/未实现功能，以及核心流程测试方法。</p>
        </div>
      </div>

      <div className="card stack section">
        <h2>全局搜索</h2>
        <input className="input" placeholder="搜索笔记与题目（例如：不定积分、分部积分、全概率）" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="全局搜索" />
        {q ? (
          <div className="stack-sm mt8">
            <h3>笔记（{notes.length}）</h3>
            {notes.length === 0 ? <p className="small muted">没有匹配的笔记。</p> : notes.map((n) => (
              <div key={n.id} className="card flat">
                <div className="row-between">
                  <strong>{n.title}</strong>
                  <span className="badge">{NOTE_KIND_LABEL[n.kind]}</span>
                </div>
                <div className="small muted">{formatDateTime(n.updatedAt)}</div>
                <div className="small pre-wrap mt8">{n.content.slice(0, 220)}{n.content.length > 220 ? '…' : ''}</div>
              </div>
            ))}
            <h3>题目（{questions.length}）</h3>
            {questions.length === 0 ? <p className="small muted">没有匹配的题目。</p> : questions.map((x) => (
              <div key={x.id} className="row-between card flat">
                <span className="wrap-any">{x.title || x.stem.slice(0, 60)}</span>
                <button className="btn sm" onClick={() => navigate({ name: 'practice', questionId: x.id, mode: 'first' })}>打开</button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="card stack section">
        <h2>功能状态清单（严格区分）</h2>
        <h3>一、无需 API 即可使用的已实现功能</h3>
        <ul className="small">
          <li>首次备考档案：考试日期、每日时间、每周天数、基础自评（可跳过）、已学章节、教材/课程、目标分数、前置基础需求；可后续修改；可请假/暂停。</li>
          <li>今日任务：倒计时、当前阶段、标准日/忙碌日/自定义、任务勾选、排序、编辑、延期、跳过并记录原因；过去未完成任务单独列出，可移到今天/延期/跳过（不自动堆积）；到期复习题、薄弱知识点、继续上次学习；复习积压时自动减少新任务。</li>
          <li>任务编辑：点击任务“编辑”可修改标题、类型、预计用时、关联题目与知识点；关联题目后可直接进入做题。</li>
          <li>知识树：高数/线代/概率三板块，可编辑章节与知识点、学习状态、概念定理、适用条件、笔记、下一步行动、考纲版本/来源/核验状态；关联题目、错因与训练记录；支持添加/删除（回收站）。</li>
          <li>做题工作台：单选/填空/解答/文本；LaTeX 输入与 KaTeX 预览；纸笔图片上传并本地保存（明确标注“仅保存图片，不自动批改”）；计时器（开始/暂停/恢复/重置，记录有效学习时间与总经过时间，刷新恢复）；专注模式；离开未保存提示；四级分级提示（主动展开、记录级别）；完整解答隐藏；单选/数值/固定文本确定性判定；开放题自评与逐步骤核对；“答案形式不同，待确认”。</li>
          <li>作答与错题：每次作答独立保存（不覆盖）；5 种作答状态；“看解析后理解”不计为独立做对；12 种错因多选；自动/手动收录不熟练题；收藏；用时过长标记；每次作答独立记录。</li>
          <li>复习调度：可解释、可修改的间隔机制（默认 1/3/7/14/30 天，基础题/综合题/公式回忆不同序列）；按独立程度、提示使用、错误、重做表现、主观难度调整；手动改期；复习队列到期/未来/全部；积压提醒；原题重做、同知识点不同题、变式题、公式卡辨析入口。</li>
          <li>公式与定理主动回忆：名称、适用条件、结论、常见误用、例子、反例；写公式/补条件/判断/选择方法/找错误推导；先隐藏结论；公式回忆与做题掌握分开记录。</li>
          <li>拍照解析（本次新增）：拍照/选图保存到本机；记录卡点、知识点总结、题目归纳；解析结果可写入知识点笔记、个人易错清单、导入为题目（标记 AI 归纳/待核验）；无 API 时提供复制提示词/粘贴 JSON 流程；也支持手动填写解析结果。</li>
          <li>题库与导入：题目管理/搜索/编辑/核验状态/问题标记（AI 题被标记后不计入可靠正确率）；手动录入题目（无需 API/JSON）；用户 JSON 题目导入（带版本 schema、字段校验、错误修复建议、导入前预览、重复题合并/保留副本、失败不改旧数据）。</li>
          <li>笔记与历史：知识点/题目/方法/公式/易错/复盘笔记，LaTeX，搜索，分页；历史作答不限制 30 条，分页展示；题目修改保留版本信息，作答保留版本号。</li>
          <li>数据安全：完整 JSON 导出（可含图片）、完整恢复、选择性导入（按集合与合并/替换）、数据格式版本、导入前备份提示、删除确认、回收站/软删除、存储失败提示、存储容量显示。</li>
          <li>基础统计与周复盘：计划与实际投入、任务完成、首次独立正确率（排除被标记问题的 AI 题）、提示依赖、典型题用时、高频错因、到期复习量、重复犯错知识点、原题会做变式不会（需有变式记录）、按来源分开统计、样本不足提示；周复盘草稿可编辑。</li>
          <li>真题与套卷（第二阶段中已实现的基础版本）：用户自行录入真题/套卷；单题训练、按知识点训练、保留原顺序整卷、自定义套卷；可配置时长/总分/结构说明（不写死）；记录每题用时、首次答案、最终答案、是否修改、是否跳题、完成状态、自评分与依据；未提交进度刷新可恢复。</li>
        </ul>
        <h3>二、需要配置 API 后才能使用的功能</h3>
        <ul className="small">
          <li>AI 专项出题与变式题生成（OpenAI 兼容接口；也可无 API 粘贴 JSON 导入）。</li>
          <li>AI 批改辅助（分为可明确指出/可能存在问题/暂时无法确认；可保存用户纠正；不是官方阅卷）。</li>
          <li>AI 补充分级提示（当前界面提供提示词与 JSON 结构；未配置 API 时可手工补充提示）。</li>
          <li>拍照解析的“直接请求”：必须配置 Base URL、模型名、API Key，并主动勾选“模型支持图片输入”。未配置时仅保存图片，不自动识别/批改；可用无 API 流程（复制提示词→其他 AI→粘贴 JSON）。</li>
          <li>AI 设置：测试连接、超时、取消（当前请求层支持 AbortSignal；界面级取消按钮未做）、失败重试（0–3 次）、Key 默认不持久保存、CORS 说明与自部署代理示例。</li>
        </ul>
        <h3>三、暂未实现 / 已知限制</h3>
        <ul className="small">
          <li>图片自动 OCR / 视觉识别：未配置视觉模型时不识别；即使配置，也只是把图片发给用户自己的模型服务，结果需人工核验。</li>
          <li>离线应用能力（Service Worker / PWA 安装）：未实现；但核心功能不依赖 CDN，页面加载后可在断网下继续本地学习（刷新后需重新加载页面资源）。</li>
          <li>跨设备同步：未实现；请用导出/恢复 JSON 迁移。</li>
          <li>数学表达式等价判断：未实现；只做单选、数值（按精度/容差）、固定文本（规范化严格比较）判定，其他返回待确认/人工确认。</li>
          <li>官方阅卷式评分：未实现；开放题由用户自评/逐步骤核对，AI 批改仅辅助。</li>
          <li>AI 请求的界面级“取消”按钮：请求层已支持 AbortSignal 与超时，但页面按钮尚未接入取消。</li>
          <li>AI 补提示的一键生成按钮：提示词构造与校验函数已具备，界面目前主要支持手工补充；可通过“AI 专项训练”的提示词流程实现。</li>
          <li>套卷的界面级计时中断恢复：未提交进度保存在 IndexedDB（刷新可恢复），但套卷计时在切换/提交时按时间戳结算，刷新期间的时间仍计入套卷总用时。</li>
          <li>图片识别/批改后自动生成错因记录到作答：拍照解析可写入笔记和易错清单、导入题目，但不会自动改写某次作答的错因。</li>
          <li>考纲完整性：初始章节只是示例，未核验官方考纲；每个知识点需用户自行填写版本/来源并核对。</li>
          <li>“原题会做但变式不会”的统计需要题目显式填写“所属原题”；通过“从原题生成变式题”流程导入的题会自动关联，手动编辑的题可在题目编辑中选择。</li>
          <li>限时训练的严格自动计时：当前通过做题计时器记录并提示“用时过长”，没有硬性到点锁定作答。</li>
          <li>概念/定理条件回忆卡片：目前通过知识树笔记与公式卡实现，未做单独的“概念卡”刷题界面。</li>
        </ul>
      </div>

      <div className="card stack section">
        <h2>核心流程测试说明（验收对照）</h2>
        <ol className="small">
          <li><strong>A 无 API 闭环：</strong>首次进入建立档案 → 首页点“按标准日补齐今日任务” → 开始示例题（不定积分/极限）→ 展开第 1、2 级提示 → 填写答案 → “完成并核对”记录错因并保存 → 首页/复习队列看到到期或下次复习 → 刷新页面，作答、任务、复习项仍在。</li>
          <li><strong>B 同一题做两次：</strong>在作答保存后点“再做一次”，再次完成；历史作答中该题有两条独立记录，题目管理/统计中作答次数增加。</li>
          <li><strong>C 查看完整解析：</strong>做题时点击“查看完整解答”，再点“完成并核对”：作答状态中的“独立完成”变为不可选；即使保存，“首次独立正确率”不会把这次计入独立正确。</li>
          <li><strong>D JSON 导入失败：</strong>在“题库与导入 → JSON 导入”粘贴不合法/缺字段 JSON → 校验并预览显示字段错误 → 不点击导入；回到题目管理确认旧题数量与内容不变。也可在“数据管理”选择非备份 JSON 恢复，校验失败不修改数据。</li>
          <li><strong>E 导出→清空→导入：</strong>数据管理勾选“同时导出图片”→ 导出完整 JSON → 清空测试数据（软删除）→ 选择备份文件 → 预览中选择全部集合并确认恢复 → 题目、笔记、作答、任务、复习记录与图片恢复；验证后可再次导出备份。</li>
          <li><strong>F 长公式与手机：</strong>打开含长公式的示例（极限/分部积分/全概率），公式应位于可横向滚动容器内，不撑破主体；在手机宽度下底部导航出现，内容单列可读。</li>
          <li><strong>G 暂停与刷新计时：</strong>开始计时 → 暂停 → 刷新页面 → 计时仍为暂停状态、有效时间不归零；继续后继续累计；总经过时间包含暂停时段。计时状态按时间戳恢复，不重复累计。</li>
          <li><strong>H AI/网络失败：</strong>配置错误的 Base URL 或断网后请求 AI：页面显示错误（CORS/超时/鉴权等），本地作答、草稿与计时不受影响；可继续做题或改用粘贴 JSON。</li>
          <li><strong>I API Key：</strong>不勾选“在本机保存”时刷新后 Key 清空；导出 JSON 中搜索不到 Key；Key 不写入 console.log；项目源码中不包含任何真实 Key。</li>
        </ol>
      </div>

      <div className="card stack section">
        <h2>备份与恢复建议</h2>
        <ul className="small">
          <li>每周至少导出一次完整 JSON（含图片可更完整，但文件更大）；重要操作（恢复、清空）前先导出。</li>
          <li>清空测试数据是软删除，可在“数据管理 → 回收站”恢复；永久删除不可恢复。</li>
          <li>跨设备迁移：在旧设备导出（勾选包含图片），在新设备打开应用 → 数据管理 → 选择备份文件 → 合并或替换导入。</li>
          <li>浏览器清理数据、隐私模式或无痕窗口可能丢失 IndexedDB 数据；请勿在无痕窗口长期使用。</li>
        </ul>
      </div>
    </div>
  );
}
