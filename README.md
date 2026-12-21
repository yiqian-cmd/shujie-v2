# 数阶 · 数学一备考工作台

面向“准备用一年时间备战考研数学一”学生的本地优先学习工作台。它不是静态介绍页，而是一个可长期使用、数据保存在本机、核心流程可实际操作的网页应用。

核心学习闭环：

**知识点诊断 → 今日计划 → 独立做题 → 分级提示 → 答案与过程核对 → 错因记录 → 间隔重做 → 变式训练 → 周复盘 → 真题与套卷训练**

本轮新增 **“拍照解析”**：上传学习笔记/做题过程照片，保存到本机；配置支持图片输入的模型后解析“卡住的部分”、总结知识点并归纳题目；无 API 时提供“复制提示词 → 其他 AI → 粘贴 JSON”的完整流程。

- 技术栈：React 18 + TypeScript + Vite 5 + KaTeX + IndexedDB（idb）
- 数据：核心数据存 IndexedDB；localStorage 只保存主题偏好与用户主动选择保存的 API Key
- 部署：纯静态，支持 GitHub Pages 等子路径部署；不依赖打开页面时从 CDN 加载核心资源
- 无需登录、无需付费 API 即可使用全部核心学习流程

![今日学习工作台](docs/screenshots/03-home-tasks.png)
![做题工作台](docs/screenshots/05-practice-hint1.png)
![拍照解析](docs/screenshots/14-photos.png)
![手机界面](docs/screenshots/18-mobile-practice.png)

---

## 1. 快速开始

环境要求：Node.js ≥ 18（推荐 20/22），npm ≥ 9。

```bash
cd shujie
npm install
npm run dev        # 开发服务器 http://127.0.0.1:5173/
npm run build      # 类型检查 + 生产构建，输出到 dist/
npm run preview    # 预览生产构建 http://127.0.0.1:4173/
npm test           # 运行单元测试与 IndexedDB 集成测试（37 个用例）
```

> 说明：`npm run build` 使用 `tsc -b && vite build`。若你的环境与本次构建环境类似（Windows 受限沙箱禁止 esbuild 启动子进程），可用 `npm run build:node`（`node scripts/build.mjs`，通过 Vite JS API 构建）。这**不是**普通用户的必需步骤，仅作为兼容方案。

首次打开：

1. 进入“先建立备考档案”，填写目标考试日期（初始值是占位日期，**必须按官方公告核对**）、每天可用时间等，可跳过自评。
2. 首页点击“按「标准日」补齐今日任务”，或直接打开内置演示题。
3. 做题：先写答案，再按需展开第 1–4 级提示；完成后“完成并核对”，记录作答状态、错因并安排复习。
4. 刷新页面：题目草稿、计时状态、任务、作答、复习安排都会保留。

内置示例：

- 9 道内置演示题（高数 / 线代 / 概率统计，明确标注“内置演示题（非真题）”），答案与关键步骤已人工推导
- 4 张公式卡（泰勒公式、分部积分、全概率公式、特征值与迹/行列式关系）
- 三大板块、25 个章节、约 50 个初始知识点（**只是初始化分类，不是已核验的官方考纲**）
- 1 张“今天学到不定积分”的内置示例解析卡（含图片、卡点、知识点总结、2 道归纳题）

---

## 2. 目录结构

