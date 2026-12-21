# 数据导入导出格式（备份格式 v1）

## 1. 顶层结构

```json
{
  "format": "shujie.backup",
  "schemaVersion": 1,
  "exportedAt": "2026-12-20T08:00:00.000Z",
  "app": "数阶 · 数学一备考工作台",
  "includesImages": false,
  "data": { "...": "..." }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `format` | string | 固定为 `shujie.backup`；不匹配时拒绝导入 |
| `schemaVersion` | integer | 当前为 `1`；只接受 1（更高版本请用更新的应用打开） |
| `exportedAt` | string | ISO 时间 |
| `app` | string | 应用名 |
| `includesImages` | boolean | 导出时是否勾选“同时导出图片” |
| `data` | object | 各数据集合；集合名与下面的表对应 |

**不导出 API Key**：Key 不在任何 store 中；导出时还会剔除 `settings` 中任何 `apiKey` / `api_key` 字段，并在生成文件前检查是否出现 `"apiKey":` 字样。

## 2. 数据集合

| 集合 | 存储 | 类型 | 说明 |
| --- | --- | --- | --- |
| `profile` | IndexedDB `profile` | 对象 | 备考档案（单条） |
| `settings` | IndexedDB `settings` | 对象 | 设置（AI 配置、间隔、自定义日），不含 Key |
| `knowledge` | `knowledge` | 数组 | 知识树节点 |
| `questions` | `questions` | 数组 | 题目 |
| `attempts` | `attempts` | 数组 | 每次作答（不覆盖） |
| `reviews` | `reviews` | 数组 | 复习项 |
| `tasks` | `tasks` | 数组 | 每日任务 |
| `formulas` | `formulas` | 数组 | 公式卡 |
| `notes` | `notes` | 数组 | 笔记 |
| `imageCards` | `imageCards` | 数组 | 图片解析卡 |
| `images` | `images` | 数组 | 图片（dataURL），仅 `includesImages=true` 时导出 |
| `papers` | `papers` | 数组 | 套卷 |
| `exams` | `exams` | 数组 | 套卷作答记录 |
| `weekly` | `weekly` | 数组 | 周复盘 |
| `books` | `books` | 数组 | 教材索引（章节目录、页码、题号→页码索引） |
| `chat` | `chat` | 对象 | 教材定位对话记录，形状为 `{ "messages": [...] }` |

删除采用软删除：被删除的记录仍带 `deletedAt` 时间戳保留在集合中，因此完整备份包含回收站内容。

## 3. 主要字段

### 3.1 profile

```json
{
  "examType": "math1",
  "examDate": "2027-12-25",
  "dailyMinutes": 120,
  "weeklyDays": 6,
  "selfAssessment": "skipped",
  "learnedChapterIds": ["gs-int"],
  "material": "某老师基础班 + 同济高数",
  "targetScore": 110,
  "needsFoundation": false,
  "paused": false,
  "pauseUntil": "2026-12-25",
  "pauseNote": "考试周",
  "phase": "auto",
  "createdAt": 1790000000000,
  "updatedAt": 1790000000000
}
```

`selfAssessment`：`skipped | weak | basic | good`；`phase`：`auto | foundation | strengthen | sprint | final`。

### 3.2 knowledge

```json
{
  "id": "gs-int-indefinite",
  "partId": "gaoshu",
  "parentId": "gs-int",
  "title": "不定积分",
  "order": 1,
  "status": "needs_review",
  "concepts": "原函数与不定积分…",
  "conditions": "结果必须带任意常数 C…",
  "note": "用户笔记",
  "nextAction": "先补换元法",
  "syllabus": { "version": "2027 大纲", "source": "官方公告", "status": "pending" },
  "createdAt": 1,
  "updatedAt": 1
}
```

`status`：`unlearned | learned_unfamiliar | can_basic | can_comprehensive | needs_review`。
`syllabus.status`：`pending | verified`。未提供官方材料时应保持 `pending`（显示“待核对”）。

### 3.3 questions

```json
{
  "id": "q_xxx",
  "title": "不定积分：分部积分",
  "stem": "求 $\\int x e^x dx$。",
  "type": "fill",
  "sourceKind": "demo",
  "source": "内置演示题（非真题）",
  "year": 2024,
  "questionNo": "1",
  "knowledgeIds": ["gs-int-indefinite"],
  "difficulty": 2,
  "estimatedMinutes": 3,
  "options": [{ "key": "A", "text": "…" }],
  "answer": { "kind": "numeric", "value": 0.5, "decimals": 4 },
  "solution": "…",
  "steps": ["…"],
  "commonErrors": ["…"],
  "conditions": "…",
  "verifyStatus": "pending",
  "aiGenerated": false,
  "aiFlag": null,
  "hints": { "level1": "…", "level2": "…", "level3": "…", "level4": "…" },
  "hintsAiGenerated": false,
  "verificationMethod": "…",
  "ambiguity": "…",
  "variantOf": "q_original",
  "version": 1,
  "history": [{ "version": 1, "stem": "旧题干", "answer": {}, "solution": "…", "changedAt": 1 }],
  "favorite": false,
  "createdAt": 1,
  "updatedAt": 1
}
```

- `type`：`single | fill | solution | text`
- `sourceKind`：`demo | user | ai | exam`
- `verifyStatus`：`pending | verified | unverified`
- `answer` 四种结构：
  - `{ "kind": "single", "value": "A" }`
  - `{ "kind": "numeric", "value": 0.5, "decimals": 4 }` 或 `{ "kind": "numeric", "value": 0.5, "tolerance": 0.001 }`
  - `{ "kind": "exact", "value": "(x-1)e^x+C" }`（去空格/统一大小写/去公式定界符后严格比较，不做数学等价推断）
  - `{ "kind": "open", "reference": "…" }`
- `aiFlag`：`missing_condition | no_solution | multi_solution | wrong_answer | out_of_scope | ambiguous | null`。被标记的题不计入可靠正确率。
- 题目修改时旧题干、旧答案、旧解答会进入 `history`，`version` +1；作答记录保留其作答时的 `questionVersion`。

### 3.4 attempts

```json
{
  "id": "att_xxx",
  "questionId": "q_xxx",
  "questionVersion": 1,
  "mode": "first",
  "startedAt": 1,
  "finishedAt": 2,
  "elapsedMs": 120000,
  "activeMs": 90000,
  "pausedMs": 30000,
  "answer": "…",
  "answerLatex": "…",
  "imageIds": ["img_xxx"],
  "hintLevelUsed": 2,
  "sawSolution": false,
  "status": "hint_assisted",
  "autoGrade": "correct",
  "autoGradeNote": "…",
  "selfVerdict": "correct",
  "errorCauses": ["不会选择方法"],
  "tooLong": false,
  "note": "…",
  "stepChecks": [true, false],
  "aiReview": {
    "model": "…",
    "createdAt": 1,
    "clearIssues": ["…"],
    "possibleIssues": ["…"],
    "unverifiable": ["…"],
    "summary": "…",
    "userCorrection": "…"
  },
  "paperId": "paper_xxx",
  "reviewItemId": "rev_xxx",
  "createdAt": 2
}
```

- `mode`：`first | retry | variant | exam`
- `status`：`independent | hint_assisted | after_solution | incomplete | guessed`
- `autoGrade`：`correct | incorrect | pending | self | na`
- `selfVerdict`：`correct | partial | incorrect | uncertain | format_diff | pending`
- 时间口径：`elapsedMs` 为总经过时间（含暂停）；`activeMs` 为有效学习时间（不含暂停）；`pausedMs = elapsedMs - activeMs`。
- 独立做对口径：`status=independent`、`hintLevelUsed=0`、`sawSolution=false`、`tooLong=false`，且（自动判定正确，或开放题自评正确）。

### 3.5 reviews

```json
{
  "id": "rev_xxx",
  "questionId": "q_xxx",
  "strategy": "basic",
  "stage": 1,
  "dueDate": "2026-12-23",
  "intervalDays": 3,
  "lapses": 0,
  "repetitions": 1,
  "lastResult": "correct",
  "lastAttemptId": "att_xxx",
  "lastReviewedAt": 1,
  "manual": false,
  "lastReason": "独立完成且未用提示、未看解析，延长到下一间隔。",
  "createdAt": 1,
  "updatedAt": 1
}
```

### 3.6 tasks

```json
{
  "id": "task_xxx",
  "date": "2026-12-20",
  "title": "重做：不定积分：分部积分法",
  "type": "error_redo",
  "estimatedMinutes": 4,
  "order": 0,
  "knowledgeIds": ["gs-int-indefinite"],
  "questionId": "demo-gs-indef-1",
  "reviewItemId": "rev_xxx",
  "formulaId": null,
  "mode": "standard",
  "done": false,
  "skipped": false,
  "skipReason": null,
  "deferredTo": null,
  "deferredReason": null,
  "originalDate": null,
  "generated": true,
  "createdAt": 1,
  "updatedAt": 1
}
```

`type`：`concept_recall | formula_recall | new_learning | basic_practice | comprehensive_practice | error_redo | timed_practice | paper | daily_review`。
`mode`：`standard | busy | custom | manual`。

### 3.7 formulas

```json
{
  "id": "formula-xxx",
  "name": "分部积分公式",
  "knowledgeId": "gs-int-indefinite",
  "conditions": "…",
  "conclusion": "$\\int u\\,dv=uv-\\int v\\,du$",
  "commonMisuse": "…",
  "example": "…",
  "counterexample": "…",
  "practice": [{ "mode": "write", "prompt": "…", "answer": "…" }],
  "recall": [{ "at": 1, "mode": "write", "rating": "good" }],
  "stage": 1,
  "dueDate": "2026-12-23",
  "intervalDays": 3,
  "createdAt": 1,
  "updatedAt": 1
}
```

`practice.mode`：`write | conditions | judge | method | find_error`；`recall.rating`：`again | hard | good`。

### 3.8 notes / imageCards / images

```json
{
  "notes": [{ "id": "note_xxx", "kind": "knowledge", "title": "…", "content": "…", "knowledgeId": "…", "questionId": "…", "createdAt": 1, "updatedAt": 1 }],
  "imageCards": [{
    "id": "imgcard_xxx", "imageId": "img_xxx", "caption": "…", "knowledgeId": "gs-int-indefinite",
    "linkedNoteIds": [], "linkedQuestionIds": [], "status": "analyzed",
    "analysis": { "schemaVersion": "shujie.ai.image-analysis.v1", "summary": "…", "stuckPoints": [], "knowledgeSummary": [], "problems": [], "errorCauses": [], "nextActions": [], "uncertainties": [], "source": "ai", "model": "…", "createdAt": 1 },
    "createdAt": 1, "updatedAt": 1
  }],
  "images": [{ "id": "img_xxx", "dataUrl": "data:image/jpeg;base64,…", "mime": "image/jpeg", "width": 1600, "height": 1200, "size": 123456, "caption": "file.jpg", "createdAt": 1 }]
}
```

`notes.kind`：`knowledge | question | method | formula | mistake | reflection`。

### 3.9 papers / exams / weekly

```json
{
  "papers": [{ "id": "paper_xxx", "title": "自建套卷", "year": 2024, "source": "…", "questionIds": ["q1", "q2"], "durationMinutes": 180, "totalScore": 150, "structureNote": "…", "scoringNote": "…", "createdAt": 1, "updatedAt": 1 }],
  "exams": [{
    "id": "exam_xxx", "paperId": "paper_xxx", "title": "…", "startedAt": 1, "finishedAt": 2,
    "perQuestion": [{ "questionId": "q1", "firstAnswer": "A", "finalAnswer": "A", "modified": false, "skipped": false, "timeMs": 60000, "completed": true }],
    "userScore": 120, "scoreBasis": "…", "createdAt": 2
  }],
  "weekly": [{ "id": "2026-12-14", "weekStart": "2026-12-14", "progress": "…", "recurring": "…", "reduce": "…", "increase": "…", "tasks": "…", "updatedAt": 1 }]
}
```

### 3.10 books / chat

```json
{
  "books": [{
    "id": "wu-basic-2026",
    "title": "2026考研数学高等数学·基础篇（武忠祥）",
    "shortName": "武忠祥高数基础篇",
    "kind": "textbook",
    "pdfFileName": "2026考研数学高等数学#基础篇--武忠祥.pdf",
    "pageOffset": 13,
    "chapters": [{
      "id": "wu-1", "title": "函数、极限与连续", "page": 1, "endPage": 60,
      "knowledgeIds": ["gs-limits-function", "gs-limits-limit", "gs-limits-continuity"],
      "sections": [{ "title": "第一节 函数", "page": 2 }, { "title": "第二节 极限", "page": 9 }]
    }],
    "note": "PDF 页码 = 书内页码 + 13",
    "createdAt": 1, "updatedAt": 1
  }],
  "chat": {
    "messages": [{
      "id": "chat_xxx", "role": "assistant", "text": "…", "createdAt": 1,
      "result": { "ok": true, "bookId": "q660-basic-2027", "printedPage": 15, "pdfPage": 31, "chapterTitle": "不定积分", "questionNo": "42", "knowledgeId": "gs-int-indefinite", "confidence": 1, "message": "…" }
    }]
  }
}
```

- 660 记录额外包含 `questionPages: { "from": 1, "to": 359, "pages": [1,1,2,...] }`（题号 → 书内页码索引），以及各章 `sections`（`questionType: "fill" | "choice"`、`questionStart`、`questionEnd`）。
- `knowledge` 节点可带 `bookId`、`printedPage`、`pdfPage`、`bookRefs`（教材定位记录：书/页/题号/章节/知识点）。
- `imageCards` 可带 `cardType: "note" | "mistake" | "mixed"`、`autoPlanDate`、`autoPlanTaskIds`、`autoPlanReviewIds`、`autoWriteAt`、`source: "upload" | "demo" | "book"`。
- 导出/恢复均按集合处理：`chat` 是单对象（`{messages:[...]}`），其余集合为数组。

## 4. 恢复与选择性导入

- 导入前先校验顶层字段与每个选中集合的记录（至少要求 id 与关键字段类型正确）。预检全部通过后才开始写入；校验失败不修改现有数据。
- 模式：
  - `合并`：按主键 `id` 覆盖同 id 记录，保留本地其他记录；
  - `替换`：先清空所选集合，再写入备份记录（未勾选的集合不受影响）。
- `profile` / `settings` 为单对象集合；导入时会被规范化（缺失字段使用默认值）。
- 恢复前应用会自动下载一份当前数据的备份（不含图片），并在界面提示用户先手动导出完整备份。
- 页面会明确提示“导入前备份”。

## 5. 题目导入格式（与备份不同）

题目导入使用：

```json
{ "schemaVersion": "shujie.ai.questions.v1", "questions": [ ... ] }
```

也接受直接粘贴题目数组（用户模式）；AI 模式要求带正确的 `schemaVersion`。字段校验、错误提示与重复处理见 `docs/ai-schemas.md`。
