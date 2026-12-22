import type { AiSettings } from '../types';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}

export class AiError extends Error {
  kind: 'network' | 'cors' | 'auth' | 'http' | 'timeout' | 'canceled' | 'parse' | 'config' | 'vision_unsupported';
  status?: number;
  constructor(kind: AiError['kind'], message: string, status?: number) {
    super(message);
    this.name = 'AiError';
    this.kind = kind;
    this.status = status;
  }
}

export interface CallOptions {
  settings: AiSettings;
  apiKey: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
  /** 是否进行重试（默认按 settings.maxRetries） */
  retries?: number;
  /** 用于测试的 fetch 注入 */
  fetchImpl?: typeof fetch;
  temperature?: number;
}

function endpoint(baseUrl: string): string {
  const b = baseUrl.trim().replace(/\/+$/, '');
  if (!b) throw new AiError('config', '未填写 Base URL');
  if (/\/chat\/completions$/.test(b)) return b;
  if (/\/v1$/.test(b)) return `${b}/chat/completions`;
  return `${b}/v1/chat/completions`;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new AiError('canceled', '已取消请求'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new AiError('canceled', '已取消请求'));
    }, { once: true });
  });
}

function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

async function callOnce(opts: CallOptions, timeoutMs: number, externalSignal?: AbortSignal): Promise<string> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort, { once: true });
  try {
    const body: Record<string, unknown> = {
      model: opts.settings.model.trim(),
      messages: opts.messages,
      temperature: opts.temperature ?? 0.2,
      stream: false,
    };
    let res: Response;
    try {
      res = await fetchImpl(endpoint(opts.settings.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      if (externalSignal?.aborted) throw new AiError('canceled', '已取消请求');
      if (timedOut) throw new AiError('timeout', `请求超过 ${Math.round(timeoutMs / 1000)} 秒未完成，已超时`);
      if (isAbortError(e)) throw new AiError('canceled', '已取消请求');
      // TypeError: Failed to fetch 通常意味着网络错误或 CORS 被浏览器拦截
      throw new AiError(
        'cors',
        '网络请求失败。常见原因：服务不允许浏览器跨域（CORS）、Base URL 写错、或网络不可用。可在“AI 设置”查看 CORS 说明与自部署代理方案。',
      );
    }
    if (!res.ok) {
      let detail = '';
      try {
        const txt = await res.text();
        detail = txt.slice(0, 400);
      } catch {
        /* ignore */
      }
      if (res.status === 401 || res.status === 403) throw new AiError('auth', `鉴权失败（HTTP ${res.status}）。请检查 API Key 与权限。`, res.status);
      if (res.status === 404) throw new AiError('http', `接口不存在（HTTP 404）。请检查 Base URL 是否缺少或多余 /v1 路径。`, res.status);
      // 模型/网关不支持图片输入：这是“换模型或改用无 API 流程”的信号，不是 Key 或网络错误
      if (/unsupported_input_modality|image_input|image.*(not supported|unsupported)|vision.*(not supported|unsupported)|不支持图片/i.test(detail)) {
        throw new AiError(
          'vision_unsupported',
          '当前模型/网关不支持图片输入（HTTP ' + res.status + '，上游返回 unsupported_input_modality）。' +
            '这说明该模型在当前服务上没有启用图片输入能力；应用已停止把图片发往这个模型。' +
            '请到“AI 设置”改用支持图片输入的视觉模型（以你的服务商模型列表为准），' +
            '或改用“无 API：复制提示词 → 其他 AI → 粘贴 JSON”处理这张照片。',
          res.status,
        );
      }
      if (res.status === 429) throw new AiError('http', `请求过于频繁或额度不足（HTTP 429）。${detail}`, res.status);
      throw new AiError('http', `服务返回错误（HTTP ${res.status}）。${detail}`, res.status);
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new AiError('parse', '服务返回的内容不是合法 JSON');
    }
    const choices = (json as { choices?: Array<{ message?: { content?: unknown } }> }).choices;
    const content = choices?.[0]?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content.map((c) => (c && typeof c === 'object' && 'text' in c ? String((c as { text: unknown }).text ?? '') : '')).join('');
    }
    throw new AiError('parse', '服务响应中没有 choices[0].message.content');
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

export async function callChat(opts: CallOptions): Promise<string> {
  if (!opts.settings.model.trim()) throw new AiError('config', '未填写模型名');
  const retries = opts.retries ?? Math.max(0, Math.min(opts.settings.maxRetries ?? 0, 3));
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await callOnce(opts, opts.settings.timeoutMs || 60000, opts.signal);
    } catch (e) {
      lastError = e;
      const err = e instanceof AiError ? e : new AiError('network', String(e));
      // 只对超时、网络/CORS、限流（429）和服务端错误（5xx）重试；4xx 业务错误重试没有意义
      const retryable =
        err.kind === 'timeout' ||
        err.kind === 'cors' ||
        (err.kind === 'http' && err.status !== undefined && (err.status === 429 || err.status >= 500));
      if (attempt >= retries || !retryable || opts.signal?.aborted) throw err;
      await sleep(600 * (attempt + 1), opts.signal);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

// 从模型返回文本中提取 JSON（容忍 ```json 代码围栏与前后说明文字；不执行任何内容）
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates: string[] = [];
  if (fence) candidates.push(fence[1].trim());
  candidates.push(trimmed);
  const first = trimmed.indexOf('{');
  const firstArr = trimmed.indexOf('[');
  let start = -1;
  if (first !== -1 && (firstArr === -1 || first < firstArr)) start = first;
  else start = firstArr;
  if (start !== -1) {
    const open = trimmed[start];
    const close = open === '{' ? '}' : ']';
    const end = trimmed.lastIndexOf(close);
    if (end > start) candidates.push(trimmed.slice(start, end + 1));
  }
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      /* try next */
    }
  }
  throw new AiError('parse', 'AI 返回内容不是合法 JSON。请让模型只输出 JSON，或手动修正后使用“粘贴导入”。');
}

