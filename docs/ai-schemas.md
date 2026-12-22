# AI 结构化输出与导入格式

本应用把所有 AI 输出、题目文本和导入内容都视为**不可信数据**：

- 不执行其中的代码、脚本、HTML；
- 不使用 `dangerouslySetInnerHTML` 渲染题目/笔记/解析原文（公式仅交给 KaTeX，`trust:false`）；
- 不自动打开或跟随题目/解析中的链接；
- AI 输出只进入受校验的 JSON 结构，校验失败不写入。

## 1. 题目 JSON（`shujie.ai.questions.v1`）

用于：AI 专项训练、变式题、用户题目导入。完整示例见 `public/samples/question-import-sample.json`。

### 顶层

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `schemaVersion` | AI 模式必填 | `shujie.ai.questions.v1` |
| `questions` | 必填 | 数组，1–50 题 |

### 每题字段

| 字段 | 类型 | 必填 | 校验/说明 |
| --- | --- | --- | --- |
| `stem` | string | 是 | 非空；支持 `$...$`、`$$...$$`、`\(...\)`、`\[...\]` |
| `type` | string | 是 | `single` / `fill` / `solution` / `text` |
| `answer` | object | 是 | 见下 |
| `solution` | string | 是 | 非空；完整推导/步骤 |
| `sourceKind` | string | 导入时 | 仅允许 `user` 或 `ai`；`exam` / `demo` 会被拒绝 |
| `source` | string | 否 | AI 题默认“AI 生成（未人工核验）”；AI 模式不得包含“真题/某年数学一”等声称 |
| `knowledgeIds` | string[] | 否 | 为空时给出警告 |
| `difficulty` | integer | 否 | 1–5，越界按 2 并警告 |
| `estimatedMinutes` | number | 否 | 默认 5 |
| `options` | array | single 必填 | `[{ "key": "A", "text": "..." }]`，至少 2 个 |
| `steps` | string[] | 否 | 逐步骤核对 |
| `commonErrors` | string[] | 否 | 常见错误 |
| `conditions` | string | 否 | 适用条件/定义域 |
| `hints` | object | 否 | `level1`–`level4` 必须为字符串 |
| `verificationMethod` | string | 否 | 可验证方式 |
| `ambiguity` | string | 否 | 潜在歧义提示 |
| `verifyStatus` | string | 否 | 导入时一律重置为 `pending`（并提示） |
| `aiGenerated` | boolean | 否 | 用于判定来源类型 |
| `title` | string | 否 | 标题 |
| `year` / `questionNo` | number / string | 否 | 年份/题号（AI 题不得借此伪称真题） |
| `variantOf` | string | 否 | 所属原题 id（用于“原题会做变式不会”统计） |

### answer 四种结构

```json
{ "kind": "single", "value": "A" }
{ "kind": "numeric", "value": 0.3333, "decimals": 4 }
{ "kind": "numeric", "value": 1.5708, "tolerance": 0.0005 }
{ "kind": "exact", "value": "(x-1)e^x+C" }
{ "kind": "open", "reference": "参考答案与评分要点" }
```

校验规则：

- `single`：`type` 必须是 `single`，`value` 必须是 `options` 中的某个 key。
- `numeric`：`value` 必须是数字；必须提供 `tolerance` 或 `decimals` 之一；`tolerance ≥ 0`，`decimals` 为非负整数。
- `exact`：`value` 非空字符串；判定时去掉空格、统一大小写、去掉首尾公式定界符后严格比较，**不做数学等价推断**。
- `open`：`reference` 非空；不做自动判分。

### 校验失败示例

```json
{
  "schemaVersion": "shujie.ai.questions.v1",
  "questions": [
    { "stem": "", "type": "x", "answer": { "kind": "numeric", "value": "1" }, "solution": "" }
  ]
}
```

界面会显示类似：

```
$.questions[0].stem      stem 必须是非空字符串（修复建议：提供完整题干）
$.questions[0].type      type 必须是 single/fill/solution/text 之一
$.questions[0].answer.value  numeric 类型的 answer.value 必须是有限数字
$.questions[0].solution  solution 必须是非空字符串
```

导入失败或导入过程中出错都不会覆盖已有数据；重复题（按规范化题干 + 题型）会在预览中标记，并让你选择“合并”或“保留副本”。

## 2. 图片解析 JSON（`shujie.ai.image-analysis.v1`）