```
shujie/
├─ index.html                  页面入口（首帧前应用主题偏好）
├─ vite.config.ts              Vite 配置（base 默认 ./，可用 VITE_BASE 指定子路径）
├─ vitest.config.mjs           测试配置
├─ public/
│  ├─ favicon.svg
│  └─ samples/                 示例 JSON（题目导入 / 图片解析结果）
├─ scripts/
│  ├─ build.mjs                兼容性构建脚本（Vite JS API）
│  ├─ serve.mjs                零依赖静态预览服务器
│  └─ smoke.mjs                无依赖 CDP 冒烟测试（用本机 Edge/Chrome 无头模式跑核心流程并截图）
├─ server/
│  └─ proxy.mjs                可选 CORS 转发代理（不保存 Key）
├─ src/
│  ├─ main.tsx / App.tsx       入口与外壳（侧边栏、手机底部导航、主题）
│  ├─ styles.css               全局样式（浅色/深色、响应式、打印）
│  ├─ types.ts                 全部数据类型与枚举
│  ├─ data/
│  │  ├─ knowledgeSeed.ts      知识树初始数据（可配置数据，不在组件中硬编码）
│  │  ├─ questionSeed.ts       9 道内置演示题
│  │  ├─ formulaSeed.ts        4 张公式卡
│  │  └─ demoNote.ts           内置示例笔记图片（SVG）
│  ├─ db/
│  │  ├─ db.ts                 IndexedDB schema（15 个 store）与读写封装
│  │  └─ repo.ts               业务读写与软删除
│  ├─ lib/
│  │  ├─ date.ts               本地日期工具
│  │  ├─ sanitize.ts           公式/文本拆分（不执行/不注入 HTML）
│  │  ├─ grade.ts              单选/数值/固定文本判定；独立做对口径
│  │  ├─ schedule.ts           间隔调度（可解释）
│  │  ├─ plan.ts               今日任务生成（标准日/忙碌日/自定义）
│  │  ├─ timer.ts              计时口径与刷新恢复
│  │  ├─ validate.ts           备份/题目/图片解析/批改 JSON 校验
│  │  ├─ backup.ts             导出、恢复、选择性导入
│  │  └─ seed.ts               首次写入示例数据
│  ├─ ai/
│  │  ├─ client.ts             OpenAI 兼容调用（超时、重试、取消、CORS 错误说明）
│  │  └─ prompts.ts            出题/批改/图片解析/变式提示词
│  ├─ state/
│  │  ├─ store.tsx             全局数据状态与保存
│  │  ├─ router.tsx            hash 路由
│  │  └─ useNow.ts
│  ├─ components/              MathText(KaTeX)、Modal、Toasts、ImageUpload、FinishModal、AiGradingPanel、Badges
│  └─ pages/                   Onboarding、Home、Knowledge、Practice、Review、Formulas、History、Notes、
│                              Photos、Import、AiSettings、Papers、Stats、Data、SettingsPage、Help
├─ tests/                      5 个测试文件、37 个用例
├─ docs/
│  ├─ backup-format.md         导出/导入格式与字段说明
│  ├─ ai-schemas.md            AI 结构化 JSON Schema 与示例
│  ├─ test-plan.md             核心流程测试说明与验收对照
│  ├─ feature-status.md        已实现 / 需配置 API / 未实现 清单
│  └─ screenshots/             冒烟测试截图
└─ README.md
```

---

## 3. 构建与部署（含 GitHub Pages 子路径）

### 3.1 本地构建

```bash
npm run build
npm run preview
```

`vite.config.ts` 默认 `base: './'`，相对资源路径适合放在任意子路径。如果希望使用绝对子路径（GitHub Pages 项目页推荐）：

```bash
# Linux / macOS
VITE_BASE=/你的仓库名/ npm run build
# 或
npm run build -- --base=/你的仓库名/
```

PowerShell：

```powershell
$env:VITE_BASE = "/shujie/"; npm run build
```

构建脚本 `scripts/build.mjs` 同样支持：

```bash
node scripts/build.mjs --base=/shujie/ --outDir=dist
```

### 3.2 部署到 GitHub Pages

项目已内置 GitHub Actions 工作流 `.github/workflows/deploy.yml`：推送到 `main` 后自动安装依赖、运行测试、类型检查、按仓库名计算子路径并构建发布，无需手动构建或上传 `dist/`。