export async function testConnection(settings: AiSettings, apiKey: string, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
  const started = Date.now();
  try {
    const reply = await callChat({
      settings: { ...settings, maxRetries: 0 },
      apiKey,
      messages: [{ role: 'user', content: '请只回复：OK' }],
      retries: 0,
      signal,
      fetchImpl,
    });
    return { ok: true, message: `连接成功，模型返回：${reply.slice(0, 40)}`, latencyMs: Date.now() - started };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

// 最小图片（128×96 白底黑框 PNG），用于验证“当前模型/网关是否真的接受图片输入”。
// 只发送这张测试图片与“请只回复 OK”，不会发送任何学习数据。
const VISION_TEST_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABgCAIAAABaGO0eAAADoUlEQVR4nO3dsUvrahzG8fYoSlx0ENR2c3ERHYpISc1JaM3kJjoILuKouDm4dNTJP0Cwxcml0lXRWqrWseDk4GadKhhBsBiF3+HccF/CafWk3nt8uL3PZ0rzJnlNvqRiSTEsIiHC+QacmxgAj3cAGAOAMQAYA4AxABgDgDEAGAOAMQBYZ5CNwuHwn/9J2tNvP2rjHQDGAP+FtyCFn10HFPxNm3cAGAOAMQAYA4AxABgDgDEAGAOAMQAYA4AxABgDgDEAGAOAMQAYA4AxABgDgDEAGAOAMQAYA/w/Aqyvr+/u7qqXtm1fXV319fV5LyuVim3blmVNT09Xq9VQKKSGstlsLBaLx+OxWGxvb89bqWmaZVnqaGrjUCiUz+fNv3R2dnoLuVyup6fHWzZNc3t7u3HGpnt9zZX5+ajPb7W0cVOlUml2dtZbfnp6GhkZEZHe3l5vzfj4eLVaFZFcLjc/P6+GDg8PdV13HEdEHMfRdf34+NgbTSQSxWLR210dx8+/snGDxhk/ONQnBL9iXxTg7e1teHj49fVVRPL5/Nramv9sh4aGbm5uRMR13bOzMzWUTCYvLy/VQcrlciqV8kYLhYJhGJ8O0DjjB4dqhwAisrCwcH5+LiLLy8unp6f+s81ms4ODg0tLS956NRSJROr1ujpCvV6PRCJq1DCMX44TPEDjjO9t2T4B9vf3NzY2RGR0dNS7FXp9Z/vw8JDJZMbGxtLp9HsBnp+fo9GoGi0Wi1NTU0ECaJr2/W/qlvplxsa92i2A4ziTk5OVSmVxcdF/trVarVwue2tqtdrAwIAaSqVSakhELi4ubNv2XybTNAuFQqt3QNMZm27ZVgFExLKslZWVg4MD/9ne399Ho9Hb21sRub6+npiYUENHR0e6rj8+PqpfwicnJ/7LVCqVEolEqwGazth0y08LfsVaezr6H5qZmUmn01tbW/6V/f39Ozs7c3NzmqZ1dHRkMhk1ZNv23d2dZVnd3d2u666uriaTSf++hmF0dXW9vLx8PK/ruqZpesvxeHxzc/O9Gb9eOMgT5+phaz6eHlDwK8a/hMEYAIwBwBgAjAHAGACMAcAYAIwBwBgAjAHAGACMAcAYAIwBwBgAjAHAGACMAcAYAIwBwBgAjAHAGACMAcAYAIwBwBgAjAHAGACMAcAYAIwBwBgAjAHAWvuSHv+d0r+OdwAYA4AF+poq/Tm8A8AYAIwBwBgAjAHAGACMAcAYAIwBwBgghPUDknzf+vwPvRQAAAAASUVORK5CYII=';

export async function testVisionConnection(
  settings: AiSettings,
  apiKey: string,
  fetchImpl?: typeof fetch,
  signal?: AbortSignal,
): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
  const started = Date.now();
  try {
    const reply = await callChat({
      settings: { ...settings, maxRetries: 0 },
      apiKey,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: '这是一次图片输入能力测试。请只回复：OK' },
            { type: 'image_url', image_url: { url: VISION_TEST_IMAGE } },
          ],
        },
      ],
      retries: 0,
      signal,
      fetchImpl,
      temperature: 0,
    });
    return { ok: true, message: `图片输入测试成功，模型返回：${reply.slice(0, 40)}`, latencyMs: Date.now() - started };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof AiError && e.kind === 'vision_unsupported') {
      return { ok: false, message: `${message}（换用视觉模型后再勾选“模型支持图片输入”）` };
    }
    return { ok: false, message };
  }
}