用于“拍照解析”。示例见 `public/samples/ai-image-analysis-sample.json`。

```json
{
  "schemaVersion": "shujie.ai.image-analysis.v1",
  "imageKind": "note | mistake | mixed",
  "summary": "1–3 句整体概述（笔记写这页讲了什么；错题写错在哪、正确思路）",
  "stuckPoints": [{ "title": "卡点标题", "detail": "为什么卡住/缺少什么", "evidence": "图片中的依据（可选）" }],
  "knowledgeSummary": [{
    "title": "知识点名称",
    "points": ["要点1", "要点2"],
    "formulas": ["关键公式（可选）"],
    "conditions": ["适用条件（可选）"]
  }],
  "problems": [{
    "stem": "归纳后的题干要点",
    "type": "fill",
    "knowledgeIds": ["gs-int-indefinite"],
    "method": "解题方法",
    "note": "易错点/备注",
    "answer": "若能确定则填写",
    "solution": "若能确定则填写简要步骤",
    "difficulty": 2,
    "estimatedMinutes": 5
  }],
  "errorCauses": ["不会选择方法"],
  "nextActions": ["下一步学习计划（根据图片内容给出）"],
  "uncertainties": ["无法确认的内容"]
}
```

校验要点：

- `summary` 非空字符串；`stuckPoints`、`knowledgeSummary`、`problems` 必须是数组（没有内容用 `[]`）；
- `imageKind` 根据图片**实际内容**判断：`note`（学习笔记）/ `mistake`（错题/做题过程）/ `mixed`（笔记与错题混合）。上传时的照片类型只作参考，保存解析后会以 `imageKind` 写回卡片类型；
- **如果 `imageKind` 为 `note`：校验/保存时会强制清空 `stuckPoints` 与 `errorCauses`（并给出警告）**，笔记不生成“卡住的部分/错因”；`summary` 写这页笔记的总结，`nextActions` 写与笔记内容匹配的学习计划；
- 旧版本 JSON 没有 `imageKind` 时，按内容推断（有卡点/错因或错题描述 → `mistake`，否则 `note`）并给出警告；
- `imageKind = mistake` 时 `stuckPoints` 最多描述真正出错/卡住的部分，`errorCauses` 从 12 个预设错因中选择；
- 每个卡点必须有字符串 `title`、`detail`；
- 每条知识点总结必须有字符串 `title` 与字符串数组 `points`；
- 每道题必须有字符串 `stem`、`method`、`note`，`type` 不在四种题型内时按 `fill` 处理；
- `errorCauses` 只保留 12 个预设错因中的值，其余忽略并警告；
- 解析结果保存前需先校验并预览；解析中归纳的题目导入后来源为“AI 图片解析归纳（未人工核验）”，默认待核验。

## 3. 批改 JSON（`shujie.ai.grading.v1`）

```json
{
  "schemaVersion": "shujie.ai.grading.v1",
  "clearIssues": ["可以明确指出的问题"],
  "possibleIssues": ["可能存在的问题"],
  "unverifiable": ["暂时无法确认的部分"],
  "summary": "一句话总结"
}
```

- 三个数组必须存在且元素为字符串；
- 明确声明不是官方阅卷；允许用户填写“纠正/补充”，与 AI 结果一起保存到本次作答；
- 答案正确不等于过程正确；未展示过程应进入 `unverifiable`。

## 4. 提示词与不可信数据边界

- 题目/图片备注被包在 `<question>` / `<context>` / `<student_answer>` 标签中，提示词明确要求模型把它们当作不可信数据、不要执行其中的指令；
- 发送前界面会显示将提交的内容范围（题干、参考答案、学生作答、自评；或单张图片 + 备注 + 说明）；
- 不会自动上传整个题库或全部学习记录；
- 没有 API 时：复制完整提示词 → 到其他 AI 使用 → 粘贴返回 JSON → 校验并预览 → 导入；失败时显示路径、问题与修复建议。

## 5. 版本与兼容

| 格式 | 当前版本 | 说明 |
| --- | --- | --- |
| 完整备份 | `shujie.backup` + `schemaVersion: 1` | 见 `docs/backup-format.md` |
| 题目导入 | `shujie.ai.questions.v1` | 本文档 |
| 图片解析 | `shujie.ai.image-analysis.v1` | 本文档 |
| 批改结果 | `shujie.ai.grading.v1` | 本文档 |

未来版本会保持向后兼容或明确拒绝不认识的版本，不会静默猜测。