首次部署步骤（建仓库 → Settings → Pages → Source 选 GitHub Actions → 推送 → 等 Actions 完成）见 **[docs/deploy.md](docs/deploy.md)**。其中也包含 Netlify Drop、Cloudflare Pages、自建 Nginx 与“只在本机使用”的完整说明。

- `.nojekyll` 已包含在项目中（会复制到 `dist/`），避免以下划线开头的资源被 Jekyll 忽略。
- 本应用使用 hash 路由（`#/home` 等），无需服务器端 rewrite；刷新任意页面都能正常打开。
- 学习数据保存在各自浏览器的 IndexedDB 中，不会上传到 GitHub 或任何托管平台。

### 3.3 其它静态托管

任何能托管静态文件的平台（Netlify、Vercel、Cloudflare Pages、对象存储、内网 Nginx）都可以直接部署 `dist/`。如果部署在子路径，务必设置正确的 `base`。

### 3.4 字体与依赖打包

- KaTeX 的 CSS 与全部字体（woff2/woff/ttf）由 Vite 打包进 `dist/assets/`，不依赖 CDN。
- 界面字体使用系统字体栈（`Noto Sans SC / PingFang SC / Microsoft YaHei / system-ui`），不加载远程字体。
- 应用加载后不请求任何第三方脚本或样式。

---

## 4. 示例数据

| 数据 | 数量 | 位置 | 说明 |
| --- | --- | --- | --- |
| 内置演示题 | 9 | `src/data/questionSeed.ts` | 覆盖高数（极限、不定积分、定积分、条件极值）、线代（特征值、行列式）、概率（全概率、数字特征、正态分布）；全部标注“内置演示题（非真题）”、待核验 |
| 公式卡 | 4 | `src/data/formulaSeed.ts` | 含名称、适用条件、结论、常见误用、例子、反例/条件缺失问题与主动回忆练习 |
| 知识树 | 3 板块 / 25 章 / 约 50 知识点 | `src/data/knowledgeSeed.ts` | 初始分类示例；每节点含“考纲版本 / 来源 / 核验状态”，默认“待核对” |
| 图片解析示例卡 | 1 | `src/data/demoNote.ts` + `src/lib/seed.ts` | “今天学到不定积分（分部积分卡点）”，含卡点、知识点总结、2 道归纳题 |
| 题目导入示例 | 1 个文件 | `public/samples/question-import-sample.json` | 2 道不定积分题，可在“题库与导入 → JSON 导入”中载入 |
| 图片解析示例 | 1 个文件 | `public/samples/ai-image-analysis-sample.json` | 对应内置示例笔记，可在“拍照解析”的无 API 流程中载入体验 |

示例题答案核对（人工推导，仍建议自行复核）：

1. $\lim_{x\to0}\frac{\ln(1+x)-x+x^2/2}{x^3}=\frac13$（泰勒展开到 $x^3$）
2. $\int xe^x dx=(x-1)e^x+C$（分部积分）
3. 特征值 $1,3$（$|\lambda I-A|=(\lambda-2)^2-1$）
4. 三阶行列式 $=-3$（按第一行展开）
5. 全概率 $P=\frac35\cdot\frac46+\frac25\cdot\frac36=\frac35$
6. 泊松分布 $E(X^2)=\lambda+\lambda^2$，选 C
7. 条件极值最大值为 $5$，在 $(1,2)$ 取得（拉格朗日乘数法 / 柯西不等式）
8. $X\sim N(2,4)$ 时 $P(X\le4)=\Phi(1)$，选 A（注意 $\sigma=2$）
9. $\int_{-1}^{1}(x^3+\sqrt{1-x^2})dx=\frac{\pi}{2}$（奇函数 + 上半圆面积）

> 这些是**内置演示题**，不是历年真题，也没有引用任何未授权题库。

---

## 5. 数据导入导出格式

### 5.1 完整备份（导出/恢复/选择性导入）

