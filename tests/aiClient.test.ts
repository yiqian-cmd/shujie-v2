import { describe, expect, it } from 'vitest';
import { AiError, callChat, testVisionConnection } from '../src/ai/client';
import type { AiSettings } from '../src/types';

const ai: AiSettings = { baseUrl: 'https://example.test', model: 'test-model', rememberKey: false, timeoutMs: 5000, maxRetries: 2, supportsVision: true };

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('AI 客户端：不支持的图片输入', () => {
  it('HTTP 400 unsupported_input_modality → vision_unsupported，且不重试', async () => {
    let count = 0;
    const fetchImpl = (async () => {
      count++;
      return jsonResponse({ error: { code: 'unsupported_input_modality', message: 'No enabled authorized route has a current configured or verified capability for this model\'s image_input input' } }, 400);
    }) as unknown as typeof fetch;
    await expect(
      callChat({
        settings: ai,
        apiKey: 'k',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] }],
        retries: 2,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ kind: 'vision_unsupported', status: 400 });
    expect(count).toBe(1);
    const err = await callChat({
      settings: ai, apiKey: 'k', messages: [{ role: 'user', content: 'hi' }], retries: 1, fetchImpl,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).message).toContain('不支持图片输入');
    expect((err as AiError).message).toContain('无 API');
  });

  it('鉴权失败 401 不重试；服务器 5xx 会重试', async () => {
    let authCount = 0;
    const authFetch = (async () => {
      authCount++;
      return jsonResponse({ error: { message: 'invalid key' } }, 401);
    }) as unknown as typeof fetch;
    await expect(callChat({ settings: ai, apiKey: 'bad', messages: [{ role: 'user', content: 'hi' }], retries: 2, fetchImpl: authFetch })).rejects.toMatchObject({ kind: 'auth' });
    expect(authCount).toBe(1);

    let serverCount = 0;
    const serverFetch = (async () => {
      serverCount++;
      if (serverCount < 2) return jsonResponse({ error: { message: 'temporarily unavailable' } }, 503);
      return jsonResponse({ choices: [{ message: { content: 'OK' } }] }, 200);
    }) as unknown as typeof fetch;
    const reply = await callChat({ settings: ai, apiKey: 'k', messages: [{ role: 'user', content: 'hi' }], retries: 2, fetchImpl: serverFetch });
    expect(reply).toBe('OK');
    expect(serverCount).toBe(2);
  });

  it('testVisionConnection 在模型不支持图片时给出友好提示', async () => {
    const fetchImpl = (async () =>
      jsonResponse({ error: { code: 'unsupported_input_modality', message: 'image_input is not supported' } }, 400)) as unknown as typeof fetch;
    const r = await testVisionConnection(ai, 'k', fetchImpl);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('不支持图片输入');
    expect(r.message).toContain('视觉模型');
  });
});
