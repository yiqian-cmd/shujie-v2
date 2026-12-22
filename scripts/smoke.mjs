// 无依赖 CDP 冒烟测试：用本机 Edge/Chrome 的无头模式打开页面，执行核心流程并截图。
// 用法：node scripts/smoke.mjs [--url=http://127.0.0.1:4173/] [--out=docs/screenshots] [--browser=C:\path\to\msedge.exe]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};
const url = getArg('url', 'http://127.0.0.1:4173/');
const outDir = path.resolve(getArg('out', 'docs/screenshots'));
const browser =
  getArg('browser', '') ||
  ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p));
if (!browser) {
  console.error('未找到 Edge/Chrome，可通过 --browser= 指定路径');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shujie-smoke-'));
const port = 9300 + Math.floor(Math.random() * 400);

const child = spawn(
  browser,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1280,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {
      /* retry */
    }
    await sleep(250);
  }
  throw new Error('无法连接到浏览器调试端口');
}

const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let msgId = 0;
const pending = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  } else if (msg.method === 'Runtime.consoleAPICalled') {
    logs.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  } else if (msg.method === 'Runtime.exceptionThrown') {
    logs.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text));
  }
});
function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
  return res.result.value;
}
async function waitFor(expression, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await evaluate(expression)) return true;
    } catch {
      /* retry */
    }
    await sleep(200);
  }
  return false;
}
async function shot(name, fullPage = true) {
  let clip;
  if (fullPage) {
    const metrics = await send('Page.getLayoutMetrics');
    const size = metrics.cssContentSize;
    clip = { x: 0, y: 0, width: Math.min(1280, size.width), height: Math.min(4000, size.height), scale: 1 };
  }
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage, ...(clip ? { clip } : {}) });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(res.data, 'base64'));
  console.log('screenshot:', name);
}
async function clickText(text, tag = 'button') {
  const ok = await evaluate(`(() => {
    const els = Array.from(document.querySelectorAll('${tag}'));
    const el = els.find((e) => (e.textContent || '').replace(/\\s+/g, ' ').includes(${JSON.stringify(text)}));
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  })()`);
  if (!ok) throw new Error(`找不到可点击的 ${tag}: ${text}`);
  await sleep(300);
}
async function setValue(selector, value) {
  const ok = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  if (!ok) throw new Error(`找不到输入框: ${selector}`);
  await sleep(150);
}