```json
{
  "format": "shujie.backup",
  "schemaVersion": 1,
  "exportedAt": "2026-12-20T08:00:00.000Z",
  "app": "数阶 · 数学一备考工作台",
  "includesImages": false,
  "data": {
    "profile": { "...": "备考档案" },
    "settings": { "...": "设置（不含 API Key）" },
    "knowledge": [ "...知识树节点" ],
    "questions": [ "...题目" ],
    "attempts": [ "...作答" ],
    "reviews": [ "...复习项" ],
    "tasks": [ "...任务" ],
    "formulas": [ "...公式卡" ],
    "notes": [ "...笔记" ],
    "imageCards": [ "...图片解析卡" ],
    "images": [ "...图片（仅勾选包含图片时）" ],
    "papers": [ "...套卷" ],
    "exams": [ "...套卷作答记录" ],
    "weekly": [ "...周复盘" ]
  }
}
```

- 导出时**不包含 API Key**：Key 不在任何 IndexedDB store 中；导出逻辑还会剔除 `settings.apiKey` 之类的字段。
- 恢复前自动下载一份当前数据的备份（不含图片），校验失败不修改任何现有数据。
- 恢复可选“合并”（按 id 覆盖同 id 记录，保留本地其他记录）或“替换”（先清空所选集合再导入），并可勾选要导入的集合。
- 被删除的记录仍保留在数据中（带 `deletedAt`），导出会包含它们，因此恢复也能找回回收站内容。
- 完整字段说明见 [docs/backup-format.md](docs/backup-format.md)。

### 5.2 题目 JSON 导入（用户 / AI 粘贴）

```json
{
  "schemaVersion": "shujie.ai.questions.v1",
  "questions": [
    {
      "title": "示例：分部积分",
      "stem": "求不定积分 $\\int x e^x\\,dx$。",
      "type": "fill",
      "sourceKind": "user",
      "source": "用户导入示例（非真题）",
      "knowledgeIds": ["gs-int-indefinite"],
      "difficulty": 1,
      "estimatedMinutes": 3,
      "answer": { "kind": "exact", "value": "(x-1)e^x+C" },
      "solution": "取 u=x，dv=e^x dx …",
      "steps": ["…"],
      "commonErrors": ["漏写 C"],
      "conditions": "…",
      "hints": { "level1": "…", "level2": "…", "level3": "…", "level4": "…" },
      "verificationMethod": "求导验证",
      "ambiguity": "无明显歧义",
      "verifyStatus": "pending"
    }
  ]
}
```

- 导入前先校验并预览；字段错误会给出 `路径`、`问题`、`修复建议`；**校验失败或导入出错不覆盖已有数据**。
- 导入的题目一律重置为“待核验”；`sourceKind` 只允许 `user` 或 `ai`；AI 模式禁止声称真题来源。
- 重复题（按规范化题干 + 题型）会先提示，选择“合并”（仅补充缺失提示/错因/知识点，不覆盖原题干与答案）或“保留副本”。
- 详细结构见 [docs/ai-schemas.md](docs/ai-schemas.md)。

### 5.3 图片解析 JSON（拍照解析）

```json
{
  "schemaVersion": "shujie.ai.image-analysis.v1",
  "summary": "…",
  "stuckPoints": [{ "title": "…", "detail": "…", "evidence": "…" }],
  "knowledgeSummary": [{ "title": "…", "points": ["…"], "formulas": ["…"], "conditions": ["…"] }],
  "problems": [{ "stem": "…", "type": "fill", "knowledgeIds": ["gs-int-indefinite"], "method": "…", "note": "…", "answer": "…", "solution": "…" }],
  "errorCauses": ["不会选择方法"],
  "nextActions": ["…"],
  "uncertainties": ["…"]
}
```

### 5.4 批改 JSON（AI 批改辅助）

```json
{
  "schemaVersion": "shujie.ai.grading.v1",
  "clearIssues": ["…"],
  "possibleIssues": ["…"],
  "unverifiable": ["…"],
  "summary": "…"
}
```

