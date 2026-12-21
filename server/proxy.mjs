// 无依赖 OpenAI 兼容转发代理（可选，用于浏览器直连遇到 CORS 限制时）
// 用法：UPSTREAM=https://api.example.com node server/proxy.mjs [--port=8787]
// 说明：
//  - 代理不保存、不记录 API Key；浏览器把 Authorization 头一并发送，代理原样转发给上游；
//  - 只允许转发 /v1/... 或 /chat/completions 路径，不代理其他地址；
//  - 不要把真实 Key 写进本文件或任何公开仓库。
import http from 'node:http';

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};
const port = Number(getArg('port', process.env.PORT ?? 8787));
const upstream = (process.env.UPSTREAM ?? getArg('upstream', '')).replace(/\/+$/, '');
if (!upstream) {
  console.error('请设置 UPSTREAM 环境变量，例如：UPSTREAM=https://api.example.com node server/proxy.mjs');
  process.exit(1);
}
const ALLOWED = new Set(['authorization', 'content-type', 'accept', 'x-requested-with']);
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': process.env.ALLOW_ORIGIN ?? '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
  'Access-Control-Max-Age': '600',
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { ...CORS_HEADERS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: '只支持 POST /v1/chat/completions' } }));
    return;
  }
  const urlPath = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (!(urlPath.startsWith('/v1/') || urlPath === '/chat/completions' || urlPath.endsWith('/chat/completions'))) {
    res.writeHead(404, { ...CORS_HEADERS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: '仅允许转发 /v1/... 或 /chat/completions' } }));
    return;
  }
  const target = /\/chat\/completions$/.test(urlPath) && urlPath !== '/chat/completions' ? `${upstream}${urlPath}` : `${upstream}/v1/chat/completions`;
  const chunks = [];
  let total = 0;
  req.on('data', (c) => {
    total += c.length;
    if (total > 8 * 1024 * 1024) {
      res.writeHead(413, { ...CORS_HEADERS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: '请求体过大（上限 8MB）' } }));
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on('end', async () => {
    try {
      const headers = { 'Content-Type': 'application/json' };
      for (const [k, v] of Object.entries(req.headers)) {
        if (ALLOWED.has(k.toLowerCase()) && typeof v === 'string') headers[k] = v;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 120000);
      const upstreamRes = await fetch(target, {
        method: 'POST',
        headers,
        body: Buffer.concat(chunks),
        signal: controller.signal,
      });
      clearTimeout(timer);
      res.writeHead(upstreamRes.status, {
        ...CORS_HEADERS,
        'Content-Type': upstreamRes.headers.get('content-type') ?? 'application/json',
      });
      const text = await upstreamRes.text();
      res.end(text);
    } catch (e) {
      res.writeHead(502, { ...CORS_HEADERS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `代理转发失败：${e instanceof Error ? e.message : String(e)}` } }));
    }
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`CORS proxy listening on http://127.0.0.1:${port} -> ${upstream}`);
  console.log('把应用“AI 设置”的 Base URL 填为 http://127.0.0.1:8787/v1 即可。代理不保存 Key。');
});