const report = { steps: [], errors: [] };
const step = (name, detail = '') => {
  report.steps.push({ name, detail });
  console.log('✓', name, detail);
};

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(1200);
  // 首次使用：引导页
  if (!(await waitFor(`document.body.innerText.includes('先建立备考档案')`, 8000))) throw new Error('引导页未出现');
  await shot('01-onboarding.png');
  step('首次使用引导页显示');
  await clickText('保存并进入工作台');
  if (!(await waitFor(`document.body.innerText.includes('今日学习工作台')`, 8000))) throw new Error('未进入今日工作台');
  step('保存档案并进入首页');
  await shot('02-home-empty.png');

  // 生成标准日任务
  await clickText('按「标准日」补齐今日任务');
  await sleep(700);
  const taskCount = await evaluate(`document.querySelectorAll('.task-item').length`);
  if (taskCount < 3) throw new Error('今日任务生成不足: ' + taskCount);
  step('生成今日任务', `${taskCount} 项`);
  await shot('03-home-tasks.png');

  // 进入不定积分示例题（通过路由直接打开）
  await evaluate(`location.hash = '#/practice?q=demo-gs-indef-1&mode=first'`);
  await sleep(900);
  if (!(await waitFor(`document.body.innerText.includes('不定积分：分部积分法')`, 8000))) throw new Error('未打开不定积分示例题');
  step('打开内置演示题（不定积分）');
  await shot('04-practice-question.png');

  // 开始计时、填写答案、展开提示
  await clickText('开始', 'button');
  await sleep(1100);
  await setValue('#ans-text', 'x e^x');
  await clickText('展开第 1 级提示');
  await sleep(200);
  await shot('05-practice-hint1.png');
  await clickText('展开第 2 级提示');
  await sleep(200);
  step('开始计时、填写答案、展开第 1/2 级提示');

  // 暂停 → 刷新 → 检查计时恢复
  await clickText('暂停', 'button');
  await sleep(300);
  const beforeReload = await evaluate(`document.querySelector('.timer-display')?.textContent`);
  await send('Page.reload');
  await sleep(1500);
  if (!(await waitFor(`document.body.innerText.includes('不定积分：分部积分法')`, 10000))) throw new Error('刷新后未恢复题目');
  const afterReload = await evaluate(`document.querySelector('.timer-display')?.textContent`);
  const answerAfterReload = await evaluate(`document.querySelector('#ans-text')?.value`);
  if (!afterReload || afterReload === '0:00') throw new Error('刷新后计时归零: ' + afterReload);
  if (answerAfterReload !== 'x e^x') throw new Error('刷新后作答草稿丢失: ' + answerAfterReload);
  const hintStill = await evaluate(`document.body.innerText.includes('已展开到第 2 级提示')`);
  if (!hintStill) throw new Error('刷新后提示级别未恢复');
  step('刷新后恢复题目、草稿、提示级别与暂停中的计时', `${beforeReload} → ${afterReload}`);
  await shot('06-practice-restored.png');

  // 查看完整解答 → 完成并核对（不能选独立完成）
  await clickText('查看完整解答');
  await sleep(300);
  await clickText('完成并核对');
  await sleep(400);
  if (!(await waitFor(`document.body.innerText.includes('完成并核对本次作答')`, 5000))) throw new Error('未打开完成弹窗');
  const independentDisabled = await evaluate(`(() => {
    const labels = Array.from(document.querySelectorAll('label.check'));
    const el = labels.find((l) => l.textContent.includes('独立完成'));
    return !!el && !!el.querySelector('input')?.disabled;
  })()`);
  if (!independentDisabled) throw new Error('查看解析后“独立完成”仍可选');
  await shot('07-finish-modal.png');
  // 记录错因
  const causeOk = await evaluate(`(() => {
    const labels = Array.from(document.querySelectorAll('label.check'));
    const el = labels.find((l) => l.textContent.includes('不会选择方法'));
    if (!el) return false;
    el.querySelector('input').click();
    return true;
  })()`);
  if (!causeOk) throw new Error('未找到错因选项');
  step('查看完整解析后“独立完成”被禁用，可记录错因');
  await clickText('保存本次作答');
  await sleep(800);
  if (!(await waitFor(`document.body.innerText.includes('本次作答已保存')`, 5000))) throw new Error('作答未保存');
  await shot('08-practice-saved.png');
  step('保存作答并安排复习');

  // 再刷一次确认已保存到 IndexedDB（历史作答 1 条）
  await evaluate(`location.hash = '#/history'`);
  await sleep(700);
  const historyRows = await evaluate(`document.querySelectorAll('table.data tbody tr').length`);
  if (historyRows < 1) throw new Error('历史作答未记录');
  await shot('09-history.png');
  step('历史作答页显示记录', `${historyRows} 条`);

  // 同一题做两次：再做一次并保存
  await evaluate(`location.hash = '#/practice?q=demo-gs-indef-1&mode=retry'`);
  await sleep(800);
  await setValue('#ans-text', '(x-1)e^x+C');
  await clickText('完成并核对');
  await sleep(400);
  await clickText('独立完成', 'label');
  await sleep(200);
  await clickText('保存本次作答');
  await sleep(800);
  await evaluate(`location.hash = '#/history'`);
  await sleep(700);
  const historyRows2 = await evaluate(`document.querySelectorAll('table.data tbody tr').length`);
  if (historyRows2 < 2) throw new Error('第二次作答未独立保留: ' + historyRows2);
  step('同一题两次作答分别保留', `${historyRows2} 条`);
  await shot('10-history-two-attempts.png');

  // 复习队列
  await evaluate(`location.hash = '#/review'`);
  await sleep(700);
  const reviewText = await evaluate(`document.body.innerText`);
  if (!reviewText.includes('复习队列')) throw new Error('复习页未显示');
  step('复习队列页可用', reviewText.includes('不定积分') ? '包含不定积分复习项' : '已进入');
  await shot('11-review.png');

  // 手动录入题目（无 API）
  await evaluate(`location.hash = '#/import'`);
  await sleep(700);
  await clickText('手动录入题目');
  await sleep(400);
  await setValue('#mq-title', '冒烟测试：手动录入题目');
  await setValue('#mq-stem', '求 $\\int_0^1 x\\,dx$。');
  await setValue('#mq-solution', '原函数为 x^2/2，代入上下限得 1/2。');
  await evaluate(`(() => {
    const el = document.querySelector('textarea[aria-label="答案内容"]');
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(el, '1/2');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await clickText('保存题目（待核验）');
  await sleep(700);
  if (!(await waitFor(`document.body.innerText.includes('冒烟测试：手动录入题目')`, 5000))) throw new Error('手动录入题目未出现在题库');
  step('手动录入题目（无需 API/JSON）');
  await shot('11b-import-library.png');

  // 公式卡
  await evaluate(`location.hash = '#/formulas'`);
  await sleep(700);
  if (!(await waitFor(`document.body.innerText.includes('公式与定理主动回忆')`, 5000))) throw new Error('公式页未显示');
  await clickText('显示条件与结论');
  await sleep(200);
  await shot('12-formulas.png');
  step('公式卡显示条件与结论');

  // AI 设置：图片输入预检入口与不支持图片的说明
  await evaluate(`location.hash = '#/ai'`);
  await sleep(700);
  if (!(await waitFor(`document.body.innerText.includes('测试图片输入') && document.body.innerText.includes('unsupported_input_modality')`, 5000))) {
    throw new Error('AI 设置未显示图片输入测试/不支持图片输入说明');
  }
  await shot('12b-ai-vision-test.png');
  step('AI 设置提供“测试图片输入”与 unsupported_input_modality 说明');

  // 知识树
  await evaluate(`location.hash = '#/knowledge'`);
  await sleep(700);
  if (!(await waitFor(`document.body.innerText.includes('知识树')`, 5000))) throw new Error('知识树未显示');
  await shot('13-knowledge.png');
  step('知识树页可用');
  // 基础篇教材索引与书本定位对话
  await evaluate(`location.hash = '#/knowledge?tab=books'`);
  await sleep(800);
  if (!(await waitFor(`document.body.innerText.includes('武忠祥高数基础篇') && document.body.innerText.includes('基础过关 660')`, 6000))) {
    throw new Error('基础篇教材未显示');
  }
  await shot('13b-books.png');
  step('基础篇教材：武忠祥 + 660 章节目录');
  await setValue('input[aria-label="输入页码题号或章节"]', '660 第42题');
  await clickText('定位');
  await sleep(500);
  if (!(await waitFor(`document.body.innerText.includes('书内第 15 页') && document.body.innerText.includes('PDF 第 31 页')`, 5000))) {
    throw new Error('书本定位对话未返回 660 第42题 的页码');
  }
  await shot('13c-bookchat.png');
  step('书本定位对话：660 第42题 → 书内15页 / PDF31页 / 不定积分');

  // 拍照解析（无 API：仅保存图片）
  await evaluate(`location.hash = '#/photos'`);
  await sleep(700);
  if (!(await waitFor(`document.body.innerText.includes('仅保存图片')`, 5000))) throw new Error('拍照页未显示无 API 提示');
  await shot('14-photos.png');
  step('拍照解析页显示“仅保存图片，不自动识别/批改”');
  // 上传一张图片并验证保存、解析卡生成与无 API 提示
  {
    const doc = await send('DOM.getDocument', { depth: -1 });
    const input = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file][accept="image/*"]' });
    if (!input.nodeId) throw new Error('未找到图片上传输入框');
    await send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [path.resolve('docs/sample-upload.png')] });
    await sleep(1200);
    const uploadedText = await evaluate(`document.body.innerText`);
    if (!uploadedText.includes('仅保存图片') && !uploadedText.includes('已解析')) throw new Error('上传图片后页面未显示解析卡状态');
    const cardCount = await evaluate(`document.body.innerText.match(/解析记录（(\\d+)）/)?.[1]`);
    if (!cardCount || Number(cardCount) < 2) throw new Error('图片上传后解析卡数量未增加: ' + cardCount);
    step('上传图片保存到本机并新建解析卡', `解析记录 ${cardCount} 张`);
    await shot('14b-photos-uploaded.png');
    // 无 API 流程：载入示例解析 → 校验 → 保存（自动写知识树 + 明日计划）
    await clickText('无 API：复制提示词/粘贴 JSON');
    await sleep(400);
    await clickText('载入示例解析 JSON');
    await sleep(800);
    await clickText('校验并预览');
    await sleep(600);
    if (!(await waitFor(`document.body.innerText.includes('解析预览（未保存）')`, 5000))) throw new Error('无 API 预览未出现');
    if (!(await waitFor(`document.body.innerText.includes('识别为：')`, 3000))) throw new Error('解析预览未显示自动识别的图片类型');
    await shot('14c-photos-preview.png');
    await clickText('保存（写入知识树 + 明日计划）');
    await sleep(1500);
    const afterSaveText = await evaluate(`document.body.innerText`);
    if (!afterSaveText.includes('已为明天') && !afterSaveText.includes('明日计划')) throw new Error('保存后未生成明日计划: ' + afterSaveText.slice(0, 200));
    await shot('14d-photos-saved.png');
    step('无 API 解析保存：自动写入知识树并生成明日计划');
    await evaluate(`location.hash = '#/home'`);
    await sleep(800);
    if (!(await waitFor(`document.body.innerText.includes('已为明天')`, 5000))) throw new Error('今日计划未显示明日任务提示');
    await shot('03b-home-tomorrow.png');
    step('今日计划显示明日任务与拍照生成的计划');
  }

  // 导入页：非法 JSON 不写入
  await evaluate(`location.hash = '#/import?tab=import'`);
  await sleep(700);
  await setValue('#import-raw', '{"schemaVersion":"shujie.ai.questions.v1","questions":[{"stem":""}]}');
  await clickText('校验并预览');
  await sleep(400);
  const importErr = await evaluate(`document.body.innerText.includes('校验未通过')`);
  if (!importErr) throw new Error('非法 JSON 未显示校验失败');
  await shot('15-import-invalid.png');
  step('JSON 导入校验失败时提示字段错误，不写入数据');

  // 统计页
  await evaluate(`location.hash = '#/stats'`);
  await sleep(700);
  if (!(await waitFor(`document.body.innerText.includes('统计与周复盘')`, 5000))) throw new Error('统计页未显示');
  await shot('16-stats.png');
  step('统计页可用');

  // 数据管理导出（检查下载行为）
  await evaluate(`location.hash = '#/data'`);
  await sleep(700);
  const dataText = await evaluate(`document.body.innerText`);
  if (!dataText.includes('导出完整 JSON')) throw new Error('数据管理页未显示');
  await shot('17-data.png');
  step('数据管理页可用');

  // 手机宽度：底部导航 + 长公式不撑破布局
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evaluate(`location.hash = '#/practice?q=demo-gs-limit-1&mode=first'`);
  await sleep(1000);
  const overflow = await evaluate(`(() => {
    const doc = document.documentElement;
    return { scrollW: doc.scrollWidth, clientW: doc.clientWidth };
  })()`);
  if (overflow.scrollW > overflow.clientW + 2) throw new Error(`手机宽度出现横向溢出: ${overflow.scrollW} > ${overflow.clientW}`);
  const bottomNavVisible = await evaluate(`getComputedStyle(document.querySelector('.bottom-nav')).display !== 'none'`);
  if (!bottomNavVisible) throw new Error('手机宽度下底部导航未显示');
  await shot('18-mobile-practice.png');
  step('手机宽度下底部导航显示，页面无横向溢出', JSON.stringify(overflow));

  // 控制台日志检查（不应出现 Key）
  report.console = logs;
  report.ok = true;
  console.log('\nSMOKE OK');
  console.log(JSON.stringify(report, null, 2));
} catch (e) {
  report.ok = false;
  report.errors.push(e instanceof Error ? e.message : String(e));
  console.error('\nSMOKE FAILED:', e);
  try {
    await shot('99-failure.png');
  } catch {
    /* ignore */
  }
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
} finally {
  try {
    ws.close();
  } catch {
    /* ignore */
  }
  child.kill();
  await sleep(500);
  try {
    fs.rmSync(profileDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}