---

## 6. 功能状态（严格区分）

### 6.1 已实现，无需 API

- **备考档案**：考试类型（数学一）、目标日期、每天时间、每周天数、基础自评（可跳过）、已学章节、教材/课程、目标分数、前置基础；可修改；可请假/暂停；不预测分数。
- **今日任务**：倒计时、当前阶段（自动/手动）、标准日 / 忙碌日 / 自定义、任务勾选、上移/下移、编辑、延期、跳过并记录原因；过去未完成任务单独列出（移到今天/延期/跳过，不自动堆积）；到期复习题、薄弱知识点、继续上次学习；复习积压时自动减少新任务；任务生成只“补齐”不覆盖。
- **知识树**：三板块、可编辑章节与知识点、学习状态、概念定理、适用条件、用户笔记、下一步行动、考纲版本/来源/核验状态、关联题目/错因/训练记录；支持添加/回收站；单题不会自动判为“完全掌握”（需 2 道以上不同题，综合题要求包含综合题）。
- **做题工作台**：单选/填空/解答/文本；LaTeX 输入与 KaTeX 预览；纸笔图片上传并保存（明确“仅保存图片，不自动批改”）；计时器（开始/暂停/恢复/重置；有效学习时间与总经过时间口径清楚；刷新恢复）；专注模式；离开未保存提示；四级分级提示（主动逐级展开、记录级别、禁用“独立完成”）；完整解答默认隐藏；单选/数值（精度或容差）/固定文本（规范化严格比较）判定；开放题自评 + 逐步骤核对；“答案形式不同，待确认”。
- **作答与错题**：每次作答独立保存；5 种作答状态；“看解析后理解”不计独立做对；12 种错因多选；自动/手动收录不熟练题；收藏；用时过长标记。
- **复习调度**：可解释、可修改的间隔（默认 1/3/7/14/30 天；基础题、综合题、公式回忆使用不同序列）；按独立程度、提示、错误、重做表现、超时调整；手动改期；到期/未来/全部；积压提醒；原题重做、同知识点不同题、变式题入口、公式卡辨析。
- **公式主动回忆**：名称、条件、结论、常见误用、例子、反例；写公式 / 补条件 / 判断 / 选方法 / 找错；先隐藏结论；公式回忆与做题掌握分开记录。
- **拍照解析（本轮新增）**：拍照/选图保存本机；解析卡点、知识点总结、题目归纳；写入知识点笔记、个人易错清单；把归纳题导入为“AI 图片解析归纳（未人工核验）”题目；无 API 流程（复制提示词 / 粘贴 JSON / 载入示例）；也支持手动填写解析结果。
- **题库与导入**：题目管理/搜索/编辑/核验状态/问题标记；用户 JSON 导入（校验、预览、错误修复建议、重复题处理、失败不改旧数据）；编辑题干/答案保留旧版本，作答记录保留版本号。
- **笔记与历史**：六类笔记、LaTeX、搜索、分页；历史作答不限 30 条、分页；题目版本信息。
- **数据安全**：完整 JSON 导出（可含图片）、完整恢复、选择性导入、格式版本、导入前备份提示与自动备份、删除确认、回收站/软删除、存储失败提示、存储容量显示。
- **基础统计与周复盘**：计划与实际投入、任务完成、首次独立正确率（排除被标记问题的 AI 题；按来源分开）、提示依赖、典型题用时、高频错因、到期复习量、重复犯错知识点、原题会做变式不会（需变式记录与“所属原题”关联）、样本不足提示；周复盘草稿可编辑。
- **真题与套卷**：用户自行录入真题/套卷；单题训练、按知识点训练、保留原顺序整卷、自定义套卷；时长/总分/结构说明可配置（不写死）；记录每题用时、首次答案、最终答案、是否修改、是否跳题、完成状态、自评分与依据；未提交进度刷新可恢复。

### 6.2 需要配置 API 才能使用（AI 是增强，不是前提）

- **AI 专项出题 / 变式题生成**（OpenAI 兼容接口）。未配置时可复制提示词到其他 AI，再把返回 JSON 粘贴回来校验导入。
- **AI 批改辅助**（分为“可以明确指出 / 可能存在问题 / 暂时无法确认”；可保存用户纠正；明确不是官方阅卷）。
- **拍照解析的“直接请求”**：需要 Base URL、模型名、API Key，并主动勾选“模型支持图片输入”。未配置时**仅保存图片，不自动识别/批改**。
- **AI 设置**：测试连接、超时、失败重试（0–3 次）、Key 默认不持久保存（勾选后才存 localStorage，并提示风险）、CORS 说明、自部署代理示例。请求层支持 `AbortSignal`。

### 6.3 暂未实现 / 已知限制

- 图片自动 OCR / 视觉识别：未配置视觉模型时不识别；配置后也是发送到用户自己的模型服务，结果需人工核验。
- 离线应用能力（Service Worker / PWA）：未实现。
- 跨设备同步：未实现（导出/恢复是迁移方式）。
- 数学表达式等价判断：未实现（只做确定性判定，其他返回待确认）。
- 官方阅卷式评分：未实现（开放题自评 + 逐步骤核对；AI 批改仅辅助）。
- AI 请求的界面级“取消”按钮：请求层支持 AbortSignal 与超时，但页面按钮尚未接入取消。
- AI 补提示的一键生成按钮：提示词构造函数存在，界面主要支持手动补充提示。
- 套卷界面级计时中断恢复：未提交进度可刷新恢复，但刷新期间的时间仍计入套卷总用时（按时间戳结算）。
- 拍照解析不会自动改写某次作答的错因记录（可写入笔记与易错清单、导入题目）。
- 考纲完整性：初始章节只是示例，未核验官方考纲。
- 限时训练的硬性到点锁定：未实现（记录用时并提示“用时过长”）。
- 独立的“概念卡”刷题界面：未实现（通过知识树笔记与公式卡承载）。

更细的对照表见 [docs/feature-status.md](docs/feature-status.md)。

---

## 7. 数据备份与恢复

- **备份**：数据管理 → 导出完整 JSON。建议每周一次；需要图片时勾选“同时导出图片”（文件更大）。
- **恢复**：数据管理 → 选择备份文件 → 校验 → 预览 → 选择集合与合并/替换 → 确认。恢复前会自动下载当前数据备份（不含图片）。
- **清空测试数据**：数据管理 → 清空测试数据（软删除，可恢复；作答与套卷记录、图片保留）。
- **回收站**：数据管理 → 回收站，可恢复或永久删除。
- **换设备**：旧设备导出（含图片）→ 新设备打开应用 → 选择备份文件导入。
- **浏览器数据**：清理浏览器数据、无痕/隐私模式可能导致 IndexedDB 数据丢失；请勿在无痕窗口长期使用。首次加载会尝试申请持久存储。
- **API Key**：默认只在内存中；只有用户主动勾选“在本机保存”才写入 localStorage；不写入日志、导出文件、学习数据或源码。设置页可一键清除本机保存的 Key。

---

## 8. 测试说明

### 8.1 自动化测试

```bash
npm test
```

共 37 个用例：

- `tests/grade.test.ts`：单选、数值（精度/容差/有限解析）、固定文本、开放题、规范化。
- `tests/schedule.test.ts`：独立进阶、看解析重置、看提示保持、反复错不延长、手动改期、间隔解析、错题收录。
- `tests/timer.test.ts`：有效/经过/暂停口径、序列化恢复、运行中刷新、重复暂停/继续。
- `tests/validate.test.ts`：文本与公式拆分、题目 JSON 校验（字段、数量、答案结构、单选选项、AI 来源约束）、图片解析校验、批改校验、备份校验。
- `tests/integration.test.ts`（fake-indexeddb）：首次种子数据、标准日/忙碌日任务、复习积压、两次作答分别保留、看解析不计独立完成、导出不含 Key、清空后恢复、恢复失败不写旧数据、题目修改保留版本。

### 8.2 浏览器冒烟测试

```bash
npm run build
npm run serve          # 或 npm run preview；默认 http://127.0.0.1:4173/
npm run smoke -- --url=http://127.0.0.1:4173/
```

`scripts/smoke.mjs` 使用本机 Edge/Chrome 无头模式（通过 CDP，无第三方依赖）自动执行并截图到 `docs/screenshots/`：

首次引导 → 建档 → 生成今日任务 → 打开不定积分示例 → 计时/填答案/展开 1–2 级提示 → 暂停后刷新验证恢复 → 查看完整解析后“独立完成”被禁用 → 记录错因并保存 → 历史 1 条 → 同一题再做一次保留 2 条 → 复习队列 → 公式卡 → 知识树 → 拍照解析页无 API 提示 → 非法 JSON 导入不写入 → 统计 → 数据管理 → 手机宽度（底部导航、无横向溢出）。

本次实际运行结果：**19 个检查点全部通过，控制台无错误/无日志输出**（含图片上传保存到本机并新建解析卡）。截图见 `docs/screenshots/`。

### 8.3 人工验收清单（对应需求 A–I）

详细步骤见 [docs/test-plan.md](docs/test-plan.md)。其中自动化已覆盖 A（部分）、B、C、D（恢复失败路径）、G、F（手机宽度无溢出）；E（浏览器下载/文件选择恢复）、I（真实 Key 不进入导出）、AI 失败场景建议按文档手动走一遍。

---

## 9. 需要人工核验的部分

- **目标考试日期**：初始日期只是占位（当前日期 + 300 天），请依据官方公告修改。
- **考纲与章节**：初始知识树只是分类示例，不代表已核验的官方考纲；请自行填写“考纲版本 / 来源”并核对后改为“已核验”。
- **内置演示题**：答案与关键步骤已人工推导，但仍建议自行复核；它们不是真题。
- **真题与套卷**：考试时长、题量、分值必须依据官方信息填写；应用不写死。
- **AI 生成题与 AI 解析/批改**：默认“未人工核验/待核验”，可能包含错误、条件缺失、多解未说明等；请人工核对并标记问题。
- **图片解析结果**：手写识别可能有误，请核对“需要人工确认”的部分。
- **跨设备/长期保存**：请定期导出备份，不要把浏览器存储当作唯一副本。

---

## 10. 可选：CORS 代理

浏览器直连模型服务时，若服务不允许跨域，会提示“网络请求失败（CORS）”。应用内“AI 设置”给出了说明与自部署代理方案。项目附带一个不保存 Key 的最小代理：

```bash
UPSTREAM=https://api.example.com node server/proxy.mjs
# 然后把 AI 设置里的 Base URL 填为 http://127.0.0.1:8787/v1
```

代理只监听 `127.0.0.1`，只转发 `/v1/...` 或 `/chat/completions`，Key 由浏览器在请求头中提供、代理原样转发，不写入源码或日志。若应用部署在公网 HTTPS 页面，页面无法请求本机 http 代理，需把代理部署到 HTTPS 地址或使用支持 CORS 的服务。

---

## 11. 许可与素材

- 代码为本项目原创实现；参考了用户提供参考产品的“每日任务/卡片/历史/复习/设置/导入导出”产品思路，未复制其文字与视觉素材。
- 数学公式渲染使用 [KaTeX](https://katex.org/)（MIT）。
- 内置示例题、公式卡、知识树分类与示例笔记图片均为本项目编写/绘制，未使用未授权题库或教材扫描件。
